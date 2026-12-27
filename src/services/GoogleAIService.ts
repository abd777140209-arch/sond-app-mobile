/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Capacitor } from '@capacitor/core';

/**
 * 🤖 Google Gemini AI Client Proxy Service for Sanad ERP
 * يتواصل بشكل آمن مع خادم النظام (/api/ai/*) في الويب، وتطبيقات سطح المكتب (.exe) والأندرويد (.apk)
 * مع محرك بحث وتحليل محلي ذكي يعمل حتى بدون اتصال بالإنترنت.
 */

const DEFAULT_CLOUD_BACKEND_URL = 'https://ais-pre-z5yeta6zliodlnrwazwoat-575351245128.europe-west2.run.app';

export function getBackendApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const customBase = (import.meta as any).env?.VITE_API_BASE_URL?.trim();
  if (customBase) {
    return `${customBase.replace(/\/+$/, '')}${normalizedPath}`;
  }

  if (typeof window !== 'undefined') {
    const proto = window.location.protocol;
    const host = window.location.hostname;
    const isElectron = proto === 'file:' || navigator.userAgent.toLowerCase().includes('electron');
    const isCapacitor =
      Capacitor.isNativePlatform() ||
      proto === 'capacitor:' ||
      proto === 'ionic:' ||
      (host === 'localhost' && !window.location.port);

    if (isElectron || isCapacitor) {
      return `${DEFAULT_CLOUD_BACKEND_URL}${normalizedPath}`;
    }
  }

  return normalizedPath;
}

async function postJsonToBackend(path: string, payload: unknown, timeoutMs = 15000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getBackendApiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface WebSource {
  title: string;
  uri: string;
}

export function buildRepairWebSearchLinks(query: string): WebSource[] {
  const clean = encodeURIComponent(query.trim());
  return [
    {
      title: `بحث Google عن: ${query.trim()}`,
      uri: `https://www.google.com/search?q=${clean}`,
    },
    {
      title: `شروحات فيديو YouTube: ${query.trim()}`,
      uri: `https://www.youtube.com/results?search_query=${clean}`,
    },
    {
      title: `منتديات XDA / حلول المبرمجين: ${query.trim()}`,
      uri: `https://www.google.com/search?q=${encodeURIComponent(`site:xdaforums.com OR site:gsmhosting.com OR site:samfw.com ${query.trim()}`)}`,
    },
  ];
}

export interface PhoneDiagnosticResult {
  success: boolean;
  problem: string;
  category: 'hardware' | 'software' | 'both';
  parts_needed: string[];
  tools_recommended: string[];
  steps: string[];
  response: string;
  source?: 'gemini-cloud' | 'local-engine';
  sources?: WebSource[];
}

export interface ParsedInvoiceItem {
  name: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  category: string;
  barcode?: string;
  total?: number;
}

export interface ParsedInvoiceResult {
  success: boolean;
  supplierName?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  totalAmount?: number;
  items: ParsedInvoiceItem[];
  rawText?: string;
  notes?: string;
  confidence?: 'high' | 'medium' | 'simulated';
}

export interface StoreAIContext {
  storeName?: string;
  currency?: string;
  cashboxBalance?: number;
  totalSales?: number;
  todaySales?: number;
  todayExpenses?: number;
  totalDebts?: number;
  totalInventoryCostValue?: number;
  totalInventorySaleValue?: number;
  lowStockProducts?: Array<{ name: string; stock: number; minStock: number }>;
  topDebtors?: Array<{ name: string; totalDebt: number; phone?: string }>;
  activeMaintenanceOrders?: Array<{
    orderNumber: string;
    deviceName: string;
    customerName: string;
    issueDescription?: string;
    cost?: number;
    status: string;
  }>;
  products?: Array<{
    name: string;
    category?: string;
    stock: number;
    minStock: number;
    sellingPrice: number;
    costPrice: number;
    barcode?: string;
  }>;
  customers?: Array<{ name: string; phone?: string; totalDebt: number }>;
  suppliers?: Array<{ name: string; totalPurchases: number; invoicesCount: number }>;
  recentInvoices?: Array<{
    invoiceNumber: string;
    customerName: string;
    finalAmount: number;
    type: string;
    date: string;
  }>;
  productsCount?: number;
  customersCount?: number;
}

// --- Arabic Normalization & Smart Local Search Helpers ---

const ARABIC_STOP_WORDS = new Set([
  'كم', 'موجود', 'متوفر', 'متوفره', 'عندي', 'عندنا', 'عندك', 'لدينا', 'في', 'من', 'على', 'عن', 'الى',
  'المخزن', 'المحل', 'المستودع', 'النظام', 'هل', 'يوجد', 'توجد', 'ما', 'هو', 'هي', 'هم', 'ايش', 'وش',
  'اريد', 'ابحث', 'بحث', 'اعرض', 'لي', 'وريني', 'عطني', 'اعطني', 'اخبرني', 'قول', 'قل', 'كل', 'جميع',
  'بكم', 'سعر', 'اسعار', 'كميه', 'كمية', 'عدد', 'حبه', 'حبة', 'قطعه', 'قطعة', 'باقي', 'متبقي', 'حساب',
  'اليوم', 'الان', 'لو', 'سمحت', 'ممكن', 'تقرير', 'تفاصيل', 'بيانات', 'قائمة', 'الاصناف', 'اصناف', 'صنف', 'المنتجات', 'منتجات'
]);

function normalizeArabic(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[؟?!.,،:;()"'`~*#•\-_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getWordVariants(rawToken: string): string[] {
  const token = normalizeArabic(rawToken);
  if (!token) return [];
  const variants = new Set<string>([token]);

  const stripped = token.startsWith('ال') && token.length > 3 ? token.slice(2) : token;
  variants.add(stripped);

  // Common Arabic plural/singular stems (e.g. خلفيات -> خلفي/خلف, شواحن -> شاحن, شاشات -> شاش)
  if (stripped.endsWith('ات') && stripped.length > 4) {
    const base = stripped.slice(0, -2);
    variants.add(base);
    variants.add(base + 'ه');
    if (base.endsWith('ي') && base.length > 3) {
      variants.add(base.slice(0, -1));
    }
  }
  if (stripped.endsWith('ون') || stripped.endsWith('ين')) {
    if (stripped.length > 4) variants.add(stripped.slice(0, -2));
  }
  if (stripped.endsWith('ه') && stripped.length > 3) {
    variants.add(stripped.slice(0, -1));
  }
  if (stripped.length >= 4) {
    variants.add(stripped.slice(0, -1));
  }

  // Common mobile shop synonyms
  const synonyms: Record<string, string[]> = {
    خلفي: ['خلفية', 'خلفيات', 'ستيكر', 'لاصق', 'اسكرين', 'حماية'],
    خلفيات: ['خلفية', 'خلفي', 'ستيكر', 'كفر', 'حماية'],
    شواحن: ['شاحن', 'وصله', 'وصلة', 'سلك', 'كيبل', 'كابل', 'تايب سي'],
    شاحن: ['شواحن', 'سلك', 'وصله', 'وصلة', 'كيبل'],
    كيبل: ['سلك', 'كابل', 'شاحن', 'وصله', 'وصلة'],
    كابل: ['سلك', 'كيبل', 'شاحن', 'وصله'],
    ايفون: ['iphone', 'ايفون', 'آيفون'],
    iphone: ['ايفون', 'آيفون'],
    سامسونج: ['samsung', 'جالاكسي', 'جلاكسي', 'galaxy'],
    samsung: ['سامسونج', 'جالاكسي', 'جلاكسي'],
    سماعات: ['سماعه', 'سماعة', 'ايربودز', 'بلوتوث', 'هيدفون'],
    بطاريات: ['بطاريه', 'بطارية', 'شحن'],
    شاشات: ['شاشه', 'شاشة', 'تاتش'],
    كفرات: ['كفر', 'حافظه', 'حافظة', 'جراب'],
  };

  for (const v of Array.from(variants)) {
    if (synonyms[v]) {
      synonyms[v].forEach((s) => variants.add(normalizeArabic(s)));
    }
  }

  return Array.from(variants).filter((v) => v.length >= 2);
}

function extractSearchKeywords(query: string): string[] {
  const norm = normalizeArabic(query);
  return norm
    .split(' ')
    .filter((w) => w.length >= 2 && !ARABIC_STOP_WORDS.has(w) && !ARABIC_STOP_WORDS.has(w.replace(/^ال/, '')));
}

function scoreMatch(targetText: string, keywords: string[]): number {
  const normTarget = normalizeArabic(targetText);
  if (!normTarget || keywords.length === 0) return 0;

  let score = 0;
  for (const kw of keywords) {
    const variants = getWordVariants(kw);
    let matched = false;
    for (const v of variants) {
      if (normTarget.includes(v)) {
        score += v === kw ? 3 : 2;
        matched = true;
        break;
      }
    }
    if (!matched && kw.length >= 3) {
      // Prefix check on target words
      const targetWords = normTarget.split(' ');
      if (targetWords.some((tw) => tw.startsWith(kw.slice(0, 3)) || kw.startsWith(tw.slice(0, 3)))) {
        score += 1;
      }
    }
  }
  return score;
}

/**
 * 1. تشخيص أعطال الهواتف الذكية (هاردوير وسوفتوير وتفليش مع البحث السحابي في الإنترنت)
 */
export async function diagnosePhoneIssue(symptoms: string, skipCloud = false): Promise<PhoneDiagnosticResult> {
  const data = skipCloud ? null : await postJsonToBackend('/api/ai/diagnose', { symptoms }, 30000);
  if (data && data.success && data.response) {
    const cloudSources: WebSource[] = Array.isArray(data.sources) ? data.sources : [];
    return {
      success: true,
      problem: data.problem || 'تشخيص فني ذكي',
      category: data.category || 'hardware',
      parts_needed: Array.isArray(data.parts_needed) ? data.parts_needed : [],
      tools_recommended: Array.isArray(data.tools_recommended) ? data.tools_recommended : [],
      steps: Array.isArray(data.steps) ? data.steps : [],
      response: data.response,
      source: 'gemini-cloud',
      sources: cloudSources,
    };
  }

  // Smart Model-Aware Offline Fallback Phone Diagnostic Engine
  const lower = normalizeArabic(symptoms);
  const webFallbackLinks = buildRepairWebSearchLinks(symptoms);

  if (lower.includes('شحن') || lower.includes('تسريب') || lower.includes('سحب') || lower.includes('باور') || lower.includes('شورت')) {
    return {
      success: true,
      problem: `عطل دائرة الشحن والباور (${symptoms})`,
      category: 'hardware',
      parts_needed: ['آيسي شحن', 'فلاتة شحن', 'بطارية', 'قاعدة شحن'],
      tools_recommended: ['Power Supply', 'USB Tester', 'Multimeter', 'Hot Air Station'],
      steps: [
        'توصيل الهاتف بالباور سبلاي وقياس السحب قبل وبعد الضغط على زر التشغيل.',
        'فحص جهد VBUS على كونكتر الشحن (5V) ومسار VBAT / VPH_PWR على البوردة.',
        'قياس المكثفات حول آيسي الشحن (PMIC / Charging IC) للتحقق من عدم وجود شورت صريح.',
        'اختبار فلاتة الشحن والبطارية بأخرى موثوقة قبل التسخين على البوردة.'
      ],
      response: `النتيجة الفنية لحالة (${symptoms}): يرجح وجود تسريب تيار أو عطل في آيسي الشحن/مسار VBUS أو مكثف به شورت جزئي.\n\nتعذر الاتصال بالخادم السحابي حالياً، لكن يمكنك فتح الروابط المباشرة بالأسفل للوصول لمخططات ومسارات الشحن لهذا الموديل على الإنترنت.`,
      source: 'local-engine',
      sources: webFallbackLinks,
    };
  }

  if (lower.includes('frp') || lower.includes('حساب') || lower.includes('رمز') || lower.includes('نمط') || lower.includes('تفليش') || lower.includes('معلق') || lower.includes('سوفت') || lower.includes('imei')) {
    const isSamsung = lower.includes('samsung') || lower.includes('سامسونج') || /\bs\d{1,2}\b|\ba\d{2}\b|\bj\d\b|\bnote\b/i.test(symptoms);
    const isXiaomi = lower.includes('xiaomi') || lower.includes('شاومي') || lower.includes('redmi') || lower.includes('poco');
    const isIphone = lower.includes('iphone') || lower.includes('ايفون') || lower.includes('ipad');

    const modelSpecificSteps = isSamsung
      ? [
          'جرّب الدخول إلى شاشة مكالمة الطوارئ وكتابة الكود *#0*# لفتح قائمة الاختبار (Test Mode).',
          'وصّل الهاتف بالكمبيوتر واستخدم أداة SamFW FRP Tool (خيار Remove FRP - Security Feb/Aug) أو UnlockTool لتفعيل ADB.',
          'إن لم يستجب *#0*# في الإصدارات الأحدث، ادخل وضع Download Mode وتأكد من حماية KG/FRP واستخدم Android Utility أو Chimera/Z3X أو طريقة TestPoint / EDL حسب المعالج (Exynos أو Snapdragon).'
        ]
      : isXiaomi
      ? [
          'أدخل الهاتف في وضع Recovery وتحقق من إصدار MIUI/HyperOS في وضع Fastboot أو Assistant.',
          'لتخطي FRP عبر المعالجات المدعومة استخدم وضع Sideload (MIAssistant) أو EDL TestPoint عبر UnlockTool / Hydra.',
          'احرص على أخذ نسخة احتياطية لملفات الشبكة EFS/QCN قبل عمل Reset FRP.'
        ]
      : isIphone
      ? [
          'تحقق من حالة iCloud / FMI عبر الرقم التسلسلي أو IMEI أولاً.',
          'أدخل الجهاز وضع Recovery أو DFU عبر أزرار الصوت والباور وافحصه على 3uTools.',
          'لأخطاء التعليق على التفاحة مرر سوفتوير نظيف مع خيار Retain User Data أولاً إذا كانت البيانات مهمة.'
        ]
      : [
          'تحديد نوع المعالج بدقة (MediaTek / Qualcomm / Exynos / Unisoc).',
          'إدخال الهاتف وضع EDL أو BROM/Preloader أو Download Mode مع تعريفات USB الصحيحة.',
          'أخذ نسخة احتياطية لملفات الشبكة (NVRAM/EFS) ثم تنفيذ تخطي FRP أو التفليش الرسمي.'
        ];

    return {
      success: true,
      problem: `تشخيص برمجي / تخطي حماية (${symptoms})`,
      category: 'software',
      parts_needed: ['كابل بيانات أصلي (Type-C / Micro)'],
      tools_recommended: isSamsung
        ? ['SamFW FRP Tool', 'UnlockTool', 'Chimera Tool', 'Z3X Box', 'Odin']
        : isIphone
        ? ['3uTools', 'iTunes', 'UnlockTool']
        : ['UnlockTool', 'Pandora Box', 'Chimera Tool', 'SP Flash Tool'],
      steps: modelSpecificSteps,
      response: `النتيجة الفنية لطلب (${symptoms}):\n\n${modelSpecificSteps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nتنويه: محرك السحابة غير متصل لحظياً؛ يمكنك استخدام الروابط المباشرة بالأسفل لعرض أحدث الشروحات والملفات لهذا الموديل على الإنترنت.`,
      source: 'local-engine',
      sources: webFallbackLinks,
    };
  }

  if (lower.includes('شاشه') || lower.includes('سوداء') || lower.includes('لمس') || lower.includes('كسر') || lower.includes('اضاءه')) {
    return {
      success: true,
      problem: `عطل الشاشة أو الإضاءة (${symptoms})`,
      category: 'hardware',
      parts_needed: ['شاشة', 'فلاتة شاشة', 'ديود/ملف إضاءة'],
      tools_recommended: ['سخان شاشات (Separator)', 'Multimeter', 'لاصق B7000 / T7000'],
      steps: [
        'فصل البطارية وتجربة شاشة موثوقة للتأكد من سلامة البوردة.',
        'قياس ممانعات خطوط MIPI وخطوط الإضاءة (Anode/Cathode) على كونكتر الشاشة.',
        'تنظيف الكونكتر والتأكد من عدم فقدان أي فلتر أو مقاومة حوله قبل التثبيت.'
      ],
      response: `النتيجة الفنية لحالة (${symptoms}): يرجح تلف الشاشة أو انقطاع في مسار الإضاءة/البيانات. راجع روابط المخططات بالأسفل للبحث عن مسار الشاشة الخاص بالموديل.`,
      source: 'local-engine',
      sources: webFallbackLinks,
    };
  }

  return {
    success: true,
    problem: `فحص وتشخيص: ${symptoms}`,
    category: 'both',
    parts_needed: ['بطارية', 'فلاتة شحن', 'شاشة'],
    tools_recommended: ['Multimeter', 'Power Supply', 'UnlockTool'],
    steps: [
      'قياس السحب الكهربائي على الباور سبلاي وتحديد إن كان العطل هاردوير أم سوفتوير.',
      'فحص البوردة تحت الميكروسكوب للتأكد من عدم وجود أكسدة أو تلف مكونات.',
      'استخدام روابط البحث بالأسفل للوصول إلى مخطط الصيانة أو طريقة البرمجة الخاصة بالموديل.'
    ],
    response: `ملخص الفحص المبدئي لـ (${symptoms}): تعذر الوصول إلى Gemini AI السحابي حالياً، لذلك تم تجهيز خطوات الفحص المبدئية مع روابط البحث المباشر في الإنترنت والمواقع التقنية لهذا الموديل بالأسفل.`,
    source: 'local-engine',
    sources: webFallbackLinks,
  };
}

/**
 * 2. المساعد الصوتي والنصي الذكي الخاص بمركز سند (متصل ببيانات المتجر الحية + بحث جوجل + محرك بحث محلي ذكي)
 */
export async function processVoiceAssistantQueryDetailed(
  query: string,
  storeContext?: StoreAIContext,
  history?: Array<{ sender: 'user' | 'bot'; text: string }>
): Promise<{ response: string; sources: WebSource[] }> {
  // 1) Try Cloud Gemini AI via server proxy (with Google Search grounding + CORS for .exe/.apk)
  const cloudData = await postJsonToBackend('/api/ai/chat', { query, storeContext, history }, 25000);
  if (cloudData?.success && cloudData.response) {
    return {
      response: cloudData.response,
      sources: Array.isArray(cloudData.sources) ? cloudData.sources : [],
    };
  }

  const localText = await processVoiceAssistantLocalFallback(query, storeContext);
  const isTech = /(frp|تخطي|تفليش|فلاش|روم|سوفت|صيانة|عطل|مشكلة|لا يشحن|لا يعمل|شاشة|بطارية|واي فاي|شبكة|ايفون|سامسونج|شاومي|ريدمي|هواوي|انفينكس|تكنو|اونور|samsung|iphone|xiaomi|edl|brom|dfu|imei|بوكس|شورت|تسريب|باور)/i.test(
    query
  );
  return {
    response: localText,
    sources: isTech ? buildRepairWebSearchLinks(query) : [],
  };
}

export async function processVoiceAssistantQuery(
  query: string,
  storeContext?: StoreAIContext,
  history?: Array<{ sender: 'user' | 'bot'; text: string }>
): Promise<string> {
  const detailed = await processVoiceAssistantQueryDetailed(query, storeContext, history);
  return detailed.response;
}

async function processVoiceAssistantLocalFallback(
  query: string,
  storeContext?: StoreAIContext
): Promise<string> {
  const qNorm = normalizeArabic(query);
  const curr = storeContext?.currency || 'ر.ي';
  const products = storeContext?.products || [];
  const customers = storeContext?.customers || [];
  const suppliers = storeContext?.suppliers || [];
  const recentInvoices = storeContext?.recentInvoices || [];
  const activeOrders = storeContext?.activeMaintenanceOrders || [];
  const keywords = extractSearchKeywords(query);

  // A) Specific product / inventory search if keywords exist and match products
  if (keywords.length > 0 && products.length > 0) {
    const scoredProducts = products
      .map((p) => ({
        product: p,
        score: scoreMatch(`${p.name} ${p.category || ''} ${p.barcode || ''}`, keywords),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    if (scoredProducts.length > 0) {
      const topMatches = scoredProducts.slice(0, 8);
      const totalStockMatched = topMatches.reduce((sum, m) => sum + (m.product.stock || 0), 0);
      const lines = topMatches.map(
        ({ product: p }) =>
          `• ${p.name} (${p.category || 'عام'}): المتوفر ${p.stock} | سعر البيع: ${p.sellingPrice.toLocaleString()} ${curr} | التكلفة: ${p.costPrice.toLocaleString()} ${curr}`
      );
      return `نتائج البحث في المخزن (${topMatches.length} ${topMatches.length === 1 ? 'صنف مطابق' : 'أصناف مطابقة'} • إجمالي الكمية: ${totalStockMatched}):\n${lines.join('\n')}`;
    }
  }

  // B) Specific customer / supplier lookup if keywords match a person/store name
  if (keywords.length > 0 && (customers.length > 0 || suppliers.length > 0)) {
    const matchedCustomers = customers
      .map((c) => ({ c, score: scoreMatch(`${c.name} ${c.phone || ''}`, keywords) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    if (matchedCustomers.length > 0) {
      const lines = matchedCustomers.map(
        ({ c }) => `• ${c.name}${c.phone ? ` (${c.phone})` : ''}: المديونية ${c.totalDebt.toLocaleString()} ${curr}`
      );
      return `بيانات العملاء المطابقة لبحثك:\n${lines.join('\n')}`;
    }

    const matchedSuppliers = suppliers
      .map((s) => ({ s, score: scoreMatch(s.name, keywords) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    if (matchedSuppliers.length > 0) {
      const lines = matchedSuppliers.map(
        ({ s }) => `• المورد ${s.name}: إجمالي المشتريات ${s.totalPurchases.toLocaleString()} ${curr} (${s.invoicesCount} فاتورة)`
      );
      return `بيانات الموردين المطابقة:\n${lines.join('\n')}`;
    }
  }

  // C) Specific maintenance order lookup
  if (keywords.length > 0 && activeOrders.length > 0) {
    const matchedOrders = activeOrders
      .map((o) => ({
        o,
        score: scoreMatch(`${o.orderNumber} ${o.deviceName} ${o.customerName} ${o.issueDescription || ''}`, keywords),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    if (matchedOrders.length > 0) {
      const lines = matchedOrders.map(
        ({ o }) =>
          `• كرت #${o.orderNumber}: ${o.deviceName} - العميل: ${o.customerName} (${o.status === 'repairing' ? 'قيد الإصلاح' : 'مستلم'})`
      );
      return `كروت الصيانة المطابقة:\n${lines.join('\n')}`;
    }
  }

  // D) Financials, Cashbox, Sales, Expenses, Profit & Invoices
  if (
    qNorm.includes('صندوق') ||
    qNorm.includes('رصيد') ||
    qNorm.includes('كاش') ||
    qNorm.includes('مبيعات') ||
    qNorm.includes('مصروف') ||
    qNorm.includes('مصاريف') ||
    qNorm.includes('ربح') ||
    qNorm.includes('ارباح') ||
    qNorm.includes('فاتور') ||
    qNorm.includes('فواتير')
  ) {
    const cash = (storeContext?.cashboxBalance ?? 0).toLocaleString();
    const sales = (storeContext?.totalSales ?? 0).toLocaleString();
    const today = (storeContext?.todaySales ?? 0).toLocaleString();
    const expenses = (storeContext?.todayExpenses ?? 0).toLocaleString();
    const invCost = (storeContext?.totalInventoryCostValue ?? 0).toLocaleString();
    const invSale = (storeContext?.totalInventorySaleValue ?? 0).toLocaleString();

    let reply =
      `ملخص الموقف المالي المباشر لـ ${storeContext?.storeName || 'المتجر'}:\n` +
      `• الرصيد المتوفر في الصندوق: ${cash} ${curr}\n` +
      `• مبيعات اليوم: ${today} ${curr}\n` +
      `• مصروفات اليوم: ${expenses} ${curr}\n` +
      `• إجمالي المبيعات المعتمدة: ${sales} ${curr}\n` +
      `• قيمة المخزون (تكلفة / بيع): ${invCost} / ${invSale} ${curr}`;

    if ((qNorm.includes('فاتور') || qNorm.includes('فواتير')) && recentInvoices.length > 0) {
      reply +=
        '\n\nآخر الفواتير المسجلة:\n' +
        recentInvoices
          .slice(0, 5)
          .map(
            (inv) =>
              `• فاتورة #${inv.invoiceNumber} (${inv.customerName || 'عميل نقدي'}): ${inv.finalAmount.toLocaleString()} ${curr} [${inv.type === 'debt' ? 'آجل' : 'نقدي'}]`
          )
          .join('\n');
    }
    return reply;
  }

  // E) Debts & Customers summary
  if (qNorm.includes('دين') || qNorm.includes('ديون') || qNorm.includes('مديونيه') || qNorm.includes('عملاء') || qNorm.includes('عميل')) {
    const debts = (storeContext?.totalDebts ?? 0).toLocaleString();
    const top = storeContext?.topDebtors?.slice(0, 5) || [];
    const topText =
      top.length > 0
        ? '\nأبرز العملاء مديونية:\n' +
          top.map((d, i) => `${i + 1}. ${d.name}: ${d.totalDebt.toLocaleString()} ${curr}${d.phone ? ` (${d.phone})` : ''}`).join('\n')
        : '\nلا توجد ديون مسجلة على العملاء حالياً.';
    return `إجمالي ديون العملاء المتبقية (${storeContext?.customersCount ?? customers.length} عميل): ${debts} ${curr}.${topText}`;
  }

  // F) Suppliers summary
  if (qNorm.includes('مورد') || qNorm.includes('موردين') || qNorm.includes('مشتريات')) {
    if (suppliers.length === 0) {
      return 'لا توجد فواتير مشتريات أو موردين مسجلين حالياً.';
    }
    return (
      `ملخص الموردين المسجلين (${suppliers.length}):\n` +
      suppliers
        .slice(0, 6)
        .map((s) => `• ${s.name}: إجمالي ${s.totalPurchases.toLocaleString()} ${curr} (${s.invoicesCount} فاتورة)`)
        .join('\n')
    );
  }

  // G) Low Stock / Inventory overview
  if (qNorm.includes('ناقص') || qNorm.includes('نقص') || qNorm.includes('نواقص')) {
    const low = storeContext?.lowStockProducts || [];
    if (low.length === 0) {
      return `المخزون بحالة ممتازة! إجمالي الأصناف المسجلة (${storeContext?.productsCount ?? products.length}) ولا توجد نواقص حرجة حالياً.`;
    }
    return (
      `توجد (${low.length}) أصناف وصلت للحد الأدنى في المخزن:\n` +
      low.slice(0, 8).map((p) => `• ${p.name} (المتوفر: ${p.stock} / الحد الأدنى: ${p.minStock})`).join('\n')
    );
  }

  if (qNorm.includes('مخزون') || qNorm.includes('جرد') || qNorm.includes('اصناف') || qNorm.includes('منتجات') || qNorm.includes('بضاعه')) {
    const totalUnits = products.reduce((s, p) => s + (p.stock || 0), 0);
    const invCost = (storeContext?.totalInventoryCostValue ?? 0).toLocaleString();
    const invSale = (storeContext?.totalInventorySaleValue ?? 0).toLocaleString();
    const sample = products
      .slice(0, 8)
      .map((p) => `• ${p.name}: ${p.stock} قطعة (${p.sellingPrice.toLocaleString()} ${curr})`)
      .join('\n');
    return (
      `ملخص جرد المخزن (${products.length} صنف • ${totalUnits} قطعة إجمالاً):\n` +
      `• إجمالي رأس مال البضاعة: ${invCost} ${curr} (قيمة البيع: ${invSale} ${curr})\n` +
      (sample ? `\nعينة من الأصناف المتوفرة:\n${sample}` : '')
    );
  }

  // H) Maintenance workshop list
  if (qNorm.includes('صيانه') || qNorm.includes('اجهزه') || qNorm.includes('ورشه') || qNorm.includes('كروت')) {
    if (activeOrders.length === 0) {
      return 'لا توجد أجهزة قيد الانتظار أو الصيانة في الورشة حالياً.';
    }
    return (
      `الأجهزة قيد العمل في الورشة (${activeOrders.length}):\n` +
      activeOrders
        .slice(0, 8)
        .map((o) => `• كرت #${o.orderNumber}: ${o.deviceName} (${o.customerName}) - ${o.issueDescription || o.status}`)
        .join('\n')
    );
  }

  // I) Technical Phone Diagnostics keywords
  if (
    qNorm.includes('تفليش') ||
    qNorm.includes('frp') ||
    qNorm.includes('بوكس') ||
    qNorm.includes('شورت') ||
    qNorm.includes('تسريب') ||
    qNorm.includes('عطل') ||
    qNorm.includes('مشكله') ||
    qNorm.includes('لا يشحن') ||
    qNorm.includes('شاشه سوداء') ||
    qNorm.includes('باور') ||
    qNorm.includes('سوفت')
  ) {
    const diag = await diagnosePhoneIssue(query);
    return diag.response;
  }

  // J) Honest contextual answer when searching for something not found in store data
  if (keywords.length > 0 && products.length > 0) {
    const sampleNames = products.slice(0, 5).map((p) => p.name).join('، ');
    return (
      `بحثت في قاعدة بيانات المحل عن «${keywords.join(' ')}» ولم أجد صنفاً أو عميلاً أو كرت صيانة مطابقاً حالياً.\n\n` +
      `• إجمالي الأصناف بالمخزن: ${products.length} صنف (مثل: ${sampleNames}).\n` +
      `• يمكنك سؤالي باسم أي صنف أو عميل، أو عن رصيد الصندوق، المبيعات، الديون، أو تشخيص أعطال الهواتف.`
    );
  }

  return (
    `أهلاً بك في ${storeContext?.storeName || 'نظام سند'}! يمكنك سؤالي مباشرة عن:\n` +
    `• أي صنف بالاسم لمعرفة كميته وسعره (مثال: كم سعر شاحن تايب سي؟)\n` +
    `• الموقف المالي، رصيد الصندوق، مبيعات ومصروفات اليوم\n` +
    `• حساب أي عميل أو قائمة الديون والنواقص وكروت الصيانة\n` +
    `• تشخيص أعطال الهواتف وبرامج السوفتوير.`
  );
}

/**
 * 3. قراءة فاتورة المشتريات بالذكاء الاصطناعي من صورة أو ملف PDF (OCR & Table Extractor)
 */
export async function parseInvoiceImageWithGemini(
  base64Data: string,
  mimeType: string = 'image/jpeg',
  existingCategories: string[] = ['أجهزة', 'إكسسوارات', 'قطع صيانة', 'برمجيات', 'أخرى']
): Promise<ParsedInvoiceResult> {
  const isPdf = mimeType === 'application/pdf' || base64Data.startsWith('data:application/pdf');
  const cleanBase64 = base64Data.replace(/^data:.*?;base64,/, '').replace(/\s/g, '');

  const parsed = await postJsonToBackend(
    '/api/ai/parse-invoice',
    {
      base64Data: cleanBase64,
      mimeType: isPdf ? 'application/pdf' : mimeType || 'image/jpeg',
      existingCategories,
    },
    isPdf ? 75000 : 45000
  );

  if (parsed && parsed.success) {
    const items: ParsedInvoiceItem[] = (parsed.items || [])
      .map((item: any) => {
        const cost = Number(item.costPrice) || 0;
        const qty = Number(item.quantity) || 1;
        const sell = Number(item.sellingPrice) || Math.round(cost * 1.3);
        return {
          name: String(item.name || '').trim(),
          quantity: qty,
          costPrice: cost,
          sellingPrice: sell,
          category: item.category || existingCategories[0] || 'إكسسوارات',
          barcode: item.barcode ? String(item.barcode).trim() : '',
          total: Number(item.total) || cost * qty,
        };
      })
      .filter((it: ParsedInvoiceItem) => it.name.length > 0);

    if (items.length > 0) {
      return {
        success: true,
        supplierName: parsed.supplierName || '',
        invoiceNumber: parsed.invoiceNumber || '',
        invoiceDate: parsed.invoiceDate || new Date().toISOString().split('T')[0],
        totalAmount:
          Number(parsed.totalAmount) ||
          items.reduce((sum, it) => sum + it.costPrice * it.quantity, 0),
        items,
        notes: parsed.notes || (isPdf ? 'تم استخراج الأصناف من ملف PDF بنجاح.' : 'تم استخراج الأصناف من الصورة بنجاح.'),
        confidence: 'high',
      };
    }
  }

  return {
    success: false,
    supplierName: '',
    invoiceNumber: `INV-${Math.floor(10000 + Math.random() * 90000)}`,
    invoiceDate: new Date().toISOString().split('T')[0],
    totalAmount: 0,
    items: [
      {
        name: '',
        quantity: 1,
        costPrice: 0,
        sellingPrice: 0,
        category: existingCategories[0] || 'إكسسوارات',
        barcode: Math.floor(100000000000 + Math.random() * 900000000000).toString(),
        total: 0,
      },
    ],
    notes: isPdf
      ? 'تعذر استخراج الأصناف من ملف PDF حالياً أو أن الملف غير واضح/فارغ. يمكنك المحاولة بملف آخر أو تعبئة الصف يدوياً.'
      : 'تعذر قراءة الصورة سحابياً أو لا يوجد اتصال؛ تم تجهيز صف فارغ لتعبئة أصناف الفاتورة يدوياً بسهولة.',
    confidence: 'simulated',
  };
}

/**
 * 4. تحليل أوامر الكاشير الصوتية الذكية عبر Gemini
 */
export async function parseVoicePOSWithGemini(
  transcript: string,
  products: Array<{ id: string; name: string }>,
  customers: Array<{ id: string; name: string }>
): Promise<{
  addItems?: Array<{ productId: string; quantity: number }>;
  customerId?: string;
  discount?: number;
  paymentType?: 'cash' | 'debt' | '';
  completeSale?: boolean;
  clearCart?: boolean;
} | null> {
  const data = await postJsonToBackend('/api/ai/voice-pos', { transcript, products, customers });
  return data?.success ? data.command : null;
}
