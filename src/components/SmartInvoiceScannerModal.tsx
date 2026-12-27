import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Camera, 
  Upload, 
  Sparkles, 
  CheckCircle2, 
  AlertCircle, 
  Layers, 
  Trash2, 
  Plus, 
  Barcode, 
  FileSpreadsheet, 
  FileText,
  RefreshCw,
  DollarSign,
  Building2,
  Calendar,
  Hash,
  ShoppingBag
} from 'lucide-react';
import { Product } from '../types';
import { soundManager } from '../utils/sound';
import { parseInvoiceImageWithGemini, ParsedInvoiceResult, ParsedInvoiceItem } from '../services/GoogleAIService';
import CameraBarcodeScannerModal from './CameraBarcodeScannerModal';

interface SmartInvoiceScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingProducts: Product[];
  categoriesList: string[];
  currency: string;
  onBulkAddProducts: (
    productsToAdd: Array<{
      name: string;
      barcode: string;
      costPrice: number;
      sellingPrice: number;
      stock: number;
      minStock: number;
      category: string;
    }>,
    purchaseMetadata?: {
      supplierName?: string;
      invoiceNumber?: string;
      totalAmount?: number;
      recordAsExpense?: boolean;
    }
  ) => void;
}

export default function SmartInvoiceScannerModal({
  isOpen,
  onClose,
  existingProducts,
  categoriesList,
  currency,
  onBulkAddProducts,
}: SmartInvoiceScannerModalProps) {
  const [selectedFileUrl, setSelectedFileUrl] = useState<string | null>(null);
  const [selectedFileType, setSelectedFileType] = useState<'image' | 'pdf' | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileSize, setSelectedFileSize] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [parsedData, setParsedData] = useState<ParsedInvoiceResult | null>(null);
  const [editableItems, setEditableItems] = useState<ParsedInvoiceItem[]>([]);
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [recordAsExpense, setRecordAsExpense] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeBarcodeRowIndex, setActiveBarcodeRowIndex] = useState<number | null>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const formatFileSize = (bytes: number) => {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const resetFileSelection = () => {
    setSelectedFileUrl(null);
    setSelectedFileType(null);
    setSelectedFileName('');
    setSelectedFileSize(0);
    setParsedData(null);
    setEditableItems([]);
    setErrorMsg('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  };

  const handleFileSelected = (file: File, forcedKind?: 'image' | 'pdf') => {
    setErrorMsg('');
    const maxBytes = 15 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg('حجم الملف كبير جداً (الحد الأقصى 15 ميجابايت). يرجى ضغط الملف أو اختيار نسخة أصغر.');
      soundManager.playWarningBeep();
      return;
    }

    const isPdf =
      forcedKind === 'pdf' ||
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    const resolvedMime = isPdf ? 'application/pdf' : file.type || 'image/jpeg';

    setSelectedFileType(isPdf ? 'pdf' : 'image');
    setSelectedFileName(file.name || (isPdf ? 'invoice.pdf' : 'invoice.jpg'));
    setSelectedFileSize(file.size || 0);

    const reader = new FileReader();
    reader.onload = async (e) => {
      const base64 = e.target?.result as string;
      setSelectedFileUrl(base64);
      processInvoiceFile(base64, resolvedMime, isPdf);
    };
    reader.onerror = () => {
      setErrorMsg('تعذر قراءة الملف المختار من الجهاز.');
      soundManager.playWarningBeep();
    };
    reader.readAsDataURL(file);
  };

  const processInvoiceFile = async (base64: string, mimeType: string, isPdf: boolean) => {
    setIsProcessing(true);
    setErrorMsg('');
    setParsedData(null);
    setEditableItems([]);
    soundManager.playScanBeep();

    try {
      const result = await parseInvoiceImageWithGemini(base64, mimeType, categoriesList);
      setParsedData(result);
      setSupplierName(result.supplierName || '');
      setInvoiceNumber(result.invoiceNumber || `INV-${Math.floor(10000 + Math.random() * 90000)}`);
      setInvoiceDate(result.invoiceDate || new Date().toISOString().split('T')[0]);

      // Assign unique random barcodes for rows that don't have one
      const preparedItems = result.items.map((it) => {
        let code = it.barcode?.trim();
        if (!code) {
          // Check if already exists in system by name
          const existing = existingProducts.find(
            p => p.isDeleted !== true && p.name.trim().toLowerCase() === it.name.trim().toLowerCase()
          );
          if (existing) {
            code = existing.barcode;
          } else {
            code = Math.floor(100000000000 + Math.random() * 900000000000).toString();
          }
        }
        return {
          ...it,
          barcode: code
        };
      });

      setEditableItems(preparedItems);
      if (result.success) {
        soundManager.playSuccessChime();
      } else {
        setErrorMsg(result.notes || (isPdf ? 'تعذر استخراج الأصناف من ملف PDF تلقائياً.' : 'تعذر تحليل صورة الفاتورة تلقائياً.'));
        soundManager.playWarningBeep();
      }
    } catch (err: any) {
      console.error('Invoice parsing error:', err);
      setErrorMsg(
        isPdf
          ? 'تعذر تحليل ملف PDF، يرجى المحاولة بملف آخر أو إدخال الأصناف يدوياً.'
          : 'تعذر تحليل صورة الفاتورة، يرجى المحاولة مرة أخرى أو إدخال الأصناف يدوياً.'
      );
      soundManager.playWarningBeep();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpdateItem = (index: number, field: keyof ParsedInvoiceItem, value: any) => {
    setEditableItems(prev => {
      const updated = [...prev];
      const item = { ...updated[index], [field]: value };
      if (field === 'costPrice' || field === 'quantity') {
        item.total = (Number(item.costPrice) || 0) * (Number(item.quantity) || 0);
      }
      updated[index] = item;
      return updated;
    });
  };

  const handleDeleteItem = (index: number) => {
    soundManager.playWarningBeep();
    setEditableItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleAddNewItem = () => {
    soundManager.playScanBeep();
    const newItem: ParsedInvoiceItem = {
      name: '',
      quantity: 1,
      costPrice: 0,
      sellingPrice: 0,
      category: categoriesList[0] || 'إكسسوارات',
      barcode: Math.floor(100000000000 + Math.random() * 900000000000).toString(),
      total: 0
    };
    setEditableItems(prev => [...prev, newItem]);
  };

  const handleGenerateBarcodeForRow = (index: number) => {
    soundManager.playScanBeep();
    const newBarcode = Math.floor(100000000000 + Math.random() * 900000000000).toString();
    handleUpdateItem(index, 'barcode', newBarcode);
  };

  const handleScanBarcodeSuccess = (scanned: string) => {
    if (activeBarcodeRowIndex !== null) {
      handleUpdateItem(activeBarcodeRowIndex, 'barcode', scanned);
    }
    setShowBarcodeScanner(false);
    setActiveBarcodeRowIndex(null);
  };

  // Calculations
  const totalInvoiceSum = editableItems.reduce(
    (sum, it) => sum + ((Number(it.costPrice) || 0) * (Number(it.quantity) || 0)), 
    0
  );
  const totalPiecesCount = editableItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);

  const handleConfirmAndImport = () => {
    if (editableItems.length === 0) {
      setErrorMsg('لا توجد أصناف في الجدول للاعتماد!');
      soundManager.playWarningBeep();
      return;
    }

    // Validation
    for (let i = 0; i < editableItems.length; i++) {
      const it = editableItems[i];
      if (!it.name.trim()) {
        setErrorMsg(`السطر رقم ${i + 1}: اسم الصنف مطلوب!`);
        soundManager.playWarningBeep();
        return;
      }
      if (!it.barcode?.trim()) {
        setErrorMsg(`السطر رقم ${i + 1}: الباركود مطلوب!`);
        soundManager.playWarningBeep();
        return;
      }
    }

    const payload = editableItems.map(it => ({
      name: it.name.trim(),
      barcode: (it.barcode || '').trim(),
      costPrice: Number(it.costPrice) || 0,
      sellingPrice: Number(it.sellingPrice) || Math.round((Number(it.costPrice) || 0) * 1.3),
      stock: Number(it.quantity) || 1,
      minStock: 2,
      category: it.category || 'إكسسوارات'
    }));

    onBulkAddProducts(payload, {
      supplierName: supplierName.trim() || undefined,
      invoiceNumber: invoiceNumber.trim() || undefined,
      totalAmount: totalInvoiceSum,
      recordAsExpense
    });

    soundManager.playSuccessChime();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-5xl max-h-[94vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex justify-between items-center gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white leading-snug">
                  استخراج الأصناف الذكي من الفاتورة
                </h2>
                <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-md whitespace-nowrap">
                  صور و PDF
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                صوّر فاتورة المشتريات أو ارفع صورة / ملف PDF لاستخراج كافة الأصناف والأسعار تلقائياً
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Upload / Capture Section */}
          {!selectedFileUrl ? (
            <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 sm:p-10 text-center bg-slate-50/50 hover:bg-slate-50 transition space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <Camera className="w-8 h-8" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-bold text-slate-900">
                  التقط صورة الفاتورة أو ارفع ملف صورة أو PDF
                </h3>
                <p className="text-xs text-slate-500">
                  يدعم فواتير المشتريات الورقية، ملفات PDF متعددة الصفحات، وفواتير الموزعين المطبوعة واليدوية
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-2">
                <input
                  type="file"
                  ref={cameraInputRef}
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileSelected(e.target.files[0], 'image');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-5 py-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20 transition flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <Camera className="w-4 h-4" />
                  <span>تصوير بكاميرا الهاتف</span>
                </button>

                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png, image/jpeg, image/webp"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileSelected(e.target.files[0], 'image');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-3 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <Upload className="w-4 h-4" />
                  <span>اختيار صورة من المعرض</span>
                </button>

                <input
                  type="file"
                  ref={pdfInputRef}
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileSelected(e.target.files[0], 'pdf');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="px-5 py-3 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-600/20 transition flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <FileText className="w-4 h-4" />
                  <span>استخراج من ملف PDF</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top Controls when file selected */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-100 rounded-xl border border-slate-200 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  {selectedFileType === 'pdf' ? (
                    <div className="w-10 h-10 rounded-lg bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                  ) : (
                    <img
                      src={selectedFileUrl}
                      alt={selectedFileName}
                      className="w-10 h-10 rounded-lg object-cover border border-slate-300 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 truncate max-w-[180px] sm:max-w-[280px]">
                      {selectedFileName || (selectedFileType === 'pdf' ? 'ملف فاتورة PDF' : 'صورة الفاتورة')}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-[10px] font-bold text-slate-500 font-mono">
                        {selectedFileType === 'pdf' ? 'PDF' : 'IMAGE'}{selectedFileSize > 0 ? ` · ${formatFileSize(selectedFileSize)}` : ''}
                      </span>
                      {isProcessing ? (
                        <span className="text-blue-700 font-bold bg-blue-100 px-2 py-0.5 rounded-md text-[10px] flex items-center gap-1">
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>جاري التحليل...</span>
                        </span>
                      ) : parsedData?.success ? (
                        <span className="text-emerald-700 font-bold bg-emerald-100 px-2 py-0.5 rounded-md text-[10px] flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>تم الاستخراج بنجاح</span>
                        </span>
                      ) : parsedData ? (
                        <span className="text-amber-700 font-bold bg-amber-100 px-2 py-0.5 rounded-md text-[10px] flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          <span>جاهز للتعديل اليدوي</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetFileSelection}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition cursor-pointer flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                    <span>رفع فاتورة أخرى</span>
                  </button>
                </div>
              </div>

              {/* Processing Loader */}
              {isProcessing && (
                <div className="p-8 text-center bg-slate-900 text-white rounded-2xl space-y-4 shadow-xl border border-slate-800">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
                    <Sparkles className="w-7 h-7 animate-spin" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-bold text-white">
                      {selectedFileType === 'pdf'
                        ? 'جاري قراءة صفحات PDF واستخراج الأصناف بالذكاء الاصطناعي...'
                        : 'جاري تحليل بنود الفاتورة بالذكاء الاصطناعي...'}
                    </h4>
                    <p className="text-xs text-slate-400">
                      يتم استخراج أسماء السلع والكميات وأسعار التكلفة والتصنيف تلقائياً
                    </p>
                  </div>
                </div>
              )}

              {/* Invoice Meta Bar */}
              {!isProcessing && editableItems.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      اسم المورد / المحل:
                    </label>
                    <input
                      type="text"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      placeholder="مثال: شركة البركة للمستلزمات"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5 text-blue-600" />
                      رقم الفاتورة:
                    </label>
                    <input
                      type="text"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      placeholder="INV-1234"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-blue-600" />
                      تاريخ الفاتورة:
                    </label>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Items Table */}
              {!isProcessing && editableItems.length > 0 && (
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-emerald-600" />
                      <span>الأصناف المستخرجة من الفاتورة ({editableItems.length} صنف)</span>
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddNewItem}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة صنف آخر</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-2xl shadow-xs">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-3">#</th>
                          <th className="p-3 min-w-[200px]">اسم السلعة / الموديل</th>
                          <th className="p-3 min-w-[160px]">الباركود</th>
                          <th className="p-3 min-w-[120px]">التصنيف</th>
                          <th className="p-3 min-w-[80px]">الكمية</th>
                          <th className="p-3 min-w-[110px]">سعر التكلفة</th>
                          <th className="p-3 min-w-[110px]">سعر البيع المقترح</th>
                          <th className="p-3 min-w-[100px]">الإجمالي</th>
                          <th className="p-3 text-center">حذف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {editableItems.map((item, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 transition">
                            <td className="p-3 text-slate-400 font-mono font-bold text-center">
                              {idx + 1}
                            </td>

                            <td className="p-2">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => handleUpdateItem(idx, 'name', e.target.value)}
                                placeholder="اسم الصنف..."
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-blue-500"
                              />
                            </td>

                            <td className="p-2">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={item.barcode || ''}
                                  onChange={(e) => handleUpdateItem(idx, 'barcode', e.target.value)}
                                  placeholder="الباركود..."
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-[11px] text-slate-900 focus:bg-white focus:ring-1 focus:ring-blue-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleGenerateBarcodeForRow(idx)}
                                  title="توليد باركود تلقائي"
                                  className="p-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg shrink-0 cursor-pointer"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveBarcodeRowIndex(idx);
                                    setShowBarcodeScanner(true);
                                  }}
                                  title="مسح بالكاميرا"
                                  className="p-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg shrink-0 cursor-pointer"
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>

                            <td className="p-2">
                              <select
                                value={item.category}
                                onChange={(e) => handleUpdateItem(idx, 'category', e.target.value)}
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-slate-800 font-bold focus:bg-white focus:ring-1 focus:ring-blue-500"
                              >
                                {categoriesList.map(cat => (
                                  <option key={cat} value={cat}>{cat}</option>
                                ))}
                              </select>
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => handleUpdateItem(idx, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono font-bold text-center text-slate-900 focus:bg-white focus:ring-1 focus:ring-blue-500"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                min="0"
                                value={item.costPrice || ''}
                                onChange={(e) => handleUpdateItem(idx, 'costPrice', Math.max(0, parseFloat(e.target.value) || 0))}
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono font-bold text-slate-900 focus:bg-white focus:ring-1 focus:ring-blue-500"
                              />
                            </td>

                            <td className="p-2">
                              <input
                                type="number"
                                min="0"
                                value={item.sellingPrice || ''}
                                onChange={(e) => handleUpdateItem(idx, 'sellingPrice', Math.max(0, parseFloat(e.target.value) || 0))}
                                className="w-full bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1.5 font-mono font-bold text-emerald-800 focus:bg-white focus:ring-1 focus:ring-emerald-500"
                              />
                            </td>

                            <td className="p-3 font-mono font-bold text-slate-900">
                              {((Number(item.costPrice) || 0) * (Number(item.quantity) || 0)).toLocaleString()} {currency}
                            </td>

                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(idx)}
                                className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                                title="حذف السطر"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary & Actions */}
                  <div className="p-4 bg-slate-900 text-white rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-4 text-xs font-bold text-slate-300">
                        <span>إجمالي الأصناف: <strong className="text-white">{editableItems.length}</strong></span>
                        <span>إجمالي القطع: <strong className="text-white">{totalPiecesCount} قطعة</strong></span>
                      </div>
                      <div className="text-lg sm:text-xl font-black text-emerald-400 font-mono">
                        مجموع تكلفة الفاتورة: {totalInvoiceSum.toLocaleString()} {currency}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none bg-slate-800/80 px-3 py-2 rounded-xl border border-slate-700">
                        <input
                          type="checkbox"
                          checked={recordAsExpense}
                          onChange={(e) => setRecordAsExpense(e.target.checked)}
                          className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span>تسجيل قيد مشتريات بالصندوق</span>
                      </label>

                      <button
                        type="button"
                        onClick={handleConfirmAndImport}
                        className="px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>اعتماد وإدخال الكل للمخزن ({editableItems.length} صنف)</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      {/* Barcode Camera Modal */}
      {showBarcodeScanner && (
        <CameraBarcodeScannerModal
          isOpen={showBarcodeScanner}
          onClose={() => {
            setShowBarcodeScanner(false);
            setActiveBarcodeRowIndex(null);
          }}
          onScanSuccess={handleScanBarcodeSuccess}
        />
      )}
    </div>
  );
}
