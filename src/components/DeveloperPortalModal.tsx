import React, { useState, useEffect, useMemo } from 'react';
import {
  KeyRound,
  CalendarClock,
  XCircle,
  Copy,
  RefreshCw,
  Terminal,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Plus,
  Trash2,
  Lock,
  ExternalLink,
  Laptop,
  Download,
  Share2,
  Globe,
  RotateCcw,
  AlertTriangle,
  Phone,
  Edit3,
  Save,
  ArrowRight,
  Search,
  MessageCircle,
  CheckCircle2,
  Cpu,
  Users
} from 'lucide-react';
import { soundManager } from '../utils/sound';
import { saveAndShareFile } from '../utils/fileExport';
import { openWhatsApp, openPhoneCall } from '../utils/nativeLauncher';
import { showToast } from '../utils/toast';
import { generateLicenseKey, getExpiryDate } from '../utils/licensing';
import {
  isFirebaseConfigured,
  createLicenseOnCloud,
  CloudLicense,
  getAllLicensesFromCloud,
  deleteLicenseFromCloud,
  updateLicenseHwidsOnCloud,
  getLicenseHwidSlots,
  resetCloudData,
  resetClientCloudData,
  toggleLicenseSuspendOnCloud,
  renewLicenseOnCloud
} from '../utils/firebase';

interface DeveloperPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentHwid: string;
  onResetCloudComplete?: () => void;
  defaultShowLogin?: boolean;
}

type LicenseFilter = 'all' | 'active' | 'expired' | 'suspended';

const PUBLIC_TRIAL_URL = 'https://ais-pre-z5yeta6zliodlnrwazwoat-575351245128.europe-west2.run.app';
const UNIFIED_TRIAL_KEY = 'MHTT-TRIAL-7DAY-FREE';

const getTypeLabelAr = (type: string) => {
  switch (type) {
    case 'weekly':
      return 'أسبوعي (7 أيام)';
    case 'trial':
      return 'تجريبي (7 أيام)';
    case 'monthly':
      return 'شهري (30 يوماً)';
    case 'yearly':
      return 'سنوي (365 يوماً)';
    case 'lifetime':
      return 'دائم (مدى الحياة)';
    default:
      return 'مخصص';
  }
};

const getShortTypeAr = (type: string) => {
  switch (type) {
    case 'weekly':
      return 'أسبوعي';
    case 'trial':
      return 'تجريبي';
    case 'monthly':
      return 'شهري';
    case 'yearly':
      return 'سنوي';
    case 'lifetime':
      return 'مدى الحياة';
    default:
      return 'مخصص';
  }
};

export default function DeveloperPortalModal({
  isOpen,
  onClose,
  currentHwid,
  onResetCloudComplete,
  defaultShowLogin = false
}: DeveloperPortalModalProps) {
  const [devPassword, setDevPassword] = useState('');
  const [isDevUnlocked, setIsDevUnlocked] = useState(false);
  const [showLoginSection, setShowLoginSection] = useState(defaultShowLogin);
  const [isFetching, setIsFetching] = useState(false);
  const [isCloud, setIsCloud] = useState(false);

  // Generator states
  const [genType, setGenType] = useState<'weekly' | 'monthly' | 'yearly' | 'lifetime' | 'trial' | 'custom'>('monthly');
  const [genCustomDays, setGenCustomDays] = useState<number>(30);
  const [genCustomer, setGenCustomer] = useState('');
  const [genPhone, setGenPhone] = useState('');
  const [genHwid, setGenHwid] = useState('');
  const [generatedKey, setGeneratedKey] = useState('');
  const [lastGeneratedInfo, setLastGeneratedInfo] = useState<{
    key: string;
    customer: string;
    phone: string;
    type: 'weekly' | 'monthly' | 'yearly' | 'lifetime' | 'trial' | 'custom';
    createdAt: string;
    expiresAt: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' | null }>({
    text: '',
    type: null
  });

  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<LicenseFilter>('all');

  // License Renewal modal state
  const [renewingLicense, setRenewingLicense] = useState<CloudLicense | null>(null);
  const [renewType, setRenewType] = useState<'weekly' | 'monthly' | 'yearly' | 'lifetime' | 'trial' | 'custom'>('monthly');
  const [renewCustomDays, setRenewCustomDays] = useState<number>(30);
  const [isRenewing, setIsRenewing] = useState(false);

  // Update Device IDs (HWID 1 & HWID 2) modal state
  const [editingHwidLicense, setEditingHwidLicense] = useState<CloudLicense | null>(null);
  const [hwid1Input, setHwid1Input] = useState('');
  const [hwid2Input, setHwid2Input] = useState('');
  const [isSavingHwid, setIsSavingHwid] = useState(false);

  // Developer keys history list
  const [allLicenseKeys, setAllLicenseKeys] = useState<{ [key: string]: CloudLicense }>({});
  const [licenseToDelete, setLicenseToDelete] = useState<string | null>(null);

  // Cloud Reset states
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  // Client Specific Cloud Reset states
  const [clientToReset, setClientToReset] = useState<CloudLicense | null>(null);
  const [clientResetConfirmText, setClientResetConfirmText] = useState('');
  const [isResettingClient, setIsResettingClient] = useState(false);

  useEffect(() => {
    setIsCloud(isFirebaseConfigured());
  }, []);

  const handleFetchCloudLicenses = async () => {
    setIsFetching(true);
    try {
      const cloudLicenses = await getAllLicensesFromCloud();
      const mapped: { [key: string]: CloudLicense } = {};
      cloudLicenses.forEach((l) => {
        mapped[l.key] = l;
      });
      setAllLicenseKeys(mapped);
    } catch (err) {
      console.warn('Error fetching licenses:', err);
    } finally {
      setIsFetching(false);
    }
  };

  useEffect(() => {
    if (isDevUnlocked && isOpen) {
      handleFetchCloudLicenses();
    }
  }, [isDevUnlocked, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setShowLoginSection(defaultShowLogin);
      setDevPassword('');
    } else if (defaultShowLogin) {
      setShowLoginSection(true);
    }
  }, [isOpen, defaultShowLogin]);

  const licenseList = useMemo(() => Object.values(allLicenseKeys), [allLicenseKeys]);

  const stats = useMemo(() => {
    const now = new Date();
    let activeCount = 0;
    let suspendedCount = 0;
    let expiredCount = 0;
    let linkedDevices = 0;

    licenseList.forEach((lk: CloudLicense) => {
      const { hwid1, hwid2 } = getLicenseHwidSlots(lk);
      if (hwid1) linkedDevices += 1;
      if (hwid2) linkedDevices += 1;

      if (lk.status === 'suspended') {
        suspendedCount += 1;
      } else if (lk.type !== 'lifetime' && lk.expiresAt && new Date(lk.expiresAt) < now) {
        expiredCount += 1;
      } else {
        activeCount += 1;
      }
    });

    return {
      total: licenseList.length,
      active: activeCount,
      inactive: suspendedCount + expiredCount,
      suspended: suspendedCount,
      expired: expiredCount,
      linkedDevices
    };
  }, [licenseList]);

  const filteredLicenses = useMemo(() => {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();

    return licenseList.filter((lk: CloudLicense) => {
      const isSuspended = lk.status === 'suspended';
      const isExpired = !isSuspended && lk.type !== 'lifetime' && lk.expiresAt && new Date(lk.expiresAt) < now;
      const isActive = !isSuspended && !isExpired;

      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'expired' && !isExpired) return false;
      if (statusFilter === 'suspended' && !isSuspended) return false;

      if (!q) return true;
      const { hwid1, hwid2 } = getLicenseHwidSlots(lk);
      return (
        (lk.customerName || '').toLowerCase().includes(q) ||
        (lk.phone || '').toLowerCase().includes(q) ||
        (lk.key || '').toLowerCase().includes(q) ||
        (hwid1 || '').toLowerCase().includes(q) ||
        (hwid2 || '').toLowerCase().includes(q)
      );
    });
  }, [licenseList, searchQuery, statusFilter]);

  if (!isOpen) return null;

  const handleUnlockDeveloperPortal = (e: React.FormEvent) => {
    e.preventDefault();
    if (devPassword === '1997615' || devPassword.toLowerCase() === 'admin') {
      soundManager.playSuccessChime();
      setIsDevUnlocked(true);
      setDevPassword('');
      setStatusMessage({ text: 'تم تسجيل الدخول كـ "مطور مرخص" — مرحباً بك م. عبدالمجيد المحواشي.', type: 'success' });
    } else {
      soundManager.playWarningBeep();
      setStatusMessage({ text: 'الرمز السري غير صحيح، يرجى التحقق والمحاولة مجدداً.', type: 'error' });
    }
  };

  const handleCreateLicenseKey = async () => {
    if (!genCustomer.trim()) {
      soundManager.playWarningBeep();
      showToast('الرجاء إدخال اسم العميل أو المحل لتسجيل الترخيص باسمه', 'warning');
      return;
    }

    const resolvedType = genType === 'custom' ? 'monthly' : genType;
    const newKey = generateLicenseKey(resolvedType);
    const expiresAt = getExpiryDate(genType, genType === 'custom' ? genCustomDays : undefined);
    const createdAt = new Date().toISOString();

    const newLicense: CloudLicense = {
      key: newKey,
      hwid: genHwid.trim(),
      customerName: genCustomer.trim(),
      phone: genPhone.trim(),
      createdAt,
      expiresAt,
      type: resolvedType as any,
      status: 'active'
    };

    setGeneratedKey(newKey);
    setLastGeneratedInfo({
      key: newKey,
      customer: genCustomer.trim(),
      phone: genPhone.trim(),
      type: genType,
      createdAt,
      expiresAt
    });
    setGenCustomer('');
    setGenPhone('');
    setGenHwid('');
    soundManager.playSuccessChime();

    try {
      const success = await createLicenseOnCloud(newKey, newLicense);
      if (success) {
        setStatusMessage({ text: 'تم توليد كود الترخيص وترحيله لقاعدة البيانات السحابية بنجاح.', type: 'success' });
      } else {
        setStatusMessage({ text: 'تعذر ترحيل الكود إلى قاعدة البيانات السحابية.', type: 'error' });
      }
      await handleFetchCloudLicenses();
    } catch (e) {
      console.error(e);
      setStatusMessage({ text: 'تم توليد الكود محلياً (تعذر الاتصال بالخادم السحابي).', type: 'info' });
      await handleFetchCloudLicenses();
    }
  };

  const handleToggleSuspend = async (key: string, currentStatus: 'active' | 'suspended') => {
    const targetStatus = currentStatus === 'suspended' ? 'active' : 'suspended';
    try {
      const success = await toggleLicenseSuspendOnCloud(key, targetStatus);
      if (success) {
        soundManager.playSuccessChime();
        setStatusMessage({
          text:
            targetStatus === 'suspended'
              ? `تم إيقاف وتعليق الترخيص (${key}) بنجاح.`
              : `تم إعادة تفعيل الترخيص (${key}) بنجاح.`,
          type: 'success'
        });
        await handleFetchCloudLicenses();
      } else {
        soundManager.playWarningBeep();
        setStatusMessage({ text: 'فشل تغيير حالة الترخيص.', type: 'error' });
      }
    } catch (e) {
      console.error(e);
      setStatusMessage({ text: 'حدث خطأ أثناء تغيير حالة الترخيص.', type: 'error' });
    }
  };

  const handlePerformRenewLicense = async () => {
    if (!renewingLicense) return;
    setIsRenewing(true);
    try {
      const res = await renewLicenseOnCloud(
        renewingLicense.key,
        renewType,
        renewType === 'custom' ? renewCustomDays : undefined
      );
      if (res.success) {
        soundManager.playSuccessChime();
        setStatusMessage({
          text: `${res.message} للعميل (${renewingLicense.customerName || renewingLicense.key}).`,
          type: 'success'
        });
        await handleFetchCloudLicenses();
        setRenewingLicense(null);
      } else {
        soundManager.playWarningBeep();
        setStatusMessage({ text: res.message, type: 'error' });
      }
    } catch (e) {
      console.error(e);
      setStatusMessage({ text: 'حدث خطأ غير متوقع أثناء تجديد الترخيص.', type: 'error' });
    } finally {
      setIsRenewing(false);
    }
  };

  const handleClearDevicesQuick = async (licenseToClear: CloudLicense) => {
    soundManager.playWarningBeep();
    try {
      const success = await updateLicenseHwidsOnCloud(licenseToClear.key, '', '');
      if (success) {
        soundManager.playSuccessChime();
        setStatusMessage({
          text: `تم مسح وتحرير جميع الأجهزة المرتبطة بالكود (${licenseToClear.key}) بنجاح.`,
          type: 'success'
        });
        await handleFetchCloudLicenses();
      } else {
        soundManager.playWarningBeep();
        setStatusMessage({ text: 'فشل مسح الأجهزة المرتبطة بالكود.', type: 'error' });
      }
    } catch (e) {
      console.error(e);
      setStatusMessage({ text: 'حدث خطأ أثناء مسح الأجهزة المرتبطة.', type: 'error' });
    }
  };

  const handleUpdateHwid = async () => {
    if (!editingHwidLicense) return;
    setIsSavingHwid(true);
    try {
      const hw1 = hwid1Input.trim();
      const hw2 = hwid2Input.trim();
      const success = await updateLicenseHwidsOnCloud(editingHwidLicense.key, hw1, hw2);
      if (success) {
        soundManager.playSuccessChime();
        setStatusMessage({
          text: `تم تحديث وحفظ معرفات الأجهزة (HWID 1 & HWID 2) للعميل (${editingHwidLicense.customerName || editingHwidLicense.key}).`,
          type: 'success'
        });
        await handleFetchCloudLicenses();
      } else {
        soundManager.playWarningBeep();
        setStatusMessage({ text: 'فشل تحديث معرفات الأجهزة.', type: 'error' });
      }
    } catch (e) {
      console.error(e);
      setStatusMessage({ text: 'حدث خطأ أثناء تحديث معرفات الأجهزة.', type: 'error' });
    } finally {
      setIsSavingHwid(false);
      setEditingHwidLicense(null);
      setHwid1Input('');
      setHwid2Input('');
    }
  };

  const handleDeleteLicenseKey = (key: string) => {
    setLicenseToDelete(key);
  };

  const confirmDeleteLicense = async () => {
    if (!licenseToDelete) return;
    const key = licenseToDelete;
    soundManager.playWarningBeep();

    try {
      await deleteLicenseFromCloud(key);
      setStatusMessage({ text: 'تم حذف ترخيص العميل بنجاح.', type: 'success' });
      await handleFetchCloudLicenses();
    } catch (e) {
      console.error(e);
      setStatusMessage({ text: 'فشل حذف الترخيص.', type: 'error' });
    } finally {
      setLicenseToDelete(null);
    }
  };

  const handlePerformResetCloudData = async () => {
    if (resetConfirmText.trim() !== 'تصفير') return;

    setIsResetting(true);
    soundManager.playWarningBeep();

    try {
      const result = await resetCloudData();
      if (result.success) {
        soundManager.playSuccessChime();
        setStatusMessage({
          text: 'تم تصفير البيانات السحابية بنجاح مع الحفاظ الكامل على التراخيص والمستخدمين والإعدادات.',
          type: 'success'
        });
        if (onResetCloudComplete) onResetCloudComplete();
      } else {
        setStatusMessage({
          text: `حدث خطأ أثناء تصفير البيانات السحابية: ${result.message}`,
          type: 'error'
        });
      }
    } catch (e) {
      console.error(e);
      setStatusMessage({
        text: 'حدث خطأ غير متوقع أثناء تصفير البيانات السحابية.',
        type: 'error'
      });
    } finally {
      setIsResetting(false);
      setShowResetModal(false);
      setResetConfirmText('');
    }
  };

  const handlePerformResetClientCloudData = async () => {
    if (!clientToReset || clientResetConfirmText.trim() !== 'تصفير') return;

    setIsResettingClient(true);
    soundManager.playWarningBeep();

    try {
      const result = await resetClientCloudData(clientToReset.key, clientToReset.hwid);
      if (result.success) {
        soundManager.playSuccessChime();
        setStatusMessage({
          text: `تم تصفير بيانات العميل (${clientToReset.customerName || clientToReset.key}) من السحابة بنجاح.`,
          type: 'success'
        });
        if (onResetCloudComplete) onResetCloudComplete();
      } else {
        setStatusMessage({
          text: `حدث خطأ أثناء تصفير بيانات العميل: ${result.message}`,
          type: 'error'
        });
      }
    } catch (e) {
      console.error(e);
      setStatusMessage({
        text: 'حدث خطأ غير متوقع أثناء تصفير بيانات العميل.',
        type: 'error'
      });
    } finally {
      setIsResettingClient(false);
      setClientToReset(null);
      setClientResetConfirmText('');
    }
  };

  const copyText = (value: string, label: string) => {
    soundManager.playSuccessChime();
    navigator.clipboard.writeText(value);
    showToast(label, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 w-full h-full bg-slate-100 overflow-y-auto flex flex-col" dir="rtl">
      {/* Sticky Full-Width Command Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs shrink-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-900 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للنظام</span>
            </button>

            <div className="hidden sm:flex items-center justify-center w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 shrink-0">
              <Terminal className="w-5 h-5" />
            </div>

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                بطاقة معلومات المطور والدعم الفني
              </h1>
              <p className="text-[11px] text-slate-500 font-mono truncate hidden sm:block">
                {isDevUnlocked ? 'CENTRAL SAAS LICENSING & CLOUD CONTROL PORTAL' : 'SOND ACCOUNTING SYSTEM • DEVELOPER SUPPORT'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap ${
                isCloud
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isCloud ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span>{isCloud ? 'السيرفر السحابي متصل' : 'الوضع المحلي'}</span>
            </div>

            {isDevUnlocked && (
              <>
                <button
                  type="button"
                  onClick={handleFetchCloudLicenses}
                  disabled={isFetching}
                  className="px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">تحديث السجل</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsDevUnlocked(false);
                    setShowLoginSection(true);
                    setStatusMessage({ text: '', type: null });
                  }}
                  className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  title="قفل لوحة المطور"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">قفل البوابة</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Full-Page Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Dismissible Status Banner */}
        {statusMessage.text && (
          <div
            className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-bold shadow-xs ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : statusMessage.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-blue-50 border-blue-200 text-blue-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : statusMessage.type === 'error' ? (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage({ text: '', type: null })}
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              aria-label="إغلاق التنبيه"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}

        {!isDevUnlocked ? (
          /* Pre-Unlock Executive Support & Login Full Page View */
          <div className="max-w-3xl mx-auto py-2 sm:py-6 space-y-6">
            {/* Developer Info & Support Card */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                    <Laptop className="w-7 h-7" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">بطاقة معلومات المطور والدعم الفني</h2>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">SOND ACCOUNTING SYSTEM • DEVELOPER SUPPORT</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold self-start sm:self-center whitespace-nowrap">
                  v2.4 SaaS Cloud
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[11px] text-slate-500 font-bold block">مهندس ومطور النظام</span>
                  <span className="text-sm font-extrabold text-slate-900 block">م. عبدالمجيد المحواشي</span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[11px] text-slate-500 font-bold block">رقم الهاتف / واتساب</span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-blue-600 text-base tabular-nums select-all" dir="ltr">
                      777140209
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('777140209', 'تم نسخ رقم هاتف المطور')}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-blue-600 cursor-pointer transition"
                      title="نسخ الرقم"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[11px] text-slate-500 font-bold block">بصمة هذا الجهاز (HWID)</span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-800 text-xs truncate select-all" dir="ltr">
                      {currentHwid}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(currentHwid, 'تم نسخ بصمة الجهاز')}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-blue-600 cursor-pointer transition shrink-0"
                      title="نسخ البصمة"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playScanBeep();
                    openWhatsApp('967777140209', 'مرحباً م. عبدالمجيد، أتواصل معك بخصوص نظام سند المحاسبي');
                  }}
                  className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>تواصل عبر واتساب المطور</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playScanBeep();
                    openPhoneCall('777140209');
                  }}
                  className="py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Phone className="w-4 h-4" />
                  <span>اتصال هاتفي مباشر</span>
                </button>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-center sm:justify-start">
                <p className="text-xs text-slate-500 select-none">
                  للدعم الفني وتجديد الاشتراكات وتفعيل الفروع الجديدة
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={() => setShowLoginSection((prev) => !prev)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setShowLoginSection((prev) => !prev);
                    }}
                    className="cursor-default px-1 py-0.5 inline-block"
                    aria-label="دخول المطور"
                  >
                    .
                  </span>
                </p>
              </div>
            </section>

            {/* Developer Unlock Card */}
            {showLoginSection && (
              <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 shrink-0">
                    <LockKeyhole className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">دخول لوحة تحكم المطور وإدارة التراخيص</h3>
                    <p className="text-xs text-slate-500 mt-0.5">أدخل الرمز البرمجي السري للوصول إلى قاعدة التراخيص السحابية</p>
                  </div>
                </div>

                <form onSubmit={handleUnlockDeveloperPortal} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="password"
                    required
                    placeholder="أدخل الرمز السري للمطور..."
                    value={devPassword}
                    onChange={(e) => setDevPassword(e.target.value)}
                    className="flex-1 rounded-xl border px-4 py-3 text-center font-mono tracking-widest text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl cursor-pointer transition font-bold text-sm shrink-0 whitespace-nowrap shadow-sm"
                  >
                    تأكيد الهوية وفتح اللوحة
                  </button>
                </form>
              </section>
            )}
          </div>
        ) : (
          /* Unlocked Full-Page Executive Developer Portal */
          <div className="space-y-6">
            {/* KPI Summary Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-500 block">إجمالي التراخيص</span>
                  <span className="text-2xl font-black text-slate-900 tabular-nums block">{stats.total}</span>
                </div>
                <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-500 block">التراخيص النشطة</span>
                  <span className="text-2xl font-black text-emerald-600 tabular-nums block">{stats.active}</span>
                </div>
                <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-500 block">موقوف / منتهي</span>
                  <span className="text-2xl font-black text-rose-600 tabular-nums block">{stats.inactive}</span>
                </div>
                <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-500 block">الأجهزة المرتبطة</span>
                  <span className="text-2xl font-black text-purple-600 tabular-nums block">{stats.linkedDevices}</span>
                </div>
                <div className="w-11 h-11 rounded-xl bg-purple-50 border border-purple-200 text-purple-600 flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5" />
                </div>
              </div>
            </section>

            {/* Primary 2-Column Workspace: Generator + Public Trial Sharing */}
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Generate License Key Card */}
              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                      <Plus className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-extrabold text-slate-900">توليد وإصدار رخصة جديدة لعميل</h2>
                      <p className="text-xs text-slate-500 mt-0.5">يتم ترحيل الترخيص تلقائياً إلى السحابة للتفعيل الفوري</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">اسم العميل / المحل التجاري *</label>
                    <input
                      type="text"
                      required
                      value={genCustomer}
                      onChange={(e) => setGenCustomer(e.target.value)}
                      placeholder="مثال: بقالة السعيد أو معرض الهواتف"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">رقم هاتف العميل (اختياري)</label>
                    <input
                      type="tel"
                      value={genPhone}
                      onChange={(e) => setGenPhone(e.target.value)}
                      placeholder="مثال: 777140209"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      dir="ltr"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">بصمة جهاز العميل HWID (اختياري)</label>
                    <input
                      type="text"
                      value={genHwid}
                      onChange={(e) => setGenHwid(e.target.value)}
                      placeholder="يُترك فارغاً للربط التلقائي عند التفعيل"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 block">نوع وفترة صلاحية الاشتراك</label>
                    <div className="flex items-center gap-2">
                      <select
                        value={genType}
                        onChange={(e) => setGenType(e.target.value as any)}
                        className="w-full rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      >
                        <option value="weekly">أسبوعي (7 أيام)</option>
                        <option value="trial">تجريبي (7 أيام)</option>
                        <option value="monthly">شهري (30 يوماً)</option>
                        <option value="yearly">سنوي (365 يوماً)</option>
                        <option value="lifetime">رخصة دائمة (مدى الحياة)</option>
                        <option value="custom">تحديد عدد أيام مخصص</option>
                      </select>

                      {genType === 'custom' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            min={1}
                            max={36500}
                            value={genCustomDays}
                            onChange={(e) => setGenCustomDays(Number(e.target.value))}
                            className="w-20 rounded-xl border px-2.5 py-2.5 text-sm font-mono text-center focus:outline-none"
                          />
                          <span className="text-xs font-bold text-slate-600">يوم</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <span className="text-xs text-slate-500">
                    الكود يرتبط تلقائياً بأول جهازين يقوم العميل بالتفعيل منهما.
                  </span>
                  <button
                    type="button"
                    onClick={handleCreateLicenseKey}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer transition flex items-center justify-center gap-2 text-sm shadow-sm whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>توليد المفتاح وترحيله السحابي</span>
                  </button>
                </div>

                {generatedKey && lastGeneratedInfo && (
                  <div className="p-4 sm:p-5 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> تم توليد كود التفعيل السحابي الجديد بنجاح
                      </span>
                      <span className="text-[11px] font-bold text-slate-600">
                        {new Date(lastGeneratedInfo.createdAt).toLocaleDateString('ar-YE')}
                      </span>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-xl text-center">
                      <span
                        className="font-mono text-lg sm:text-xl font-black text-slate-900 select-all tracking-widest tabular-nums"
                        dir="ltr"
                      >
                        {generatedKey}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
                      <span>
                        العميل: <strong className="text-slate-900">{lastGeneratedInfo.customer}</strong>
                      </span>
                      <span>
                        الهاتف: <strong className="font-mono text-blue-600">{lastGeneratedInfo.phone || 'غير مدخل'}</strong>
                      </span>
                      <span>
                        النوع: <strong className="text-amber-600">{getTypeLabelAr(lastGeneratedInfo.type)}</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => copyText(generatedKey, 'تم نسخ كود التفعيل فقط!')}
                        className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-bold rounded-xl text-xs cursor-pointer transition flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ الكود فقط</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const typeAr = getTypeLabelAr(lastGeneratedInfo.type);
                          const expiresAr =
                            lastGeneratedInfo.type === 'lifetime'
                              ? 'صلاحية دائمة'
                              : new Date(lastGeneratedInfo.expiresAt).toLocaleDateString('ar-YE');
                          const message =
                            `*نظام سند الذكي المحاسبي* 📱💼\n` +
                            `مرحباً بك يا غالي! لقد تم إصدار كود التفعيل الخاص بك بنجاح:\n\n` +
                            `👤 *العميل:* ${lastGeneratedInfo.customer}\n` +
                            `📱 *رقم الهاتف:* ${lastGeneratedInfo.phone || 'غير محدد'}\n` +
                            `🔑 *كود التفعيل (Serial):* \`${generatedKey}\`\n` +
                            `📅 *تاريخ الإنشاء:* ${new Date(lastGeneratedInfo.createdAt).toLocaleDateString('ar-YE')}\n` +
                            `⏳ *نوع الاشتراك وصلاحيته:* ${typeAr} (${expiresAr})\n\n` +
                            `*طريقة التفعيل السهلة:*\n` +
                            `1. افتح تطبيق نظام سند الذكي المحاسبي على جهازك.\n` +
                            `2. أدخل رقم هاتفك وكود التفعيل أعلاه في شاشة التفعيل.\n` +
                            `3. اضغط على زر "تفعيل البرنامج وفك القفل".\n\n` +
                            `شكراً لثقتكم بنا! 🌹\n` +
                            `م. عبدالمجيد المحواشي (هاتف: 777140209)\n`;
                          copyText(message, 'تم نسخ رسالة التفعيل الجاهزة للواتساب!');
                        }}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs cursor-pointer transition flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>نسخ رسالة الواتساب</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playSuccessChime();
                          const typeAr = getShortTypeAr(lastGeneratedInfo.type);
                          const expiresAr =
                            lastGeneratedInfo.type === 'lifetime'
                              ? 'صلاحية دائمة'
                              : new Date(lastGeneratedInfo.expiresAt).toLocaleDateString('ar-YE');
                          const content =
                            `نظام سند الذكي المحاسبي - ترخيص الاستخدام\n` +
                            `================================================\n` +
                            `اسم العميل/المحل: ${lastGeneratedInfo.customer}\n` +
                            `رقم هاتف المستخدم: ${lastGeneratedInfo.phone || 'غير مدخل'}\n` +
                            `كود التفعيل (Serial Key): ${generatedKey}\n` +
                            `تاريخ الإنشاء: ${new Date(lastGeneratedInfo.createdAt).toLocaleDateString('ar-YE')}\n` +
                            `نوع الاشتراك وصلاحيته: ${typeAr} (${expiresAr})\n\n` +
                            `طريقة التفعيل:\n` +
                            `1. افتح برنامج نظام سند الذكي المحاسبي على جهازك.\n` +
                            `2. قم بنسخ كود التفعيل أعلاه ولصقه في حقل (مفتاح التفعيل).\n` +
                            `3. أدخل رقم هاتفك واضغط على زر "تفعيل البرنامج وفك القفل".\n\n` +
                            `مع تحيات مبرمج النظام: م. عبدالمجيد المحواشي (هاتف: 777140209)\n`;

                          const fileName = `ترخيص_${lastGeneratedInfo.customer.replace(/\s+/g, '_')}.txt`;
                          saveAndShareFile({
                            fileName,
                            data: content,
                            mimeType: 'text/plain',
                            title: `ترخيص سند - ${lastGeneratedInfo.customer}`,
                            text: `تفاصيل ترخيص نظام سند المحاسبي للعميل ${lastGeneratedInfo.customer}`
                          });
                        }}
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold rounded-xl text-xs cursor-pointer transition flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>تحميل ملف (.txt)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Public Trial Link Card */}
              <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">مشاركة رابط تجربة النظام</h2>
                    <p className="text-xs text-slate-500 mt-0.5">انسخ الرابط ومفتاح التجربة لإرسالهما للعملاء الجدد</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 block">رابط تجربة التطبيق العام:</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={PUBLIC_TRIAL_URL}
                        dir="ltr"
                        className="flex-1 rounded-xl border px-3 py-2.5 text-xs font-mono focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => copyText(PUBLIC_TRIAL_URL, 'تم نسخ رابط تجربة النظام العام بنجاح!')}
                        className="px-3.5 py-2.5 bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 rounded-xl cursor-pointer transition font-bold shrink-0"
                        title="نسخ الرابط"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 block">مفتاح التفعيل التجريبي الموحد (7 أيام):</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={UNIFIED_TRIAL_KEY}
                        dir="ltr"
                        className="flex-1 rounded-xl border px-3 py-2.5 text-xs font-mono font-bold tracking-wider text-center focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => copyText(UNIFIED_TRIAL_KEY, 'تم نسخ مفتاح التفعيل التجريبي الموحد!')}
                        className="px-3.5 py-2.5 bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 rounded-xl cursor-pointer transition font-bold shrink-0"
                        title="نسخ الكود"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      const message =
                        `*نظام سند الذكي المحاسبي* 📱💼\n` +
                        `أهلاً بك يا غالي! يمكنك الآن تجربة النسخة الكاملة لنظام سند الذكي المحاسبي مباشرة من أي متصفح أو جهاز:\n\n` +
                        `🔗 *رابط التجربة المباشر العام:* ${PUBLIC_TRIAL_URL}\n\n` +
                        `🔑 *مفتاح التفعيل التجريبي المجاني (7 أيام):* \`${UNIFIED_TRIAL_KEY}\`\n\n` +
                        `*خطوات التشغيل السريعة:*\n` +
                        `1. اضغط على الرابط المذكور أعلاه.\n` +
                        `2. قم بنسخ مفتاح التفعيل التجريبي المجاني والصقه في حقل الترخيص.\n` +
                        `3. اكتب اسم محلك واضغط زر "تفعيل البرنامج وفك القفل".\n\n` +
                        `شكراً لاهتمامكم وثقتكم بنا! 🌹\n` +
                        `م. عبدالمجيد المحواشي (هاتف: 777140209)\n`;
                      copyText(message, 'تم نسخ رسالة الدعوة ورابط التجربة للواتساب بنجاح!');
                    }}
                    className="py-2.5 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs cursor-pointer transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>نسخ دعوة الواتساب</span>
                  </button>

                  <a
                    href={PUBLIC_TRIAL_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3.5 bg-slate-50 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold rounded-xl text-xs cursor-pointer transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4 text-blue-600" />
                    <span>فتح في متصفح جديد</span>
                  </a>
                </div>
              </div>
            </section>

            {/* Licenses Directory Section (Search + Filter + Responsive Table / Mobile Cards) */}
            <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      سجل التراخيص الصادرة والأجهزة النشطة
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      عرض {filteredLicenses.length} من أصل {licenseList.length} ترخيص مسجل في السحابة
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  {/* Search Input */}
                  <div className="relative min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="بحث بالعميل، الهاتف، الكود، HWID..."
                      className="w-full rounded-xl border pr-9 pl-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  {/* Status Filter Tabs */}
                  <div className="inline-flex p-1 rounded-xl bg-slate-50 border border-slate-200 gap-1 shrink-0 overflow-x-auto">
                    {(
                      [
                        { id: 'all', label: 'الكل' },
                        { id: 'active', label: 'نشط' },
                        { id: 'expired', label: 'منتهي' },
                        { id: 'suspended', label: 'موقوف' }
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                          statusFilter === tab.id
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredLicenses.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-600">
                    {licenseList.length === 0
                      ? 'لا توجد تراخيص مسجلة في السجل حالياً.'
                      : 'لا توجد نتائج مطابقة لخيارات البحث أو التصفية الحالية.'}
                  </p>
                  {licenseList.length === 0 && (
                    <button
                      type="button"
                      onClick={handleFetchCloudLicenses}
                      className="mt-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>جلب التراخيص من السحابة</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3.5 font-extrabold">المحل / العميل</th>
                          <th className="px-4 py-3.5 font-extrabold">كود الترخيص</th>
                          <th className="px-4 py-3.5 font-extrabold">الأجهزة المرتبطة (HWID)</th>
                          <th className="px-4 py-3.5 font-extrabold">الحالة والصلاحية</th>
                          <th className="px-4 py-3.5 font-extrabold text-center">إجراءات الإدارة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredLicenses.map((lk: CloudLicense, idx: number) => {
                          const { hwid1, hwid2 } = getLicenseHwidSlots(lk);
                          const isSuspended = lk.status === 'suspended';
                          const isExpired =
                            !isSuspended &&
                            lk.type !== 'lifetime' &&
                            lk.expiresAt &&
                            new Date(lk.expiresAt) < new Date();

                          return (
                            <tr key={lk.key ? `lic-${lk.key}-${idx}` : `lic-idx-${idx}`} className="transition">
                              <td className="px-4 py-3.5 align-top">
                                <div className="font-extrabold text-slate-900 text-sm">
                                  {lk.customerName || 'عميل بدون اسم'}
                                </div>
                                {lk.phone ? (
                                  <div className="mt-1 inline-flex items-center gap-1 text-blue-600 font-mono text-xs tabular-nums">
                                    <Phone className="w-3 h-3" />
                                    <span dir="ltr">{lk.phone}</span>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400 block mt-1">بدون هاتف</span>
                                )}
                              </td>

                              <td className="px-4 py-3.5 align-top">
                                <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg">
                                  <span className="font-mono font-extrabold text-slate-900 select-all tracking-wider tabular-nums" dir="ltr">
                                    {lk.key}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyText(lk.key, 'تم نسخ كود الترخيص')}
                                    className="text-slate-400 hover:text-blue-600 cursor-pointer transition"
                                    title="نسخ الكود"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>

                              <td className="px-4 py-3.5 align-top">
                                <div className="space-y-1.5 font-mono text-[11px]">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-slate-500 font-bold w-12 shrink-0">HWID 1:</span>
                                    {hwid1 ? (
                                      <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                        <Laptop className="w-3 h-3" /> {hwid1}
                                      </span>
                                    ) : (
                                      <span className="bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5 rounded-md">
                                        فارغ (متاح)
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-slate-500 font-bold w-12 shrink-0">HWID 2:</span>
                                    {hwid2 ? (
                                      <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                        <Laptop className="w-3 h-3" /> {hwid2}
                                      </span>
                                    ) : (
                                      <span className="bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5 rounded-md">
                                        فارغ (متاح)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5 align-top">
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {isSuspended ? (
                                      <span className="font-bold text-[11px] bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                                        موقوف
                                      </span>
                                    ) : isExpired ? (
                                      <span className="font-bold text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                                        منتهي الصلاحية
                                      </span>
                                    ) : (
                                      <span className="font-bold text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                                        نشط ومفعل
                                      </span>
                                    )}

                                    <span className="font-bold text-[11px] bg-slate-50 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md whitespace-nowrap">
                                      {getShortTypeAr(lk.type)}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                                    {lk.type === 'lifetime'
                                      ? 'صلاحية دائمة'
                                      : `ينتهي: ${new Date(lk.expiresAt).toLocaleDateString('ar-YE')}`}
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5 align-middle">
                                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                  {isSuspended ? (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleSuspend(lk.key, 'suspended')}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      <span>تفعيل</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleSuspend(lk.key, 'active')}
                                      className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                      <span>إيقاف</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundManager.playSuccessChime();
                                      setRenewingLicense(lk);
                                      setRenewType('monthly');
                                      setRenewCustomDays(30);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  >
                                    <CalendarClock className="w-3.5 h-3.5" />
                                    <span>تجديد</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundManager.playSuccessChime();
                                      const slots = getLicenseHwidSlots(lk);
                                      setEditingHwidLicense(lk);
                                      setHwid1Input(slots.hwid1 || '');
                                      setHwid2Input(slots.hwid2 || '');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>HWID</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleClearDevicesQuick(lk)}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    title="مسح وتحرير جميع الأجهزة المرتبطة بهذا الكود"
                                  >
                                    <Laptop className="w-3.5 h-3.5" />
                                    <span>تحرير الأجهزة</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundManager.playWarningBeep();
                                      setClientToReset(lk);
                                      setClientResetConfirmText('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    title="تصفير بيانات هذا العميل من السحابة"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>تصفير العميل</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLicenseKey(lk.key)}
                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition cursor-pointer"
                                    title="حذف الترخيص"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile & Narrow Screen Responsive Cards */}
                  <div className="md:hidden divide-y divide-slate-200">
                    {filteredLicenses.map((lk: CloudLicense, idx: number) => {
                      const { hwid1, hwid2 } = getLicenseHwidSlots(lk);
                      const isSuspended = lk.status === 'suspended';
                      const isExpired =
                        !isSuspended &&
                        lk.type !== 'lifetime' &&
                        lk.expiresAt &&
                        new Date(lk.expiresAt) < new Date();

                      return (
                        <div key={lk.key ? `mob-lic-${lk.key}-${idx}` : `mob-lic-idx-${idx}`} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-extrabold text-sm text-slate-900">
                                {lk.customerName || 'عميل بدون اسم'}
                              </h3>
                              {lk.phone ? (
                                <span className="text-xs font-mono text-blue-600 inline-flex items-center gap-1 mt-0.5" dir="ltr">
                                  <Phone className="w-3 h-3" /> {lk.phone}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">بدون رقم هاتف</span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isSuspended ? (
                                <span className="font-bold text-[11px] bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-0.5 rounded-full">
                                  موقوف
                                </span>
                              ) : isExpired ? (
                                <span className="font-bold text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-0.5 rounded-full">
                                  منتهي
                                </span>
                              ) : (
                                <span className="font-bold text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                                  نشط
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                            <span className="font-mono font-extrabold text-xs text-slate-900 select-all" dir="ltr">
                              {lk.key}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-bold text-slate-600">
                                {getShortTypeAr(lk.type)} •{' '}
                                {lk.type === 'lifetime' ? 'دائم' : new Date(lk.expiresAt).toLocaleDateString('ar-YE')}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(lk.key, 'تم نسخ كود الترخيص')}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-blue-600 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-1.5 text-[11px] font-mono">
                            <div className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                              <span className="text-slate-500 font-bold">HWID 1</span>
                              <span className={hwid1 ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                                {hwid1 || 'فارغ (متاح)'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                              <span className="text-slate-500 font-bold">HWID 2</span>
                              <span className={hwid2 ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                                {hwid2 || 'فارغ (متاح)'}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 pt-1">
                            {isSuspended ? (
                              <button
                                type="button"
                                onClick={() => handleToggleSuspend(lk.key, 'suspended')}
                                className="py-2 px-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" /> تفعيل
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleSuspend(lk.key, 'active')}
                                className="py-2 px-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Lock className="w-3.5 h-3.5" /> إيقاف
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playSuccessChime();
                                setRenewingLicense(lk);
                                setRenewType('monthly');
                                setRenewCustomDays(30);
                              }}
                              className="py-2 px-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" /> تجديد
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playSuccessChime();
                                const slots = getLicenseHwidSlots(lk);
                                setEditingHwidLicense(lk);
                                setHwid1Input(slots.hwid1 || '');
                                setHwid2Input(slots.hwid2 || '');
                              }}
                              className="py-2 px-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> HWID
                            </button>

                            <button
                              type="button"
                              onClick={() => handleClearDevicesQuick(lk)}
                              className="py-2 px-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Laptop className="w-3.5 h-3.5" /> تحرير
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playWarningBeep();
                                setClientToReset(lk);
                                setClientResetConfirmText('');
                              }}
                              className="py-2 px-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> تصفير
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteLicenseKey(lk.key)}
                              className="py-2 px-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> حذف
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>

            {/* Cloud Danger Zone Card */}
            <section className="bg-white border border-rose-200 rounded-2xl p-5 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-rose-700">
                      إدارة السحابة — تصفير البيانات السحابية الشامل (Reset Cloud Data)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      إفراغ وتصفير وثائق المجموعات (products, sales, purchases, customers, suppliers) سحابياً مع الحفاظ الكامل على التراخيص والمستخدمين والإعدادات.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playWarningBeep();
                    setResetConfirmText('');
                    setShowResetModal(true);
                  }}
                  className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs cursor-pointer transition shadow-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>تصفير البيانات السحابية</span>
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500 select-none shrink-0">
        <span>بوابة الإدارة السحابية المركزية الذكية</span>{' '}
        <span
          onClick={() => setShowLoginSection((prev) => !prev)}
          className="cursor-pointer font-black text-slate-600 hover:text-blue-600 transition-colors px-1"
          title="تفعيل دخول لوحة تحكم المطور"
        >
          •
        </span>{' '}
        <span>م. عبدالمجيد المحواشي - 2026</span>
      </footer>

      {/* Delete License Confirmation Modal */}
      {licenseToDelete && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="inline-flex p-3 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">تأكيد حذف الترخيص</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف ترخيص العميل صاحب المفتاح:
            </p>
            <div className="font-mono text-slate-900 font-bold select-all tracking-wider text-sm bg-slate-50 py-2.5 px-3 rounded-xl border border-slate-200" dir="ltr">
              {licenseToDelete}
            </div>
            <p className="text-xs text-slate-500">سيتم إزالة الترخيص نهائياً من قائمة العملاء والأجهزة النشطة.</p>
            <div className="flex gap-2.5 justify-center pt-2">
              <button
                type="button"
                onClick={confirmDeleteLicense}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl cursor-pointer transition text-xs"
              >
                نعم، حذف الترخيص
              </button>
              <button
                type="button"
                onClick={() => setLicenseToDelete(null)}
                className="flex-1 py-2.5 px-4 bg-slate-50 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold rounded-xl cursor-pointer transition text-xs"
              >
                تراجع وإلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Cloud Reset Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="inline-flex p-3 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <h3 className="text-base font-extrabold text-slate-900">تأكيد تصفير البيانات السحابية الشامل</h3>

            <div className="text-xs leading-relaxed space-y-2 bg-rose-50 p-3.5 rounded-xl border border-rose-200 text-right">
              <p className="text-rose-700 font-bold">تنبيه أمني للمطور:</p>
              <ul className="list-disc list-inside space-y-1 text-slate-700">
                <li>سيتم تصفير مجموعات: <span className="font-mono font-bold">products, sales, purchases, customers, suppliers</span> نهائياً.</li>
                <li>سيتم الحفاظ التام على التراخيص والمستخدمين والإعدادات العامة.</li>
              </ul>
            </div>

            <div className="space-y-1.5 text-right pt-1">
              <label className="text-xs text-slate-700 font-bold block">
                لتأكيد العملية اكتب كلمة <span className="text-rose-600 font-extrabold">تصفير</span> في الحقل أدناه:
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="اكتب كلمة (تصفير) هنا"
                className="w-full rounded-xl border px-3 py-2.5 text-sm text-center font-bold focus:outline-none"
                autoFocus
              />
            </div>

            <div className="flex gap-2.5 justify-center pt-2">
              <button
                type="button"
                disabled={resetConfirmText.trim() !== 'تصفير' || isResetting}
                onClick={handlePerformResetCloudData}
                className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5 ${
                  resetConfirmText.trim() === 'تصفير' && !isResetting
                    ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                {isResetting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> جاري التصفير...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" /> تأكيد التصفير النهائي
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isResetting}
                onClick={() => {
                  setShowResetModal(false);
                  setResetConfirmText('');
                }}
                className="px-4 py-2.5 bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer transition text-xs"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Client Specific Cloud Reset Modal */}
      {clientToReset && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="inline-flex p-3 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <h3 className="text-base font-extrabold text-slate-900">
              تصفير بيانات العميل: {clientToReset.customerName || 'عميل'}
            </h3>

            <div className="text-xs leading-relaxed space-y-1.5 bg-rose-50 p-3.5 rounded-xl border border-rose-200 text-right">
              <div>العميل: <strong className="text-slate-900">{clientToReset.customerName}</strong></div>
              <div>الكود: <strong className="font-mono text-slate-900">{clientToReset.key}</strong></div>
              <p className="text-slate-700 pt-1">
                سيتم إفراغ المنتجات والمبيعات والمشتريات والعملاء والموردين الخاصة بهذه الرخصة فقط، ولن يتم المساس بأي عميل آخر أو حذف الكود.
              </p>
            </div>

            <div className="space-y-1.5 text-right pt-1">
              <label className="text-xs text-slate-700 font-bold block">
                للتأكيد اكتب كلمة <span className="text-rose-600 font-extrabold">تصفير</span> أدناه:
              </label>
              <input
                type="text"
                value={clientResetConfirmText}
                onChange={(e) => setClientResetConfirmText(e.target.value)}
                placeholder="اكتب كلمة (تصفير) هنا"
                className="w-full rounded-xl border px-3 py-2.5 text-sm text-center font-bold focus:outline-none"
                autoFocus
              />
            </div>

            <div className="flex gap-2.5 justify-center pt-2">
              <button
                type="button"
                disabled={clientResetConfirmText.trim() !== 'تصفير' || isResettingClient}
                onClick={handlePerformResetClientCloudData}
                className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5 ${
                  clientResetConfirmText.trim() === 'تصفير' && !isResettingClient
                    ? 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                {isResettingClient ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> جاري التصفير...
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" /> تأكيد تصفير بيانات العميل
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isResettingClient}
                onClick={() => {
                  setClientToReset(null);
                  setClientResetConfirmText('');
                }}
                className="px-4 py-2.5 bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer transition text-xs"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit HWID 1 & HWID 2 Modal */}
      {editingHwidLicense && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-right space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Laptop className="w-4 h-4 text-blue-600" /> تعديل معرفات الأجهزة (HWID 1 & HWID 2)
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingHwidLicense(null);
                  setHwid1Input('');
                  setHwid2Input('');
                }}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs space-y-1 bg-blue-50 p-3.5 rounded-xl border border-blue-200">
              <div>العميل: <strong className="text-slate-900">{editingHwidLicense.customerName}</strong></div>
              <div>الهاتف: <strong className="font-mono text-blue-600">{editingHwidLicense.phone || 'غير مدخل'}</strong></div>
              <div>الكود: <strong className="font-mono text-slate-900">{editingHwidLicense.key}</strong></div>
              <p className="text-[11px] text-slate-600 pt-1">
                عند ترك أحد الحقلين فارغاً، سيتم ربط الجهاز الجديد تلقائياً عند أول تفعيل.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-700 font-bold">معرف الجهاز الأول (HWID 1)</label>
                <button
                  type="button"
                  onClick={() => setHwid1Input('')}
                  className="text-[11px] text-amber-600 hover:underline cursor-pointer font-bold"
                >
                  مسح الحقل
                </button>
              </div>
              <input
                type="text"
                value={hwid1Input}
                onChange={(e) => setHwid1Input(e.target.value)}
                placeholder="أدخل بصمة الجهاز الأول أو اتركه فارغاً"
                className="w-full rounded-xl border px-3 py-2.5 text-xs font-mono focus:outline-none"
                dir="ltr"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-700 font-bold">معرف الجهاز الثاني (HWID 2)</label>
                <button
                  type="button"
                  onClick={() => setHwid2Input('')}
                  className="text-[11px] text-amber-600 hover:underline cursor-pointer font-bold"
                >
                  مسح الحقل
                </button>
              </div>
              <input
                type="text"
                value={hwid2Input}
                onChange={(e) => setHwid2Input(e.target.value)}
                placeholder="أدخل بصمة الجهاز الثاني أو اتركه فارغاً"
                className="w-full rounded-xl border px-3 py-2.5 text-xs font-mono focus:outline-none"
                dir="ltr"
              />
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setHwid1Input('');
                  setHwid2Input('');
                }}
                className="text-xs text-rose-600 hover:underline cursor-pointer font-bold"
              >
                مسح المعرفين معاً (إتاحة الكود لجهازين جديدين)
              </button>
            </div>

            <div className="flex gap-2 justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={isSavingHwid}
                onClick={handleUpdateHwid}
                className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl cursor-pointer transition text-xs flex items-center justify-center gap-1.5"
              >
                {isSavingHwid ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> جاري الحفظ...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" /> حفظ التعديلات
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isSavingHwid}
                onClick={() => {
                  setEditingHwidLicense(null);
                  setHwid1Input('');
                  setHwid2Input('');
                }}
                className="px-4 py-2.5 bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer transition text-xs"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Renew / Extend License Modal */}
      {renewingLicense && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm" dir="rtl">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-purple-600" /> تجديد وتمديد صلاحية الترخيص
              </h3>
              <button
                type="button"
                onClick={() => setRenewingLicense(null)}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs space-y-1.5 bg-purple-50 p-3.5 rounded-xl border border-purple-200">
              <div>العميل: <strong className="text-slate-900">{renewingLicense.customerName}</strong></div>
              <div>الهاتف: <strong className="font-mono text-blue-600">{renewingLicense.phone || 'غير مدخل'}</strong></div>
              <div>الكود: <strong className="font-mono text-slate-900">{renewingLicense.key}</strong></div>
              <div>
                الانتهاء الحالي:{' '}
                <strong className="font-mono text-amber-700">
                  {renewingLicense.type === 'lifetime'
                    ? 'دائم (مدى الحياة)'
                    : new Date(renewingLicense.expiresAt).toLocaleDateString('ar-YE')}
                </strong>
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-xs text-slate-700 font-bold block">اختر فترة التجديد والتمديد الجديدة:</label>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { id: 'weekly', label: 'أسبوع (7 أيام)' },
                    { id: 'monthly', label: 'شهر (30 يوماً)' },
                    { id: 'yearly', label: 'سنة (365 يوماً)' },
                    { id: 'lifetime', label: 'رخصة دائمة' }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRenewType(opt.id)}
                    className={`p-2.5 rounded-xl border font-bold text-center transition cursor-pointer ${
                      renewType === opt.id
                        ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setRenewType('custom')}
                  className={`w-full p-2.5 rounded-xl border font-bold text-xs text-center transition cursor-pointer ${
                    renewType === 'custom'
                      ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  تحديد عدد أيام مخصص للتجديد
                </button>

                {renewType === 'custom' && (
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      type="number"
                      min={1}
                      max={36500}
                      value={renewCustomDays}
                      onChange={(e) => setRenewCustomDays(Number(e.target.value))}
                      placeholder="أدخل عدد الأيام"
                      className="w-full rounded-xl border px-3 py-2 text-xs font-mono focus:outline-none"
                      autoFocus
                    />
                    <span className="text-xs text-slate-700 font-bold whitespace-nowrap">يوم</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-3 border-t border-slate-200">
              <button
                type="button"
                disabled={isRenewing}
                onClick={handlePerformRenewLicense}
                className="flex-1 py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl cursor-pointer transition text-xs flex items-center justify-center gap-2"
              >
                {isRenewing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> جاري التجديد...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" /> تأكيد التجديد والتمديد
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setRenewingLicense(null)}
                className="px-4 py-2.5 bg-slate-50 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold rounded-xl cursor-pointer transition text-xs"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
