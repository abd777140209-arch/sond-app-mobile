/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  Save, 
  Shield, 
  Download, 
  Upload, 
  AlertTriangle, 
  KeyRound, 
  Award, 
  Building2, 
  DollarSign, 
  MapPin, 
  Phone, 
  FileText,
  Palette, 
  LayoutGrid, 
  Sun, 
  Moon,
  Mail, 
  HardDrive, 
  Cloud, 
  Wifi, 
  Coins, 
  Plus, 
  Trash2, 
  Image as ImageIcon,
  Check,
  CheckCircle,
  ShieldAlert,
  Sparkles,
  Folder,
  FolderOpen,
  RefreshCw,
  Clock,
  ToggleLeft,
  ToggleRight,
  UserCheck,
  CheckCircle2,
  FolderTree,
  Share2,
  Monitor,
  Smartphone,
  Tablet,
  Printer,
  SlidersHorizontal,
  Zap
} from 'lucide-react';
import PrinterInvoiceStudio from './PrinterInvoiceStudio';
import DesktopUpdateCard from './DesktopUpdateCard';
import { getEffectivePrinterSettings } from '../utils/printerDefaults';
import { printSalesInvoiceThermalHTML } from '../services/ReceiptPrinter';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { SystemSettings, AppTheme, CardShape, DisplayDensity, CurrencyRate, BackupFrequency } from '../types';
import { ensureCustomFolder, saveAndShareFile, ensureStoragePermissions } from '../utils/fileExport';
import { DEFAULT_CURRENCIES } from '../utils/seedData';
import { soundManager } from '../utils/sound';
import { loadLicenseLocally, saveLicenseLocally, generateHWID, LicenseInfo } from '../utils/licensing';
import { activateLicenseOnCloud } from '../utils/firebase';
import { safeStorage } from '../utils/safeStorage';
import { showToast } from '../utils/toast';

interface SettingsProps {
  settings: SystemSettings;
  onSaveSettings: (settings: SystemSettings) => void;
  onBackupData: () => void;
  onRestoreData: (restoredData: any) => boolean | Promise<boolean>;
  onResetDatabase: (onProgress?: (stepLabel: string, deletedCount: number) => void) => Promise<{ success: boolean; deletedCount: number; resetTimestamp: string }> | void;
  onOpenDevPortal?: () => void;
}

export default function Settings({
  settings,
  onSaveSettings,
  onBackupData,
  onRestoreData,
  onResetDatabase,
  onOpenDevPortal
}: SettingsProps) {
  // Local state form variables
  const [storeName, setStoreName] = useState(
    settings.storeName || localStorage.getItem('smart_accounting_store_name') || ''
  );
  const [storeLogoUrl, setStoreLogoUrl] = useState(
    settings.storeLogoUrl || localStorage.getItem('smart_accounting_company_logo') || ''
  );
  const [currency, setCurrency] = useState(settings.currency || 'ر.ي');
  const [address, setAddress] = useState(
    settings.address || localStorage.getItem('smart_accounting_address') || localStorage.getItem('sanad_store_address') || ''
  );
  const [phone, setPhone] = useState(
    settings.phone || localStorage.getItem('smart_accounting_phone') || localStorage.getItem('sanad_store_phone') || ''
  );
  const [invoiceFooterNote, setInvoiceFooterNote] = useState(
    settings.invoiceFooterNote || localStorage.getItem('sanad_invoice_footer_note') || 'البضاعة المباعة لا تُرد ولا تُستبدل إلا بالوصل وشروط الضمان المعتمدة. شكراً لتعاملكم معنا.'
  );
  const [pinCode, setPinCode] = useState(settings.pinCode);
  const [isPinEnabled, setIsPinEnabled] = useState(settings.isPinEnabled);
  const [protectedSections, setProtectedSections] = useState<string[]>(() => {
    return settings.protectedSections || ['settings', 'reports'];
  });
  const [privacyPinCode, setPrivacyPinCode] = useState(settings.privacyPinCode || settings.pinCode || '1234');
  const [isPrivacyPinEnabled, setIsPrivacyPinEnabled] = useState(settings.isPrivacyPinEnabled ?? true);
  const [isBiometricEnabled] = useState(() => {
    return localStorage.getItem('sond_biometrics_enabled') === 'true';
  });

  // Sync state if settings prop changes externally or on component remount
  useEffect(() => {
    if (settings) {
      if (settings.storeName !== undefined) {
        setStoreName(settings.storeName || localStorage.getItem('smart_accounting_store_name') || '');
      }
      if (settings.address !== undefined) {
        setAddress(settings.address || localStorage.getItem('smart_accounting_address') || localStorage.getItem('sanad_store_address') || '');
      }
      if (settings.phone !== undefined) {
        setPhone(settings.phone || localStorage.getItem('smart_accounting_phone') || localStorage.getItem('sanad_store_phone') || '');
      }
      if (settings.currency !== undefined) {
        setCurrency(settings.currency);
      }
      if (settings.storeLogoUrl !== undefined) {
        setStoreLogoUrl(settings.storeLogoUrl || localStorage.getItem('smart_accounting_company_logo') || '');
      }
      if (settings.invoiceFooterNote !== undefined) {
        setInvoiceFooterNote(settings.invoiceFooterNote || localStorage.getItem('sanad_invoice_footer_note') || '');
      }
      if (settings.pinCode !== undefined) setPinCode(settings.pinCode);
      if (settings.isPinEnabled !== undefined) setIsPinEnabled(settings.isPinEnabled);
      if (settings.protectedSections) setProtectedSections(settings.protectedSections);
      if (settings.privacyPinCode) setPrivacyPinCode(settings.privacyPinCode);
      if (settings.isPrivacyPinEnabled !== undefined) setIsPrivacyPinEnabled(settings.isPrivacyPinEnabled);
      if (settings.appTheme) {
        const validThemes: AppTheme[] = [
          'dark-luxury',
          'light-clean',
          'obsidian-midnight',
          'royal-imperial',
          'global-platinum',
          'velvet-burgundy',
          'emerald-palace',
          'sapphire-crown',
          'titanium-bronze'
        ];
        setAppTheme(validThemes.includes(settings.appTheme) ? settings.appTheme : 'dark-luxury');
      }
      if (settings.cardShape) setCardShape(settings.cardShape);
      if (settings.density) setDensity(settings.density);
      if (settings.deviceMode) setDeviceMode(settings.deviceMode);
      if (settings.backupFolderPath) setBackupFolderPath(settings.backupFolderPath);
      if (settings.localBackupSchedule) setLocalBackupSchedule(settings.localBackupSchedule);
      if (settings.autoBackupOnExit !== undefined) setAutoBackupOnExit(settings.autoBackupOnExit);
      if (settings.driveBackupAccount) setDriveBackupAccount(settings.driveBackupAccount);
      if (settings.driveBackupSchedule) setDriveBackupSchedule(settings.driveBackupSchedule);
      if (settings.lastLocalBackupDate) setLastLocalBackupDate(settings.lastLocalBackupDate);
      if (settings.lastDriveBackupDate) setLastDriveBackupDate(settings.lastDriveBackupDate);
    }
  }, [settings]);

  // Upgrade License State
  const [upgradeKey, setUpgradeKey] = useState('');
  const [isUpgrading, setIsUpgrading] = useState(false);

  // Theme & Layout state
  const [appTheme, setAppTheme] = useState<AppTheme>(() => {
    const validThemes: AppTheme[] = [
      'dark-luxury',
      'light-clean',
      'obsidian-midnight',
      'royal-imperial',
      'global-platinum',
      'velvet-burgundy',
      'emerald-palace',
      'sapphire-crown',
      'titanium-bronze'
    ];
    return settings.appTheme && validThemes.includes(settings.appTheme)
      ? settings.appTheme
      : 'dark-luxury';
  });
  const [cardShape, setCardShape] = useState<CardShape>(settings.cardShape || 'soft');
  const [density, setDensity] = useState<DisplayDensity>(settings.density || 'comfortable');
  const [deviceMode, setDeviceMode] = useState<'mobile' | 'desktop'>(settings.deviceMode || 'mobile');
  const [layoutPreference, setLayoutPreference] = useState<'mobile' | 'desktop'>(() => {
    return (localStorage.getItem('app_layout_preference') as 'mobile' | 'desktop') || settings.deviceMode || 'mobile';
  });

  const handleLayoutPreferenceChange = (mode: 'mobile' | 'desktop') => {
    soundManager.playScanBeep();
    setLayoutPreference(mode);
    setDeviceMode(mode);
    
    // Save preference to localStorage
    safeStorage.setItem('app_layout_preference', mode);
    safeStorage.setItem('app_interface_mode', mode);
    
    // Immediately toggle HTML class
    if (typeof document !== 'undefined') {
      if (mode === 'desktop') {
        document.documentElement.classList.add('mode-desktop');
        document.documentElement.classList.remove('mode-mobile');
      } else {
        document.documentElement.classList.add('mode-mobile');
        document.documentElement.classList.remove('mode-desktop');
      }
    }

    // Fire event listeners
    window.dispatchEvent(new Event('app_layout_changed'));
    window.dispatchEvent(new CustomEvent('app_interface_mode_changed', { detail: mode }));

    // Update parent settings
    const updated = { ...settings, deviceMode: mode };
    onSaveSettings(updated);
  };

  // WhatsApp-style Backup State
  const [backupFolderPath, setBackupFolderPath] = useState<string>(
    settings.backupFolderPath || 'Documents/SanadAccounting'
  );
  const [localBackupSchedule, setLocalBackupSchedule] = useState<BackupFrequency>(
    settings.localBackupSchedule || 'daily'
  );
  const [autoBackupOnExit, setAutoBackupOnExit] = useState<boolean>(
    settings.autoBackupOnExit ?? true
  );
  const [driveBackupAccount, setDriveBackupAccount] = useState<string>(
    settings.driveBackupAccount || 'حساب Google Drive المرتبط'
  );
  const [driveBackupSchedule, setDriveBackupSchedule] = useState<BackupFrequency>(
    settings.driveBackupSchedule || 'weekly'
  );
  const [lastLocalBackupDate, setLastLocalBackupDate] = useState<string>(
    settings.lastLocalBackupDate || ''
  );
  const [lastDriveBackupDate, setLastDriveBackupDate] = useState<string>(
    settings.lastDriveBackupDate || ''
  );

  // Folder & Drive Modals State
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [folderInputVal, setFolderInputVal] = useState(backupFolderPath);
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [driveAccountInputVal, setDriveAccountInputVal] = useState(driveBackupAccount);
  const [settingsTab, setSettingsTab] = useState<'all' | 'printer'>('all');

  // Full Cloud & Local Reset Modal State
  const [showCloudResetModal, setShowCloudResetModal] = useState(false);
  const [isResettingCloud, setIsResettingCloud] = useState(false);
  const [resetStepLabel, setResetStepLabel] = useState('');
  const [resetDeletedCount, setResetDeletedCount] = useState(0);
  const [resetCompletedResult, setResetCompletedResult] = useState<{ deletedCount: number; resetTimestamp: string } | null>(null);

  const [saveSuccess, setSaveSuccess] = useState(false);
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [confirmingDeleteLogo, setConfirmingDeleteLogo] = useState(false);
  const [currentLicense, setCurrentLicense] = useState<LicenseInfo>(() => loadLicenseLocally());

  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleUpgradeLicense = async () => {
    if (!upgradeKey.trim()) {
      soundManager.playWarningBeep();
      showToast('يرجى إدخال كود التفعيل أولاً!', 'warning');
      return;
    }

    setIsUpgrading(true);
    try {
      const hwid = currentLicense.hwid || generateHWID();
      const res = await activateLicenseOnCloud(
        upgradeKey.trim(), 
        hwid, 
        currentLicense.customerName || storeName, 
        phone
      );

      if (res.success && res.data) {
        soundManager.playSuccessChime();
        showToast('تم ترقية اشتراكك وتفعيل الترخيص الجديد بنجاح!', 'success');
        const updatedLicense: LicenseInfo = {
          licenseKey: res.data.key,
          status: (res.data.status === 'suspended' ? 'expired' : res.data.status) as any,
          activatedAt: new Date().toISOString(),
          expiresAt: res.data.expiresAt,
          hwid: hwid,
          subscriptionType: res.data.type,
          customerName: res.data.customerName || 'عميل سند'
        };
        saveLicenseLocally(updatedLicense);
        setCurrentLicense(updatedLicense);
        setUpgradeKey('');
        setTimeout(() => window.location.reload(), 600);
      } else {
        soundManager.playWarningBeep();
        showToast(`فشل التفعيل: ${res.message || 'الكود غير صالح أو مستخدم'}`, 'error');
      }
    } catch (err) {
      soundManager.playWarningBeep();
      showToast('حدث خطأ أثناء الاتصال بالخادم، يرجى المحاولة لاحقاً', 'error');
    } finally {
      setIsUpgrading(false);
    }
  };

  const handleDeactivate = () => {
    soundManager.playWarningBeep();
    if (!confirmingDeactivate) {
      setConfirmingDeactivate(true);
      return;
    }
    const unlicensed: LicenseInfo = {
      licenseKey: '',
      status: 'unlicensed',
      activatedAt: '',
      expiresAt: '',
      hwid: generateHWID(),
      subscriptionType: 'trial'
    };
    saveLicenseLocally(unlicensed);
    soundManager.playSuccessChime();
    showToast('تم إلغاء تفعيل الجهاز بنجاح! سيتم إعادة تحميل الصفحة.', 'info');
    setTimeout(() => window.location.reload(), 700);
  };

  // Currencies state
  const [currenciesList, setCurrenciesList] = useState<CurrencyRate[]>(() => {
    return settings.currencies && settings.currencies.length > 0
      ? settings.currencies
      : DEFAULT_CURRENCIES;
  });
  const [selectedCurrencySymbol, setSelectedCurrencySymbol] = useState(
    settings.selectedCurrencySymbol || settings.currency || 'ر.ي'
  );

  // New currency form state
  const [newCurrName, setNewCurrName] = useState('');
  const [newCurrCode, setNewCurrCode] = useState('');
  const [newCurrSymbol, setNewCurrSymbol] = useState('');
  const [newCurrRate, setNewCurrRate] = useState<string>('1');
  const [showAddCurrForm, setShowAddCurrForm] = useState(false);

  const handleAddCurrency = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCurrName.trim() || !newCurrSymbol.trim()) return;
    const rateNum = parseFloat(newCurrRate) || 1;
    const newCurr: CurrencyRate = {
      id: 'curr_' + Date.now(),
      code: (newCurrCode.trim() || newCurrSymbol.trim()).toUpperCase(),
      name: newCurrName.trim(),
      symbol: newCurrSymbol.trim(),
      exchangeRate: rateNum,
      isBase: false
    };
    const updated = [...currenciesList, newCurr];
    setCurrenciesList(updated);
    setNewCurrName('');
    setNewCurrCode('');
    setNewCurrSymbol('');
    setNewCurrRate('1');
    setShowAddCurrForm(false);
    soundManager.playSuccessChime();
  };

  const handleUpdateCurrencyRate = (id: string, newRate: number) => {
    setCurrenciesList(prev => prev.map(c => c.id === id ? { ...c, exchangeRate: Math.max(0.0001, newRate) } : c));
  };

  const handleDeleteCurrency = (id: string) => {
    soundManager.playWarningBeep();
    const target = currenciesList.find(c => c.id === id);
    if (target?.isBase) {
      showToast('لا يمكن حذف العملة الأساسية للنظام.', 'warning');
      return;
    }
    setCurrenciesList(prev => prev.filter(c => c.id !== id));
  };

  const getExchangeRatesMap = () => {
    const map: Record<string, number> = {};
    currenciesList.forEach(c => {
      map[c.code] = c.exchangeRate;
    });
    return map;
  };

  const updateThemeInstantly = (newTheme: AppTheme) => {
    soundManager.playScanBeep();
    setAppTheme(newTheme);

    const themeClass = `theme-${newTheme}`;
    const shapeClass = `shape-${cardShape}`;
    const densityClass = `density-${density}`;
    const modeClass = layoutPreference === 'desktop' ? 'mode-desktop' : 'mode-mobile';
    const isDark = newTheme !== 'light-clean';

    document.documentElement.className = `${themeClass} ${shapeClass} ${densityClass} ${modeClass}${isDark ? ' dark' : ''}`;

    onSaveSettings({
      ...settings,
      storeName,
      currency: selectedCurrencySymbol || currency,
      currencies: currenciesList,
      selectedCurrencySymbol: selectedCurrencySymbol || currency,
      exchangeRates: getExchangeRatesMap(),
      address,
      phone,
      pinCode,
      isPinEnabled,
      protectedSections,
      privacyPinCode,
      isPrivacyPinEnabled,
      appTheme: newTheme,
      cardShape,
      density,
      deviceMode,
      uiScale: settings.uiScale
    });
  };

  // 🎯 دالة معالجة وضغط صورة الشعار
  const processAndSetLogo = (base64Data: string) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 240;
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        const compressedBase64 = canvas.toDataURL('image/png');
        setStoreLogoUrl(compressedBase64);
        safeStorage.setItem('smart_accounting_company_logo', compressedBase64);
        soundManager.playSuccessChime();
      }
    };
    img.onerror = () => {
      console.warn('Invalid image source for logo processing');
    };
    img.src = base64Data;
  };

  // 🎯 دالة رفع ومعالجة الشعار الحقيقية عبر منتقي الصور/الكاميرا بداخل الهواتف أندرويد والمتصفح
  const handleLogoClick = async () => {
    soundManager.playScanBeep();

    if (Capacitor.isNativePlatform() || (window as any).Capacitor) {
      // 1. محاولة فتح منتقي صور الهاتف المباشر بـ FilePicker (أندرويد)
      try {
        const result = await FilePicker.pickFiles({
          types: ['image/*'],
          readData: true,
        });

        if (result.files && result.files.length > 0) {
          const pickedFile = result.files[0];
          let base64Data = '';

          if (pickedFile.data) {
            base64Data = pickedFile.data.startsWith('data:')
              ? pickedFile.data
              : `data:${pickedFile.mimeType || 'image/png'};base64,${pickedFile.data}`;
          } else if (pickedFile.path) {
            const res = await fetch(pickedFile.path);
            const blob = await res.blob();
            base64Data = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = (ev) => resolve((ev.target?.result as string) || '');
              reader.readAsDataURL(blob);
            });
          }

          if (base64Data) {
            processAndSetLogo(base64Data);
            return;
          }
        }
      } catch (err) {
        console.warn('FilePicker image pick error/cancel:', err);
      }

      // 2. محاولة استخدام كاميرا/معرض الكاباسيتور
      try {
        const image = await Camera.getPhoto({
          quality: 90,
          allowEditing: false,
          resultType: CameraResultType.Base64,
          source: CameraSource.Prompt,
          promptLabelHeader: 'اختيار شعار المنشأة',
          promptLabelPhoto: 'اختيار من معرض الصور',
          promptLabelPicture: 'التقاط بواسطة الكاميرا'
        });

        if (image && image.base64String) {
          const format = image.format || 'png';
          const base64Data = `data:image/${format};base64,${image.base64String}`;
          processAndSetLogo(base64Data);
          return;
        }
      } catch (err) {
        console.warn('Camera getPhoto error/cancel:', err);
      }
    }

    // 3. الرجوع لمنتقي الملفات القياسي للويب والمتصفح
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
      logoInputRef.current.click();
    }
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      showToast('حجم الصورة كبير جداً، يرجى اختيار صورة بحجم أقل من 3 ميجابايت.', 'warning');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 240;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedBase64 = canvas.toDataURL('image/png');
          setStoreLogoUrl(compressedBase64);
          safeStorage.setItem('smart_accounting_company_logo', compressedBase64);
          soundManager.playSuccessChime();
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    soundManager.playSuccessChime();
    
    safeStorage.setItem('sond_biometrics_enabled', isBiometricEnabled ? 'true' : 'false');
    safeStorage.setItem('SanadAccounting', backupFolderPath.trim() || 'Documents/SanadAccounting');
    if (storeLogoUrl && storeLogoUrl.length < 60000) {
      safeStorage.setItem('smart_accounting_company_logo', storeLogoUrl);
    } else {
      safeStorage.removeItem('smart_accounting_company_logo');
    }

    safeStorage.setItem('sanad_invoice_footer_note', invoiceFooterNote);
    safeStorage.setItem('smart_accounting_address', address.trim());
    safeStorage.setItem('smart_accounting_phone', phone.trim());
    safeStorage.setItem('smart_accounting_store_name', storeName.trim());

    onSaveSettings({
      ...settings,
      storeName: storeName.trim(),
      storeLogoUrl,
      currency: (selectedCurrencySymbol || currency).trim(),
      currencies: currenciesList,
      selectedCurrencySymbol: (selectedCurrencySymbol || currency).trim(),
      exchangeRates: getExchangeRatesMap(),
      address: address.trim(),
      phone: phone.trim(),
      invoiceFooterNote: invoiceFooterNote.trim(),
      pinCode,
      isPinEnabled,
      protectedSections,
      privacyPinCode: privacyPinCode.trim() || '1234',
      isPrivacyPinEnabled,
      appTheme,
      cardShape,
      density,
      deviceMode,
      uiScale: settings.uiScale,
      backupFolderPath: backupFolderPath.trim() || 'Documents/SanadAccounting',
      localBackupSchedule,
      autoBackupOnExit,
      driveBackupAccount: driveBackupAccount.trim() || 'حساب Google Drive المرتبط',
      driveBackupSchedule,
      lastLocalBackupDate,
      lastDriveBackupDate,
      printerSettings: settings.printerSettings || getEffectivePrinterSettings(settings)
    });

    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        const result = onRestoreData(json);
        
        const handleResult = (ok: boolean) => {
          if (ok) {
            soundManager.playSuccessChime();
            showToast('تمت استعادة النسخة الاحتياطية بنجاح! جاري تحديث النظام...', 'success');
            setTimeout(() => window.location.reload(), 700);
          } else {
            soundManager.playWarningBeep();
            showToast('فشل استعادة البيانات: الملف المرفق لا يحتوي على بنية بيانات صحيحة.', 'error');
          }
        };

        if (result instanceof Promise) {
          result.then(handleResult).catch((err) => {
            soundManager.playWarningBeep();
            console.error("Backup Restore Error: ", err);
            showToast('حدث خطأ أثناء تطبيق النسخة الاحتياطية.', 'error');
          });
        } else {
          handleResult(result);
        }

      } catch (err) {
        soundManager.playWarningBeep();
        showToast('صيغة الملف غير مدعومة أو تالفة. يرجى اختيار ملف JSON صحيح.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleRestoreWithFilePicker = async () => {
    soundManager.playScanBeep();
    if (Capacitor.isNativePlatform()) {
      try {
        const result = await FilePicker.pickFiles({
          types: ['*/*', 'application/json', 'text/plain'],
          readData: true,
        });

        if (result.files && result.files.length > 0) {
          const pickedFile = result.files[0];
          let jsonContent = '';

          if (pickedFile.data) {
            const rawData = pickedFile.data.trim();
            // Check if rawData is already JSON string or base64 encoded
            if (rawData.startsWith('{') || rawData.startsWith('[')) {
              jsonContent = rawData;
            } else {
              try {
                const cleanBase64 = rawData.replace(/\s/g, '');
                const binString = atob(cleanBase64);
                const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0)!);
                jsonContent = new TextDecoder().decode(bytes);
              } catch {
                try {
                  jsonContent = decodeURIComponent(escape(atob(rawData.replace(/\s/g, ''))));
                } catch {
                  jsonContent = rawData;
                }
              }
            }
          } else if (pickedFile.path || (pickedFile as any).webPath) {
            const filePath = pickedFile.path || (pickedFile as any).webPath || '';
            try {
              const fileRead = await Filesystem.readFile({
                path: filePath,
                encoding: Encoding.UTF8
              });
              jsonContent = typeof fileRead.data === 'string' ? fileRead.data : '';
            } catch (fsErr) {
              try {
                const res = await fetch(filePath);
                jsonContent = await res.text();
              } catch (fetchErr) {
                console.warn('Fetch fallback error for picked file path:', fetchErr);
              }
            }
          }

          if (jsonContent) {
            try {
              const json = JSON.parse(jsonContent);
              const restoreRes = onRestoreData(json);
              const handleResult = (ok: boolean) => {
                if (ok) {
                  soundManager.playSuccessChime();
                  showToast('تمت استعادة النسخة الاحتياطية بنجاح! جاري تحديث النظام...', 'success');
                  setTimeout(() => window.location.reload(), 700);
                } else {
                  soundManager.playWarningBeep();
                  showToast('فشل استعادة البيانات: الملف المرفق غير صالح.', 'error');
                }
              };

              if (restoreRes instanceof Promise) {
                restoreRes.then(handleResult).catch((err) => {
                  soundManager.playWarningBeep();
                  console.error("Backup Restore Error: ", err);
                  showToast('حدث خطأ أثناء تطبيق النسخة الاحتياطية.', 'error');
                });
              } else {
                handleResult(restoreRes);
              }
              return;
            } catch (jsonParseErr) {
              console.error('Invalid JSON content parsed:', jsonParseErr);
              showToast('صيغة الملف المختار غير صحيحة. يرجى اختيار ملف نسخة احتياطية JSON.', 'error');
              return;
            }
          }
        }
      } catch (err) {
        console.warn('Capacitor FilePicker failed or cancelled, falling back to standard input:', err);
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  // 💾 دالة إنشاء نسخة احتياطية مباشرة في ذاكرة الهاتف (Directory.Documents)
  const handleCreateBackupNow = async () => {
    soundManager.playSuccessChime();
    const nowIso = new Date().toISOString();
    setLastLocalBackupDate(nowIso);
    setLastDriveBackupDate(nowIso);

    const cleanFolder = (backupFolderPath || 'SanadAccounting')
      .trim()
      .replace(/^Documents\//i, '')
      .replace(/^\/+|\/+$/g, '') || 'SanadAccounting';

    safeStorage.setItem('sanad_custom_save_folder', cleanFolder);

    try {
      if (onBackupData) {
        await onBackupData();
      } else {
        const getParsed = (key: string) => {
          try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
        };

        const fullBackupData = {
          settings: getParsed('smart_accounting_settings') || settings,
          products: getParsed('smart_accounting_products') || [],
          customers: getParsed('smart_accounting_customers') || [],
          invoices: getParsed('smart_accounting_invoices') || [],
          payments: getParsed('smart_accounting_payments') || [],
          transactions: getParsed('smart_accounting_transactions') || [],
          maintenanceOrders: getParsed('smart_accounting_maintenance') || [],
          employees: getParsed('smart_accounting_employees') || [],
          payrollRecords: getParsed('smart_accounting_payroll') || [],
          users: getParsed('smart_accounting_users') || [],
          exportedAt: nowIso
        };

        const jsonStr = JSON.stringify(fullBackupData, null, 2);
        const fileName = `Sanad_Backup_${new Date().toISOString().slice(0, 10)}_${Date.now().toString().slice(-4)}.json`;

        await saveAndShareFile({
          fileName,
          data: jsonStr,
          mimeType: 'application/json',
          title: 'نظام سند المحاسبي - النسخة الاحتياطية',
          text: `ملف النسخة الاحتياطية لقاعدة البيانات بتاريخ ${new Date().toLocaleDateString('ar-YE')}`,
          folderName: cleanFolder
        });
      }
    } catch (err) {
      console.error('Backup creation error:', err);
      showToast('حدث خطأ أثناء إعداد أو حفظ ملف النسخة الاحتياطية.', 'error');
    }
  };

  // 📤 دالة مشاركة النسخة الاحتياطية عبر لوحة المشاركة المباشرة (WhatsApp, Drive, Telegram)
  const handleShareBackupData = async () => {
    soundManager.playSuccessChime();
    const nowIso = new Date().toISOString();
    setLastLocalBackupDate(nowIso);
    setLastDriveBackupDate(nowIso);

    try {
      const getParsed = (key: string) => {
        try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
      };

      const fullBackupData = {
        settings: getParsed('smart_accounting_settings') || settings,
        products: getParsed('smart_accounting_products') || [],
        customers: getParsed('smart_accounting_customers') || [],
        invoices: getParsed('smart_accounting_invoices') || [],
        payments: getParsed('smart_accounting_payments') || [],
        transactions: getParsed('smart_accounting_transactions') || [],
        maintenanceOrders: getParsed('smart_accounting_maintenance') || [],
        employees: getParsed('smart_accounting_employees') || [],
        payrollRecords: getParsed('smart_accounting_payroll') || [],
        users: getParsed('smart_accounting_users') || [],
        exportedAt: nowIso
      };

      const jsonStr = JSON.stringify(fullBackupData, null, 2);
      const fileName = `Sanad_Share_Backup_${new Date().toISOString().slice(0, 10)}_${Date.now().toString().slice(-4)}.json`;

      await saveAndShareFile({
        fileName,
        data: jsonStr,
        mimeType: 'application/json',
        title: 'مشاركة نسخة البيانات - نظام سند المحاسبي',
        text: `ملف النسخة الاحتياطية الشاملة لنظام سند المحاسبي بتاريخ ${new Date().toLocaleDateString('ar-YE')}`
      });

    } catch (err) {
      console.error('Share backup error:', err);
      showToast('تعذر إتمام مشاركة ملف النسخة الاحتياطية.', 'error');
    }
  };

  return (
    <div id="settings_tab_view" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-28 dir-rtl" dir="rtl">
      
      {/* TOP SECTION: Settings Navigation Tabs */}
      <div className="lg:col-span-12 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2 bg-slate-100 rounded-2xl border border-slate-200">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              soundManager.playScanBeep();
              setSettingsTab('all');
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              settingsTab === 'all'
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <Building2 className="w-4 h-4 text-blue-600" />
            <span>إعدادات النظام العامة والنشاط والنسخ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playScanBeep();
              setSettingsTab('printer');
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              settingsTab === 'printer'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200'
            }`}
          >
            <Printer className="w-4 h-4 text-blue-500" />
            <span>مركز ضبط الطابعة وتخصيص الفواتير والمستندات</span>
            <span className={`text-[9.5px] px-1.5 py-0.2 rounded-full font-bold ${settingsTab === 'printer' ? 'bg-white/20 text-white' : 'bg-blue-200 text-blue-900'}`}>
              جديد 🖨️
            </span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-500 font-bold px-2">
          <span>سند المحاسبي</span>
          <span>·</span>
          <span>إصدار 2026</span>
        </div>
      </div>

      {settingsTab === 'printer' ? (
        <div className="lg:col-span-12">
          <PrinterInvoiceStudio
            settings={settings}
            onSaveSettings={onSaveSettings}
            isStandaloneTab={false}
          />
        </div>
      ) : (
        <>
      {/* LEFT COLUMN: System Info & License (5 cols) */}
      <div className="lg:col-span-5 space-y-6">
        
        <DesktopUpdateCard />

        {/* License Info Card */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">بيانات التوثيق والترخيص الملكي</h3>
              <p className="text-[11px] text-slate-400">حالة التفعيل الأمني للجهاز الحالي</p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
              <span className="text-slate-500 font-bold">اسم المنشأة/العميل:</span>
              <span className="font-bold text-slate-900">{currentLicense.customerName || storeName || 'مؤسسة تجارية'}</span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
              <span className="text-slate-500 font-bold">حالة التفعيل:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                <Check className="w-3.5 h-3.5" /> مرخص ونشط ⚡
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
              <span className="text-slate-500 font-bold">نوع الاشتراك:</span>
              <span className="font-mono font-bold text-blue-600">
                {currentLicense.subscriptionType === 'monthly'
                  ? 'اشتراك شهري (1 Month)'
                  : currentLicense.subscriptionType === 'yearly'
                  ? 'اشتراك سنوي (1 Year Pro)'
                  : currentLicense.subscriptionType === 'lifetime'
                  ? 'ترخيص دائم مدى الحياة'
                  : 'نسخة تجريبية مؤقتة'}
              </span>
            </div>

            {currentLicense.expiresAt && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
                <span className="text-slate-500 font-bold">تاريخ انتهاء الترخيص:</span>
                <span className="font-mono font-bold text-slate-800">
                  {new Date(currentLicense.expiresAt).toLocaleDateString('ar-YE', { year: 'numeric', month: 'long', day: 'numeric' })}
                </span>
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
              <span className="text-slate-500 font-bold">معرف الجهاز الموثق (HWID):</span>
              <span className="font-mono text-[10px] text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                {currentLicense.hwid}
              </span>
            </div>
          </div>

          {/* نموذج ترقية الاشتراك */}
          <div className="mt-4 pt-3 border-t border-slate-100 bg-blue-50/70 p-3.5 rounded-xl border border-blue-200 space-y-2">
            <h4 className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              ترقية الاشتراك إلى ترخيص دائم / مدفوع
            </h4>
            <p className="text-[11px] text-slate-600">أدخل كود التفعيل الجديد المولد لترقية حسابك فوراً دون فقدان بياناتك:</p>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="أدخل كود التفعيل (مثال: MHTL-...)"
                value={upgradeKey}
                onChange={(e) => setUpgradeKey(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white text-slate-800 font-mono text-center tracking-wider"
              />
              <button
                type="button"
                onClick={handleUpgradeLicense}
                disabled={isUpgrading}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs rounded-lg transition-colors flex items-center gap-1 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {isUpgrading ? 'جاري...' : 'تفعيل 🚀'}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => {
                if (onOpenDevPortal) onOpenDevPortal();
                else window.location.href = '/admin';
              }}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
            >
              <span>بطاقة معلومات المطور والدعم الفني</span>
            </button>

            {!confirmingDeactivate ? (
              <button
                onClick={handleDeactivate}
                className="py-2.5 px-4 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>إلغاء التفعيل الخروج</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-300 px-3 py-1.5 rounded-xl">
                <span className="text-[11px] font-bold text-rose-800">تأكيد إلغاء التفعيل؟</span>
                <button
                  type="button"
                  onClick={handleDeactivate}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  تأكيد
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDeactivate(false)}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
        </div>

        {/* WhatsApp-Style Database Backup & Restore Card */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-sm">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>النسخ الاحتياطي التلقائي (WhatsApp Style Backup)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    مؤمن وتلقائي
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500">جدولة وحفظ بيانات المحل تلقائياً بذاكرة الهاتف وسحابة Google Drive</p>
              </div>
            </div>
            <span className="hidden sm:flex text-[10px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> مفعّل بنجاح
            </span>
          </div>

          {/* Backup Overview Banner */}
          <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 text-white space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-700/60 pb-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                <HardDrive className="w-4 h-4 text-emerald-400" />
                <span>حالة النسخة الاحتياطية الأخيرة</span>
              </div>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-mono px-2 py-0.5 rounded border border-emerald-500/30">
                Sanad Backup Engine
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="text-slate-400 text-[11px] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>آخر نسخة محلياً (Local):</span>
                </div>
                <div className="font-bold text-white font-mono dir-ltr text-right">
                  {lastLocalBackupDate ? new Date(lastLocalBackupDate).toLocaleString('ar-YE') : 'محلية نشطة وسليمة'}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-slate-400 text-[11px] flex items-center gap-1">
                  <Cloud className="w-3.5 h-3.5 text-amber-400" />
                  <span>آخر نسخة سحابية (Drive):</span>
                </div>
                <div className="font-bold text-white font-mono dir-ltr text-right">
                  {lastDriveBackupDate ? new Date(lastDriveBackupDate).toLocaleString('ar-YE') : 'سحابية نشطة وسليمة'}
                </div>
              </div>
            </div>

            {/* Path & Account badges */}
            <div className="pt-2 border-t border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-slate-300">
                <Folder className="w-3.5 h-3.5 text-emerald-400" />
                <span>مسار الحفظ في الهاتف:</span>
                <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 text-emerald-200">
                  التخزين الداخلي / Download (التنزيلات)
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-slate-300">
                <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>الحساب:</span>
                <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 text-amber-200">
                  {driveBackupAccount}
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Local Backup Settings */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2 border-b border-slate-200 pb-2">
              <HardDrive className="w-4 h-4 text-emerald-600" />
              <span>1. إعدادات النسخ الاحتياطي المحلي بالهاتف (Custom Local Backup)</span>
            </h4>

            {/* Folder selection */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3 rounded-lg border border-slate-200">
              <div>
                <label className="text-xs font-bold text-slate-800 block">مجلد تخزين النسخ والملفات بالذاكرة المحلية للهاتف:</label>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg dir-ltr text-right">
                    Download/ + Documents/{backupFolderPath.replace(/^Documents\//i, '')}
                  </span>
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    التخزين الداخلي ← مجلد التنزيلات (Download)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundManager.playScanBeep();
                  setFolderInputVal(backupFolderPath);
                  setShowFolderModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition flex items-center gap-1.5 justify-center cursor-pointer shrink-0"
              >
                <FolderTree className="w-3.5 h-3.5 text-emerald-600" />
                <span>تغيير المجلد المحلي</span>
              </button>
            </div>

            {/* Local Schedule Dropdown & Exit Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>جدولة النسخ التلقائي المحلي:</span>
                </label>
                <select
                  value={localBackupSchedule}
                  onChange={(e) => {
                    soundManager.playScanBeep();
                    setLocalBackupSchedule(e.target.value as BackupFrequency);
                  }}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="off">إيقاف (عبر الضغط اليدوي فقط)</option>
                  <option value="daily">يومياً (Daily) - مستحسن</option>
                  <option value="weekly">أسبوعياً (Weekly)</option>
                  <option value="monthly">شهرياً (Monthly)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">
                  النسخ عند إغلاق/الخروج من التطبيق:
                </label>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playScanBeep();
                    setAutoBackupOnExit(!autoBackupOnExit);
                  }}
                  className={`w-full p-2.5 rounded-lg border text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                    autoBackupOnExit
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-slate-100 border-slate-300 text-slate-600'
                  }`}
                >
                  <span>إنشاء نسخة احتياطية تلقائياً عند الخروج من التطبيق</span>
                  {autoBackupOnExit ? (
                    <ToggleRight className="w-6 h-6 text-emerald-600" />
                  ) : (
                    <ToggleLeft className="w-6 h-6 text-slate-400" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: Google Drive Cloud Integration */}
          <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-3">
            <h4 className="text-xs font-bold text-amber-900 flex items-center gap-2 border-b border-amber-200/80 pb-2">
              <Cloud className="w-4 h-4 text-amber-600" />
              <span>2. تكامل وجدولة Google Drive (Cloud Drive Backup)</span>
            </h4>

            {/* Google Drive Account selector */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3 rounded-lg border border-amber-200">
              <div>
                <label className="text-xs font-bold text-slate-800 block">حساب Google Drive المرتبط:</label>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs font-bold text-amber-900 font-mono dir-ltr">{driveBackupAccount}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundManager.playScanBeep();
                  setDriveAccountInputVal(driveBackupAccount);
                  setShowDriveModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-bold transition flex items-center gap-1.5 justify-center cursor-pointer shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5 text-amber-700" />
                <span>تحديد حساب Google Drive</span>
              </button>
            </div>

            {/* Drive Schedule Dropdown */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>جدولة النسخ السحابي تلقائياً:</span>
              </label>
              <select
                value={driveBackupSchedule}
                onChange={(e) => {
                  soundManager.playScanBeep();
                  setDriveBackupSchedule(e.target.value as BackupFrequency);
                }}
                className="w-full text-xs p-2.5 rounded-lg border border-amber-200 bg-white font-bold text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="off">إيقاف (بدون نسخ سحابي تلقائي)</option>
                <option value="daily">يومياً (Daily)</option>
                <option value="weekly">أسبوعياً (Weekly) - مستحسن</option>
                <option value="monthly">شهرياً (Monthly)</option>
              </select>
            </div>
          </div>

          {/* Action Buttons Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleCreateBackupNow}
              className="py-3 px-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer flex items-center justify-center gap-2 shadow-sm active:scale-95"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إجراء نسخة احتياطية الآن</span>
            </button>

            <button
              type="button"
              onClick={handleShareBackupData}
              className="py-3 px-3 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition cursor-pointer flex items-center justify-center gap-2 shadow-sm active:scale-95"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة نسخة البيانات</span>
            </button>

            <button
              type="button"
              onClick={handleRestoreWithFilePicker}
              className="py-3 px-3 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer flex items-center justify-center gap-2 active:scale-95"
            >
              <Upload className="w-4 h-4 text-blue-600" />
              <span>استعادة ملف بيانات سابق</span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".json,application/json,text/plain,text/json,*/*"
              className="hidden"
            />

            <button
              type="button"
              onClick={() => {
                soundManager.playWarningBeep();
                setResetCompletedResult(null);
                setResetStepLabel('');
                setResetDeletedCount(0);
                setShowCloudResetModal(true);
              }}
              className="py-3 px-3 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 border border-rose-700 transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>تصفير شامل للنظام والسحابة</span>
            </button>
          </div>

          {/* Dedicated Cloud & Multi-Device Anti-Resurrection Reset Banner */}
          <div className="p-4 rounded-2xl bg-rose-50/90 border-2 border-rose-200 space-y-3 mt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-rose-600 text-white">
                    <Trash2 className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs font-black text-rose-950">
                    تصفير النظام والسحابة نهائياً (الأصناف، العملاء، المبيعات، المشتريات، والديون)
                  </h4>
                </div>
                <p className="text-[11px] text-rose-800 leading-relaxed">
                  يمسح كافة السجلات المالية والمخزنية والديون من هذا المتصفح ومن السحابة نهائياً، مع <strong>قفل المزامنة العكسية</strong> لمنع جهاز الكمبيوتر أو أي جهاز آخر من إعادة العملاء أو الديون المحذوفة، مع الاحتفاظ التام بكود التفعيل وإعدادات المحل.
                </p>
                {settings.lastCloudResetAt && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-bold mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>قفل الحماية السحابي نشط — آخر تصفير شامل: {new Date(settings.lastCloudResetAt).toLocaleString('ar-YE')}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  soundManager.playWarningBeep();
                  setResetCompletedResult(null);
                  setResetStepLabel('');
                  setResetDeletedCount(0);
                  setShowCloudResetModal(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition flex items-center justify-center gap-2 shadow-md shadow-rose-600/20 cursor-pointer shrink-0 active:scale-95"
              >
                <Trash2 className="w-4 h-4" />
                <span>تصفير النظام والسحابة الآن</span>
              </button>
            </div>
          </div>
        </div>

        {/* Offline Guarantee Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 to-indigo-950 text-white shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                <Wifi className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>وضع العمل بدون إنترنت (Offline-First Ready)</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                </h4>
                <p className="text-[10px] text-slate-400">كافة العمليات والفواتير تُحفظ فورياً محلياً بدون الحاجة لإنترنت</p>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
              نشط 100% ⚡
            </span>
          </div>
        </div>

      </div>

      {/* RIGHT COLUMN: Store Profile & Security Settings (7 cols) */}
      <div className="lg:col-span-7 space-y-6">
        
        {/* Dedicated Printer & Invoice Customization Hub Card */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-50/90 via-white to-sky-50/50 border border-blue-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-blue-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-xl bg-blue-600 text-white shadow-xs">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <span>قسم ضبط الطابعة وتخصيص الفواتير</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                    مباشر وسريع
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500">ضبط طابعة الكاشير وتخصيص شكل ونمط الفواتير والمستندات</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                soundManager.playScanBeep();
                setSettingsTab('printer');
              }}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>تخصيص الفاتورة بالكامل ⚡</span>
            </button>
          </div>

          {/* Quick Info Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-white border border-blue-100">
              <span className="text-[10px] text-slate-400 block mb-0.5">نوع الاتصال:</span>
              <span className="font-bold text-slate-800 flex items-center gap-1">
                <Zap className="w-3 h-3 text-amber-500" />
                {settings.printerSettings?.connectionType === 'bluetooth' ? 'بلوتوث لاسلكي' :
                 settings.printerSettings?.connectionType === 'network_ip' ? 'شبكي LAN' :
                 settings.printerSettings?.connectionType === 'thermal_usb' ? 'كاشير USB' : 'نافذة النظام'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-white border border-blue-100">
              <span className="text-[10px] text-slate-400 block mb-0.5">حجم الورق:</span>
              <span className="font-mono font-bold text-blue-600">
                {settings.printerSettings?.paperSize ? settings.printerSettings.paperSize.toUpperCase() : '80MM'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-white border border-blue-100">
              <span className="text-[10px] text-slate-400 block mb-0.5">نمط الفاتورة:</span>
              <span className="font-bold text-slate-800">
                {settings.printerSettings?.templateStyle === 'classic' ? 'حراري كلاسيكي' :
                 settings.printerSettings?.templateStyle === 'boxed' ? 'شبكي مؤطر' :
                 settings.printerSettings?.templateStyle === 'official' ? 'رسمي معتمد' :
                 settings.printerSettings?.templateStyle === 'minimal' ? 'اقتصادي سريع' : 'عصري فاخر'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-white border border-indigo-100 bg-indigo-50/30">
              <span className="text-[10px] text-indigo-500 block mb-0.5">خط الفاتورة:</span>
              <span className="font-bold text-indigo-900">
                {settings.printerSettings?.fontFamily === 'tajawal' ? 'خط تجوال' :
                 settings.printerSettings?.fontFamily === 'almarai' ? 'خط المراعي' :
                 settings.printerSettings?.fontFamily === 'alexandria' ? 'الإسكندرية' :
                 settings.printerSettings?.fontFamily === 'ibm_plex' ? 'IBM بلكس' :
                 settings.printerSettings?.fontFamily === 'changa' ? 'تشانجا عريض' :
                 settings.printerSettings?.fontFamily === 'amiri' ? 'أميري ملكي' :
                 settings.printerSettings?.fontFamily === 'tahoma' ? 'تاهوما POS' :
                 settings.printerSettings?.fontFamily === 'monospace' ? 'نقطي كاشير' : 'خط كايرو'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-white border border-indigo-100 bg-indigo-50/30">
              <span className="text-[10px] text-indigo-500 block mb-0.5">سماكة الخط ولونه:</span>
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0" style={{ backgroundColor: settings.printerSettings?.fontColor || '#000000' }} />
                <span>
                  {settings.printerSettings?.fontWeight === 'heavy' ? 'سميك جداً 900' :
                   settings.printerSettings?.fontWeight === 'medium' ? 'شبه عريض 600' :
                   settings.printerSettings?.fontWeight === 'normal' ? 'عادي 500' : 'عريض 700'}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white border border-blue-100">
              <span className="text-[10px] text-slate-400 block mb-0.5">الرمز التوثيقي:</span>
              <span className="font-bold text-slate-800">
                {settings.printerSettings?.codeType === 'barcode' ? 'باركود شريطي' :
                 settings.printerSettings?.codeType === 'both' ? 'QR + باركود' :
                 settings.printerSettings?.codeType === 'none' ? 'بدون رمز' : 'رمز QR ذكي'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={async () => {
                soundManager.playScanBeep();
                const currentCfg = getEffectivePrinterSettings(settings);
                await printSalesInvoiceThermalHTML(
                  settings.storeName || 'سند للمحاسبة والخدمات',
                  {
                    invoiceNumber: `TEST-${Date.now().toString().slice(-5)}`,
                    customerName: 'عميل تجريبي (فحص سريع)',
                    customerPhone: '777000000',
                    date: new Date().toISOString(),
                    paymentMethod: 'نقدي (كاش)',
                    items: [
                      { name: 'شاشة حماية زجاج نانو 9D (فحص)', quantity: 2, sellingPrice: 1500, total: 3000 },
                      { name: 'كابل شحن سريع Type-C معتمد 65W', quantity: 1, sellingPrice: 3500, total: 3500 }
                    ],
                    totalAmount: 6500,
                    finalAmount: 6500,
                    notes: currentCfg.footerPolicyNote,
                    storeLogoUrl: currentCfg.showLogo ? settings.storeLogoUrl : '',
                    storeAddress: settings.address,
                    storePhone: settings.phone,
                    paperSize: currentCfg.paperSize,
                    printerSettings: currentCfg
                  },
                  settings.currency || 'ر.ي'
                );
              }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs active:scale-98"
            >
              <Printer className="w-4 h-4 text-blue-600" />
              <span>طباعة تجريبية فورية للتحقق من الطابعة 🖨️</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundManager.playScanBeep();
                setSettingsTab('printer');
              }}
              className="py-2.5 px-4 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>فتح وضبط خيارات الطابعة بالكامل ⚙️</span>
            </button>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">إعدادات بيانات النشاط التجاري</h3>
              <p className="text-[11px] text-slate-400">تظهر هذه البيانات في رأس الفواتير والتقارير المطبوعة</p>
            </div>
          </div>

          {saveSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" /> تم حفظ الإعدادات والشعار بنجاح!
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            
            {/* Custom Logo Upload Card */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-blue-100 text-blue-700">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">شعار المنشأة / المحل التجاري</h4>
                    <p className="text-[10px] text-slate-500">يُحفظ الشعار محلياً وخاص بهذا الجهاز فقط، ويظهر في الهيدر، الفواتير، والتقارير</p>
                  </div>
                </div>
                {storeLogoUrl ? (
                  <span className="px-2 py-0.5 text-[10px] bg-emerald-100 text-emerald-800 rounded-full font-bold flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" /> تم التخصيص
                  </span>
                ) : (
                  <span className="px-2 py-0.5 text-[10px] bg-slate-200 text-slate-600 rounded-full font-bold">
                    افتراضي
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                <div className="relative w-24 h-24 rounded-2xl border-2 border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                  {storeLogoUrl ? (
                    <img 
                      src={storeLogoUrl} 
                      alt="شعار المنشأة" 
                      className="w-full h-full object-contain p-1" 
                    />
                  ) : (
                    <div className="text-center p-2">
                      <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-1" />
                      <span className="text-[9px] text-slate-400 font-bold block">لا يوجد شعار</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2 flex-1 w-full text-right">
                  <input 
                    type="file" 
                    ref={logoInputRef}
                    accept="image/*" 
                    onChange={handleLogoFileChange} 
                    className="hidden" 
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleLogoClick}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{storeLogoUrl ? 'تغيير الشعار' : 'رفع شعار جديد'}</span>
                    </button>

                    {storeLogoUrl && !confirmingDeleteLogo && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playWarningBeep();
                          setConfirmingDeleteLogo(true);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-rose-200"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>حذف الشعار</span>
                      </button>
                    )}

                    {storeLogoUrl && confirmingDeleteLogo && (
                      <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                        <span className="text-[11px] font-bold text-rose-800">حذف الشعار؟</span>
                        <button
                          type="button"
                          onClick={() => {
                            setStoreLogoUrl('');
                            localStorage.removeItem('smart_accounting_company_logo');
                            setConfirmingDeleteLogo(false);
                            showToast('تم حذف شعار المنشأة', 'info');
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          نعم
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDeleteLogo(false)}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-[10px] text-slate-400">
                    الصيغ المدعومة: PNG, JPG, SVG. يتم حفظ الشعار بنجاح فور الضغط على زر "رفع شعار جديد" ثم الضغط على "حفظ وتثبيت إعدادات النظام".
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" /> اسم المحل / النشاط:
                </label>
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-xs rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-blue-600" /> رمز العملة الرئيسية:
                </label>
                <input
                  type="text"
                  required
                  value={selectedCurrencySymbol}
                  onChange={(e) => {
                    setSelectedCurrencySymbol(e.target.value);
                    setCurrency(e.target.value);
                  }}
                  placeholder="ر.ي"
                  className="w-full bg-slate-50 border border-slate-200 text-xs font-bold rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
                />
              </div>
            </div>

            {/* Multi-currency Rates Manager */}
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                    <Coins className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <span>إدارة العملات وإعداد أسعار الصرف</span>
                      <span className="px-2 py-0.5 text-[10px] bg-amber-100 text-amber-800 rounded-full font-bold">متعدد العملات</span>
                    </h4>
                    <p className="text-[10px] text-slate-500">أضف عملات أخرى وحدد سعر الصرف للتحويل المباشر في الفواتير والتقارير</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playScanBeep();
                    setShowAddCurrForm(!showAddCurrForm);
                  }}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-xs cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة عملة</span>
                </button>
              </div>

              {/* Active Currency Selector */}
              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 text-amber-600" /> حدد العملة النشطة المعتمدة في شاشات النظام:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {currenciesList.map(curr => {
                    const isSelected = selectedCurrencySymbol === curr.symbol;
                    return (
                      <button
                        key={curr.id}
                        type="button"
                        onClick={() => {
                          soundManager.playScanBeep();
                          setSelectedCurrencySymbol(curr.symbol);
                          setCurrency(curr.symbol);
                        }}
                        className={`p-2 rounded-xl text-xs font-bold border transition text-right cursor-pointer flex justify-between items-center ${
                          isSelected
                            ? 'bg-amber-50 border-amber-500 text-amber-950 font-black shadow-xs ring-1 ring-amber-400/50'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="font-mono text-xs">{curr.symbol}</span>
                          <span className="text-[9px] text-slate-400 font-normal">{curr.name}</span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-amber-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Currency Form */}
              {showAddCurrForm && (
                <div className="p-3 bg-amber-50/80 border border-amber-200/90 rounded-xl space-y-2.5 animate-in fade-in duration-200">
                  <h5 className="text-xs font-bold text-amber-950 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-amber-600" /> بيانات العملة الجديدة:
                  </h5>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-700 block mb-0.5">اسم العملة:</label>
                      <input
                        type="text"
                        placeholder="درهم إماراتي"
                        value={newCurrName}
                        onChange={(e) => setNewCurrName(e.target.value)}
                        className="w-full bg-white border border-slate-200 text-xs rounded-lg px-2 py-1 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-700 block mb-0.5">رمز العملة:</label>
                      <input
                        type="text"
                        placeholder="د.إ"
                        value={newCurrSymbol}
                        onChange={(e) => setNewCurrSymbol(e.target.value)}
                        className="w-full bg-white border border-slate-200 text-xs font-bold rounded-lg px-2 py-1 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-700 block mb-0.5">الكود (Code):</label>
                      <input
                        type="text"
                        placeholder="AED"
                        value={newCurrCode}
                        onChange={(e) => setNewCurrCode(e.target.value)}
                        className="w-full bg-white border border-slate-200 text-xs font-mono uppercase rounded-lg px-2 py-1 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-700 block mb-0.5">سعر الصرف:</label>
                      <input
                        type="number"
                        step="any"
                        placeholder="144"
                        value={newCurrRate}
                        onChange={(e) => setNewCurrRate(e.target.value)}
                        className="w-full bg-white border border-slate-200 text-xs font-mono font-bold rounded-lg px-2 py-1 text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddCurrForm(false)}
                      className="px-2.5 py-1 bg-slate-200 text-slate-700 text-xs font-bold rounded-lg hover:bg-slate-300 cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCurrency}
                      className="px-3 py-1 bg-amber-600 text-white text-xs font-bold rounded-lg hover:bg-amber-700 cursor-pointer flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> حفظ العملة
                    </button>
                  </div>
                </div>
              )}

              {/* Table of Exchange Rates */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden text-xs">
                <div className="p-2.5 bg-slate-100/80 border-b border-slate-200 font-bold text-slate-700 flex justify-between items-center">
                  <span>جدول أسعار الصرف للعملات</span>
                  <span className="text-[10px] text-slate-400 font-normal">عدّل سعر الصرف مباشرة ليتم التحويل فوراً</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {currenciesList.map(curr => (
                    <div key={curr.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 font-mono font-extrabold text-slate-800 flex items-center justify-center text-xs shrink-0">
                          {curr.symbol}
                        </span>
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1">
                            <span>{curr.name}</span>
                            <span className="text-[10px] font-mono text-slate-400">({curr.code})</span>
                            {curr.isBase && (
                              <span className="px-1.5 py-0.2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[9px] font-bold">أساسية</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                          <span className="text-[10px] text-slate-500 font-bold">1 {curr.symbol} =</span>
                          <input
                            type="number"
                            step="any"
                            disabled={curr.isBase}
                            value={curr.exchangeRate}
                            onChange={(e) => handleUpdateCurrencyRate(curr.id, parseFloat(e.target.value) || 1)}
                            className="w-16 bg-white border border-slate-200 text-xs font-mono font-bold text-slate-900 rounded px-1.5 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400"
                          />
                        </div>
                        {!curr.isBase && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCurrency(curr.id)}
                            className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition cursor-pointer"
                            title="حذف العملة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-blue-600" /> العنوان والفرع:
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="أدخل عنوان المنشأة والفرع..."
                  className="w-full bg-slate-50 border border-slate-200 text-xs rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-blue-600" /> رقم الهاتف للتواصل:
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="أدخل رقم الهاتف للتواصل..."
                  className="w-full bg-slate-50 border border-slate-200 text-xs font-mono rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition text-right"
                />
              </div>
            </div>

            {/* Invoice Footer Note / Policy / Warranty Terms */}
            <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200/80 space-y-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>ملاحظات تذيلية للفاتورة (سياسة الاسترجاع والضمان):</span>
              </label>
              <textarea
                rows={3}
                value={invoiceFooterNote}
                onChange={(e) => {
                  setInvoiceFooterNote(e.target.value);
                  safeStorage.setItem('sanad_invoice_footer_note', e.target.value);
                }}
                placeholder="أدخل شروط الضمان وسياسة الاستبدال أو الملاحظات التي تظهر أسفل الفاتورة..."
                className="w-full bg-white border border-slate-200 text-xs rounded-xl p-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 transition leading-relaxed"
              />
              <p className="text-[10px] text-slate-500">
                💡 تظهر هذه الشروط والملاحظات تلقائياً في أسفل الفواتير المطبوعة (Thermal 80mm/58mm) وعند تصدير الفواتير ملف PDF.
              </p>
            </div>

            {/* Security Locks */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-blue-600" /> الحماية وقفل الدخول الأمني
              </h4>

              {/* PIN Protection */}
              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-blue-950 text-xs flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-blue-600" />
                      <span>حماية الأقسام برمز PIN</span>
                    </div>
                    <div className="text-[10px] text-blue-700/80">
                      قفل اختياري لحماية أقسام النظام لمنع الوصول غير المصرح به
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isPinEnabled}
                    onChange={(e) => setIsPinEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </div>

                {isPinEnabled && (
                  <div className="pt-2.5 border-t border-blue-200/80 space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-blue-900">رمز PIN السري المطلوب للأقسام (4 أرقام):</label>
                      <input
                        type="password"
                        maxLength={6}
                        value={pinCode}
                        onChange={(e) => setPinCode(e.target.value)}
                        placeholder="1234"
                        className="w-full bg-white border border-blue-300 text-xs font-mono font-extrabold rounded-xl px-3.5 py-2 text-blue-950 focus:outline-none focus:ring-2 focus:ring-blue-500 text-center tracking-widest shadow-inner"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-bold text-blue-900 flex items-center justify-between">
                        <span>حدد الأقسام المراد قفلها برمز PIN:</span>
                        <span className="text-[10px] text-blue-700 font-bold bg-white px-2 py-0.5 rounded-full border border-blue-200">
                          {protectedSections.length} قسم محمي 🔐
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white p-3 rounded-xl border border-blue-200/70">
                        {[
                          { id: 'reports', label: 'قسم الأرباح والتقارير البيانية', icon: '📊' },
                          { id: 'employees', label: 'قسم إدارة العمال والرواتب', icon: '💼' },
                          { id: 'customers', label: 'قسم الدفاتر والقيود والتحصيلات', icon: '👥' },
                          { id: 'settings', label: 'شاشة إعدادات النظام والترخيص', icon: '⚙️' },
                          { id: 'transactions', label: 'دفتر القيود وأرشيف الحركة', icon: '📜' },
                          { id: 'inventory', label: 'إدارة المستودع والمخزون', icon: '📦' }
                        ].map(sec => {
                          const isChecked = protectedSections.includes(sec.id);
                          return (
                            <label
                              key={sec.id}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition select-none ${
                                isChecked
                                  ? 'bg-blue-50 border-blue-400 text-blue-950 font-bold shadow-xs'
                                  : 'bg-slate-50/50 border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  soundManager.playScanBeep();
                                  if (e.target.checked) {
                                    setProtectedSections([...protectedSections, sec.id]);
                                  } else {
                                    setProtectedSections(protectedSections.filter(id => id !== sec.id));
                                  }
                                }}
                                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                              />
                              <span className="text-sm">{sec.icon}</span>
                              <span className="text-[11px]">{sec.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Privacy PIN */}
              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-amber-900 text-xs flex items-center gap-1.5">
                      <span>👁️ كلمة سر وضع الخصوصية (إخفاء/إظهار المبالغ والأسعار)</span>
                    </div>
                    <div className="text-[10px] text-amber-700/80">
                      طلب كلمة سر عند الضغط على زر العين لإظهار المبالغ والأسعار المخفية
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isPrivacyPinEnabled}
                    onChange={(e) => setIsPrivacyPinEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                </div>

                {isPrivacyPinEnabled && (
                  <div className="pt-2.5 border-t border-amber-200/60 space-y-2">
                    <label className="text-xs font-bold text-amber-900 flex items-center gap-1">
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      <span>تحديد / تغيير كلمة سر وضع الخصوصية (PIN):</span>
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      value={privacyPinCode}
                      onChange={(e) => setPrivacyPinCode(e.target.value)}
                      placeholder="1234"
                      className="w-full bg-white border border-amber-300 text-xs font-mono font-extrabold rounded-xl px-3.5 py-2 text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-500 text-center tracking-widest shadow-inner"
                    />
                  </div>
                )}
              </div>

            </div>

            {/* Theme & Layout Customization */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-purple-600" />
                  <span>تخصيص المظهر ونوع الجهاز (Device Layout & Themes)</span>
                </h4>
                <span className="text-[10px] text-purple-700 font-bold bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                  تطبيق فوري ✨
                </span>
              </div>

              <div className="space-y-3.5 p-4 bg-gradient-to-br from-sky-50 via-blue-50/50 to-indigo-50/30 border border-sky-200 rounded-2xl shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-sky-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-sky-600 text-white rounded-xl shadow-xs shrink-0">
                      <LayoutGrid className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <span>نمط واجهة النظام</span>
                        <span className="text-[10px] bg-sky-100 text-sky-800 border border-sky-300 px-2 py-0.5 rounded-full font-extrabold">
                          System Interface Mode
                        </span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        تحديد قياسات الأبعاد، أسلوب عرض الشاشات، والجداول في كامل التطبيق وحفظ الخيار في localStorage.
                      </p>
                    </div>
                  </div>

                  {/* 🔘 Switch Button (زر مفتاح التبديل) */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 bg-white px-3.5 py-2 rounded-2xl border border-sky-200 shadow-xs shrink-0">
                    <span className={`text-xs font-extrabold transition-colors ${layoutPreference === 'mobile' ? 'text-sky-700' : 'text-slate-400'}`}>
                      جوال / تابلت 📱
                    </span>
                    <button
                      type="button"
                      id="interface_mode_switch_toggle"
                      onClick={() => handleLayoutPreferenceChange(layoutPreference === 'desktop' ? 'mobile' : 'desktop')}
                      className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors focus:outline-none cursor-pointer p-1 shadow-inner ${
                        layoutPreference === 'desktop' ? 'bg-sky-600' : 'bg-slate-300'
                      }`}
                      aria-label="مفتاح تبديل نمط واجهة النظام"
                      title="انقر للتبديل بين واجهة الكمبيوتر وواجهة الجوال"
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 shadow-md ${
                          layoutPreference === 'desktop' ? 'translate-x-0' : 'translate-x-7'
                        }`}
                      />
                    </button>
                    <span className={`text-xs font-extrabold transition-colors ${layoutPreference === 'desktop' ? 'text-sky-700' : 'text-slate-400'}`}>
                      سطح المكتب 💻
                    </span>
                  </div>
                </div>
                
                {/* Visual Option Cards for Selection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Desktop Mode Option Card */}
                  <button
                    type="button"
                    onClick={() => handleLayoutPreferenceChange('desktop')}
                    className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex items-start gap-3 select-none ${
                      layoutPreference === 'desktop'
                        ? 'bg-white border-sky-600 ring-2 ring-sky-500/30 text-sky-950 font-bold shadow-md'
                        : 'bg-white/80 border-slate-200 text-slate-700 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 transition-colors ${
                      layoutPreference === 'desktop' ? 'bg-sky-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <Monitor className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">واجهة سطح المكتب (Desktop Mode)</span>
                        {layoutPreference === 'desktop' && (
                          <span className="text-[9.5px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-bold">
                            مُطبّق حالياً ✅
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                        تطبيق أبعاد موسعة، جداول عريضة كاملة البيانات بدون طي، وقوائم جانبية ثنائية الأبعاد للشاشات الكبيرة.
                      </p>
                    </div>
                  </button>

                  {/* Mobile/Responsive Mode Option Card */}
                  <button
                    type="button"
                    onClick={() => handleLayoutPreferenceChange('mobile')}
                    className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex items-start gap-3 select-none ${
                      layoutPreference === 'mobile'
                        ? 'bg-white border-sky-600 ring-2 ring-sky-500/30 text-sky-950 font-bold shadow-md'
                        : 'bg-white/80 border-slate-200 text-slate-700 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 transition-colors ${
                      layoutPreference === 'mobile' ? 'bg-sky-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'
                    }`}>
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">واجهة الجوال / التابلت (Mobile/Responsive Mode)</span>
                        {layoutPreference === 'mobile' && (
                          <span className="text-[9.5px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-bold">
                            مُطبّق حالياً ✅
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                        قياسات أبعاد مرنة استجابية، أزرار ومفاتيح لمسية مكبّرة، شريط تنقل سفلي، وجداول قابلة للتمرير الأفقي.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Theme Selector Buttons */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>ثيم وألوان التطبيق (الداكن • الفاتح • الملكي • الفاخر • العالمي):</span>
                  </label>
                  <span className="text-[10px] font-bold text-slate-500">
                    انقر لتطبيق المظهر فوراً
                  </span>
                </div>

                {/* 1. Primary Dark & Light Mode Switcher */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Dark Mode Button */}
                  <button
                    type="button"
                    onClick={() => updateThemeInstantly('dark-luxury')}
                    style={{ backgroundColor: '#060B14' }}
                    className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex items-center justify-between ${
                      appTheme !== 'light-clean'
                        ? 'border-amber-400 ring-2 ring-amber-400/40 shadow-lg'
                        : 'border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-amber-400 shrink-0">
                        <Moon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-black text-white flex items-center gap-1.5">
                          <span>الوضع الداكن الفخم (Dark)</span>
                        </div>
                        <div className="text-[10px] text-slate-300 mt-0.5">
                          مظهر ليلي فخم ومريح للعين (كحلي ملكي وذهبي)
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[9.5px] font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                        appTheme === 'dark-luxury'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {appTheme === 'dark-luxury' ? 'مُفعّل ✓' : 'داكن'}
                    </span>
                  </button>

                  {/* Light Mode Button */}
                  <button
                    type="button"
                    onClick={() => updateThemeInstantly('light-clean')}
                    style={{ backgroundColor: '#F8FAFC' }}
                    className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex items-center justify-between ${
                      appTheme === 'light-clean'
                        ? 'border-blue-600 ring-2 ring-blue-500/30 shadow-lg'
                        : 'border-slate-300 hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-600 shrink-0">
                        <Sun className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-black" style={{ color: '#0F172A' }}>
                          الوضع الفاتح الرسمي (Light)
                        </div>
                        <div className="text-[10px] mt-0.5" style={{ color: '#475569' }}>
                          مظهر نهاري ناصع وواضح ببطاقات بيضاء نقية
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[9.5px] font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                        appTheme === 'light-clean'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {appTheme === 'light-clean' ? 'مُفعّل ✓' : 'فاتح'}
                    </span>
                  </button>
                </div>

                {/* 2. Exclusive Royal, Luxury & Global Collection */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-bold text-slate-500 block px-1">
                    الثيمات الملكية والفاخرة والعالمية الحصرية:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      {
                        id: 'dark-luxury' as AppTheme,
                        title: 'الداكن الفخم المطور',
                        subtitle: 'كحلي ليلي عميق مع أزرق ملكي وذهبي (ERP Pro)',
                        bgPreview: '#060B14',
                        cardPreview: '#0C1322',
                        accentPreview: '#2563EB',
                        goldPreview: '#F59E0B',
                        badge: 'الافتراضي الفخم'
                      },
                      {
                        id: 'obsidian-midnight' as AppTheme,
                        title: 'الليلي الكربوني الفائق',
                        subtitle: 'أسود كربوني عميق عالي التباين للشاشات المكتبية',
                        bgPreview: '#04070E',
                        cardPreview: '#0A101D',
                        accentPreview: '#3B82F6',
                        goldPreview: '#10B981',
                        badge: 'احترافي'
                      },
                      {
                        id: 'royal-imperial' as AppTheme,
                        title: 'الملكي الإمبراطوري الذهبي',
                        subtitle: 'أرجواني ملكي داكن مع لمسات الذهب الفاخر',
                        bgPreview: '#090714',
                        cardPreview: '#1B1536',
                        accentPreview: '#D97706',
                        goldPreview: '#FBBF24',
                        badge: 'ملكي'
                      },
                      {
                        id: 'global-platinum' as AppTheme,
                        title: 'العالمي البلاتيني',
                        subtitle: 'تيتانيوم عالمي داكن مع سماوي سيان حديث',
                        bgPreview: '#070C12',
                        cardPreview: '#0E1621',
                        accentPreview: '#0284C7',
                        goldPreview: '#38BDF8',
                        badge: 'عالمي'
                      },
                      {
                        id: 'velvet-burgundy' as AppTheme,
                        title: 'العنابي المخملي الفاخر',
                        subtitle: 'عنابي ملكي عميق مع لمسات الياقوت والذهب',
                        bgPreview: '#11060A',
                        cardPreview: '#27101A',
                        accentPreview: '#E11D48',
                        goldPreview: '#FB7185',
                        badge: 'فاخر'
                      },
                      {
                        id: 'emerald-palace' as AppTheme,
                        title: 'القصر الزمردي الملكي',
                        subtitle: 'أخضر زمردي ليلي فاخر ومريح للعين',
                        bgPreview: '#04100C',
                        cardPreview: '#0F2920',
                        accentPreview: '#059669',
                        goldPreview: '#34D399',
                        badge: 'زمردي'
                      },
                      {
                        id: 'sapphire-crown' as AppTheme,
                        title: 'التاج الياقوتي الأزرق',
                        subtitle: 'ياقوت أزرق ملكي عميق بلمسات نيلي وسماوي',
                        bgPreview: '#05091A',
                        cardPreview: '#111C3D',
                        accentPreview: '#4F46E5',
                        goldPreview: '#818CF8',
                        badge: 'ياقوتي'
                      },
                      {
                        id: 'titanium-bronze' as AppTheme,
                        title: 'التيتانيوم البرونزي الفاخر',
                        subtitle: 'معدني دافئ مع لمسات البرونز والنحاس الملكي',
                        bgPreview: '#0E0B08',
                        cardPreview: '#221B14',
                        accentPreview: '#EA580C',
                        goldPreview: '#FB923C',
                        badge: 'برونزي'
                      }
                    ].map(themeItem => {
                      const isSelected = appTheme === themeItem.id;
                      return (
                        <button
                          key={themeItem.id}
                          type="button"
                          onClick={() => updateThemeInstantly(themeItem.id)}
                          style={{ backgroundColor: themeItem.bgPreview }}
                          className={`p-3 rounded-2xl border text-right transition-all cursor-pointer flex flex-col justify-between min-h-[100px] relative overflow-hidden ${
                            isSelected
                              ? 'border-amber-400 ring-2 ring-amber-400/40 shadow-lg scale-[1.01]'
                              : 'border-slate-700/80 hover:border-slate-500'
                          }`}
                        >
                          {/* Top Row: Swatches & Badge */}
                          <div className="flex items-center justify-between w-full mb-2">
                            <div className="flex items-center gap-1">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/20"
                                style={{ backgroundColor: themeItem.accentPreview }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/20"
                                style={{ backgroundColor: themeItem.goldPreview }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/20"
                                style={{ backgroundColor: themeItem.cardPreview }}
                              />
                            </div>
                            <span
                              className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full ${
                                isSelected
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {isSelected ? 'مُفعّل ✓' : themeItem.badge}
                            </span>
                          </div>

                          {/* Title & Subtitle */}
                          <div>
                            <div className="text-xs font-black text-white">{themeItem.title}</div>
                            <div className="text-[9.5px] text-slate-300/80 mt-0.5 leading-snug">
                              {themeItem.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20 transition cursor-pointer flex items-center justify-center gap-2 active:scale-98"
            >
              <Save className="w-4 h-4" />
              <span>حفظ وتثبيت إعدادات النظام</span>
            </button>

          </form>
        </div>

      </div>
      </>
      )}

      {/* Modal: Custom Backup Folder Picker */}
      {showFolderModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200 dark:border-slate-700 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
                  <FolderTree className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">تحديد مجلد الحفظ في الهاتف (اختياري)</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">اختر المجلد المفضل لحفظ النسخ الاحتياطية بذاكرة الجوال</p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {/* Native Folder Picker Button */}
              <button
                type="button"
                onClick={async () => {
                  soundManager.playScanBeep();
                  try {
                    const result = await FilePicker.pickFiles({
                      types: ['*/*'],
                      readData: false,
                    });
                    if (result.files && result.files.length > 0) {
                      const file = result.files[0];
                      if (file.path) {
                        const folderPath = file.path.substring(0, file.path.lastIndexOf('/'));
                        if (folderPath) {
                          setFolderInputVal(folderPath);
                          soundManager.playSuccessChime();
                          return;
                        }
                      }
                      if (file.name) {
                        setFolderInputVal(`Documents/${file.name.replace(/\.[^/.]+$/, '')}`);
                      }
                    }
                  } catch (err) {
                    console.warn('FilePicker folder selection note:', err);
                  }
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-98"
              >
                <FolderTree className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>📂 استعراض واختيار مجلد من الهاتف (اختياري)</span>
              </button>

              {/* Quick Preset Buttons */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">اختيار سريع لمجلدات شائعة:</label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playScanBeep();
                      setFolderInputVal('Documents/SanadAccounting');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      folderInputVal === 'Documents/SanadAccounting'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    مستندات التطبيق (المستحسن)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playScanBeep();
                      setFolderInputVal('Downloads/SanadAccounting');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      folderInputVal === 'Downloads/SanadAccounting'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    مجلد التنزيلات (Downloads)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playScanBeep();
                      setFolderInputVal('SanadAccounting/Backups');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      folderInputVal === 'SanadAccounting/Backups'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    الذاكرة الرئيسية (Backups)
                  </button>
                </div>
              </div>

              {/* Manual Input */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">أو تخصيص المسار يدوياً:</label>
                <input
                  type="text"
                  value={folderInputVal}
                  onChange={(e) => setFolderInputVal(e.target.value)}
                  placeholder="Documents/SanadAccounting"
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-600 font-mono text-slate-800 dark:text-white bg-white dark:bg-slate-900 dir-ltr text-right focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
              <button
                type="button"
                onClick={async () => {
                  const cleaned = folderInputVal.trim() || 'Documents/SanadAccounting';
                  setBackupFolderPath(cleaned);
                  await ensureCustomFolder(cleaned);
                  setShowFolderModal(false);
                  soundManager.playSuccessChime();
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer active:scale-98"
              >
                حفظ وتثبيت المجلد
              </button>
              <button
                type="button"
                onClick={() => setShowFolderModal(false)}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Google Drive Account Selector */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200 dark:border-slate-700 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">حساب Google Drive المرتبط (اختياري)</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">حدد أو اختر حساب Google المرتبط بهاتفك للنسخ السحابي</p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {/* Account selection helper button */}
              <button
                type="button"
                onClick={() => {
                  soundManager.playScanBeep();
                  const promptVal = prompt('أدخل البريد الإلكتروني لحساب Google المسجل في هاتفك (اختياري):', driveAccountInputVal !== 'حساب Google Drive المرتبط' ? driveAccountInputVal : '');
                  if (promptVal !== null && promptVal.trim()) {
                    setDriveAccountInputVal(promptVal.trim());
                    soundManager.playSuccessChime();
                  }
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-98"
              >
                <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>🔍 اختيار/تحديد حساب Google المسجل بالهاتف</span>
              </button>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">بريد حساب Google Drive (Google Account):</label>
                <input
                  type="email"
                  value={driveAccountInputVal}
                  onChange={(e) => setDriveAccountInputVal(e.target.value)}
                  placeholder="example@gmail.com"
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-600 font-mono text-slate-800 dark:text-white bg-white dark:bg-slate-900 dir-ltr text-right focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] text-slate-500 dark:text-slate-400 space-y-1">
                <p className="font-bold text-slate-700 dark:text-slate-300">💡 معلوومة هامة:</p>
                <p>ربط حساب Google اختياري كلياً. عند تفعيله، يتم حفظ نسخة احتياطية مشفرة بداخل المجلد السحابي لحسابك تلقائياً لضمان عدم ضياع البيانات عند تغيير الجوال.</p>
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  const cleaned = driveAccountInputVal.trim() || 'حساب Google Drive المرتبط';
                  setDriveBackupAccount(cleaned);
                  setShowDriveModal(false);
                  soundManager.playSuccessChime();
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer active:scale-98"
              >
                اعتماد وتثبيت الحساب
              </button>
              <button
                type="button"
                onClick={() => setShowDriveModal(false)}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Comprehensive Cloud & Local Database Reset with Anti-Resurrection Lock */}
      {showCloudResetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl border-2 border-rose-200 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-rose-100 text-rose-600 shrink-0">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    تصفير شامل للنظام والسحابة (بداية جديدة 100%)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    مسح نهائي من المتصفح والسحابة مع منع استرجاع البيانات من الكمبيوتر
                  </p>
                </div>
              </div>
            </div>

            {!resetCompletedResult ? (
              <>
                <div className="space-y-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
                    <div className="font-black text-rose-900 flex items-center gap-1.5">
                      <Trash2 className="w-4 h-4 text-rose-600" />
                      <span>ما الذي سيتم مسحه وتصفيره نهائياً (محلياً وسحابياً)؟</span>
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-rose-800 font-bold pr-2">
                      <li>• سجل الأصناف والمخزون بالكامل</li>
                      <li>• جميع العملاء وحسابات الديون</li>
                      <li>• فواتير المبيعات والمرتجعات</li>
                      <li>• فواتير المشتريات وسندات الصرف</li>
                      <li>• سندات القبض والتحصيلات</li>
                      <li>• سجلات وكروت الصيانة</li>
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                    <div className="font-black text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>ما الذي سيتم الحفاظ عليه ولن يتأثر؟</span>
                    </div>
                    <p className="text-emerald-800 font-bold leading-relaxed">
                      ✓ كود الترخيص والتفعيل النشط • ✓ اسم المحل والشعار والعنوان • ✓ إعدادات الطابعة والعملات • ✓ حسابات المستخدمين.
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 font-bold leading-relaxed">
                    🔒 <strong>حماية ضد عودة المحذوفات من الكمبيوتر:</strong> يقوم هذا الإجراء بحذف السجلات فعلياً من خادم السحابة (وليس مجرد إخفائها)، وتثبيت ختم تصفير سحابي يمنع النسخة المثبتة في الكمبيوتر من إعادة العملاء أو الديون المحذوفة.
                  </div>

                  {isResettingCloud && (
                    <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-2 text-center">
                      <div className="flex items-center justify-center gap-2 text-xs font-black text-amber-400">
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>{resetStepLabel || 'جاري تطهير قاعدة البيانات السحابية والمحلية...'}</span>
                      </div>
                      <div className="text-[11px] text-slate-300 font-mono">
                        تم تطهير وحذف ({resetDeletedCount}) وثيقة وسجل من السحابة...
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={isResettingCloud}
                    onClick={async () => {
                      setIsResettingCloud(true);
                      setResetStepLabel('جاري الاتصال بالسحابة ومسح السجلات...');
                      try {
                        const res = await onResetDatabase((step, count) => {
                          setResetStepLabel(step);
                          setResetDeletedCount(count);
                        });
                        setResetCompletedResult({
                          deletedCount: res && typeof res === 'object' ? res.deletedCount : resetDeletedCount,
                          resetTimestamp: res && typeof res === 'object' ? res.resetTimestamp : new Date().toISOString()
                        });
                      } finally {
                        setIsResettingCloud(false);
                      }
                    }}
                    className="flex-1 py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isResettingCloud ? 'جاري المسح والتصفير...' : 'نعم، تصفير النظام والسحابة نهائياً'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isResettingCloud}
                    onClick={() => setShowCloudResetModal(false)}
                    className="py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-4 text-center py-2">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-inner">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-base font-black text-emerald-950">
                    تم تصفير النظام والسحابة بنجاح 100%!
                  </h4>
                  <p className="text-xs text-slate-600 font-bold leading-relaxed">
                    تم مسح كافة الأصناف، العملاء، المبيعات، المشتريات، والديون نهائياً من المتصفح ومن السحابة ({resetCompletedResult.deletedCount} سجل)، وتم تفعيل قفل منع استرجاع البيانات القديمة.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-bold text-right space-y-1">
                  <div>💡 <strong>ملاحظة هامة عند فتح جهاز الكمبيوتر:</strong></div>
                  <div>بما أنه تم مسح السجلات فعلياً من السحابة الآن، عند فتح النظام في الكمبيوتر قم بالضغط على تحديث الصفحة (<strong>Ctrl + F5</strong>) لتفريغ الكاش القديم في الكمبيوتر وسيظهر لك النظام مصفراً بالكامل.</div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCloudResetModal(false)}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition cursor-pointer shadow-md"
                >
                  تم، العودة للنظام
                </button>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
