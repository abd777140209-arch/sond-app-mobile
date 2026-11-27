/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import { Capacitor } from '@capacitor/core';
import { saveAndShareFile } from '../utils/fileExport';
import { showToast } from '../utils/toast';

export interface PDFItem {
  description: string;
  quantity?: string | number;
  unitPrice?: string | number;
  amount: string;
}

export interface PDFColumn {
  key: string;
  label: string;
  align?: 'right' | 'center' | 'left';
  width?: string;
  type?: 'text' | 'image' | 'badge' | 'currency';
}

export interface PDFSummaryBox {
  label: string;
  value: string | number;
  color?: string;
  bg?: string;
}

export type PDFThemeStyle = 'royal' | 'clean' | 'slate';

export interface PDFData {
  title: string;
  storeName?: string;
  invoiceNumber?: string;
  customerName: string;
  phone?: string;
  date: string;
  paymentMethod?: string;
  totalAmount: string;
  subtotal?: string;
  discount?: string;
  tax?: string;
  notes?: string;
  items?: PDFItem[];
  orientation?: 'p' | 'l'; // portrait ('p') or landscape ('l')
  theme?: PDFThemeStyle;
  fontScale?: number; // معامل تكبير وتصغير الخط (0.8 إلى 1.4، الافتراضي 1)
  customColumns?: PDFColumn[];
  customRows?: Record<string, string | number>[];
  summaryBoxes?: PDFSummaryBox[];
  footerNote?: string;
}

/**
 * دالة مساعدة لضمان توافق واسترجاع النصوص بالترتيب الطبيعي.
 */
export function reshapeArabic(text: string | number | undefined | null): string {
  if (text === null || text === undefined) return '';
  return String(text).trim();
}

let isPdfGenerating = false;

/**
 * إزالة الإيموجي الزائدة داخل خلايا الـ PDF لضمان وضوح النص والشارات المتجهة
 */
function stripEmojisForPrint(text: string): string {
  return text
    .replace(/[✅⚠️❌📦💎✨📊📄🔍]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * دالة ذكية لاقتصاص النص في حال تجاوز عرض الخلية وإضافة (...)
 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return '';
  const str = String(text);
  if (maxWidth <= 12) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  let low = 0;
  let high = str.length;
  let fit = '';
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const sub = str.slice(0, mid) + '…';
    if (ctx.measureText(sub).width <= maxWidth) {
      fit = sub;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return fit || str.slice(0, 2) + '…';
}

/**
 * رسم مستطيل بزوايا دائرية على الكانفاس
 */
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fillColor?: string | CanvasGradient,
  strokeColor?: string | CanvasGradient,
  lineWidth: number = 1
) {
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }
  ctx.closePath();

  if (fillColor) {
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * تحميل صور الأصناف مسبقاً بأمان لكانفاس الرسم
 */
async function preloadImages(urls: string[]): Promise<Map<string, HTMLImageElement>> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const map = new Map<string, HTMLImageElement>();
  if (uniqueUrls.length === 0) return map;

  await Promise.all(
    uniqueUrls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          let settled = false;
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          }, 2500);
          if (!url.startsWith('data:')) {
            img.crossOrigin = 'anonymous';
          }
          img.onload = () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              map.set(url, img);
              resolve();
            }
          };
          img.onerror = () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve();
            }
          };
          img.src = url;
        })
    )
  );
  return map;
}

function getThemePalette(theme: PDFThemeStyle = 'royal') {
  if (theme === 'clean') {
    return {
      bannerBgStart: '#ffffff',
      bannerBgEnd: '#f8fafc',
      bannerBorder: '#cbd5e1',
      bannerAccentBar: '#1d4ed8',
      bannerTitleColor: '#0f172a',
      bannerSubtitleColor: '#475569',
      bannerDocTitleColor: '#1d4ed8',
      bannerRefColor: '#334155',
      subHeaderBg: '#f8fafc',
      subHeaderBorder: '#cbd5e1',
      subHeaderTitle: '#0f172a',
      subHeaderPageColor: '#1d4ed8',
      tableHeaderBg: '#f1f5f9',
      tableHeaderBorder: '#94a3b8',
      tableHeaderText: '#0f172a',
      tableHeaderDivider: '#cbd5e1',
      rowAltBg: '#f8fafc',
      totalRowBg: '#eff6ff',
      totalRowText: '#1e3a8a',
      totalRowBorder: '#93c5fd',
      accentSolid: '#1d4ed8',
      isLightHeader: true,
    };
  }
  if (theme === 'slate') {
    return {
      bannerBgStart: '#0f172a',
      bannerBgEnd: '#1e293b',
      bannerBorder: undefined,
      bannerAccentBar: '#10b981',
      bannerTitleColor: '#ffffff',
      bannerSubtitleColor: '#94a3b8',
      bannerDocTitleColor: '#34d399',
      bannerRefColor: '#e2e8f0',
      subHeaderBg: '#f1f5f9',
      subHeaderBorder: '#cbd5e1',
      subHeaderTitle: '#0f172a',
      subHeaderPageColor: '#059669',
      tableHeaderBg: '#0f172a',
      tableHeaderBorder: undefined,
      tableHeaderText: '#ffffff',
      tableHeaderDivider: '#334155',
      rowAltBg: '#f8fafc',
      totalRowBg: '#ecfdf5',
      totalRowText: '#065f46',
      totalRowBorder: '#6ee7b7',
      accentSolid: '#059669',
      isLightHeader: false,
    };
  }
  // Default: 'royal' (Royal Navy & Azure Executive)
  return {
    bannerBgStart: '#0f172a',
    bannerBgEnd: '#1e3a8a',
    bannerBorder: undefined,
    bannerAccentBar: '#38bdf8',
    bannerTitleColor: '#ffffff',
    bannerSubtitleColor: '#bfdbfe',
    bannerDocTitleColor: '#7dd3fc',
    bannerRefColor: '#e0f2fe',
    subHeaderBg: '#eff6ff',
    subHeaderBorder: '#bfdbfe',
    subHeaderTitle: '#1e3a8a',
    subHeaderPageColor: '#1d4ed8',
    tableHeaderBg: '#1e3a8a',
    tableHeaderBorder: undefined,
    tableHeaderText: '#ffffff',
    tableHeaderDivider: '#3b82f6',
    rowAltBg: '#f8fafc',
    totalRowBg: '#eff6ff',
    totalRowText: '#1e3a8a',
    totalRowBorder: '#93c5fd',
    accentSolid: '#1d4ed8',
    isLightHeader: false,
  };
}

/**
 * إنتاج وتصدير ملفات PDF وكشوفات محاسبية فائقة السرعة والدقة عبر محرك Direct Canvas 2D Vector.
 * يضمن توليد مئات الصفوف في أجزاء من الثانية مع وضوح طباعة عالٍ وتعبئة متوازنة للصفحات.
 */
export const generateAndSharePDF = async (data: PDFData) => {
  if (isPdfGenerating) {
    console.log('[generateAndSharePDF] PDF generation in progress, skipping duplicate call.');
    return;
  }
  isPdfGenerating = true;

  const isLandscape = data.orientation === 'l';
  const storeTitle = data.storeName || 'سند المحاسبي';
  const docTitle = data.title || 'كشف محاسبي معتمد';
  const hasCustomTable = Boolean(data.customColumns && data.customColumns.length > 0 && data.customRows);
  const palette = getThemePalette(data.theme || 'royal');

  try {
    const doc = new jsPDF({
      orientation: isLandscape ? 'l' : 'p',
      unit: 'mm',
      format: 'a4'
    });

    const pdfPageWidthMm = isLandscape ? 297 : 210;
    const pdfPageHeightMm = isLandscape ? 210 : 297;

    // أبعاد كانفاس عالية الوضوح (A4 @ ~150 DPI)
    const canvasWidth = isLandscape ? 1754 : 1240;
    const canvasHeight = isLandscape ? 1240 : 1754;

    // فصل صف الإجمالي عن صفوف البيانات
    let allDataRows: Record<string, string | number>[] = [];
    let totalRow: Record<string, string | number> | null = null;

    if (hasCustomTable && data.customRows) {
      allDataRows = [...data.customRows];
      if (allDataRows.length > 0) {
        const lastRow = allDataRows[allDataRows.length - 1];
        const isTotal =
          Boolean((lastRow as Record<string, unknown>).__isTotal) ||
          String(lastRow.index || '').includes('الإجمالي') ||
          String(lastRow.index || '').includes('إجمالي') ||
          String(lastRow.name || '').includes('الإجمالي الكلي') ||
          String(lastRow.name || '').startsWith('إجمالي الأصناف');
        if (isTotal) {
          totalRow = lastRow;
          allDataRows.pop();
        }
      }
    }

    const items = data.items || [];
    const hasSummaryBoxes = Boolean(data.summaryBoxes && data.summaryBoxes.length > 0);
    const hasImageColumn = Boolean(
      data.customColumns?.some((c) => c.type === 'image' || c.key === 'image')
    );

    // تحميل الصور مسبقاً إن وجد عمود صور
    let loadedImages = new Map<string, HTMLImageElement>();
    if (hasImageColumn && allDataRows.length > 0) {
      const imageCols = (data.customColumns || []).filter((c) => c.type === 'image' || c.key === 'image');
      const urls: string[] = [];
      allDataRows.forEach((row) => {
        imageCols.forEach((col) => {
          const val = row[col.key];
          if (typeof val === 'string' && val.trim()) {
            urls.push(val.trim());
          }
        });
      });
      loadedImages = await preloadImages(urls);
    }

    // حساب دقيق لارتفاعات الترويسة والصفوف لملء الصفحة بالكامل دون فراغ أبيض كبير في الأسفل
    const fontScale = Math.min(1.5, Math.max(0.75, data.fontScale ?? 1));
    const marginX = 44;
    const topY = 30;
    const headerHeight = 84;
    const infoCardHeight = 46;
    const summaryBoxH = 62;
    const compactSubHeaderH = 50;
    const tableHeaderH = Math.round(44 * Math.max(0.92, fontScale));
    const baseRowH = hasImageColumn ? 56 : isLandscape ? 42 : 44;
    const rowH = hasImageColumn
      ? Math.max(54, Math.round(baseRowH * Math.max(0.92, fontScale)))
      : Math.round(baseRowH * Math.max(0.86, fontScale));
    const footerAreaH = 52;
    const lastPageNotesReserve = (data.notes || (data.totalAmount && !hasSummaryBoxes)) ? 68 : 12;

    const firstPageTableTopY =
      topY + headerHeight + 12 + infoCardHeight + 12 + (hasSummaryBoxes ? summaryBoxH + 14 : 0);
    const subPageTableTopY = topY + compactSubHeaderH + 12;

    const maxTableBottomNonLast = canvasHeight - footerAreaH - 12;
    const maxTableBottomLast = canvasHeight - footerAreaH - lastPageNotesReserve;

    const firstPageMaxRows = Math.max(
      1,
      Math.floor((maxTableBottomNonLast - firstPageTableTopY - tableHeaderH) / rowH)
    );
    const firstPageSingleMaxRows = Math.max(
      1,
      Math.floor((maxTableBottomLast - firstPageTableTopY - tableHeaderH - (totalRow ? rowH : 0)) / rowH)
    );
    const subPageMaxRows = Math.max(
      1,
      Math.floor((maxTableBottomNonLast - subPageTableTopY - tableHeaderH) / rowH)
    );
    const subPageLastExtraRows = Math.max(
      1,
      Math.floor((maxTableBottomLast - subPageTableTopY - tableHeaderH - (totalRow ? rowH : 0)) / rowH)
    );

    interface PagePlan {
      pageNumber: number;
      totalPages: number;
      isFirstPage: boolean;
      isLastPage: boolean;
      customRowsSlice?: Record<string, string | number>[];
      itemsSlice?: PDFItem[];
      includeTotalRow: boolean;
    }

    const pagesPlan: PagePlan[] = [];

    if (hasCustomTable) {
      if (allDataRows.length <= firstPageSingleMaxRows) {
        pagesPlan.push({
          pageNumber: 1,
          totalPages: 1,
          isFirstPage: true,
          isLastPage: true,
          customRowsSlice: allDataRows,
          includeTotalRow: Boolean(totalRow)
        });
      } else {
        let cursor = 0;
        // الصفحة الأولى
        const firstCount = Math.min(allDataRows.length, firstPageMaxRows);
        pagesPlan.push({
          pageNumber: 1,
          totalPages: 1,
          isFirstPage: true,
          isLastPage: false,
          customRowsSlice: allDataRows.slice(0, firstCount),
          includeTotalRow: false
        });
        cursor = firstCount;

        while (cursor < allDataRows.length) {
          const remaining = allDataRows.length - cursor;
          if (remaining <= subPageLastExtraRows) {
            pagesPlan.push({
              pageNumber: pagesPlan.length + 1,
              totalPages: 1,
              isFirstPage: false,
              isLastPage: true,
              customRowsSlice: allDataRows.slice(cursor),
              includeTotalRow: Boolean(totalRow)
            });
            cursor = allDataRows.length;
          } else {
            const take = Math.min(remaining, subPageMaxRows);
            pagesPlan.push({
              pageNumber: pagesPlan.length + 1,
              totalPages: 1,
              isFirstPage: false,
              isLastPage: false,
              customRowsSlice: allDataRows.slice(cursor, cursor + take),
              includeTotalRow: false
            });
            cursor += take;
          }
        }

        // في حال نفدت الصفوف بالضبط في الصفحة السابقة ولم يبق إلا صف الإجمالي والملاحظات
        if (!pagesPlan[pagesPlan.length - 1].isLastPage) {
          pagesPlan.push({
            pageNumber: pagesPlan.length + 1,
            totalPages: 1,
            isFirstPage: false,
            isLastPage: true,
            customRowsSlice: [],
            includeTotalRow: Boolean(totalRow)
          });
        }
      }
    } else {
      if (items.length <= firstPageSingleMaxRows) {
        pagesPlan.push({
          pageNumber: 1,
          totalPages: 1,
          isFirstPage: true,
          isLastPage: true,
          itemsSlice: items,
          includeTotalRow: false
        });
      } else {
        let cursor = 0;
        const firstCount = Math.min(items.length, firstPageMaxRows);
        pagesPlan.push({
          pageNumber: 1,
          totalPages: 1,
          isFirstPage: true,
          isLastPage: false,
          itemsSlice: items.slice(0, firstCount),
          includeTotalRow: false
        });
        cursor = firstCount;

        while (cursor < items.length) {
          const remaining = items.length - cursor;
          if (remaining <= subPageLastExtraRows) {
            pagesPlan.push({
              pageNumber: pagesPlan.length + 1,
              totalPages: 1,
              isFirstPage: false,
              isLastPage: true,
              itemsSlice: items.slice(cursor),
              includeTotalRow: false
            });
            cursor = items.length;
          } else {
            const take = Math.min(remaining, subPageMaxRows);
            pagesPlan.push({
              pageNumber: pagesPlan.length + 1,
              totalPages: 1,
              isFirstPage: false,
              isLastPage: false,
              itemsSlice: items.slice(cursor, cursor + take),
              includeTotalRow: false
            });
            cursor += take;
          }
        }
      }
    }

    const totalPagesCount = pagesPlan.length;
    pagesPlan.forEach((p, idx) => {
      p.pageNumber = idx + 1;
      p.totalPages = totalPagesCount;
    });

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d', { alpha: false });

    if (!ctx) {
      throw new Error('Canvas 2D context not supported');
    }

    // حساب عروض الأعمدة النسبية بدقة
    let colWidths: number[] = [];
    if (hasCustomTable && data.customColumns) {
      const availableTableWidth = canvasWidth - marginX * 2;
      const rawWeights = data.customColumns.map((c) => {
        if (c.width) {
          const num = parseFloat(c.width);
          if (!isNaN(num)) return num;
        }
        if (c.key === 'index') return 46;
        if (c.type === 'image' || c.key === 'image') return 64;
        if (c.key === 'name') return 255;
        if (c.key === 'barcode') return 120;
        if (c.key === 'category') return 105;
        if (c.key === 'stock') return 72;
        if (c.key.includes('total') || c.key.includes('Amount')) return 120;
        if (c.key.includes('Price') || c.key.includes('profit')) return 105;
        if (c.key === 'status') return 92;
        return 95;
      });

      const totalWeight = rawWeights.reduce((a, b) => a + b, 0);
      colWidths = rawWeights.map((w) => (w / totalWeight) * availableTableWidth);
    }

    // رندرة الصفحات المخططة
    for (let pageIdx = 0; pageIdx < pagesPlan.length; pageIdx++) {
      const pageInfo = pagesPlan[pageIdx];

      if (pageIdx > 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        doc.addPage();
      }

      // 1. خلفية ناصعة
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      let currentY = topY;

      // 2. رسم الترويسة العلوية
      if (pageInfo.isFirstPage) {
        const bannerW = canvasWidth - marginX * 2;
        const bannerGradient = ctx.createLinearGradient(marginX, currentY, canvasWidth - marginX, currentY + headerHeight);
        bannerGradient.addColorStop(0, palette.bannerBgStart);
        bannerGradient.addColorStop(1, palette.bannerBgEnd);

        drawRoundedRect(
          ctx,
          marginX,
          currentY,
          bannerW,
          headerHeight,
          12,
          bannerGradient,
          palette.bannerBorder,
          palette.bannerBorder ? 1.5 : 0
        );

        // شريط لمسة جمالية سفلي داخل الترويسة
        ctx.fillStyle = palette.bannerAccentBar;
        ctx.fillRect(marginX + 18, currentY + headerHeight - 4, bannerW - 36, 4);

        // اسم المتجر (يمين)
        ctx.fillStyle = palette.bannerTitleColor;
        ctx.font = 'bold 26px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(storeTitle, canvasWidth - marginX - 24, currentY + 37);

        ctx.fillStyle = palette.bannerSubtitleColor;
        ctx.font = '600 14.5px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText('نظام سند المحاسبي وإدارة المخزون والأعمال', canvasWidth - marginX - 24, currentY + 64);

        // عنوان الكشف (يسار)
        ctx.fillStyle = palette.bannerDocTitleColor;
        ctx.font = 'bold 23px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(docTitle, marginX + 24, currentY + 37);

        if (data.invoiceNumber) {
          ctx.fillStyle = palette.bannerRefColor;
          ctx.font = '600 14.5px "Cairo", monospace, sans-serif';
          ctx.fillText(`رقم المرجع: #${data.invoiceNumber}`, marginX + 24, currentY + 64);
        }

        currentY += headerHeight + 12;

        // بطاقة المعلومات العامة
        drawRoundedRect(ctx, marginX, currentY, bannerW, infoCardHeight, 9, '#f8fafc', '#cbd5e1', 1.2);
        const infoY = currentY + 28;
        const sectionWidth = bannerW / 4;

        // فواصل عمودية خفيفة بين الأقسام الأربعة
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        for (let s = 1; s < 4; s++) {
          const divX = canvasWidth - marginX - sectionWidth * s;
          ctx.beginPath();
          ctx.moveTo(divX, currentY + 10);
          ctx.lineTo(divX, currentY + infoCardHeight - 10);
          ctx.stroke();
        }

        // 1. الجهة
        ctx.textAlign = 'right';
        ctx.font = '600 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('الجهة:', canvasWidth - marginX - 16, infoY);
        const lblW1 = ctx.measureText('الجهة: ').width;
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 14.5px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText(fitText(ctx, data.customerName, sectionWidth - lblW1 - 24), canvasWidth - marginX - 16 - lblW1, infoY);

        // 2. التاريخ
        ctx.font = '600 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('التاريخ:', canvasWidth - marginX - sectionWidth - 14, infoY);
        const lblW2 = ctx.measureText('التاريخ: ').width;
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText(fitText(ctx, data.date, sectionWidth - lblW2 - 22), canvasWidth - marginX - sectionWidth - 14 - lblW2, infoY);

        // 3. البيان
        ctx.font = '600 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('البيان:', canvasWidth - marginX - sectionWidth * 2 - 14, infoY);
        const lblW3 = ctx.measureText('البيان: ').width;
        ctx.fillStyle = '#0f172a';
        ctx.font = '600 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText(fitText(ctx, data.paymentMethod || 'كشف رسمي معتمد', sectionWidth - lblW3 - 22), canvasWidth - marginX - sectionWidth * 2 - 14 - lblW3, infoY);

        // 4. الهاتف / الحالة
        ctx.fillStyle = '#64748b';
        ctx.fillText(data.phone ? 'الهاتف:' : 'الاعتماد:', canvasWidth - marginX - sectionWidth * 3 - 14, infoY);
        const lblW4 = ctx.measureText(data.phone ? 'الهاتف: ' : 'الاعتماد: ').width;
        ctx.fillStyle = '#059669';
        ctx.font = 'bold 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText(fitText(ctx, data.phone || 'مستند معتمد', sectionWidth - lblW4 - 22), canvasWidth - marginX - sectionWidth * 3 - 14 - lblW4, infoY);

        currentY += infoCardHeight + 12;

        // بطاقات الإحصائيات التلخيصية
        if (hasSummaryBoxes && data.summaryBoxes) {
          const boxes = data.summaryBoxes;
          const boxCount = Math.min(boxes.length, 6);
          const gap = 10;
          const boxW = (bannerW - gap * (boxCount - 1)) / boxCount;

          boxes.slice(0, boxCount).forEach((b, bIdx) => {
            const bx = canvasWidth - marginX - (bIdx + 1) * boxW - bIdx * gap;
            drawRoundedRect(ctx, bx, currentY, boxW, summaryBoxH, 9, b.bg || '#ffffff', '#cbd5e1', 1.2);

            // شريط علوي رفيع بلون البطاقة (بدلاً من التكدس الثقيل)
            ctx.fillStyle = b.color || palette.accentSolid;
            ctx.fillRect(bx + 10, currentY, boxW - 20, 3.5);

            ctx.fillStyle = '#475569';
            ctx.font = 'bold 13px "Cairo", "Segoe UI", Tahoma, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(fitText(ctx, b.label, boxW - 14), bx + boxW / 2, currentY + 24);

            ctx.fillStyle = b.color || '#0f172a';
            ctx.font = 'bold 17px "Cairo", "Segoe UI", Tahoma, sans-serif';
            ctx.fillText(fitText(ctx, String(b.value), boxW - 14), bx + boxW / 2, currentY + 49);
          });

          currentY += summaryBoxH + 14;
        }
      } else {
        // ترويسة فاتحة ونظيفة للصفحات التالية (تمنع تصادم الترويسة الداكنة مع رأس الجدول)
        const bannerW = canvasWidth - marginX * 2;
        drawRoundedRect(ctx, marginX, currentY, bannerW, compactSubHeaderH, 9, palette.subHeaderBg, palette.subHeaderBorder, 1.2);

        ctx.fillStyle = palette.subHeaderTitle;
        ctx.font = 'bold 17.5px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${storeTitle}  —  ${docTitle}`, canvasWidth - marginX - 18, currentY + 31);

        ctx.textAlign = 'left';
        ctx.fillStyle = palette.subHeaderPageColor;
        ctx.font = 'bold 15px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText(`صفحة ${pageInfo.pageNumber} من ${pageInfo.totalPages}`, marginX + 18, currentY + 31);

        ctx.fillStyle = '#64748b';
        ctx.font = '600 13.5px "Cairo", "Segoe UI", Tahoma, sans-serif';
        ctx.fillText(data.date, marginX + 165, currentY + 31);

        currentY += compactSubHeaderH + 12;
      }

      // 3. رسم الجدول الرئيسي
      const tableX = marginX;
      const tableW = canvasWidth - marginX * 2;

      if (hasCustomTable && data.customColumns && pageInfo.customRowsSlice) {
        // رأس الجدول
        drawRoundedRect(
          ctx,
          tableX,
          currentY,
          tableW,
          tableHeaderH,
          7,
          palette.tableHeaderBg,
          palette.tableHeaderBorder,
          palette.tableHeaderBorder ? 1.2 : 0
        );

        let colCurX = tableX + tableW;
        ctx.fillStyle = palette.tableHeaderText;
        const headerFontPx = Number(((isLandscape ? 15 : 14.5) * fontScale).toFixed(1));
        ctx.font = `bold ${headerFontPx}px "Cairo", "Segoe UI", Tahoma, sans-serif`;

        data.customColumns.forEach((col, cIdx) => {
          const w = colWidths[cIdx];
          const align = col.align || 'center';

          ctx.textAlign = align;
          const textX =
            align === 'right'
              ? colCurX - 10
              : align === 'left'
              ? colCurX - w + 10
              : colCurX - w / 2;
          ctx.fillText(fitText(ctx, col.label, w - 12), textX, currentY + tableHeaderH / 2 + Math.round(5.5 * fontScale));

          if (cIdx > 0) {
            ctx.strokeStyle = palette.tableHeaderDivider;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(colCurX, currentY + 7);
            ctx.lineTo(colCurX, currentY + tableHeaderH - 7);
            ctx.stroke();
          }

          colCurX -= w;
        });

        currentY += tableHeaderH;

        const rowsToDraw = [...pageInfo.customRowsSlice];
        if (pageInfo.includeTotalRow && totalRow) {
          rowsToDraw.push(totalRow);
        }

        rowsToDraw.forEach((row, rIdx) => {
          const isTotal =
            Boolean((row as Record<string, unknown>).__isTotal) ||
            String(row.index || '').includes('الإجمالي') ||
            String(row.index || '').includes('إجمالي') ||
            String(row.name || '').includes('الإجمالي الكلي') ||
            String(row.name || '').startsWith('إجمالي الأصناف');

          const rowBg = isTotal ? palette.totalRowBg : rIdx % 2 === 1 ? palette.rowAltBg : '#ffffff';

          ctx.fillStyle = rowBg;
          ctx.fillRect(tableX, currentY, tableW, rowH);

          // خط فاصل سفلي أنيق
          ctx.strokeStyle = isTotal ? palette.totalRowBorder : '#cbd5e1';
          ctx.lineWidth = isTotal ? 1.8 : 0.9;
          ctx.beginPath();
          ctx.moveTo(tableX, currentY + rowH);
          ctx.lineTo(tableX + tableW, currentY + rowH);
          ctx.stroke();

          // خلايا الصف
          let cellCurX = tableX + tableW;
          data.customColumns!.forEach((col, cIdx) => {
            const w = colWidths[cIdx];
            const rawVal = row[col.key];
            const cellVal = rawVal !== undefined && rawVal !== null && rawVal !== '' ? String(rawVal) : '—';
            const align = col.align || 'center';

            // 1. عمود الصورة (Product Image Thumbnail)
            if ((col.type === 'image' || col.key === 'image') && !isTotal) {
              const imgSize = Math.min(rowH - 10, w - 12);
              const imgX = cellCurX - w / 2 - imgSize / 2;
              const imgY = currentY + (rowH - imgSize) / 2;
              const loaded = rawVal ? loadedImages.get(String(rawVal).trim()) : undefined;

              if (loaded && loaded.width > 0 && loaded.height > 0) {
                ctx.save();
                ctx.beginPath();
                if (ctx.roundRect) {
                  ctx.roundRect(imgX, imgY, imgSize, imgSize, 7);
                } else {
                  ctx.rect(imgX, imgY, imgSize, imgSize);
                }
                ctx.clip();
                const scale = Math.max(imgSize / loaded.width, imgSize / loaded.height);
                const dw = loaded.width * scale;
                const dh = loaded.height * scale;
                ctx.drawImage(loaded, imgX + (imgSize - dw) / 2, imgY + (imgSize - dh) / 2, dw, dh);
                ctx.restore();
                drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 7, undefined, '#cbd5e1', 1);
              } else {
                drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 7, '#f1f5f9', '#e2e8f0', 1);
                ctx.fillStyle = '#94a3b8';
                ctx.font = 'bold 12px "Cairo", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('—', cellCurX - w / 2, currentY + rowH / 2 + 4);
              }
            } else if ((col.key === 'status' || col.type === 'badge') && !isTotal) {
              // 2. شارة الحالة المتجهة (Vector Pill بدون إيموجي مشوش)
              const cleanLabel = stripEmojisForPrint(cellVal);
              let pillBg = '#f1f5f9';
              let pillBorder = '#cbd5e1';
              let pillText = '#334155';

              if (cleanLabel.includes('متوفر') || cleanLabel.includes('مكتمل') || cleanLabel.includes('ناجح')) {
                pillBg = '#ecfdf5';
                pillBorder = '#a7f3d0';
                pillText = '#047857';
              } else if (cleanLabel.includes('منخفض') || cleanLabel.includes('طلب') || cleanLabel.includes('تحذير')) {
                pillBg = '#fffbeb';
                pillBorder = '#fde68a';
                pillText = '#b45309';
              } else if (cleanLabel.includes('نافد') || cleanLabel.includes('نفد') || cleanLabel.includes('ملغي')) {
                pillBg = '#fef2f2';
                pillBorder = '#fecaca';
                pillText = '#b91c1c';
              }

              const pillW = Math.min(w - 14, Math.round(92 * Math.max(0.95, fontScale)));
              const pillH = Math.round(26 * Math.max(0.92, fontScale));
              const pillX = cellCurX - w / 2 - pillW / 2;
              const pillY = currentY + (rowH - pillH) / 2;
              drawRoundedRect(ctx, pillX, pillY, pillW, pillH, Math.round(pillH / 2), pillBg, pillBorder, 1);

              ctx.fillStyle = pillText;
              const pillFontPx = Number((13 * fontScale).toFixed(1));
              ctx.font = `bold ${pillFontPx}px "Cairo", "Segoe UI", Tahoma, sans-serif`;
              ctx.textAlign = 'center';
              ctx.fillText(fitText(ctx, cleanLabel, pillW - 10), cellCurX - w / 2, currentY + rowH / 2 + Math.round(4.5 * fontScale));
            } else {
              // 3. خلية نصية / رقمية عالية الوضوح
              const cleanVal = stripEmojisForPrint(cellVal);
              let textColor = '#1e293b';
              const isBold =
                isTotal ||
                col.key === 'name' ||
                col.key === 'profit' ||
                col.key === 'sellingPrice' ||
                col.key.includes('total') ||
                col.key === 'index';

              if (isTotal) {
                textColor = palette.totalRowText;
              } else if (col.key === 'profit' || col.key.includes('totalSelling')) {
                textColor = '#047857';
              } else if (col.key === 'sellingPrice') {
                textColor = '#1d4ed8';
              } else if (col.key === 'name') {
                textColor = '#0f172a';
              } else if (col.key === 'barcode') {
                textColor = '#475569';
              }

              ctx.fillStyle = textColor;
              const baseFontSize =
                col.key === 'index'
                  ? 13.5
                  : col.key === 'barcode'
                  ? 13
                  : 14.5;
              const fontSize = Number((baseFontSize * fontScale).toFixed(1));
              const family =
                col.key === 'barcode'
                  ? '"JetBrains Mono", "Cairo", monospace'
                  : '"Cairo", "Segoe UI", Tahoma, sans-serif';
              ctx.font = `${isBold ? 'bold' : '600'} ${fontSize}px ${family}`;
              ctx.textAlign = align;

              const textX =
                align === 'right'
                  ? cellCurX - 10
                  : align === 'left'
                  ? cellCurX - w + 10
                  : cellCurX - w / 2;
              ctx.fillText(fitText(ctx, cleanVal, w - 14), textX, currentY + rowH / 2 + Math.round(5 * fontScale));
            }

            // خط عمودي فاصل بين الخلايا
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cellCurX, currentY);
            ctx.lineTo(cellCurX, currentY + rowH);
            ctx.stroke();

            cellCurX -= w;
          });

          // إغلاق الحد الأيسر للجدول
          ctx.strokeStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(tableX, currentY);
          ctx.lineTo(tableX, currentY + rowH);
          ctx.stroke();

          currentY += rowH;
        });
      } else if (pageInfo.itemsSlice) {
        // فواتير وسندات قياسية
        drawRoundedRect(ctx, tableX, currentY, tableW, tableHeaderH, 7, palette.tableHeaderBg);

        const stdColWidths = [64, tableW - 414, 105, 115, 130];
        const stdHeaders = ['م', 'البيان / اسم الصنف', 'الكمية', 'السعر', 'المجموع'];
        const stdAligns: CanvasTextAlign[] = ['center', 'right', 'center', 'center', 'left'];

        let colCurX = tableX + tableW;
        ctx.fillStyle = palette.tableHeaderText;
        ctx.font = `bold ${Number((15 * fontScale).toFixed(1))}px "Cairo", "Segoe UI", Tahoma, sans-serif`;

        stdHeaders.forEach((lbl, cIdx) => {
          const w = stdColWidths[cIdx];
          const align = stdAligns[cIdx];
          ctx.textAlign = align;
          const textX =
            align === 'right'
              ? colCurX - 12
              : align === 'left'
              ? colCurX - w + 12
              : colCurX - w / 2;
          ctx.fillText(lbl, textX, currentY + tableHeaderH / 2 + Math.round(5.5 * fontScale));
          colCurX -= w;
        });

        currentY += tableHeaderH;

        pageInfo.itemsSlice.forEach((item, rIdx) => {
          const rowBg = rIdx % 2 === 1 ? palette.rowAltBg : '#ffffff';
          ctx.fillStyle = rowBg;
          ctx.fillRect(tableX, currentY, tableW, rowH);

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(tableX, currentY + rowH);
          ctx.lineTo(tableX + tableW, currentY + rowH);
          ctx.stroke();

          const runningIndex =
            pageInfo.pageNumber === 1
              ? rIdx + 1
              : firstPageMaxRows + (pageInfo.pageNumber - 2) * subPageMaxRows + rIdx + 1;

          const vals = [
            String(runningIndex),
            item.description,
            String(item.quantity ?? '1'),
            String(item.unitPrice ?? '—'),
            item.amount
          ];

          let cellCurX = tableX + tableW;
          vals.forEach((val, cIdx) => {
            const w = stdColWidths[cIdx];
            const align = stdAligns[cIdx];
            ctx.textAlign = align;
            ctx.fillStyle = cIdx === 4 ? '#047857' : cIdx === 1 ? '#0f172a' : '#334155';
            ctx.font = `${cIdx === 1 || cIdx === 4 ? 'bold' : '600'} ${Number((14.5 * fontScale).toFixed(1))}px "Cairo", "Segoe UI", Tahoma, sans-serif`;

            const textX =
              align === 'right'
                ? cellCurX - 12
                : align === 'left'
                ? cellCurX - w + 12
                : cellCurX - w / 2;
            ctx.fillText(fitText(ctx, val, w - 16), textX, currentY + rowH / 2 + Math.round(5 * fontScale));
            cellCurX -= w;
          });

          currentY += rowH;
        });
      }

      // 4. ذيل الصفحة الأخيرة (ملاحظات ومربع الإجمالي)
      if (pageInfo.isLastPage) {
        currentY += 14;
        const footerBoxY = Math.min(currentY, canvasHeight - footerAreaH - 58);

        if (data.notes) {
          const notesW = hasSummaryBoxes || !data.totalAmount ? canvasWidth - marginX * 2 : canvasWidth - marginX * 2 - 280;
          const notesX = hasSummaryBoxes || !data.totalAmount ? marginX : marginX;
          drawRoundedRect(ctx, notesX, footerBoxY, notesW, 48, 8, '#f8fafc', '#cbd5e1', 1.2);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 14px "Cairo", "Segoe UI", Tahoma, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(
            fitText(ctx, `ملاحظات الكشف: ${stripEmojisForPrint(data.notes)}`, notesW - 28),
            notesX + notesW - 16,
            footerBoxY + 29
          );
        }

        if (data.totalAmount && !hasSummaryBoxes) {
          const totalBoxX = canvasWidth - marginX - 264;
          drawRoundedRect(ctx, totalBoxX, footerBoxY, 264, 48, 8, palette.accentSolid);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 16px "Cairo", "Segoe UI", Tahoma, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`الصافي الإجمالي: ${data.totalAmount}`, totalBoxX + 132, footerBoxY + 30);
        }
      }

      // 5. تذييل الصفحة الثابت أسفل كل صفحة
      const bottomY = canvasHeight - 24;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(marginX, bottomY - 18);
      ctx.lineTo(canvasWidth - marginX, bottomY - 18);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '600 13px "Cairo", "Segoe UI", Tahoma, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(
        stripEmojisForPrint(data.footerNote || 'كشف رسمي معتمد - نظام سند المحاسبي وإدارة الأعمال'),
        canvasWidth - marginX,
        bottomY
      );

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13.5px "Cairo", "Segoe UI", Tahoma, sans-serif';
      ctx.fillText(`صفحة ${pageInfo.pageNumber} من ${pageInfo.totalPages}`, canvasWidth / 2, bottomY);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748b';
      ctx.font = '600 12.5px "Cairo", "Segoe UI", Tahoma, sans-serif';
      ctx.fillText(data.date, marginX, bottomY);

      // جودة عالية جداً 0.96 لعرض فائق الوضوح
      const pageImgData = canvas.toDataURL('image/jpeg', 0.96);
      doc.addImage(pageImgData, 'JPEG', 0, 0, pdfPageWidthMm, pdfPageHeightMm, undefined, 'FAST');
    }

    const cleanFileName = (data.title || 'كشف_سند').replace(/[^\w\u0600-\u06FF]/g, '_');
    const fileName = `${cleanFileName}_${data.invoiceNumber || Date.now()}.pdf`;

    const isNative = Capacitor.isNativePlatform();
    const pdfBlob = !isNative ? doc.output('blob') : undefined;
    const pdfBase64 = isNative ? doc.output('datauristring').split(',')[1] : '';

    await saveAndShareFile({
      fileName,
      data: pdfBase64,
      blob: pdfBlob,
      isBase64: isNative,
      mimeType: 'application/pdf',
      title: data.title || 'كشف حساب',
      text: `${data.title || 'كشف حساب'} - نظام سند`
    });
  } catch (error) {
    console.error('Error generating PDF:', error);
    showToast('تعذر تجهيز ملف PDF على هذا الجهاز، يرجى المحاولة مرة أخرى', 'error');
  } finally {
    isPdfGenerating = false;
  }
};
