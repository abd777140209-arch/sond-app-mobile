/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  FileText,
  Check,
  Search,
  Image as ImageIcon,
  SlidersHorizontal,
  LayoutTemplate,
  ArrowUpDown,
  Package,
  Printer,
  EyeOff,
  CheckSquare,
  Square,
  Type,
  Minus,
  Plus
} from 'lucide-react';
import { Product } from '../types';
import { generateAndSharePDF, PDFColumn, PDFThemeStyle } from '../services/pdfService';
import { soundManager } from '../utils/sound';
import { showToast } from '../utils/toast';

interface InventoryPdfExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allProducts: Product[];
  filteredProducts: Product[];
  categories: string[];
  currency: string;
  storeName?: string;
  isPrivacyMode?: boolean;
}

type ColumnKey =
  | 'index'
  | 'image'
  | 'name'
  | 'barcode'
  | 'category'
  | 'stock'
  | 'costPrice'
  | 'sellingPrice'
  | 'totalCost'
  | 'totalSelling'
  | 'profit'
  | 'status';

type SortOption = 'default' | 'name' | 'stockDesc' | 'stockAsc' | 'priceDesc';
type PresetType = 'full' | 'catalog' | 'audit';

const ALL_COLUMN_DEFS: Array<{
  key: ColumnKey;
  label: string;
  align: 'right' | 'center' | 'left';
  width?: string;
  type?: 'text' | 'image' | 'badge' | 'currency';
  locked?: boolean;
}> = [
  { key: 'index', label: 'م', align: 'center', width: '42px' },
  { key: 'image', label: 'الصورة', align: 'center', width: '62px', type: 'image' },
  { key: 'name', label: 'اسم الصنف / المادة', align: 'right', locked: true },
  { key: 'barcode', label: 'الباركود', align: 'center', width: '115px' },
  { key: 'category', label: 'التصنيف', align: 'center', width: '95px' },
  { key: 'stock', label: 'المخزون', align: 'center', width: '70px' },
  { key: 'costPrice', label: 'سعر الشراء', align: 'center', width: '95px' },
  { key: 'sellingPrice', label: 'سعر البيع', align: 'center', width: '95px' },
  { key: 'totalCost', label: 'إجمالي الشراء', align: 'center', width: '110px' },
  { key: 'totalSelling', label: 'إجمالي البيع', align: 'center', width: '110px' },
  { key: 'profit', label: 'الأرباح', align: 'center', width: '95px' },
  { key: 'status', label: 'الحالة', align: 'center', width: '88px', type: 'badge' }
];

const FULL_COLS: ColumnKey[] = [
  'index',
  'name',
  'barcode',
  'category',
  'stock',
  'costPrice',
  'sellingPrice',
  'totalCost',
  'totalSelling',
  'profit',
  'status'
];

const CATALOG_COLS: ColumnKey[] = ['index', 'image', 'name', 'category', 'sellingPrice'];
const AUDIT_COLS: ColumnKey[] = ['index', 'name', 'barcode', 'category', 'stock', 'status'];

export default function InventoryPdfExportModal({
  isOpen,
  onClose,
  allProducts,
  filteredProducts,
  categories,
  currency,
  storeName = 'سند المحاسبي',
  isPrivacyMode = false
}: InventoryPdfExportModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modalSearch, setModalSearch] = useState('');
  const [modalCategory, setModalCategory] = useState<string>('الكل');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [rangeFrom, setRangeFrom] = useState<string>('1');
  const [rangeTo, setRangeTo] = useState<string>('30');

  const [reportTitle, setReportTitle] = useState('كشف جرد المستودع والمخزون العام');
  const [activePreset, setActivePreset] = useState<PresetType>('full');
  const [selectedColumns, setSelectedColumns] = useState<ColumnKey[]>(FULL_COLS);
  const [orientation, setOrientation] = useState<'l' | 'p'>('l');
  const [theme, setTheme] = useState<PDFThemeStyle>('royal');
  const [fontScale, setFontScale] = useState<number>(1);
  const [showSummaryCards, setShowSummaryCards] = useState(true);
  const [showTotalsRow, setShowTotalsRow] = useState(true);
  const [hideSensitiveCosts, setHideSensitiveCosts] = useState(isPrivacyMode);
  const [activeMobilePanel, setActiveMobilePanel] = useState<'rows' | 'design'>('rows');
  const [isGenerating, setIsGenerating] = useState(false);

  // تهيئة الصفوف المختارة عند فتح النافذة
  useEffect(() => {
    if (isOpen) {
      const initialList = filteredProducts.length > 0 ? filteredProducts : allProducts;
      setSelectedIds(new Set(initialList.map((p) => p.id)));
      setHideSensitiveCosts(isPrivacyMode);
      setModalSearch('');
      setModalCategory('الكل');
      setRangeFrom('1');
      setRangeTo(String(Math.min(Math.max(initialList.length, 1), 30)));
    }
  }, [isOpen, filteredProducts, allProducts, isPrivacyMode]);

  // ترتيب وتصفية القائمة داخل نافذة اختيار الصفوف
  const sortedAllProducts = useMemo(() => {
    const arr = [...allProducts];
    if (sortBy === 'name') {
      arr.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    } else if (sortBy === 'stockDesc') {
      arr.sort((a, b) => (b.stock || 0) - (a.stock || 0));
    } else if (sortBy === 'stockAsc') {
      arr.sort((a, b) => (a.stock || 0) - (b.stock || 0));
    } else if (sortBy === 'priceDesc') {
      arr.sort((a, b) => (b.sellingPrice || 0) - (a.sellingPrice || 0));
    }
    return arr;
  }, [allProducts, sortBy]);

  const visiblePickerProducts = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    return sortedAllProducts.filter((p) => {
      const matchesCat = modalCategory === 'الكل' || p.category === modalCategory;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [sortedAllProducts, modalCategory, modalSearch]);

  // الأصناف المختارة فعلياً وفق الترتيب المحدد
  const chosenProducts = useMemo(() => {
    return sortedAllProducts.filter((p) => selectedIds.has(p.id));
  }, [sortedAllProducts, selectedIds]);

  const effectiveColumns = useMemo(() => {
    return ALL_COLUMN_DEFS.filter((col) => {
      if (!selectedColumns.includes(col.key)) return false;
      if (hideSensitiveCosts && (col.key === 'costPrice' || col.key === 'totalCost' || col.key === 'profit')) {
        return false;
      }
      return true;
    });
  }, [selectedColumns, hideSensitiveCosts]);

  const applyPreset = (preset: PresetType) => {
    soundManager.playScanBeep();
    setActivePreset(preset);
    if (preset === 'full') {
      setSelectedColumns(FULL_COLS);
      setOrientation('l');
      setTheme('royal');
      setReportTitle('كشف جرد المستودع والمخزون العام');
      setShowSummaryCards(true);
      setShowTotalsRow(true);
    } else if (preset === 'catalog') {
      setSelectedColumns(CATALOG_COLS);
      setOrientation('p');
      setTheme('royal');
      setReportTitle('كتالوج المنتجات وقائمة الأسعار');
      setShowSummaryCards(false);
      setShowTotalsRow(false);
    } else {
      setSelectedColumns(AUDIT_COLS);
      setOrientation('p');
      setTheme('clean');
      setReportTitle('كشف جرد كميات المستودع');
      setShowSummaryCards(true);
      setShowTotalsRow(true);
    }
  };

  const toggleColumn = (key: ColumnKey) => {
    if (key === 'name') return;
    soundManager.playScanBeep();
    setSelectedColumns((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      return next.length > 0 ? next : ['name'];
    });
  };

  const toggleProductId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectPresetRows = (mode: 'all' | 'none' | 'inStock' | 'lowStock' | 'withImages' | 'filtered') => {
    soundManager.playScanBeep();
    if (mode === 'none') {
      setSelectedIds(new Set());
      return;
    }
    if (mode === 'all') {
      setSelectedIds(new Set(allProducts.map((p) => p.id)));
      return;
    }
    if (mode === 'filtered') {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
      return;
    }
    if (mode === 'inStock') {
      setSelectedIds(new Set(allProducts.filter((p) => p.stock > p.minStock).map((p) => p.id)));
      return;
    }
    if (mode === 'lowStock') {
      setSelectedIds(new Set(allProducts.filter((p) => p.stock <= p.minStock).map((p) => p.id)));
      return;
    }
    if (mode === 'withImages') {
      setSelectedIds(new Set(allProducts.filter((p) => Boolean(p.imageUrl)).map((p) => p.id)));
    }
  };

  const handleApplyRange = () => {
    const start = Math.max(1, parseInt(rangeFrom, 10) || 1);
    const end = Math.max(start, parseInt(rangeTo, 10) || start);
    const slice = visiblePickerProducts.slice(start - 1, end);
    if (slice.length === 0) {
      showToast('النطاق المحدد لا يحتوي على صفوف متاحة', 'warning');
      return;
    }
    soundManager.playSuccessChime();
    setSelectedIds(new Set(slice.map((p) => p.id)));
    showToast(`تم تحديد الصفوف من ${start} إلى ${Math.min(end, visiblePickerProducts.length)} (${slice.length} صنف)`, 'success');
  };

  // حساب الإجماليات للصفوف المختارة
  const stats = useMemo(() => {
    const totalPieces = chosenProducts.reduce((s, p) => s + (p.stock || 0), 0);
    const totalCost = chosenProducts.reduce((s, p) => s + (p.stock || 0) * (p.costPrice || 0), 0);
    const totalSelling = chosenProducts.reduce((s, p) => s + (p.stock || 0) * (p.sellingPrice || 0), 0);
    const totalProfit = totalSelling - totalCost;
    const lowCount = chosenProducts.filter((p) => p.stock <= p.minStock).length;
    return { totalPieces, totalCost, totalSelling, totalProfit, lowCount };
  }, [chosenProducts]);

  // تقدير عدد الصفحات للعرض المباشر مع مراعاة حجم الخط
  const estimatedPages = useMemo(() => {
    if (chosenProducts.length === 0) return 0;
    const hasImg = effectiveColumns.some((c) => c.key === 'image');
    const canvasH = orientation === 'l' ? 1240 : 1754;
    const tableHdrH = Math.round(44 * Math.max(0.92, fontScale));
    const baseRow = hasImg ? 56 : orientation === 'l' ? 42 : 44;
    const rH = hasImg
      ? Math.max(54, Math.round(baseRow * Math.max(0.92, fontScale)))
      : Math.round(baseRow * Math.max(0.86, fontScale));
    const firstTop = 30 + 84 + 12 + 46 + 12 + (showSummaryCards ? 62 + 14 : 0);
    const subTop = 30 + 50 + 12;
    const bottomLimit = canvasH - 52 - 12;
    const firstPageCap = Math.max(1, Math.floor((bottomLimit - firstTop - tableHdrH) / rH));
    const subPageCap = Math.max(1, Math.floor((bottomLimit - subTop - tableHdrH) / rH));
    if (chosenProducts.length <= firstPageCap) return 1;
    return 1 + Math.ceil((chosenProducts.length - firstPageCap) / subPageCap);
  }, [chosenProducts.length, effectiveColumns, orientation, fontScale, showSummaryCards]);

  const handleConfirmExport = async () => {
    if (chosenProducts.length === 0) {
      soundManager.playWarningBeep();
      showToast('يرجى تحديد صف واحد على الأقل قبل حفظ ملف PDF', 'warning');
      return;
    }
    if (isGenerating) return;
    setIsGenerating(true);
    soundManager.playScanBeep();

    try {
      const customColumns: PDFColumn[] = effectiveColumns.map((c) => ({
        key: c.key,
        label: c.label,
        align: c.align,
        width: c.width,
        type: c.type
      }));

      const customRows: Record<string, string | number>[] = chosenProducts.map((p, idx) => {
        const itemCost = p.costPrice || 0;
        const itemSelling = p.sellingPrice || 0;
        const totalItemCost = (p.stock || 0) * itemCost;
        const totalItemSelling = (p.stock || 0) * itemSelling;
        const totalItemProfit = totalItemSelling - totalItemCost;
        const statusText = p.stock <= 0 ? 'نافد' : p.stock <= p.minStock ? 'منخفض' : 'متوفر';

        return {
          index: idx + 1,
          image: p.imageUrl || '',
          name: p.name || 'صنف غير مسمى',
          barcode: p.barcode || '—',
          category: p.category || 'عام',
          stock: p.stock || 0,
          costPrice: hideSensitiveCosts ? '***' : `${itemCost.toLocaleString()} ${currency}`,
          sellingPrice: `${itemSelling.toLocaleString()} ${currency}`,
          totalCost: hideSensitiveCosts ? '***' : `${totalItemCost.toLocaleString()} ${currency}`,
          totalSelling: `${totalItemSelling.toLocaleString()} ${currency}`,
          profit: hideSensitiveCosts ? '***' : `${totalItemProfit.toLocaleString()} ${currency}`,
          status: statusText
        };
      });

      if (showTotalsRow) {
        customRows.push({
          __isTotal: 1,
          index: 'الإجمالي',
          image: '',
          name: `إجمالي الأصناف المختارة: ${chosenProducts.length} صنف`,
          barcode: '—',
          category: '—',
          stock: stats.totalPieces,
          costPrice: '—',
          sellingPrice: '—',
          totalCost: hideSensitiveCosts ? '***' : `${stats.totalCost.toLocaleString()} ${currency}`,
          totalSelling: `${stats.totalSelling.toLocaleString()} ${currency}`,
          profit: hideSensitiveCosts ? '***' : `${stats.totalProfit.toLocaleString()} ${currency}`,
          status: stats.lowCount > 0 ? `${stats.lowCount} ناقص` : 'مكتمل'
        });
      }

      const summaryBoxes = showSummaryCards
        ? [
            { label: 'الأصناف المختارة', value: `${chosenProducts.length} صنف`, color: '#1d4ed8' },
            { label: 'إجمالي القطع', value: `${stats.totalPieces.toLocaleString()} قطعة`, color: '#4338ca' },
            ...(hideSensitiveCosts
              ? []
              : [
                  {
                    label: 'قيمة التكلفة',
                    value: `${stats.totalCost.toLocaleString()} ${currency}`,
                    color: '#0f172a'
                  }
                ]),
            { label: 'القيمة البيعية', value: `${stats.totalSelling.toLocaleString()} ${currency}`, color: '#047857' },
            ...(hideSensitiveCosts
              ? []
              : [
                  {
                    label: 'الأرباح المتوقعة',
                    value: `${stats.totalProfit.toLocaleString()} ${currency}`,
                    color: '#15803d'
                  }
                ]),
            {
              label: 'تنبيهات النواقص',
              value: `${stats.lowCount} صنف`,
              color: stats.lowCount > 0 ? '#dc2626' : '#047857'
            }
          ]
        : undefined;

      await generateAndSharePDF({
        title: reportTitle.trim() || 'كشف جرد المستودع والمخزون العام',
        storeName: storeName || 'سند المحاسبي',
        invoiceNumber: `جرد-${new Date().toISOString().slice(0, 10)}`,
        customerName: activePreset === 'catalog' ? 'قائمة أصناف وأسعار معتمدة' : 'إدارة المستودعات والمخزون',
        date:
          new Date().toLocaleDateString('ar-YE') +
          ' ' +
          new Date().toLocaleTimeString('ar-YE', { hour: '2-digit', minute: '2-digit' }),
        paymentMethod: `${chosenProducts.length} صنف محدد من أصل ${allProducts.length}`,
        orientation,
        theme,
        fontScale,
        customColumns,
        customRows,
        summaryBoxes,
        totalAmount: hideSensitiveCosts
          ? `${stats.totalSelling.toLocaleString()} ${currency}`
          : `${stats.totalCost.toLocaleString()} ${currency}`,
        notes: `كشف مخصص يحتوي على ${chosenProducts.length} صنف بإجمالي ${stats.totalPieces.toLocaleString()} قطعة.`,
        footerNote: `كشف جرد المستودع المعتمد - ${storeName}`
      });

      soundManager.playSuccessChime();
      onClose();
    } catch (err) {
      console.error('Custom PDF export failed:', err);
      showToast('حدث خطأ أثناء تجهيز ملف PDF', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/65 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0"
        />

        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={{ duration: 0.18 }}
          className="relative z-10 w-full max-w-5xl bg-white text-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-right"
        >
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  استوديو تجهيز وتصدير كشف PDF
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  اختر الصفوف والأعمدة وشكل الصفحة مع معاينة فورية قبل الحفظ
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition cursor-pointer shrink-0"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mobile Tab Switcher */}
          <div className="flex sm:hidden border-b border-slate-200 bg-slate-50 p-1.5 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveMobilePanel('rows')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                activeMobilePanel === 'rows'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              1. اختيار الصفوف ({chosenProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveMobilePanel('design')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                activeMobilePanel === 'design'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              2. التصميم والأعمدة ({estimatedPages} صفحة)
            </button>
          </div>

          {/* Main 2-Column Body */}
          <div className="flex-1 overflow-y-auto sm:overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
            {/* RIGHT COLUMN: Row Picker */}
            <div
              className={`lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-l border-slate-200 min-h-0 ${
                activeMobilePanel === 'rows' ? 'flex' : 'hidden sm:flex'
              }`}
            >
              {/* Row Picker Controls */}
              <div className="p-4 border-b border-slate-200 space-y-3 bg-white shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <CheckSquare className="w-4 h-4 text-blue-600" />
                    <span>تحديد الصفوف المطلوبة في الكشف</span>
                  </div>
                  <div className="text-xs font-bold text-blue-700 tabular-nums">
                    مختار: {chosenProducts.length} / {allProducts.length} صنف
                  </div>
                </div>

                {/* Search + Category + Sort */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="relative sm:col-span-6">
                    <input
                      type="text"
                      value={modalSearch}
                      onChange={(e) => setModalSearch(e.target.value)}
                      placeholder="ابحث بالاسم أو الباركود..."
                      className="w-full pr-8 pl-7 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    {modalSearch && (
                      <button
                        type="button"
                        onClick={() => setModalSearch('')}
                        className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    value={modalCategory}
                    onChange={(e) => setModalCategory(e.target.value)}
                    className="sm:col-span-3 px-2.5 py-2 text-xs font-bold rounded-xl bg-slate-50 border border-slate-200 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="الكل">كل التصنيفات</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <div className="sm:col-span-3 relative flex items-center">
                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none" />
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="w-full pr-7 pl-2 py-2 text-xs font-bold rounded-xl bg-slate-50 border border-slate-200 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="default">الترتيب الافتراضي</option>
                      <option value="name">أبجدياً (أ - ي)</option>
                      <option value="stockDesc">الأعلى مخزوناً</option>
                      <option value="stockAsc">الأقل مخزوناً</option>
                      <option value="priceDesc">الأعلى سعراً</option>
                    </select>
                  </div>
                </div>

                {/* Quick Row Selection Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleSelectPresetRows('all')}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    تحديد الكل ({allProducts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPresetRows('none')}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    إلغاء الكل
                  </button>
                  {filteredProducts.length > 0 && filteredProducts.length < allProducts.length && (
                    <button
                      type="button"
                      onClick={() => handleSelectPresetRows('filtered')}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      المعروض حالياً ({filteredProducts.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectPresetRows('inStock')}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    المتوفر فقط
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPresetRows('lowStock')}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    النواقص والمنخفضة
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPresetRows('withImages')}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    التي لها صور
                  </button>
                </div>

                {/* Range Picker (من صف إلى صف) */}
                <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200 flex-wrap text-xs">
                  <span className="font-bold text-slate-600 whitespace-nowrap">اختيار نطاق سريع:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">من</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, visiblePickerProducts.length)}
                      value={rangeFrom}
                      onChange={(e) => setRangeFrom(e.target.value)}
                      className="w-16 px-2 py-1 text-center font-bold font-mono tabular-nums rounded-lg bg-white border border-slate-200 text-slate-900"
                    />
                    <span className="text-[11px] text-slate-500">إلى</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, visiblePickerProducts.length)}
                      value={rangeTo}
                      onChange={(e) => setRangeTo(e.target.value)}
                      className="w-16 px-2 py-1 text-center font-bold font-mono tabular-nums rounded-lg bg-white border border-slate-200 text-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyRange}
                    className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    تطبيق النطاق
                  </button>
                </div>
              </div>

              {/* Scrollable Interactive Rows Checklist */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 bg-white min-h-[240px] max-h-[420px] lg:max-h-none">
                {visiblePickerProducts.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    لا توجد أصناف مطابقة للبحث الحالي
                  </div>
                ) : (
                  visiblePickerProducts.map((p, idx) => {
                    const isChecked = selectedIds.has(p.id);
                    const isLow = p.stock <= p.minStock;
                    return (
                      <div
                        key={p.id}
                        onClick={() => toggleProductId(p.id)}
                        className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition select-none ${
                          isChecked ? 'bg-blue-50/55 hover:bg-blue-50' : 'hover:bg-slate-50 opacity-75'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                            isChecked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>

                        <span className="w-7 text-[11px] font-bold font-mono tabular-nums text-slate-400 text-center shrink-0">
                          {idx + 1}
                        </span>

                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{p.name}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                            <span>{p.category || 'عام'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{p.barcode || '—'}</span>
                          </div>
                        </div>

                        <div className="text-left shrink-0 space-y-0.5">
                          <div className="text-xs font-bold font-mono tabular-nums text-blue-700">
                            {(p.sellingPrice || 0).toLocaleString()} {currency}
                          </div>
                          <div
                            className={`text-[10px] font-bold font-mono tabular-nums ${
                              p.stock <= 0 ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-emerald-600'
                            }`}
                          >
                            المخزون: {p.stock}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* LEFT COLUMN: Design, Columns & Live Page Preview */}
            <div
              className={`lg:col-span-5 flex flex-col overflow-y-auto p-4 space-y-4 bg-slate-50/70 ${
                activeMobilePanel === 'design' ? 'flex' : 'hidden sm:flex'
              }`}
            >
              {/* 1. Ready Presets */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <LayoutTemplate className="w-4 h-4 text-blue-600" />
                  <span>قوالب جاهزة للكشف</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset('full')}
                    className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                      activePreset === 'full'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-[11px] font-bold whitespace-nowrap">جرد مالي شامل</div>
                    <div className={`text-[10px] mt-0.5 ${activePreset === 'full' ? 'text-blue-100' : 'text-slate-400'}`}>
                      أفقي · كل الأعمدة
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPreset('catalog')}
                    className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                      activePreset === 'catalog'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-[11px] font-bold whitespace-nowrap">كتالوج بالصور</div>
                    <div className={`text-[10px] mt-0.5 ${activePreset === 'catalog' ? 'text-blue-100' : 'text-slate-400'}`}>
                      عمودي · للزبائن
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPreset('audit')}
                    className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                      activePreset === 'audit'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-[11px] font-bold whitespace-nowrap">كشف كميات سريع</div>
                    <div className={`text-[10px] mt-0.5 ${activePreset === 'audit' ? 'text-blue-100' : 'text-slate-400'}`}>
                      عمودي · جرد سريع
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. Title + Orientation + Theme */}
              <div className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">عنوان الكشف في أعلى الصفحة:</label>
                  <input
                    type="text"
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    placeholder="كشف جرد المستودع والمخزون العام"
                    className="w-full px-3 py-2 text-xs font-bold rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 block">اتجاه الصفحة:</span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setOrientation('l')}
                        className={`py-1.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                          orientation === 'l' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        أفقي (عريض)
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrientation('p')}
                        className={`py-1.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                          orientation === 'p' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        عمودي (A4)
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 block">نمط التصميم:</span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setTheme('royal')}
                        className={`py-1.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                          theme === 'royal' ? 'bg-blue-700 text-white shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        ملكي
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheme('clean')}
                        className={`py-1.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                          theme === 'clean' ? 'bg-white text-slate-900 shadow-xs border border-slate-200' : 'text-slate-600'
                        }`}
                      >
                        للطباعة
                      </button>
                      <button
                        type="button"
                        onClick={() => setTheme('slate')}
                        className={`py-1.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                          theme === 'slate' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        داكن
                      </button>
                    </div>
                  </div>
                </div>

                {/* Font Size Stepper & Presets (تكبير وتصغير الخط) */}
                <div className="pt-2.5 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                      <Type className="w-3.5 h-3.5 text-blue-600" />
                      <span>حجم الخط في الكشف:</span>
                    </span>

                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playScanBeep();
                          setFontScale((prev) => Math.max(0.8, Number((prev - 0.1).toFixed(2))));
                        }}
                        disabled={fontScale <= 0.8}
                        className="w-7 h-7 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
                        title="تصغير الخط"
                        aria-label="تصغير الخط"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>

                      <span className="min-w-[46px] text-center text-xs font-black font-mono tabular-nums text-blue-700">
                        {Math.round(fontScale * 100)}%
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playScanBeep();
                          setFontScale((prev) => Math.min(1.4, Number((prev + 0.1).toFixed(2))));
                        }}
                        disabled={fontScale >= 1.4}
                        className="w-7 h-7 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
                        title="تكبير الخط"
                        aria-label="تكبير الخط"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                    {[
                      { label: 'صغير', value: 0.85 },
                      { label: 'متوسط', value: 1.0 },
                      { label: 'كبير', value: 1.2 },
                      { label: 'كبير جداً', value: 1.35 }
                    ].map((preset) => {
                      const isActive = Math.abs(fontScale - preset.value) < 0.03;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            soundManager.playScanBeep();
                            setFontScale(preset.value);
                          }}
                          className={`py-1 rounded-md text-[10px] font-bold transition whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'bg-white text-blue-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3. Column Visibility Toggles */}
              <div className="space-y-2 bg-white p-3.5 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                    <span>الأعمدة الظاهرة ({effectiveColumns.length})</span>
                  </div>
                  <span className="text-[10px] text-slate-400">اضغط لإظهار أو إخفاء عمود</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ALL_COLUMN_DEFS.map((col) => {
                    const isActive = selectedColumns.includes(col.key);
                    const isHiddenByPrivacy =
                      hideSensitiveCosts &&
                      (col.key === 'costPrice' || col.key === 'totalCost' || col.key === 'profit');
                    return (
                      <button
                        key={col.key}
                        type="button"
                        disabled={col.locked || isHiddenByPrivacy}
                        onClick={() => toggleColumn(col.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          col.locked
                            ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-default'
                            : isHiddenByPrivacy
                            ? 'bg-slate-50 text-slate-300 border-slate-200 line-through cursor-not-allowed'
                            : isActive
                            ? 'bg-blue-50 text-blue-700 border-blue-300 cursor-pointer'
                            : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        {col.key === 'image' && <ImageIcon className="w-3 h-3" />}
                        <span>{col.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Extra toggles */}
                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setShowSummaryCards(!showSummaryCards)}
                    className="flex items-center gap-2 text-slate-700 hover:text-slate-900 cursor-pointer text-right"
                  >
                    {showSummaryCards ? (
                      <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>إظهار بطاقات الإحصائيات</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowTotalsRow(!showTotalsRow)}
                    className="flex items-center gap-2 text-slate-700 hover:text-slate-900 cursor-pointer text-right"
                  >
                    {showTotalsRow ? (
                      <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>إظهار صف الإجمالي النهائي</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHideSensitiveCosts(!hideSensitiveCosts)}
                    className="flex items-center gap-2 text-slate-700 hover:text-slate-900 cursor-pointer text-right sm:col-span-2"
                  >
                    {hideSensitiveCosts ? (
                      <CheckSquare className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <EyeOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>إخفاء أسعار الشراء والأرباح (مثالي لمشاركة الكشف مع العملاء)</span>
                  </button>
                </div>
              </div>

              {/* 4. Live Miniature Page Layout Preview */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                  <span>معاينة حية لتخطيط الصفحة</span>
                  <span className="tabular-nums text-blue-700">
                    {chosenProducts.length} صنف · {estimatedPages} صفحة تقريباً
                  </span>
                </div>

                <div
                  className={`mx-auto bg-white rounded-xl border border-slate-300 shadow-sm p-2.5 space-y-2 transition-all ${
                    orientation === 'l' ? 'w-full' : 'w-full max-w-[300px]'
                  }`}
                >
                  {/* Mini Header Banner */}
                  <div
                    className={`rounded-lg px-2.5 py-2 flex items-center justify-between border ${
                      theme === 'clean'
                        ? 'bg-white border-slate-300 border-b-2 border-b-blue-600 text-slate-900'
                        : theme === 'slate'
                        ? 'bg-slate-900 border-slate-800 text-white'
                        : 'bg-gradient-to-l from-slate-900 to-blue-800 border-blue-900 text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-black truncate">{storeName}</div>
                      <div className="text-[8px] opacity-75">نظام سند المحاسبي</div>
                    </div>
                    <div
                      className={`text-[9px] font-bold truncate ${
                        theme === 'clean' ? 'text-blue-700' : theme === 'slate' ? 'text-emerald-400' : 'text-sky-300'
                      }`}
                    >
                      {reportTitle || 'كشف جرد المستودع'}
                    </div>
                  </div>

                  {/* Mini KPI Strip */}
                  {showSummaryCards && (
                    <div className="grid grid-cols-3 gap-1">
                      <div className="rounded border border-slate-200 border-t-2 border-t-blue-600 p-1 text-center">
                        <div className="text-[7px] text-slate-400">الأصناف</div>
                        <div className="text-[9px] font-bold text-slate-800 tabular-nums">{chosenProducts.length}</div>
                      </div>
                      <div className="rounded border border-slate-200 border-t-2 border-t-indigo-600 p-1 text-center">
                        <div className="text-[7px] text-slate-400">القطع</div>
                        <div className="text-[9px] font-bold text-slate-800 tabular-nums">{stats.totalPieces}</div>
                      </div>
                      <div className="rounded border border-slate-200 border-t-2 border-t-emerald-600 p-1 text-center">
                        <div className="text-[7px] text-slate-400">القيمة البيعية</div>
                        <div className="text-[9px] font-bold text-emerald-700 tabular-nums">
                          {stats.totalSelling.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mini Table Preview */}
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <div
                      className={`grid gap-1 px-1.5 py-1 font-bold ${
                        theme === 'clean'
                          ? 'bg-slate-100 text-slate-900 border-b border-slate-300'
                          : theme === 'slate'
                          ? 'bg-slate-900 text-white'
                          : 'bg-blue-900 text-white'
                      }`}
                      style={{
                        gridTemplateColumns: `repeat(${Math.min(effectiveColumns.length, 6)}, minmax(0, 1fr))`,
                        fontSize: `${Math.round(8 * fontScale)}px`
                      }}
                    >
                      {effectiveColumns.slice(0, 6).map((c) => (
                        <div key={c.key} className="truncate text-center">
                          {c.label}
                        </div>
                      ))}
                    </div>

                    <div className="divide-y divide-slate-100">
                      {chosenProducts.slice(0, 4).map((p, rIdx) => (
                        <div
                          key={p.id}
                          className={`grid gap-1 px-1.5 py-1 items-center ${
                            rIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'
                          }`}
                          style={{
                            gridTemplateColumns: `repeat(${Math.min(effectiveColumns.length, 6)}, minmax(0, 1fr))`,
                            fontSize: `${Math.round(8 * fontScale)}px`
                          }}
                        >
                          {effectiveColumns.slice(0, 6).map((c) => {
                            if (c.key === 'image') {
                              return (
                                <div key={c.key} className="flex justify-center">
                                  {p.imageUrl ? (
                                    <img
                                      src={p.imageUrl}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      className="w-4 h-4 rounded object-cover border border-slate-200"
                                    />
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </div>
                              );
                            }
                            if (c.key === 'index') return <div key={c.key} className="text-center tabular-nums">{rIdx + 1}</div>;
                            if (c.key === 'name') return <div key={c.key} className="truncate font-bold text-slate-900">{p.name}</div>;
                            if (c.key === 'barcode') return <div key={c.key} className="truncate text-center font-mono text-slate-500">{p.barcode}</div>;
                            if (c.key === 'category') return <div key={c.key} className="truncate text-center text-slate-600">{p.category}</div>;
                            if (c.key === 'stock') return <div key={c.key} className="text-center font-bold tabular-nums">{p.stock}</div>;
                            if (c.key === 'sellingPrice') return <div key={c.key} className="text-center font-bold text-blue-700 tabular-nums">{p.sellingPrice}</div>;
                            return <div key={c.key} className="text-center text-slate-600">—</div>;
                          })}
                        </div>
                      ))}
                      {chosenProducts.length === 0 && (
                        <div className="py-4 text-center text-[9px] text-rose-500 font-bold">
                          لم يتم تحديد أي صفوف بعد
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Action Bar */}
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 bg-white shrink-0">
            <div className="text-xs text-slate-600 hidden sm:flex items-center gap-2 tabular-nums">
              <span className="font-bold text-slate-900">{chosenProducts.length} صنف مختار</span>
              <span aria-hidden="true">·</span>
              <span>{stats.totalPieces.toLocaleString()} قطعة</span>
              <span aria-hidden="true">·</span>
              <span>{estimatedPages} صفحة</span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                إلغاء
              </button>

              <button
                type="button"
                disabled={chosenProducts.length === 0 || isGenerating}
                onClick={handleConfirmExport}
                className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap shrink-0 ${
                  chosenProducts.length === 0 || isGenerating
                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer active:scale-95'
                }`}
              >
                {isGenerating ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Printer className="w-4 h-4" />
                )}
                <span>
                  {isGenerating
                    ? 'جاري إنشاء ملف PDF...'
                    : `حفظ وتصدير PDF (${chosenProducts.length} صنف)`}
                </span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
