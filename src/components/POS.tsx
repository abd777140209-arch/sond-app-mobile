/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  ShieldCheck,
  Barcode,
  X,
  AlertCircle,
  FileText,
  Mic,
  Camera,
  Printer,
  AlertTriangle,
  Zap,
  Image as ImageIcon,
  CheckCircle2,
  Paperclip,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelBottom,
  ChevronDown,
  ChevronUp,
  Undo2,
  Tag,
  RotateCcw,
  Package,
  Smartphone,
  Headphones,
  Wrench,
  Cpu,
  LayoutGrid,
  List,
  TrendingUp,
  Receipt,
  ShoppingBag,
  Coins,
  Sun,
  Moon
} from 'lucide-react';
import { Product, Customer, Invoice, InvoiceItem, SystemSettings } from '../types';
import { soundManager } from '../utils/sound';
import { PAYMENT_METHODS, PaymentMethodKey } from '../utils/paymentMethods';
import { compressImageFile } from '../utils/imageCompress';
import VoicePOSModal from './VoicePOSModal';
import BarcodeScannerModal from './BarcodeScannerModal';
import BarcodeLabelPrinterModal from './BarcodeLabelPrinterModal';
import TypoGuardModal, { TypoGuardDetails } from './TypoGuardModal';
import { findProductByScannedBarcode } from '../utils/barcodeMatcher';
import { showToast } from '../utils/toast';

interface POSProps {
  products: Product[];
  customers: Customer[];
  invoices?: Invoice[];
  onCompleteSale: (invoice: Omit<Invoice, 'id' | 'invoiceNumber'>) => void;
  onUpdateProduct?: (product: Product) => void;
  onToggleTheme?: () => void;
  isLightTheme?: boolean;
  currency: string;
  storeName?: string;
  settings?: SystemSettings;
  preloadedItems?: Array<{ product: Product; quantity: number }>;
  onClearPreloadedItems?: () => void;
}

const DEFAULT_CATEGORIES = ['أجهزة', 'إكسسوارات', 'قطع صيانة', 'برمجيات', 'أخرى'];

function CategoryFallbackIcon({ category, className = 'w-7 h-7' }: { category?: string; className?: string }) {
  const cat = (category || '').toLowerCase();
  if (cat.includes('أجهزة') || cat.includes('هاتف') || cat.includes('جوال') || cat.includes('لاب')) {
    return <Smartphone className={className} />;
  }
  if (cat.includes('إكسسوار') || cat.includes('سماعة') || cat.includes('شاحن')) {
    return <Headphones className={className} />;
  }
  if (cat.includes('صيانة') || cat.includes('قطع') || cat.includes('غيار')) {
    return <Wrench className={className} />;
  }
  if (cat.includes('برمج') || cat.includes('تطبيق')) {
    return <Cpu className={className} />;
  }
  return <Package className={className} />;
}

export default function POS({
  products,
  customers,
  invoices = [],
  onCompleteSale,
  onUpdateProduct,
  onToggleTheme,
  isLightTheme = true,
  currency,
  storeName = 'سند',
  settings,
  preloadedItems,
  onClearPreloadedItems
}: POSProps) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<InvoiceItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discountInput, setDiscountInput] = useState<number>(0);
  const [cashTenderedInput, setCashTenderedInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKey>('cash');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [proofImage, setProofImage] = useState<string>('');
  const [selectedProofModalImage, setSelectedProofModalImage] = useState<string | null>(null);
  const [posError, setPosError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('الكل');
  const [catalogViewMode, setCatalogViewMode] = useState<'grid' | 'list'>('grid');

  // Persisted Cart Layout Controls (Position: bottom/side, View: normal/expanded/collapsed)
  const [cartPosition, setCartPosition] = useState<'bottom' | 'side'>(() => {
    try {
      const saved = localStorage.getItem('sanad_pos_cart_position');
      return saved === 'side' ? 'side' : 'bottom';
    } catch {
      return 'bottom';
    }
  });
  const [cartViewMode, setCartViewMode] = useState<'normal' | 'expanded' | 'collapsed'>(() => {
    try {
      const saved = localStorage.getItem('sanad_pos_cart_view_mode');
      return saved === 'expanded' || saved === 'collapsed' ? saved : 'normal';
    } catch {
      return 'normal';
    }
  });
  const lastOpenCartModeRef = useRef<'normal' | 'expanded'>('normal');
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [clearedCartSnapshot, setClearedCartSnapshot] = useState<{
    cart: InvoiceItem[];
    discountInput: number;
    cashTenderedInput: string;
    selectedCustomerId: string;
    paymentMethod: PaymentMethodKey;
    referenceNumber: string;
    proofImage: string;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('sanad_pos_cart_position', cartPosition);
    } catch {
      // ignore storage errors
    }
  }, [cartPosition]);

  useEffect(() => {
    try {
      localStorage.setItem('sanad_pos_cart_view_mode', cartViewMode);
    } catch {
      // ignore storage errors
    }
    if (cartViewMode !== 'collapsed') {
      lastOpenCartModeRef.current = cartViewMode;
    }
  }, [cartViewMode]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const proofFileInputRef = useRef<HTMLInputElement>(null);
  const productPhotoInputRef = useRef<HTMLInputElement>(null);
  const [photoTargetProductId, setPhotoTargetProductId] = useState<string | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // Live clock for top header
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Handle proof/deposit image upload and compress
  const handleProofImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, { maxDim: 720, quality: 0.68 });
      setProofImage(compressed);
      soundManager.playSuccessChime();
    } catch (err) {
      setPosError(err instanceof Error ? `⚠️ ${err.message}` : '⚠️ تعذر إرفاق صورة السند');
    }
  };

  // Direct quick photo upload for any product right from POS
  const handleQuickProductPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = photoTargetProductId;
    setPhotoTargetProductId(null);
    if (!file || !targetId || !onUpdateProduct) return;

    const targetProduct = products.find(p => p.id === targetId);
    if (!targetProduct) return;

    try {
      const compressed = await compressImageFile(file, { maxDim: 420, quality: 0.78 });
      onUpdateProduct({ ...targetProduct, imageUrl: compressed });
      soundManager.playSuccessChime();
      showToast(`تم تحديث صورة "${targetProduct.name}" بنجاح`, 'success');
    } catch (err) {
      soundManager.playWarningBeep();
      showToast(err instanceof Error ? err.message : 'تعذر حفظ صورة المنتج', 'warning');
    }
  };

  // Dynamic Currency Selector State
  const activeCurrencies = settings?.currencies && settings.currencies.length > 0
    ? settings.currencies
    : [
        { id: 'YER', code: 'YER', name: 'الريال اليمني', symbol: 'ر.ي', exchangeRate: 1, isBase: true },
        { id: 'SAR', code: 'SAR', name: 'الريال السعودي', symbol: 'ر.س', exchangeRate: 140, isBase: false },
        { id: 'USD', code: 'USD', name: 'الدولار الأمريكي', symbol: '$', exchangeRate: 530, isBase: false },
      ];

  const [saleCurrencySymbol, setSaleCurrencySymbol] = useState<string>(
    settings?.selectedCurrencySymbol || settings?.currency || currency || 'ر.ي'
  );

  // Modal Visibility States
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showLabelPrinterModal, setShowLabelPrinterModal] = useState(false);

  // Typo Guard State
  const [typoGuardModalOpen, setTypoGuardModalOpen] = useState(false);
  const [typoGuardDetails, setTypoGuardDetails] = useState<TypoGuardDetails | null>(null);

  // Credit Limit Blocking Alert State
  const [creditLimitModalOpen, setCreditLimitModalOpen] = useState(false);
  const [creditLimitBlockedInfo, setCreditLimitBlockedInfo] = useState<{
    customer: Customer;
    currentDebt: number;
    cartTotal: number;
    projectedDebt: number;
    creditLimit: number;
    exceededAmount: number;
  } | null>(null);

  // Filter out soft-deleted items
  const activeProducts = useMemo(() => products.filter(p => p.isDeleted !== true), [products]);
  const activeCustomers = useMemo(() => customers.filter(c => c.isDeleted !== true && c.isActive !== false), [customers]);

  // Dynamic category tabs combining saved sanad_categories + active product categories
  const categoriesList = useMemo(() => {
    let saved: string[] = [];
    try {
      const raw = localStorage.getItem('sanad_categories');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) saved = parsed;
      }
    } catch {
      // ignore storage errors
    }
    const base = saved.length > 0 ? saved : DEFAULT_CATEGORIES;
    const fromProducts = activeProducts
      .map(p => (p.category || '').trim())
      .filter(Boolean);
    return ['الكل', ...Array.from(new Set([...base, ...fromProducts]))];
  }, [activeProducts]);

  // Product lookup map by id for thumbnails in cart
  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    activeProducts.forEach(p => map.set(p.id, p));
    return map;
  }, [activeProducts]);

  // Live Today KPIs & Top Selling Products from actual invoices
  const { todaySalesTotal, todayOrdersCount, todayItemsSold, topProducts } = useMemo(() => {
    const todayStr = new Date().toDateString();
    let sales = 0;
    let orders = 0;
    let itemsCount = 0;
    const productStats = new Map<string, { name: string; qty: number; revenue: number }>();

    invoices.forEach(inv => {
      if (inv.status === 'refunded') return;
      const invDate = new Date(inv.date);
      const isToday = !isNaN(invDate.getTime()) && invDate.toDateString() === todayStr;

      if (isToday) {
        sales += inv.finalAmount || 0;
        orders += 1;
        (inv.items || []).forEach(it => {
          itemsCount += it.quantity || 0;
        });
      }

      (inv.items || []).forEach(it => {
        const key = it.productId || it.name;
        const current = productStats.get(key) || { name: it.name, qty: 0, revenue: 0 };
        current.qty += it.quantity || 0;
        current.revenue += it.total || 0;
        productStats.set(key, current);
      });
    });

    const sortedTop = Array.from(productStats.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 4);

    return {
      todaySalesTotal: sales,
      todayOrdersCount: orders,
      todayItemsSold: itemsCount,
      topProducts: sortedTop
    };
  }, [invoices]);

  // Auto focus barcode scanner input on mount
  useEffect(() => {
    if (barcodeInputRef.current) {
      barcodeInputRef.current.focus();
    }
  }, []);

  // Load items transferred from Diagnostic / external screens
  useEffect(() => {
    if (preloadedItems && preloadedItems.length > 0) {
      let addedCount = 0;
      preloadedItems.forEach(({ product, quantity }) => {
        if (product && product.stock > 0) {
          addProductToCart(product, Math.min(quantity || 1, product.stock));
          addedCount++;
        }
      });
      if (addedCount > 0) {
        showToast(`تم إدراج (${addedCount}) صنف إلى سلة المبيعات مباشرة`, 'success');
      }
      onClearPreloadedItems?.();
    }
  }, [preloadedItems]);

  // Handle manual or scanned barcode submission
  const handleBarcodeSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const rawBarcode = barcodeInput.trim();
    if (!rawBarcode) return;

    const matchedProduct = findProductByScannedBarcode(activeProducts, rawBarcode);
    if (matchedProduct) {
      addProductToCart(matchedProduct);
      setBarcodeInput('');
      setPosError('');
    } else {
      soundManager.playWarningBeep();
      setPosError(`⚠️ لم يتم العثور على سلعة بالباركود: ${rawBarcode}`);
    }
  };

  const addProductToCart = (product: Product, quantityToAdd = 1) => {
    soundManager.playScanBeep();
    if (product.stock <= 0) {
      setPosError(`⚠️ المنتج "${product.name}" غير متوفر حالياً بالمستودع!`);
      soundManager.playWarningBeep();
      return;
    }

    setCart(prevCart => {
      const existingItem = prevCart.find(item => item.productId === product.id);

      if (existingItem) {
        const newQty = existingItem.quantity + quantityToAdd;
        if (newQty > product.stock) {
          setPosError(`⚠️ عذراً، الكمية المطلوبة تتجاوز المخزون المتوفر في المستودع (${product.stock} حبات).`);
          soundManager.playWarningBeep();
          return prevCart;
        }
        setPosError('');
        return prevCart.map(item =>
          item.productId === product.id
            ? { ...item, quantity: newQty, total: newQty * item.sellingPrice }
            : item
        );
      } else {
        setPosError('');
        return [
          ...prevCart,
          {
            productId: product.id,
            name: product.name,
            quantity: quantityToAdd,
            sellingPrice: product.sellingPrice,
            total: product.sellingPrice * quantityToAdd,
            barcode: product.barcode
          }
        ];
      }
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    soundManager.playScanBeep();
    const targetProduct = activeProducts.find(p => p.id === productId);
    if (!targetProduct) return;

    const currentItem = cart.find(i => i.productId === productId);
    if (!currentItem) return;

    const newQty = currentItem.quantity + delta;

    // Typo Guard check if quantity > 50
    if (newQty > 50 && delta > 0) {
      soundManager.playWarningBeep();
      setTypoGuardDetails({
        title: 'درع حماية الأخطاء: كمية كبيرة جداً',
        itemName: currentItem.name,
        expectedValue: currentItem.quantity,
        enteredValue: newQty,
        reason: `الكمية المطلوب إضافتها كبيرة (${newQty} قطعة). هل أنت متأكد من صحة هذا الإدخال؟`,
        onConfirm: () => {
          applyQuantityChange(productId, newQty, targetProduct.stock);
        },
        onCancel: () => {}
      });
      setTypoGuardModalOpen(true);
      return;
    }

    applyQuantityChange(productId, newQty, targetProduct.stock);
  };

  const applyQuantityChange = (productId: string, newQty: number, maxStock: number) => {
    setCart(prevCart => {
      return prevCart
        .map(item => {
          if (item.productId === productId) {
            if (newQty <= 0) return null;
            if (newQty > maxStock) {
              setPosError(`⚠️ الحد الأقصى المتوفر في المخزن هو ${maxStock} حبة.`);
              soundManager.playWarningBeep();
              return item;
            }
            return {
              ...item,
              quantity: newQty,
              total: newQty * item.sellingPrice
            };
          }
          return item;
        })
        .filter(Boolean) as InvoiceItem[];
    });
  };

  const handleEditItemPrice = (productId: string, newPrice: number) => {
    setCart(prevCart =>
      prevCart.map(item => {
        if (item.productId === productId) {
          const safePrice = Math.max(0, newPrice);
          return {
            ...item,
            sellingPrice: safePrice,
            total: safePrice * item.quantity
          };
        }
        return item;
      })
    );
  };

  const handleDiscountInputChange = (value: number) => {
    setDiscountInput(Math.max(0, value));
  };

  const removeCartItem = (productId: string) => {
    soundManager.playWarningBeep();
    setCart(prevCart => prevCart.filter(item => item.productId !== productId));
  };

  const clearCart = (withUndo = false) => {
    if (withUndo && cart.length > 0) {
      setClearedCartSnapshot({
        cart: [...cart],
        discountInput,
        cashTenderedInput,
        selectedCustomerId,
        paymentMethod,
        referenceNumber,
        proofImage,
      });
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setClearedCartSnapshot(null);
      }, 6500);
    } else if (!withUndo) {
      setClearedCartSnapshot(null);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    }
    soundManager.playWarningBeep();
    setCart([]);
    setDiscountInput(0);
    setCashTenderedInput('');
    setSelectedCustomerId('');
    setPaymentMethod('cash');
    setReferenceNumber('');
    setProofImage('');
    if (proofFileInputRef.current) proofFileInputRef.current.value = '';
    setPosError('');
    setConfirmClearCart(false);
  };

  const restoreClearedCart = () => {
    if (!clearedCartSnapshot) return;
    soundManager.playSuccessChime();
    setCart(clearedCartSnapshot.cart);
    setDiscountInput(clearedCartSnapshot.discountInput);
    setCashTenderedInput(clearedCartSnapshot.cashTenderedInput);
    setSelectedCustomerId(clearedCartSnapshot.selectedCustomerId);
    setPaymentMethod(clearedCartSnapshot.paymentMethod);
    setReferenceNumber(clearedCartSnapshot.referenceNumber);
    setProofImage(clearedCartSnapshot.proofImage);
    setClearedCartSnapshot(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  };

  const toggleCartPosition = () => {
    soundManager.playScanBeep();
    setCartPosition(prev => (prev === 'side' ? 'bottom' : 'side'));
  };

  const toggleCartExpand = () => {
    soundManager.playScanBeep();
    setCartViewMode(prev => (prev === 'expanded' ? 'normal' : 'expanded'));
  };

  const toggleCartCollapse = () => {
    soundManager.playScanBeep();
    setConfirmClearCart(false);
    setCartViewMode(prev => (prev === 'collapsed' ? lastOpenCartModeRef.current : 'collapsed'));
  };

  // Calculations
  const cartSubtotal = cart.reduce((sum, item) => sum + item.total, 0);
  const cartTotal = Math.max(0, cartSubtotal - discountInput);
  const totalCartPieces = cart.reduce((sum, item) => sum + item.quantity, 0);

  const selectedCurrObj = activeCurrencies.find(c => c.symbol === saleCurrencySymbol || c.code === saleCurrencySymbol) || activeCurrencies[0];
  const selectedRate = selectedCurrObj?.exchangeRate && selectedCurrObj.exchangeRate > 0 ? selectedCurrObj.exchangeRate : 1;
  const convertedTotal = selectedCurrObj?.isBase ? cartTotal : cartTotal / selectedRate;

  const cashTenderedNum = parseFloat(cashTenderedInput) || 0;
  const cashChange = cashTenderedInput.trim() !== '' ? cashTenderedNum - cartTotal : null;

  const executeSaleCompletion = () => {
    if (paymentMethod === 'debt' && !selectedCustomerId) {
      soundManager.playWarningBeep();
      setPosError('⚠️ مبيعات الآجل (الذمم) تتطلب اختيار عميل مسجل من القائمة لتقييد الدين عليه!');
      return;
    }

    const selectedCustomer = activeCustomers.find(c => c.id === selectedCustomerId);
    const customerName = selectedCustomer ? selectedCustomer.name : 'عميل سفري / نقدي';

    onCompleteSale({
      customerId: selectedCustomerId || null,
      customerName: customerName,
      items: cart,
      totalAmount: cartSubtotal,
      discount: discountInput,
      finalAmount: cartTotal,
      type: paymentMethod === 'debt' ? 'debt' : 'cash',
      paymentMethod: paymentMethod,
      referenceNumber: referenceNumber.trim() || undefined,
      proofImage: proofImage || undefined,
      date: new Date().toISOString()
    });

    // Reset POS form
    setCart([]);
    setDiscountInput(0);
    setCashTenderedInput('');
    setSelectedCustomerId('');
    setPaymentMethod('cash');
    setReferenceNumber('');
    setProofImage('');
    if (proofFileInputRef.current) proofFileInputRef.current.value = '';
    setPosError('');
    setCreditLimitModalOpen(false);
    setCreditLimitBlockedInfo(null);
    soundManager.playSuccessChime();
  };

  const handleCheckout = () => {
    if (cart.length === 0) {
      soundManager.playWarningBeep();
      setPosError('⚠️ لا توجد أي سلع في سلة المبيعات لإتمام الفاتورة!');
      return;
    }

    if (paymentMethod === 'debt') {
      if (!selectedCustomerId) {
        soundManager.playWarningBeep();
        setPosError('⚠️ مبيعات الآجل (الذمم) تتطلب اختيار عميل مسجل من القائمة لتقييد الدين عليه!');
        return;
      }

      const selectedCustomer = activeCustomers.find(c => c.id === selectedCustomerId);
      if (selectedCustomer) {
        const currentDebt = selectedCustomer.totalDebt || 0;
        const projectedDebt = currentDebt + cartTotal;
        const limit = selectedCustomer.creditLimit;

        if (limit !== undefined && limit > 0 && projectedDebt > limit) {
          soundManager.playWarningBeep();
          setCreditLimitBlockedInfo({
            customer: selectedCustomer,
            currentDebt,
            cartTotal,
            projectedDebt,
            creditLimit: limit,
            exceededAmount: projectedDebt - limit
          });
          setCreditLimitModalOpen(true);
          return;
        }
      }
    }

    executeSaleCompletion();
  };

  // Keyboard Shortcuts Listener (F2, F4, ESC)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        soundManager.playScanBeep();
        if (barcodeInputRef.current) {
          barcodeInputRef.current.focus();
          barcodeInputRef.current.select();
        } else {
          document.getElementById('pos_search_input')?.focus();
        }
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (cart.length === 0) {
          soundManager.playWarningBeep();
          setPosError('⚠️ السلة فارغة! أضف أصنافاً أولاً للبيع السريع بـ F4.');
          return;
        }
        if (paymentMethod === 'debt' && !selectedCustomerId) {
          soundManager.playWarningBeep();
          setPosError('⚠️ مبيعات الآجل (الذمم) تتطلب اختيار عميل مسجل من القائمة لتقييد الدين عليه!');
          return;
        }
        soundManager.playScanBeep();
        if (paymentMethod !== 'debt') {
          setPaymentMethod('cash');
        }
        setTimeout(() => {
          handleCheckout();
        }, 50);
      } else if (e.key === 'Escape') {
        if (creditLimitModalOpen) {
          setCreditLimitModalOpen(false);
        } else if (showVoiceModal) {
          setShowVoiceModal(false);
        } else if (showScannerModal) {
          setShowScannerModal(false);
        } else if (showLabelPrinterModal) {
          setShowLabelPrinterModal(false);
        } else if (typoGuardModalOpen) {
          setTypoGuardModalOpen(false);
        } else if (cart.length > 0) {
          soundManager.playWarningBeep();
          clearCart();
          showToast('تم تفريغ سلة المبيعات (ESC)', 'info');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, creditLimitModalOpen, showVoiceModal, showScannerModal, showLabelPrinterModal, typoGuardModalOpen, selectedCustomerId, paymentMethod, cartTotal, cartSubtotal, discountInput]);

  // Filter products for quick selection grid
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter(p => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q));
      const matchesCategory = selectedCategory === 'الكل' || p.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [activeProducts, searchQuery, selectedCategory]);

  const formattedTime = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  const formattedDate = now.toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });
  const maxTopRevenue = topProducts.length > 0 ? Math.max(...topProducts.map(t => t.revenue), 1) : 1;

  return (
    <div id="pos_tab_view" className="space-y-3.5 pb-32 md:pb-10 dir-rtl" dir="rtl">
      {/* Hidden global file input for quick product photo attachment directly from POS */}
      <input
        ref={productPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleQuickProductPhotoUpload}
        className="hidden"
      />

      {/* 1. SOOTHING ROYAL AZURE COMMAND HEADER & TODAY'S KPI SUMMARY STRIP */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-sm space-y-3">
        <div className="rounded-xl bg-gradient-to-l from-blue-600 to-blue-700 text-white px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          {/* Store & Workstation Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black text-white truncate">
                نقطة البيع بالتجزئة — {storeName}
              </div>
              <p className="text-[11px] text-blue-100 font-medium flex items-center gap-1.5">
                <span>{formattedDate}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formattedTime}</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="hidden sm:inline">اختصارات: F2 بحث / F4 بيع سريع</span>
              </p>
            </div>
          </div>

          {/* Primary Tools */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                soundManager.playScanBeep();
                setShowVoiceModal(true);
              }}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-1.5 border border-white/20 active:scale-95 cursor-pointer transition whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>المساعد الصوتي</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.playScanBeep();
                setShowScannerModal(true);
              }}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-1.5 border border-white/20 cursor-pointer transition whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>مسح بالكاميرا</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.playScanBeep();
                setShowLabelPrinterModal(true);
              }}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-1.5 border border-white/20 cursor-pointer transition whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">طباعة الملصقات</span>
              <span className="sm:hidden">ملصقات</span>
            </button>

            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title={isLightTheme ? 'التبديل للوضع الداكن' : 'التبديل للمظهر النهاري المريح'}
                className="px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs flex items-center gap-1.5 border border-white/20 cursor-pointer transition whitespace-nowrap"
              >
                {isLightTheme ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
                <span className="hidden md:inline">{isLightTheme ? 'داكن' : 'نهاري مريح'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (cart.length === 0) {
                  soundManager.playWarningBeep();
                  setPosError('⚠️ السلة فارغة! أضف منتجات أولاً لإتمام البيع.');
                  return;
                }
                if (paymentMethod === 'debt' && !selectedCustomerId) {
                  soundManager.playWarningBeep();
                  setPosError('⚠️ مبيعات الآجل (الذمم) تتطلب اختيار عميل مسجل من القائمة!');
                  return;
                }
                soundManager.playScanBeep();
                if (paymentMethod !== 'debt') setPaymentMethod('cash');
                setTimeout(() => handleCheckout(), 40);
              }}
              className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer transition whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>إتمام (F4)</span>
            </button>
          </div>
        </div>

        {/* Today's Live Metrics Row (3 Clean KPI Cards) */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2.5 border-t border-slate-100">
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] sm:text-xs font-bold text-slate-500 truncate">مبيعات اليوم</div>
              <div className="text-xs sm:text-base font-black text-slate-900 font-mono tabular-nums mt-0.5 truncate">
                {todaySalesTotal.toLocaleString()} <span className="text-[10px] font-bold text-slate-400">{currency}</span>
              </div>
            </div>
            <div className="hidden sm:flex w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </div>
          </div>

          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] sm:text-xs font-bold text-slate-500 truncate">فواتير اليوم</div>
              <div className="text-xs sm:text-base font-black text-slate-900 font-mono tabular-nums mt-0.5">
                {todayOrdersCount.toLocaleString()}
              </div>
            </div>
            <div className="hidden sm:flex w-8 h-8 rounded-lg bg-blue-50 text-blue-600 items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          </div>

          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] sm:text-xs font-bold text-slate-500 truncate">القطع المباعة</div>
              <div className="text-xs sm:text-base font-black text-slate-900 font-mono tabular-nums mt-0.5">
                {todayItemsSold.toLocaleString()}
              </div>
            </div>
            <div className="hidden sm:flex w-8 h-8 rounded-lg bg-amber-50 text-amber-600 items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Error Notification Bar */}
      {posError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex justify-between items-center shadow-sm">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            {posError}
          </span>
          <button
            type="button"
            onClick={() => setPosError('')}
            className="text-rose-400 hover:text-rose-600 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. MAIN WORKSPACE: DYNAMIC SIDE OR BOTTOM CART LAYOUT */}
      <div
        className={
          cartPosition === 'side' && cartViewMode !== 'collapsed'
            ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'
            : 'space-y-4'
        }
      >

        {/* CATALOG ZONE */}
        <div
          className={
            cartPosition === 'side' && cartViewMode !== 'collapsed'
              ? cartViewMode === 'expanded'
                ? 'lg:col-span-5 xl:col-span-6 w-full space-y-3.5 min-w-0'
                : 'lg:col-span-7 xl:col-span-8 w-full space-y-3.5 min-w-0'
              : 'w-full space-y-3.5'
          }
        >

          {/* Search, Barcode & View Switcher Card */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {/* Laser Barcode Scanner Input */}
              <form onSubmit={handleBarcodeSubmit} className="relative">
                <input
                  id="pos_barcode_input"
                  ref={barcodeInputRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="امسح الباركود بالليزر واضغط Enter..."
                  className="w-full pl-16 pr-9 py-2.5 text-xs font-mono rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 transition text-right"
                />
                <Barcode className="w-4 h-4 text-blue-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <button
                  type="submit"
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer transition"
                >
                  إضافة
                </button>
              </form>

              {/* Search Input + View Toggle */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="pos_search_input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث باسم المنتج أو التصنيف..."
                    className="w-full pr-9 pl-8 py-2.5 text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Grid / List View Switcher */}
                <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('grid')}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      catalogViewMode === 'grid'
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="عرض شبكة بالصور"
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('list')}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      catalogViewMode === 'list'
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title="عرض قائمة مدمجة"
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Category Tabs + Product Count */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap scrollbar-none pb-0.5 flex-1">
                {categoriesList.map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      soundManager.playScanBeep();
                      setSelectedCategory(cat);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition shrink-0 cursor-pointer border ${
                      selectedCategory === cat
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-bold text-slate-400 shrink-0 tabular-nums hidden sm:inline">
                {filteredProducts.length} صنف
              </span>
            </div>

            {/* PRODUCT GRID WITH PHOTOS */}
            {filteredProducts.length === 0 ? (
              <div className="py-14 text-center space-y-2 text-slate-400">
                <Package className="w-10 h-10 mx-auto opacity-40" />
                <p className="text-xs font-bold">لا توجد منتجات مطابقة للبحث أو التصنيف المحدد.</p>
                {(searchQuery || selectedCategory !== 'الكل') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('الكل');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 transition cursor-pointer"
                  >
                    عرض جميع المنتجات
                  </button>
                )}
              </div>
            ) : catalogViewMode === 'grid' ? (
              <div
                className={
                  cartPosition === 'side' && cartViewMode !== 'collapsed'
                    ? cartViewMode === 'expanded'
                      ? 'grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3 max-h-[600px] overflow-y-auto pl-1'
                      : 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3 max-h-[600px] overflow-y-auto pl-1'
                    : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2.5 sm:gap-3 max-h-[540px] overflow-y-auto pl-1'
                }
              >
                {filteredProducts.map(product => {
                  const inCartItem = cart.find(i => i.productId === product.id);
                  const isOutOfStock = product.stock <= 0;
                  const isLowStock = product.stock > 0 && product.stock <= product.minStock;

                  return (
                    <div
                      key={product.id}
                      onClick={() => addProductToCart(product)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          addProductToCart(product);
                        }
                      }}
                      className={`group rounded-2xl bg-white border transition-all duration-150 overflow-hidden flex flex-col justify-between cursor-pointer select-none shadow-2xs hover:shadow-md ${
                        inCartItem
                          ? 'border-blue-500 ring-1 ring-blue-500/40'
                          : 'border-slate-200 hover:border-blue-400'
                      } ${isOutOfStock ? 'opacity-65' : 'active:scale-[0.98]'}`}
                    >
                      {/* Product Photo Area */}
                      <div className="relative aspect-[4/3] w-full bg-slate-50 border-b border-slate-100 overflow-hidden flex items-center justify-center">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1 text-slate-400 p-2">
                            <CategoryFallbackIcon category={product.category} className="w-8 h-8 opacity-75" />
                            <span className="text-[10px] font-medium opacity-70 truncate max-w-[90px]">
                              {product.category || 'منتج'}
                            </span>
                          </div>
                        )}

                        {/* Top-Left Quick Add / Cart Qty Button */}
                        <span
                          className={`absolute top-2 left-2 min-w-[28px] h-7 px-1.5 rounded-lg flex items-center justify-center text-xs font-black font-mono tabular-nums shadow-sm transition ${
                            inCartItem
                              ? 'bg-emerald-600 text-white'
                              : isOutOfStock
                                ? 'bg-slate-200 text-slate-500'
                                : 'bg-blue-600 text-white group-hover:bg-blue-700'
                          }`}
                        >
                          {inCartItem ? inCartItem.quantity : <Plus className="w-4 h-4" />}
                        </span>

                        {/* Top-Right Quick Photo Upload / Edit Trigger */}
                        {onUpdateProduct && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              soundManager.playScanBeep();
                              setPhotoTargetProductId(product.id);
                              productPhotoInputRef.current?.click();
                            }}
                            title={product.imageUrl ? 'تغيير صورة المنتج' : 'إضافة صورة للمنتج'}
                            className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-slate-900/65 hover:bg-slate-900 text-white flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Card Details */}
                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2 text-right">
                        <div>
                          <div className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug group-hover:text-blue-600 transition">
                            {product.name}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                            {product.barcode}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-200/70">
                          <span className="text-xs sm:text-sm font-black text-blue-600 font-mono tabular-nums">
                            {product.sellingPrice.toLocaleString()} <span className="text-[10px] font-bold">{currency}</span>
                          </span>
                          <span
                            className={`text-[10px] font-bold font-mono tabular-nums ${
                              isOutOfStock
                                ? 'text-rose-600'
                                : isLowStock
                                  ? 'text-amber-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {isOutOfStock ? 'نفد' : `متوفر ${product.stock}`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Compact List View Mode with Thumbnails */
              <div className="space-y-2 max-h-[540px] overflow-y-auto pl-1">
                {filteredProducts.map(product => {
                  const inCartItem = cart.find(i => i.productId === product.id);
                  const isOutOfStock = product.stock <= 0;
                  const isLowStock = product.stock > 0 && product.stock <= product.minStock;

                  return (
                    <div
                      key={product.id}
                      onClick={() => addProductToCart(product)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          addProductToCart(product);
                        }
                      }}
                      className={`p-2.5 rounded-xl bg-slate-50 border flex items-center justify-between gap-3 cursor-pointer transition ${
                        inCartItem
                          ? 'border-blue-500 ring-1 ring-blue-500/30'
                          : 'border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative w-12 h-12 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <CategoryFallbackIcon category={product.category} className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{product.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1.5 mt-0.5">
                            <span>{product.barcode}</span>
                            <span aria-hidden="true">·</span>
                            <span className={isOutOfStock ? 'text-rose-600 font-bold' : isLowStock ? 'text-amber-600 font-bold' : ''}>
                              {isOutOfStock ? 'نفد المخزون' : `المتوفر: ${product.stock}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs sm:text-sm font-black text-blue-600 font-mono tabular-nums">
                          {product.sellingPrice.toLocaleString()} {currency}
                        </span>
                        {onUpdateProduct && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPhotoTargetProductId(product.id);
                              productPhotoInputRef.current?.click();
                            }}
                            title="تحديث صورة المنتج"
                            className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-blue-600 flex items-center justify-center cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs font-mono ${
                            inCartItem ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                          }`}
                        >
                          {inCartItem ? inCartItem.quantity : <Plus className="w-4 h-4" />}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* CHECKOUT & GRAND TOTAL ZONE (Dynamic Side / Bottom / Expanded / Collapsed) */}
        <div
          className={
            cartPosition === 'side' && cartViewMode !== 'collapsed'
              ? cartViewMode === 'expanded'
                ? 'lg:col-span-7 xl:col-span-6 w-full space-y-3.5 min-w-0 lg:sticky lg:top-4'
                : 'lg:col-span-5 xl:col-span-4 w-full space-y-3.5 min-w-0 lg:sticky lg:top-4'
              : 'w-full space-y-3.5'
          }
        >

          {/* Hero Checkout Panel */}
          <div className={`rounded-2xl bg-white border border-slate-200 shadow-sm ${cartViewMode === 'collapsed' ? 'p-3 sm:p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-4'}`}>

            {/* COMPACT CART HEADER & CONTROL BAR (Matching Navigation Sidebar Control Style) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shrink-0">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                      سلة الفاتورة الحالية
                    </h3>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 font-mono tabular-nums whitespace-nowrap">
                      {cart.length} أصناف · {totalCartPieces} قطعة
                    </span>
                  </div>
                </div>
              </div>

              {/* Control Buttons Toolbar */}
              <div className="flex items-center gap-1.5 flex-wrap shrink-0" role="toolbar" aria-label="أدوات التحكم في سلة الفاتورة">
                {/* 1. Position Toggle: Side / Bottom */}
                <button
                  id="pos_cart_toggle_position_btn"
                  type="button"
                  onClick={toggleCartPosition}
                  className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                    cartPosition === 'side'
                      ? 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                  title={cartPosition === 'side' ? 'نقل السلة أسفل الأصناف بكامل العرض' : 'نقل السلة بجانب الأصناف'}
                  aria-label={cartPosition === 'side' ? 'نقل السلة أسفل الأصناف' : 'نقل السلة بجانب الأصناف'}
                >
                  {cartPosition === 'side' ? (
                    <PanelBottom className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ) : (
                    <PanelLeft className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  )}
                  <span className="hidden sm:inline">{cartPosition === 'side' ? 'سفلي' : 'جانبي'}</span>
                </button>

                {/* 2. Expand / Normal Toggle */}
                <button
                  id="pos_cart_toggle_expand_btn"
                  type="button"
                  onClick={toggleCartExpand}
                  className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                    cartViewMode === 'expanded'
                      ? 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                  title={cartViewMode === 'expanded' ? 'إرجاع السلة للحجم العادي' : 'توسيع السلة لمراجعة الأصناف بوضوح'}
                  aria-label={cartViewMode === 'expanded' ? 'تصغير السلة' : 'توسيع السلة'}
                >
                  {cartViewMode === 'expanded' ? (
                    <Minimize2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  )}
                  <span className="hidden sm:inline">{cartViewMode === 'expanded' ? 'تصغير' : 'توسيع'}</span>
                </button>

                {/* 3. Collapse / Quick Open Toggle */}
                <button
                  id="pos_cart_toggle_collapse_btn"
                  type="button"
                  onClick={toggleCartCollapse}
                  className="px-2 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  title={cartViewMode === 'collapsed' ? 'فتح السلة' : 'طيّ السلة لشريط مختصر'}
                  aria-label={cartViewMode === 'collapsed' ? 'فتح السلة' : 'طيّ السلة'}
                >
                  {cartViewMode === 'collapsed' ? (
                    <ChevronUp className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  )}
                  <span className="hidden sm:inline">{cartViewMode === 'collapsed' ? 'فتح' : 'طيّ'}</span>
                </button>

                {/* 4. Clear Cart with Inline Confirmation */}
                {confirmClearCart && cart.length > 0 ? (
                  <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-xl px-1.5 py-0.5">
                    <span className="text-[10px] font-bold text-rose-800 whitespace-nowrap px-1">
                      تصفير ({cart.length})؟
                    </span>
                    <button
                      id="pos_cart_confirm_clear_btn"
                      type="button"
                      onClick={() => clearCart(true)}
                      className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      تأكيد
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearCart(false)}
                      className="px-1.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    id="pos_cart_clear_btn"
                    type="button"
                    disabled={cart.length === 0}
                    onClick={() => {
                      soundManager.playWarningBeep();
                      setConfirmClearCart(true);
                    }}
                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap ${
                      cart.length === 0
                        ? 'bg-slate-50 border-slate-200 text-slate-300 cursor-not-allowed'
                        : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700 cursor-pointer'
                    }`}
                    title={cart.length === 0 ? 'السلة فارغة' : 'تصفير سلة الفاتورة الحالية'}
                    aria-label="تصفير السلة"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">تصفير</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Undo Banner after Clearing Cart */}
            {clearedCartSnapshot && cart.length === 0 && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                <span>تم تصفير سلة الفاتورة ({clearedCartSnapshot.cart.length} أصناف)</span>
                <button
                  id="pos_cart_undo_clear_btn"
                  type="button"
                  onClick={restoreClearedCart}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>تراجع</span>
                </button>
              </div>
            )}

            {/* COLLAPSED COMPACT SUMMARY BAR (Keeps Total, Count, Open & Checkout Accessible!) */}
            {cartViewMode === 'collapsed' ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="px-3 py-2 rounded-xl bg-blue-600 text-white font-mono tabular-nums flex items-center gap-2 shadow-xs">
                    <span className="text-[11px] text-blue-100 font-sans font-bold">الإجمالي:</span>
                    <span className="text-base sm:text-lg font-black dir-ltr">
                      {cartTotal.toLocaleString()} {currency}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-600 font-mono tabular-nums">
                    {cart.length} أصناف · {totalCartPieces} قطعة
                    {!selectedCurrObj?.isBase && (
                      <span className="text-amber-700 mr-2 dir-ltr">
                        ≈ {convertedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {selectedCurrObj?.symbol || saleCurrencySymbol}
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={toggleCartCollapse}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                  >
                    <ChevronUp className="w-3.5 h-3.5 text-blue-600" />
                    <span>فتح السلة</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckout}
                    disabled={cart.length === 0}
                    className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 shadow-sm ${
                      cart.length > 0
                        ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/20'
                        : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>إصدار وتثبيت الفاتورة</span>
                  </button>
                </div>
              </div>
            ) : (
            <>
            {/* GRAND TOTAL BANNER */}
            <div className="rounded-2xl bg-blue-600 text-white p-4 shadow-md space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-blue-100">الإجمالي المستحق للدفع</div>
                  <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums tracking-tight mt-0.5 dir-ltr text-right">
                    {cartTotal.toLocaleString()} <span className="text-base font-bold">{currency}</span>
                  </div>
                </div>

                {/* Quick Currency Pills */}
                <div className="flex gap-1 bg-blue-700/70 p-1 rounded-xl">
                  {activeCurrencies.map(curr => (
                    <button
                      key={curr.id}
                      type="button"
                      onClick={() => {
                        soundManager.playScanBeep();
                        setSaleCurrencySymbol(curr.symbol);
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold font-mono transition cursor-pointer whitespace-nowrap ${
                        saleCurrencySymbol === curr.symbol
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-blue-100 hover:text-white'
                      }`}
                    >
                      {curr.symbol}
                    </button>
                  ))}
                </div>
              </div>

              {/* Currency Equivalent & Subtotal Summary */}
              <div className="pt-2.5 border-t border-blue-500/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-100">
                <span className="font-mono tabular-nums">
                  {cart.length} أصناف · {totalCartPieces} قطعة
                  {discountInput > 0 && ` · خصم -${discountInput.toLocaleString()}`}
                </span>
                {!selectedCurrObj?.isBase && (
                  <span className="font-mono font-black text-amber-200 dir-ltr tabular-nums">
                    ≈ {convertedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {selectedCurrObj?.symbol || saleCurrencySymbol}
                  </span>
                )}
              </div>
            </div>

            {/* Cart Items + Payment/Checkout Layout (Adapts cleanly to side/bottom/expanded) */}
            <div
              className={
                cartPosition === 'side' && cartViewMode === 'normal'
                  ? 'space-y-4'
                  : cartPosition === 'bottom' && cartViewMode === 'expanded'
                    ? 'space-y-4'
                    : cartPosition === 'side' && cartViewMode === 'expanded'
                      ? 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start'
                      : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'
              }
            >
              <div
                className={
                  cartPosition === 'side' && cartViewMode === 'normal'
                    ? 'space-y-3'
                    : cartPosition === 'bottom' && cartViewMode === 'expanded'
                      ? 'space-y-3'
                      : cartPosition === 'side' && cartViewMode === 'expanded'
                        ? 'xl:col-span-7 space-y-3'
                        : 'lg:col-span-7 space-y-3'
                }
              >
                {/* Cart Items with Product Thumbnails */}
                <div
                  className={`space-y-2.5 overflow-y-auto pl-1 ${
                    cartViewMode === 'expanded'
                      ? 'max-h-[580px]'
                      : cartPosition === 'side'
                        ? 'max-h-[300px]'
                        : 'max-h-[340px]'
                  }`}
                >
              {cart.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs space-y-1.5">
                  <ShoppingCart className="w-8 h-8 mx-auto opacity-35" />
                  <p>السلة فارغة — اضغط على أي منتج لإضافته للفاتورة</p>
                </div>
              ) : (
                cart.map(item => {
                  const originalProduct = productById.get(item.productId);
                  const defaultPrice = originalProduct?.sellingPrice ?? item.sellingPrice;
                  const costPrice = originalProduct?.costPrice ?? 0;
                  const isModifiedPrice = item.sellingPrice !== defaultPrice;
                  const isBelowCost = costPrice > 0 && item.sellingPrice < costPrice;
                  const priceDiff = item.sellingPrice - defaultPrice;

                  return (
                    <div
                      key={item.productId}
                      className={`p-2.5 sm:p-3 rounded-2xl border transition space-y-2 ${
                        isModifiedPrice
                          ? 'bg-sky-50/40 border-sky-200 dark:border-sky-800/60'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {/* Mini Product Thumbnail */}
                        <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          {originalProduct?.imageUrl ? (
                            <img
                              src={originalProduct.imageUrl}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <CategoryFallbackIcon category={originalProduct?.category} className="w-5 h-5 text-slate-400" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-slate-900 text-xs sm:text-sm leading-snug break-words">
                            {item.name}
                          </div>

                          {(isModifiedPrice || isBelowCost) && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {isModifiedPrice && (
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    priceDiff < 0
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {priceDiff < 0
                                    ? `تخفيض: ${Math.abs(priceDiff).toLocaleString()} ${currency}`
                                    : `سعر خاص: +${priceDiff.toLocaleString()} ${currency}`}
                                </span>
                              )}

                              {isModifiedPrice && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundManager.playScanBeep();
                                    handleEditItemPrice(item.productId, defaultPrice);
                                  }}
                                  className="text-[10px] text-blue-600 hover:underline font-bold flex items-center gap-1 cursor-pointer bg-blue-50 px-1.5 py-0.5 rounded"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>استعادة ({defaultPrice.toLocaleString()})</span>
                                </button>
                              )}

                              {isBelowCost && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                                  أقل من التكلفة ({costPrice.toLocaleString()})
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeCartItem(item.productId)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                          title="حذف من السلة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Price Edit + Quantity Stepper + Line Total */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                        <div className="flex items-center gap-1.5 bg-white px-2 py-1 rounded-xl border border-slate-200">
                          <Tag className="w-3 h-3 text-blue-600" />
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.sellingPrice === 0 ? '' : item.sellingPrice}
                            onChange={(e) => {
                              const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                              handleEditItemPrice(item.productId, isNaN(val) ? 0 : val);
                            }}
                            placeholder="0"
                            className="w-16 sm:w-20 px-1 py-0.5 bg-transparent text-center text-xs font-black font-mono tabular-nums text-slate-900 focus:outline-none"
                            title="تعديل سعر الحبة"
                          />
                          <span className="text-[10px] font-bold text-slate-400">{currency}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center bg-white rounded-xl p-0.5 border border-slate-200">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.productId, -1)}
                              className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold transition active:scale-95 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-black text-xs font-mono tabular-nums text-slate-900">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.productId, 1)}
                              className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center font-bold transition active:scale-95 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="text-left font-mono tabular-nums min-w-[68px]">
                            <div className="text-xs sm:text-sm font-black text-blue-600">
                              {item.total.toLocaleString()} {currency}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
                </div>
              </div>

              {/* Payment Method, Customer, Discount & Cash Change */}
              <div
                className={
                  cartPosition === 'side' && cartViewMode === 'normal'
                    ? 'space-y-3 pt-3 border-t border-slate-100'
                    : cartPosition === 'bottom' && cartViewMode === 'expanded'
                      ? 'space-y-3 pt-4 border-t border-slate-100'
                      : cartPosition === 'side' && cartViewMode === 'expanded'
                        ? 'xl:col-span-5 space-y-3 pt-3 xl:pt-0 border-t xl:border-t-0 xl:border-r border-slate-100 xl:pr-4'
                        : 'lg:col-span-5 space-y-3 pt-3 lg:pt-0 border-t lg:border-t-0 lg:border-r border-slate-100 lg:pr-4'
                }
              >

              {/* Payment Methods Grid */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">طريقة القبض والدفع:</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(PAYMENT_METHODS) as PaymentMethodKey[]).map((methodKey) => {
                    const method = PAYMENT_METHODS[methodKey];
                    const isSelected = paymentMethod === methodKey;
                    return (
                      <button
                        key={methodKey}
                        type="button"
                        onClick={() => {
                          soundManager.playScanBeep();
                          setPaymentMethod(methodKey);
                        }}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition flex items-center gap-1.5 justify-center cursor-pointer ${
                          isSelected
                            ? `${method.bgLightClass} ${method.colorClass} ${method.borderClass} ring-2 ring-blue-500 shadow-xs font-black`
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-sm">{method.emoji}</span>
                        <span className="truncate">{method.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Electronic transfer / deposit reference & proof */}
                {paymentMethod !== 'cash' && paymentMethod !== 'debt' && (
                  <div className="pt-2 space-y-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                        <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                        <span>رقم الحوالة / السند وإشعار الدفع:</span>
                      </label>
                      <span className="text-[10px] text-slate-400">اختياري</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={referenceNumber}
                        onChange={(e) => setReferenceNumber(e.target.value)}
                        placeholder="مثال: #984321 أو مرجع التحويل..."
                        className="flex-1 bg-white border border-slate-200 text-xs font-mono font-bold rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />

                      <input
                        type="file"
                        ref={proofFileInputRef}
                        accept="image/*"
                        onChange={handleProofImageUpload}
                        className="hidden"
                      />

                      {proofImage ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedProofModalImage(proofImage)}
                            className="relative w-9 h-9 rounded-xl overflow-hidden border-2 border-emerald-500 cursor-pointer shrink-0 group"
                            title="معاينة وتكبير صورة السند"
                          >
                            <img src={proofImage} alt="صورة السند" className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                              <Maximize2 className="w-4 h-4 text-white" />
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playWarningBeep();
                              setProofImage('');
                              if (proofFileInputRef.current) proofFileInputRef.current.value = '';
                            }}
                            className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center cursor-pointer border border-rose-200 shrink-0"
                            title="حذف الصورة المرفقة"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playScanBeep();
                            proofFileInputRef.current?.click();
                          }}
                          className="px-2.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>صورة السند</span>
                        </button>
                      )}
                    </div>

                    {proofImage && (
                      <div className="flex items-center justify-between text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>تم إرفاق صورة السند بنجاح</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedProofModalImage(proofImage)}
                          className="underline cursor-pointer"
                        >
                          معاينة
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Customer Selector */}
              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-slate-700">العميل (مطلوب للآجل):</label>
                  <span className="text-[10px] text-slate-400">سقف الدين الائتماني</span>
                </div>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-xs font-bold rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- عميل نقدي (سفري) --</option>
                  {activeCustomers.map(c => {
                    const hasLimit = c.creditLimit !== undefined && c.creditLimit > 0;
                    const isExceeded = hasLimit && c.totalDebt >= (c.creditLimit || 0);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.totalDebt > 0 ? `(دين: ${c.totalDebt.toLocaleString()} ${currency})` : ''} {hasLimit ? `[الحد: ${c.creditLimit?.toLocaleString()} ${currency}]` : ''} {isExceeded ? '⚠️ متجاوز!' : ''}
                      </option>
                    );
                  })}
                </select>

                {/* Selected Customer Credit Limit Card */}
                {(() => {
                  const cust = activeCustomers.find(c => c.id === selectedCustomerId);
                  if (!cust) return null;
                  const limit = cust.creditLimit;
                  const currentDebt = cust.totalDebt || 0;
                  const projDebt = currentDebt + cartTotal;
                  const isOver = limit !== undefined && limit > 0 && projDebt > limit;

                  return (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-xs font-mono ${
                        isOver
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : limit
                            ? 'bg-blue-50 border-blue-200 text-slate-800'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="flex justify-between items-center font-sans font-bold text-[11px] mb-1">
                        <span className="flex items-center gap-1">
                          <ShieldCheck className={`w-3.5 h-3.5 ${isOver ? 'text-rose-600' : 'text-blue-600'}`} />
                          <span>حساب: {cust.name}</span>
                        </span>
                        <span className={`text-[10px] font-bold ${isOver ? 'text-rose-600' : 'text-slate-500'}`}>
                          {limit ? (isOver ? 'متجاوز السقف' : 'حد مالي محدد') : 'بدون سقف آجل'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[11px] pt-1 border-t border-slate-200/60 tabular-nums">
                        <div>
                          <span className="text-slate-500 font-sans">الدين السابق: </span>
                          <span className="font-bold">{currentDebt.toLocaleString()} {currency}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 font-sans">سقف الدين: </span>
                          <span className="font-bold">{limit ? `${limit.toLocaleString()} ${currency}` : 'مفتوح'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Discount + Cash Tendered Calculator (2 columns) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">خصم إضافي:</label>
                  <input
                    type="number"
                    min="0"
                    value={discountInput || ''}
                    onChange={(e) => handleDiscountInputChange(Math.max(0, parseFloat(e.target.value) || 0))}
                    placeholder="0"
                    className="w-full bg-slate-50 border border-slate-200 text-xs font-bold font-mono tabular-nums rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">المبلغ المدفوع (نقداً):</label>
                  <input
                    type="number"
                    min="0"
                    value={cashTenderedInput}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    placeholder={cartTotal > 0 ? cartTotal.toString() : '0'}
                    disabled={paymentMethod === 'debt'}
                    className="w-full bg-slate-50 border border-slate-200 text-xs font-bold font-mono tabular-nums rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Change / Remaining Balance Display when Cash Tendered is Entered */}
              {cashChange !== null && paymentMethod !== 'debt' && cartTotal > 0 && (
                <div
                  className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between ${
                    cashChange >= 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                  }`}
                >
                  <span>{cashChange >= 0 ? 'الباقي للعميل:' : 'المتبقي الناقص:'}</span>
                  <span className="font-mono font-black tabular-nums dir-ltr">
                    {Math.abs(cashChange).toLocaleString()} {currency}
                  </span>
                </div>
              )}

              {/* Primary Checkout CTA */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={cart.length === 0}
                  className={`flex-1 py-3.5 px-4 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 shadow-md ${
                    cart.length > 0
                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/20 active:scale-[0.99]'
                      : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>إصدار وتثبيت الفاتورة</span>
                </button>

                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playWarningBeep();
                      setConfirmClearCart(true);
                    }}
                    className="px-3.5 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition cursor-pointer shrink-0"
                    title="بدء فاتورة جديدة"
                  >
                    جديد
                  </button>
                )}
              </div>
            </div>
            </div>
            </>
            )}
          </div>

          {/* TOP MOVING PRODUCTS MINI WIDGET (Real live data from invoices) */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h4 className="text-xs font-black text-slate-900">ملخص المنتجات الأكثر مبيعاً</h4>
              </div>
              <span className="text-[10px] font-bold text-slate-400">بيانات المبيعات الفعلية</span>
            </div>

            {topProducts.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-3 text-center">
                ستظهر هنا المنتجات الأكثر مبيعاً تلقائياً فور إصدار الفواتير.
              </p>
            ) : (
              <div className="space-y-2.5">
                {topProducts.map((item, idx) => {
                  const pct = Math.max(8, Math.round((item.revenue / maxTopRevenue) * 100));
                  return (
                    <div key={`${item.name}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-800 truncate">{item.name}</span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {item.qty} قطعة · <strong className="text-blue-600">{item.revenue.toLocaleString()} {currency}</strong>
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Voice POS Modal */}
      <VoicePOSModal
        isOpen={showVoiceModal}
        onClose={() => setShowVoiceModal(false)}
        products={activeProducts}
        customers={activeCustomers}
        onAddToCartByVoice={(product, qty) => addProductToCart(product, qty)}
        onSetCustomerByVoice={(cust) => setSelectedCustomerId(cust.id)}
        onSetDiscountByVoice={(disc) => handleDiscountInputChange(disc)}
        onSetPaymentTypeByVoice={(type) => setPaymentMethod(type as PaymentMethodKey)}
        onCompleteSaleByVoice={() => handleCheckout()}
        onClearCartByVoice={() => clearCart()}
      />

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={showScannerModal}
        onClose={() => setShowScannerModal(false)}
        products={activeProducts}
        currency={currency}
        onScanCode={(code, matchedProduct) => {
          setBarcodeInput(code);
          const matched = matchedProduct || findProductByScannedBarcode(activeProducts, code);
          if (matched) {
            addProductToCart(matched);
            setPosError('');
          } else {
            soundManager.playWarningBeep();
            setPosError(`⚠️ لم يتم العثور على سلعة بالباركود: ${code}`);
          }
        }}
      />

      {/* Bluetooth Label Printer Modal */}
      <BarcodeLabelPrinterModal
        isOpen={showLabelPrinterModal}
        onClose={() => setShowLabelPrinterModal(false)}
        products={activeProducts}
        storeName={storeName}
        storeLogoUrl={settings?.storeLogoUrl}
        currency={currency}
      />

      {/* Typo Guard Warning Modal */}
      <TypoGuardModal
        isOpen={typoGuardModalOpen}
        details={typoGuardDetails}
        onClose={() => setTypoGuardModalOpen(false)}
      />

      {/* CREDIT LIMIT BLOCKING TOUCH ALERT MODAL */}
      <AnimatePresence>
        {creditLimitModalOpen && creditLimitBlockedInfo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl max-w-lg w-full border-2 border-rose-600 shadow-2xl overflow-hidden flex flex-col text-right text-slate-900 dir-rtl"
            >
              <div className="bg-rose-600 p-5 text-white flex items-center gap-3">
                <div className="p-3 bg-white/20 rounded-2xl shrink-0">
                  <AlertTriangle className="w-7 h-7 text-white" />
                </div>
                <div>
                  <h3 className="font-black text-lg">حظر مالي: تجاوز سقف الدين المسموح</h3>
                  <p className="text-xs text-rose-100 font-medium mt-0.5">
                    العميل يتجاوز حد الائتمان المحدد بكتلوج الحسابات
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-2">
                  <div className="flex justify-between items-center text-sm font-bold text-rose-950">
                    <span>اسم العميل:</span>
                    <span className="text-base">{creditLimitBlockedInfo.customer.name}</span>
                  </div>
                  <div className="text-xs text-rose-700 font-mono">
                    هاتف: {creditLimitBlockedInfo.customer.phone}
                  </div>
                </div>

                <div className="space-y-2 text-xs font-mono tabular-nums bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <div className="flex justify-between items-center text-slate-600">
                    <span className="font-sans">سقف الدين المسموح:</span>
                    <span className="font-bold text-slate-900">{creditLimitBlockedInfo.creditLimit.toLocaleString()} {currency}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-600">
                    <span className="font-sans">الدين السابق:</span>
                    <span className="font-bold text-slate-900">{creditLimitBlockedInfo.currentDebt.toLocaleString()} {currency}</span>
                  </div>
                  <div className="flex justify-between items-center text-blue-700 font-bold">
                    <span className="font-sans">الفاتورة الحالية:</span>
                    <span>+{creditLimitBlockedInfo.cartTotal.toLocaleString()} {currency}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-300 flex justify-between items-center text-sm font-black text-rose-700">
                    <span className="font-sans">إجمالي الدين المتوقع:</span>
                    <span>{creditLimitBlockedInfo.projectedDebt.toLocaleString()} {currency}</span>
                  </div>
                  <div className="p-2 bg-rose-100 rounded-xl text-rose-900 font-sans font-bold text-[11px] flex justify-between items-center">
                    <span>قيمة التجاوز عن الحد:</span>
                    <span className="font-mono font-black text-rose-700 text-xs">
                      +{creditLimitBlockedInfo.exceededAmount.toLocaleString()} {currency}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-500 text-center leading-relaxed font-bold">
                  تمنع سياسة الأمان المالية إتمام البيع الآجل لهذا العميل بدون تسديد جزء من الدين السابق أو موافقة الإدارة.
                </p>

                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playWarningBeep();
                      setCreditLimitModalOpen(false);
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <X className="w-4 h-4" />
                    <span>إلغاء وتعديل الفاتورة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playWarningBeep();
                      executeSaleCompletion();
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs shadow-md shadow-rose-500/20 transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>تجاوز الحد بموافقة الإدارة</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Proof Image Fullscreen View Modal */}
      <AnimatePresence>
        {selectedProofModalImage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-6">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="p-3.5 bg-slate-950 text-white flex justify-between items-center border-b border-slate-800 shrink-0">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold">صورة سند التحويل / إشعار الإيداع المرفق</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProofModalImage(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 overflow-auto flex items-center justify-center bg-slate-950/60 max-h-[70vh]">
                <img
                  src={selectedProofModalImage}
                  alt="صورة السند بدقة كاملة"
                  referrerPolicy="no-referrer"
                  className="max-h-[65vh] w-auto object-contain rounded-xl shadow-lg border border-slate-800"
                />
              </div>

              <div className="p-3 bg-slate-900 border-t border-slate-800 flex justify-between items-center gap-2">
                <span className="text-[11px] text-slate-400 font-mono">
                  {referenceNumber ? `المرجع: #${referenceNumber}` : 'إشعار تحويل مصرفي'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedProofModalImage(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer transition"
                >
                  إغلاق المعاينة
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
