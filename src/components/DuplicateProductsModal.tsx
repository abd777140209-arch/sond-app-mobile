import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Copy,
  Trash2,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Barcode,
  Package,
  GitMerge,
  Sparkles,
} from 'lucide-react';
import { Product } from '../types';
import { soundManager } from '../utils/sound';
import { DuplicateGroup } from '../utils/duplicateDetection';

export type { DuplicateGroup };

interface DuplicateProductsModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: DuplicateGroup[];
  currency: string;
  isPrivacyMode?: boolean;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onMergeGroup: (keepProduct: Product, removeProducts: Product[]) => void;
}

export default function DuplicateProductsModal({
  isOpen,
  onClose,
  groups,
  currency,
  isPrivacyMode = false,
  onEditProduct,
  onDeleteProduct,
  onMergeGroup,
}: DuplicateProductsModalProps) {
  const [confirmMergeKey, setConfirmMergeKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'exact' | 'similar'>('all');

  const exactGroups = useMemo(() => groups.filter((g) => g.isExact), [groups]);
  const similarGroups = useMemo(() => groups.filter((g) => !g.isExact), [groups]);
  const visibleGroups = useMemo(() => {
    if (filterTab === 'exact') return exactGroups;
    if (filterTab === 'similar') return similarGroups;
    return groups;
  }, [filterTab, groups, exactGroups, similarGroups]);

  if (!isOpen) return null;

  const totalDuplicateItems = groups.reduce((acc, g) => acc + g.items.length, 0);
  const exactItemsCount = exactGroups.reduce((acc, g) => acc + g.items.length, 0);
  const similarItemsCount = similarGroups.reduce((acc, g) => acc + g.items.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex justify-between items-center gap-3 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500 text-slate-950 shrink-0">
              <Copy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white">
                  مراجعة الأصناف المكررة والمتشابهة بالمخزن
                </h2>
                <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-md font-mono">
                  {groups.length} مجموعات · {totalDuplicateItems} صنف
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                كشف ذكي للتطابق التام بالاسم أو الباركود، بالإضافة للأصناف المتشابهة أو المنسوخة بفروقات بسيطة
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

        {/* Filter Tabs */}
        {groups.length > 0 && (
          <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  filterTab === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                الكل ({groups.length} مجموعات · {totalDuplicateItems})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('exact')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  filterTab === 'exact'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                تطابق تام ({exactGroups.length} · {exactItemsCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('similar')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  filterTab === 'similar'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                متشابهة محتملة ({similarGroups.length} · {similarItemsCount})
              </button>
            </div>
            <span className="text-[11px] text-slate-500 font-bold">
              يتم استبعاد اختلافات أرقام الموديلات لحماية الأصناف المختلفة
            </span>
          </div>
        )}

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50/70">
          {visibleGroups.length === 0 ? (
            <div className="py-14 text-center space-y-2.5">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                {groups.length === 0
                  ? 'لا توجد أصناف مكررة حالياً'
                  : 'لا توجد مجموعات ضمن هذا التبويب'}
              </h3>
              <p className="text-xs text-slate-500">
                {groups.length === 0
                  ? 'جميع أسماء الأصناف ورموز الباركود في المخزن فريدة ومنظمة.'
                  : 'جرّب اختيار تبويب آخر لمراجعة بقية المجموعات.'}
              </p>
            </div>
          ) : (
            visibleGroups.map((group) => {
              const totalGroupStock = group.items.reduce((s, p) => s + (p.stock || 0), 0);
              const isSimilar = !group.isExact;
              const reasonText =
                group.reason === 'both'
                  ? 'تطابق بالاسم والباركود'
                  : group.reason === 'barcode'
                    ? 'تطابق بالباركود'
                    : group.reason === 'name'
                      ? 'تطابق بالاسم'
                      : group.matchDetail || 'تشابه كبير في الاسم';

              return (
                <div
                  key={group.id}
                  className={`bg-white rounded-2xl border shadow-xs overflow-hidden ${
                    isSimilar ? 'border-indigo-200' : 'border-amber-200'
                  }`}
                >
                  {/* Group Header */}
                  <div
                    className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                      isSimilar
                        ? 'bg-indigo-50 border-indigo-100'
                        : 'bg-amber-50 border-amber-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isSimilar ? (
                        <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                        {group.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-md bg-white border ${
                          isSimilar
                            ? 'border-indigo-200 text-indigo-800'
                            : 'border-amber-200 text-amber-800'
                        }`}
                      >
                        {reasonText}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono">
                        {group.items.length} نسخ · إجمالي الكمية: {totalGroupStock}
                      </span>
                    </div>
                  </div>

                  {/* Group Items */}
                  <div className="divide-y divide-slate-100">
                    {group.items.map((item) => {
                      const others = group.items.filter((other) => other.id !== item.id);
                      const mergeKey = `${group.id}:${item.id}`;
                      const isConfirmingMerge = confirmMergeKey === mergeKey;
                      const isConfirmingDelete = confirmDeleteId === item.id;

                      return (
                        <div
                          key={item.id}
                          className="p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                <Package className="w-5 h-5" />
                              </div>
                            )}

                            <div className="min-w-0 space-y-1">
                              <div className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                {item.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono">
                                <span className="inline-flex items-center gap-1">
                                  <Barcode className="w-3 h-3 text-slate-400" />
                                  {item.barcode}
                                </span>
                                <span className="inline-flex items-center gap-1 font-sans font-bold text-slate-600">
                                  <Layers className="w-3 h-3 text-slate-400" />
                                  {item.category || 'عام'}
                                </span>
                                <span className="font-bold text-blue-700">
                                  الكمية: {item.stock}
                                </span>
                                <span>
                                  التكلفة: {isPrivacyMode ? '***' : item.costPrice.toLocaleString()} {currency}
                                </span>
                                <span className="text-emerald-700 font-bold">
                                  البيع: {item.sellingPrice.toLocaleString()} {currency}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Row Actions */}
                          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                            {isConfirmingMerge ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMergeGroup(item, others);
                                    setConfirmMergeKey(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition"
                                >
                                  تأكيد الدمج ({totalGroupStock})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmMergeKey(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playScanBeep();
                                  setConfirmDeleteId(null);
                                  setConfirmMergeKey(mergeKey);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                                title="الإبقاء على هذا الصنف وجمع كميات النسخ الأخرى داخله وحذف المكررة"
                              >
                                <GitMerge className="w-3.5 h-3.5" />
                                <span>إبقاء ودمج الكمية</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playScanBeep();
                                onEditProduct(item);
                              }}
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer transition"
                              title="تعديل الصنف"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteProduct(item.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                                >
                                  لا
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playWarningBeep();
                                  setConfirmMergeKey(null);
                                  setConfirmDeleteId(item.id);
                                }}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer transition"
                                title="حذف هذه النسخة"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-white border-t border-slate-200 flex justify-between items-center text-xs shrink-0">
          <span className="text-slate-500">
            عند الدمج يتم جمع كميات المخزون من النسخ المكررة داخل الصنف المختار وحذف الباقي.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer transition"
          >
            إغلاق
          </button>
        </div>
      </motion.div>
    </div>
  );
}
