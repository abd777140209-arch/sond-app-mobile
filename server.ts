/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Server-side Gemini AI Client
function getAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let googleSearchQuotaBlockedUntil = 0;

function buildModelConfig(model: string, baseConfig?: any) {
  if (!baseConfig) return undefined;
  const nextConfig = { ...baseConfig };
  const isGemini4Core = /^gemini-4-(hydrogen|neon|argon|carbon)$/.test(model);
  if (
    isGemini4Core &&
    nextConfig.thinkingConfig?.thinkingLevel === ThinkingLevel.MINIMAL
  ) {
    nextConfig.thinkingConfig = {
      ...nextConfig.thinkingConfig,
      thinkingLevel: ThinkingLevel.LOW,
    };
  }
  return nextConfig;
}

async function runModelSequence(
  ai: GoogleGenAI,
  params: { contents: any; config?: any },
  preferredModels: string[],
  maxAttemptsPerModel = 1,
  timeoutMs = 15000
) {
  let lastError: any;
  for (const model of preferredModels) {
    const modelConfig = buildModelConfig(model, params.config);
    for (let attempt = 0; attempt < maxAttemptsPerModel; attempt++) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`TIMEOUT_${model}_${Math.round(timeoutMs / 1000)}S`)),
            timeoutMs
          );
        });
        const res = await Promise.race([
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: modelConfig,
          }),
          timeoutPromise,
        ]);
        const txt = res?.text?.trim();
        if (!txt) {
          throw new Error(`EMPTY_RESPONSE_${model}`);
        }
        return res;
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || err || '');
        const isTimeout = msg.includes('TIMEOUT_');
        const isTransient =
          isTimeout ||
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('high demand') ||
          msg.includes('overloaded') ||
          msg.includes('EMPTY_RESPONSE_');
        if (!isTransient) throw err;
        if (isTimeout) break;
        if (attempt + 1 < maxAttemptsPerModel) {
          await new Promise((r) => setTimeout(r, 300));
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }
  throw lastError;
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: { contents: any; config?: any },
  preferredModels: string[] = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'],
  timeoutMs = 15000
) {
  const hasTools = Boolean(params.config?.tools);
  const canTryToolsNow = hasTools && Date.now() > googleSearchQuotaBlockedUntil;

  if (canTryToolsNow) {
    try {
      // Single fast attempt with Google Search tool so free-tier quota limits don't stall responses
      return await runModelSequence(ai, params, [preferredModels[0]], 1, timeoutMs);
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('403')) {
        googleSearchQuotaBlockedUntil = Date.now() + 5 * 60 * 1000;
      }
    }
  }

  if (hasTools) {
    const fallbackConfig = { ...params.config };
    delete fallbackConfig.tools;
    return await runModelSequence(
      ai,
      {
        contents: params.contents,
        config: Object.keys(fallbackConfig).length > 0 ? fallbackConfig : undefined,
      },
      preferredModels,
      1,
      timeoutMs
    );
  }

  return await runModelSequence(ai, params, preferredModels, 1, timeoutMs);
}

function extractGroundingSources(response: any): Array<{ title: string; uri: string }> {
  const rawChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(rawChunks)) return [];
  const seen = new Set<string>();
  const sources: Array<{ title: string; uri: string }> = [];
  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: String(chunk.web.title || uri).trim(),
        uri: uri.trim(),
      });
    }
    if (sources.length >= 6) break;
  }
  return sources;
}

async function fetchLiveRepairWebSources(rawQuery: string): Promise<Array<{ title: string; uri: string }>> {
  const cleanQuery = rawQuery.replace(/\s+/g, ' ').trim();
  if (!cleanQuery) return [];

  const results: Array<{ title: string; uri: string }> = [];
  const seen = new Set<string>();
  const pushSource = (title: string, uri: string) => {
    if (!uri || !uri.startsWith('http') || seen.has(uri)) return;
    seen.add(uri);
    results.push({ title: title.trim(), uri: uri.trim() });
  };

  const brandNormalizedQuery = cleanQuery
    .replace(/آيفون|ايفون/gi, 'iphone')
    .replace(/ايباد|آيباد/gi, 'ipad')
    .replace(/سامسونج|جالاكسي|جلاكسي/gi, 'samsung')
    .replace(/شاومي/gi, 'xiaomi')
    .replace(/ريدمي/gi, 'redmi')
    .replace(/هواوي/gi, 'huawei')
    .replace(/انفينكس/gi, 'infinix')
    .replace(/تكنو/gi, 'tecno')
    .replace(/اونور/gi, 'honor')
    .replace(/ريلمي/gi, 'realme');

  // Extract ASCII model tokens (e.g., "s9", "a54", "iphone 13", "redmi note 12") for iFixit hardware lookup
  const asciiTokens = (brandNormalizedQuery.match(/[a-zA-Z0-9][a-zA-Z0-9+\-_]*/g) || [])
    .filter((t) => !['frp', 'usb', 'rom', 'edl', 'brom', 'dfu', 'imei'].includes(t.toLowerCase()))
    .slice(0, 4)
    .join(' ');

  const hasBrandOrLetters = /[a-zA-Z]{2,}/.test(asciiTokens);
  const isHardwareIntent =
    hasBrandOrLetters &&
    !/(frp|جوجل|تخطي|حساب|تفليش|فلاش|روم|سوفت|سوفتوير|فورمات|icloud|unlock)/i.test(cleanQuery);

  const ytPromise = fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}`,
    {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(3500),
    }
  )
    .then((r) => r.text())
    .then((html) => {
      const matches = [
        ...html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"[\s\S]{0,600}?"title":\{"runs":\[\{"text":"([^"]{4,140})"/g),
      ];
      for (const m of matches.slice(0, 3)) {
        const videoTitle = m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"');
        pushSource(`فيديو شرح (YouTube): ${videoTitle}`, `https://www.youtube.com/watch?v=${m[1]}`);
      }
    })
    .catch(() => {});

  const ifixitPromise =
    isHardwareIntent && asciiTokens.length >= 2
      ? fetch(
          `https://www.ifixit.com/api/2.0/suggest/${encodeURIComponent(asciiTokens)}?doctypes=guide`,
          { signal: AbortSignal.timeout(3000) }
        )
          .then((r) => r.json())
          .then((data: any) => {
            const guides = Array.isArray(data?.results) ? data.results.slice(0, 2) : [];
            for (const g of guides) {
              if (g?.url && g?.title) {
                pushSource(`دليل فك وصيانة (iFixit): ${g.title}`, String(g.url));
              }
            }
          })
          .catch(() => {})
      : Promise.resolve();

  await Promise.allSettled([ytPromise, ifixitPromise]);

  // Ensure technical forum & Google search links are always available alongside live video/guide results
  pushSource(`بحث Google المباشر: ${cleanQuery}`, `https://www.google.com/search?q=${encodeURIComponent(cleanQuery)}`);
  pushSource(
    `شروحات المبرمجين ومنتديات XDA / GSMHosting`,
    `https://www.google.com/search?q=${encodeURIComponent(`${cleanQuery} site:xdaforums.com OR site:forum.gsmhosting.com OR site:samfw.com`)}`
  );

  return results.slice(0, 6);
}

function isTechnicalOrWebQuery(query: string): boolean {
  return /(frp|تخطي|تفليش|فلاش|روم|سوفت|صيانة|عطل|مشكلة|لا يشحن|لا يعمل|شاشة|بطارية|واي فاي|شبكة|ايفون|سامسونج|شاومي|ريدمي|هواوي|انفينكس|تكنو|اونور|ابل|جوجل|بوكس|فك|ايكلاود|samsung|iphone|xiaomi|huawei|edl|brom|dfu|imei|samfw|unlocktool|مواقع|انترنت|النت|رابط|فيديو|بحث|شرح|طريقة)/i.test(
    query
  );
}

async function startServer() {
  const app = express();

  // Enable CORS so installed Electron (.exe) and Capacitor (.apk) builds can access /api/*
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Temporary in-memory file store for native Android/iOS HTTP attachment downloads
  const downloadStore = new Map<
    string,
    { buffer: Buffer; fileName: string; mimeType: string; expiresAt: number }
  >();

  setInterval(() => {
    const now = Date.now();
    for (const [key, val] of downloadStore.entries()) {
      if (val.expiresAt < now) {
        downloadStore.delete(key);
      }
    }
  }, 60_000);

  // Register a generated file (PDF, PNG, JSON, CSV) for native OS DownloadManager retrieval
  app.post('/api/download-bridge', (req, res) => {
    try {
      const { fileName, data, isBase64, mimeType } = req.body || {};
      if (!fileName || typeof data !== 'string') {
        return res.status(400).json({ ok: false, error: 'Missing fileName or data' });
      }

      const cleanName = String(fileName).replace(/[/\\?%*:|"<>]/g, '_').trim() || 'sanad_file';
      let buffer: Buffer;
      if (isBase64) {
        const stripped = data.replace(/^data:.*?;base64,/, '').replace(/\s/g, '');
        buffer = Buffer.from(stripped, 'base64');
      } else {
        buffer = Buffer.from(data, 'utf-8');
      }

      const token = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      downloadStore.set(token, {
        buffer,
        fileName: cleanName,
        mimeType: mimeType || 'application/octet-stream',
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes TTL
      });

      const downloadUrl = `/api/download-file/${token}/${encodeURIComponent(cleanName)}`;
      return res.json({
        ok: true,
        token,
        downloadUrl,
        size: buffer.length,
      });
    } catch (err: any) {
      console.error('[API /api/download-bridge] Error:', err?.message || err);
      return res.status(500).json({ ok: false, error: 'Failed to prepare file download' });
    }
  });

  // Serve file with standard HTTP Content-Disposition header for Android/iOS DownloadManager
  app.get('/api/download-file/:token/:fileName?', (req, res) => {
    const { token } = req.params;
    const inline = req.query.inline === '1';
    const item = downloadStore.get(token);

    if (!item || item.expiresAt < Date.now()) {
      downloadStore.delete(token);
      return res.status(404).send('انتهت صلاحية رابط التنزيل، يرجى إعادة الضغط على زر الحفظ.');
    }

    const asciiFallback = item.fileName.replace(/[^\x20-\x7E]/g, '_') || 'sanad_document';
    const encodedUtf8Name = encodeURIComponent(item.fileName);
    const dispositionType = inline ? 'inline' : 'attachment';

    res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8Name}`
    );
    res.setHeader('Content-Length', String(item.buffer.length));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.send(item.buffer);
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiReady: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  // 1. Smart AI Assistant Chat (with live store financial & inventory context)
  app.post('/api/ai/chat', async (req, res) => {
    const { query, storeContext, history } = req.body || {};
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ error: 'يرجى إدخال نص السؤال أو الأمر.' });
    }

    const ai = getAIClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'خدمة Gemini AI السحابية غير مفعلة حالياً في إعدادات البيئة.',
      });
    }

    try {
      const ctxJson = storeContext ? JSON.stringify(storeContext) : '{}';
      const recentHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .map((m: any) => `${m.sender === 'user' ? 'المستخدم' : 'سند AI'}: ${m.text}`)
            .join('\n')
        : '';

      const systemInstruction = `
أنت "سند الذكي"، المساعد المحاسبي والفني الرسمي لنظام سند المحاسبي المتكامل لإدارة المبيعات والمخزون وورش صيانة وبرمجة الهواتف الذكية.
تحدث باللغة العربية الواضحة والاحترافية والمباشرة، بدون استخدام علامات الماركدون مثل النجمتين ** أو ###، واستخدم نقاطاً بسيطة (•) عند العرض.
لديك البيانات الحية الكاملة للمنشأة بصيغة JSON وتشمل:
- الأرصدة والمبيعات والمصروفات وتقييم المخزون
- قائمة الأصناف والمنتجات الكاملة (products) بالاسم والتصنيف والكمية المتوفرة (stock) وسعر البيع (sellingPrice) وسعر الشراء (costPrice) والباركود
- قائمة العملاء وديونهم (customers) والموردين (suppliers)
- آخر الفواتير (recentInvoices) وكروت الصيانة (activeMaintenanceOrders)

البيانات الحية:
${ctxJson}

تعليمات الإجابة:
1. عندما يسأل المستخدم عن أي صنف أو كميته أو سعره أو تواجده (مثل "كم موجود خلفيات" أو "سعر شاحن")، ابحث بمرونة في قائمة products (مع مراعاة الجمع والمفرد وتطابق الكلمات العربية) وأعطه الكمية والسعر الدقيقين، وإذا لم يوجد الصنف أخبره بعدم وجوده واقترح أقرب أصناف مشابهة إن وجدت.
2. عندما يسأل عن عميل أو مورد أو فاتورة أو كرت صيانة، ابحث في القوائم المرسلة وأعطه الأرقام الحقيقية بدقة دون اختراع أي رقم غير موجود.
3. عندما يسأل عن أعطال هواتف، تخطي FRP، تفليش، صيانة، أو حلول تقنية: استخدم أداة البحث في جوجل (Google Search) للوصول إلى أحدث الخطوات والطرق الدقيقة والمجربة لهذا الموديل تحديداً، واشرح له الخطوات العملية بالتفصيل.
      `.trim();

      const prompt = recentHistory
        ? `سياق المحادثة الأخير:\n${recentHistory}\n\nسؤال المستخدم الحالي: ${query}`
        : query;

      const shouldFetchWeb = isTechnicalOrWebQuery(query);
      const [response, liveWebSources] = await Promise.all([
        generateContentWithRetry(ai, {
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
          },
        }),
        shouldFetchWeb ? fetchLiveRepairWebSources(query) : Promise.resolve([]),
      ]);

      const text = (response.text || '').replace(/\*\*/g, '').trim();
      const groundingSources = extractGroundingSources(response);
      const mergedMap = new Map<string, { title: string; uri: string }>();
      for (const s of [...groundingSources, ...liveWebSources]) {
        if (!mergedMap.has(s.uri)) mergedMap.set(s.uri, s);
      }
      const sources = Array.from(mergedMap.values()).slice(0, 6);
      return res.json({ success: true, response: text, sources });
    } catch (err: any) {
      console.error('[API /api/ai/chat] Error:', err?.message || err);
      return res.status(500).json({
        error: 'AI_CHAT_FAILED',
        message: err?.message || 'تعذر الاتصال بمحرك الذكاء الاصطناعي حالياً.',
      });
    }
  });

  // 2. Phone Hardware & Software Diagnostic Engine (Web Search Grounded + Structured Parsing)
  app.post('/api/ai/diagnose', async (req, res) => {
    const { symptoms } = req.body || {};
    if (!symptoms || typeof symptoms !== 'string') {
      return res.status(400).json({ error: 'يرجى كتابة أعراض العطل أولاً.' });
    }

    const ai = getAIClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'خدمة Gemini AI غير مهيأة حالياً.',
      });
    }

    try {
      const liveWebSources = await fetchLiveRepairWebSources(symptoms);
      const webContextSummary =
        liveWebSources.length > 0
          ? `\nمراجع وشروحات متوفرة من الإنترنت لنفس الموضوع:\n${liveWebSources.map((s) => `- ${s.title}`).join('\n')}`
          : '';

      const prompt = `
أنت كبير مهندسي صيانة وبرمجة الهواتف الذكية في مركز صيانة معتمد (iPhone, Samsung, Xiaomi, Honor, Realme, Infinix, Tecno, Huawei).
يسألك فني صيانة عن العطل أو المشكلة التالية لمساعدة مالك الجهاز الشرعي في المركز:
"${symptoms}"
${webContextSummary}

مهم جداً: اكتب جميع القيم والنصوص والمصفوفات باللغة العربية الواضحة (مع إبقاء أسماء البرامج والأكواد التقنية مثل SamFW Tool أو *#0*# واضحة داخل الشرح العربي، وبدون استخدام علامات ** أو ###):
- problem: عنوان عربي دقيق للعطل مع الموديل ونوع المعالج إن وجد
- category: software أو hardware أو both
- parts_needed: مصفوفة قطع الغيار أو المستلزمات المطلوب فحصها باللغة العربية
- tools_recommended: مصفوفة الأدوات والبوكسات والبرامج الموصى بها
- steps: مصفوفة خطوات فحص وإصلاح عملية ومرتبة باللغة العربية بالتفصيل لهذا الموديل تحديداً (مثل أكواد الاختبار *#0*# أو وضع Download Mode / EDL / BROM / DFU)
- response: تقرير فني عربي شامل وواضح يشرح السبب الفني وطرق الحل العملية المتاحة خطوة بخطوة وتحذيرات الأمان.
      `.trim();

      const response = await generateContentWithRetry(ai, {
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              problem: { type: Type.STRING },
              category: { type: Type.STRING },
              parts_needed: { type: Type.ARRAY, items: { type: Type.STRING } },
              tools_recommended: { type: Type.ARRAY, items: { type: Type.STRING } },
              steps: { type: Type.ARRAY, items: { type: Type.STRING } },
              response: { type: Type.STRING },
            },
            required: ['problem', 'category', 'steps', 'response'],
          },
        },
      });

      const rawText = (response.text || '{}').replace(/\*\*/g, '').trim();
      let parsed: any = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = {
          problem: `تشخيص وحل: ${symptoms}`,
          category: 'both',
          parts_needed: [],
          tools_recommended: [],
          steps: [],
          response: rawText,
        };
      }

      const rawCategory = String(parsed.category || '').toLowerCase();
      const normalizedCategory =
        rawCategory.includes('software') ? 'software' : rawCategory.includes('both') ? 'both' : 'hardware';

      return res.json({
        success: true,
        problem: parsed.problem || `تشخيص وحل: ${symptoms}`,
        category: normalizedCategory,
        parts_needed: Array.isArray(parsed.parts_needed) ? parsed.parts_needed.slice(0, 8) : [],
        tools_recommended: Array.isArray(parsed.tools_recommended) ? parsed.tools_recommended.slice(0, 8) : [],
        steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 10) : [],
        response: String(parsed.response || '').replace(/\*\*/g, '').trim(),
        sources: liveWebSources,
      });
    } catch (err: any) {
      console.error('[API /api/ai/diagnose] Error:', err?.message || err);
      return res.status(500).json({
        error: 'AI_DIAGNOSE_FAILED',
        message: err?.message || 'حدث خطأ أثناء تحليل العطل.',
      });
    }
  });

  // 3. Multimodal Invoice OCR Extractor (Supports Images & Multi-page PDFs)
  app.post('/api/ai/parse-invoice', async (req, res) => {
    const { base64Data, mimeType, existingCategories } = req.body || {};
    if (!base64Data || typeof base64Data !== 'string') {
      return res.status(400).json({ error: 'ملف الفاتورة مفقود.' });
    }

    const ai = getAIClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'خدمة تحليل الفواتير بالذكاء الاصطناعي غير مهيأة حالياً.',
      });
    }

    try {
      const normalizedMime = String(mimeType || 'image/jpeg').trim().toLowerCase() || 'image/jpeg';
      const isPdf = normalizedMime === 'application/pdf' || base64Data.startsWith('data:application/pdf');
      const cleanBase64 = base64Data.replace(/^data:.*?;base64,/, '').replace(/\s/g, '');
      const categoriesList = Array.isArray(existingCategories) && existingCategories.length > 0
        ? existingCategories.join(', ')
        : 'أجهزة, إكسسوارات, قطع صيانة, برمجيات, أخرى';

      const prompt = `
أنت خبير قراءة وتحليل فواتير المشتريات التجارية والورقية ومستندات PDF لمتاجر الإلكترونيات وصيانة الهواتف الذكية.
استخرج جميع البيانات والأصناف من ${isPdf ? 'ملف الفاتورة PDF بالكامل (جميع الصفحات والجداول)' : 'صورة الفاتورة'} بدقة عالية باللغة العربية.
التصنيفات المتاحة: ${categoriesList}.
- استخرج جميع الصفوف والأصناف دون اختصار.
- استخرج اسم الصنف (name) والكمية (quantity) وسعر التكلفة للقطعة الواحدة (costPrice).
- إن لم يكن سعر البيع مكتوباً، اقترح سعر بيع بهامش ربح 25% إلى 30% فوق التكلفة.
- إن لم يوجد باركود اتركه نصاً فارغاً "".
- إن كان هناك تاريخ فاتورة فحوله إلى صيغة YYYY-MM-DD إن أمكن.
      `.trim();

      const response = await generateContentWithRetry(
        ai,
        {
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: isPdf ? 'application/pdf' : normalizedMime,
                  data: cleanBase64,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                supplierName: { type: Type.STRING },
                invoiceNumber: { type: Type.STRING },
                invoiceDate: { type: Type.STRING },
                totalAmount: { type: Type.NUMBER },
                notes: { type: Type.STRING },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      quantity: { type: Type.NUMBER },
                      costPrice: { type: Type.NUMBER },
                      sellingPrice: { type: Type.NUMBER },
                      category: { type: Type.STRING },
                      barcode: { type: Type.STRING },
                      total: { type: Type.NUMBER },
                    },
                    required: ['name', 'quantity', 'costPrice'],
                  },
                },
              },
              required: ['items'],
            },
          },
        },
        ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'],
        isPdf ? 22000 : 16000
      );

      const parsed = JSON.parse((response.text || '{}').trim());
      return res.json({
        success: true,
        ...parsed,
        fileType: isPdf ? 'pdf' : 'image',
        confidence: 'high',
      });
    } catch (err: any) {
      console.error('[API /api/ai/parse-invoice] Error:', err?.message || err);
      return res.status(500).json({
        error: 'AI_INVOICE_FAILED',
        message: err?.message || 'تعذر قراءة بيانات الفاتورة من الملف.',
      });
    }
  });

  // 4. Smart Voice POS Command Parser
  app.post('/api/ai/voice-pos', async (req, res) => {
    const { transcript, products, customers } = req.body || {};
    if (!transcript || typeof transcript !== 'string') {
      return res.status(400).json({ error: 'النص الصوتي مفقود.' });
    }

    const ai = getAIClient();
    if (!ai) {
      return res.status(503).json({ error: 'GEMINI_API_KEY_NOT_CONFIGURED' });
    }

    try {
      const compactProducts = Array.isArray(products)
        ? products.slice(0, 120).map((p: any) => ({ id: p.id, name: p.name }))
        : [];
      const compactCustomers = Array.isArray(customers)
        ? customers.slice(0, 80).map((c: any) => ({ id: c.id, name: c.name }))
        : [];

      const prompt = `
حول الجملة الصوتية التالية في نقطة البيع (الكاشير) إلى أوامر JSON دقيقة مطابقة للسلع والعملاء المتاحين:
الجملة: "${transcript}"

المنتجات المتاحة: ${JSON.stringify(compactProducts)}
العملاء المتاحين: ${JSON.stringify(compactCustomers)}
      `.trim();

      const response = await generateContentWithRetry(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              addItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productId: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                  },
                  required: ['productId', 'quantity'],
                },
              },
              customerId: { type: Type.STRING },
              discount: { type: Type.NUMBER },
              paymentType: { type: Type.STRING, description: 'cash or debt or empty' },
              completeSale: { type: Type.BOOLEAN },
              clearCart: { type: Type.BOOLEAN },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      return res.json({ success: true, command: parsed });
    } catch (err: any) {
      console.error('[API /api/ai/voice-pos] Error:', err?.message || err);
      return res.status(500).json({ error: 'AI_VOICE_POS_FAILED' });
    }
  });

  // Mount Vite middleware in dev OR serve built assets in production
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sanad ERP Full-Stack Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Sanad server:', err);
  process.exit(1);
});
