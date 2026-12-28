import React, { useEffect, useState } from 'react';
import {
  CloudDownload,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Link2,
  Save,
  Download,
} from 'lucide-react';
import {
  isDesktopApp,
  formatBytes,
  getDesktopUpdateStatus,
  checkDesktopUpdates,
  applyDesktopUpdate,
  setDesktopManifestUrl,
  resetToBundledUi,
  onDesktopUpdateProgress,
  DesktopUpdateStatus,
  DesktopUpdateProgress,
} from '../utils/desktopUpdater';

export default function DesktopUpdateCard() {
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<DesktopUpdateProgress | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [savingUrl, setSavingUrl] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!isDesktopApp) return;

    let mounted = true;
    getDesktopUpdateStatus().then((res) => {
      if (!mounted || !res) return;
      setStatus(res);
      setUrlInput(res.customManifestUrl || res.manifestUrl || '');
      if (!res.manifestUrl) {
        setShowUrlEditor(true);
      }
    });

    const unsub = onDesktopUpdateProgress((prog) => {
      if (mounted) setProgress(prog);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  if (!isDesktopApp) {
    return null;
  }

  const handleCheck = async () => {
    if (checking || installing) return;
    setChecking(true);
    setFeedback(null);
    const res = await checkDesktopUpdates();
    setChecking(false);
    if (!res) return;
    setStatus(res);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    } else if (res.hasUpdate) {
      setFeedback({
        type: 'info',
        text: `يتوفر تحديث جديد (${res.remoteVersion}) بحجم ${formatBytes(res.downloadBytes)}`,
      });
    } else {
      setFeedback({ type: 'success', text: 'النظام محدّث على آخر إصدار للواجهة' });
    }
  };

  const handleInstall = async () => {
    if (installing) return;
    setInstalling(true);
    setFeedback(null);
    setProgress({
      stage: 'checking',
      current: 0,
      total: status?.changedFileCount || 0,
      bytesDownloaded: 0,
      bytesTotal: status?.downloadBytes || 0,
      percent: 0,
    });
    const res = await applyDesktopUpdate();
    if (!res.ok) {
      setInstalling(false);
      setFeedback({ type: 'error', text: res.error || 'فشل تحميل التحديث' });
      return;
    }
    if (res.alreadyUpToDate) {
      setInstalling(false);
      setFeedback({ type: 'success', text: 'النسخة الحالية مطابقة لآخر تحديث' });
    }
  };

  const handleSaveUrl = async () => {
    if (savingUrl) return;
    setSavingUrl(true);
    setFeedback(null);
    const res = await setDesktopManifestUrl(urlInput);
    setSavingUrl(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'الرابط غير صالح' });
      return;
    }
    if (res.status) setStatus(res.status);
    setShowUrlEditor(false);
    setFeedback({ type: 'success', text: 'تم حفظ رابط التحديث الأونلاين بنجاح' });
  };

  const handleResetBundled = async () => {
    setConfirmReset(false);
    setFeedback(null);
    await resetToBundledUi();
  };

  return (
    <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
            <CloudDownload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">التحديثات المباشرة للواجهة</h3>
            <p className="text-[11px] text-slate-400">تحديث سريع أونلاين مع بقاء العمل أوفلاين</p>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
            status?.usingOtaBundle
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-50 text-slate-600 border-slate-200'
          }`}
        >
          {status?.usingOtaBundle ? 'محدّث أونلاين' : 'مدمج'}
        </span>
      </div>

      <div className="space-y-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
          <span className="text-slate-500 font-bold">الإصدار الحالي:</span>
          <span className="font-mono font-bold text-slate-900">v{status?.currentVersion || '1.0.1'}</span>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center gap-2">
          <span className="text-slate-500 font-bold shrink-0">رقم البناء:</span>
          <span className="font-mono font-bold text-blue-600 truncate" dir="ltr">
            {status?.currentBuildId || '-'}
          </span>
        </div>

        {status?.lastCheckedAt && (
          <div className="px-1 flex justify-between items-center text-[11px] text-slate-400">
            <span>آخر فحص:</span>
            <span className="font-mono" dir="ltr">
              {new Date(status.lastCheckedAt).toLocaleString('ar-SA')}
            </span>
          </div>
        )}
      </div>

      {status?.hasUpdate && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-blue-900">
            <span>تحديث متاح: v{status.remoteVersion}</span>
            <span className="font-mono">{formatBytes(status.downloadBytes)}</span>
          </div>
          {status.notes && (
            <p className="text-[11px] text-blue-800 leading-relaxed">{status.notes}</p>
          )}
          {installing && progress && (
            <div className="space-y-1">
              <div className="h-2 w-full rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${Math.max(5, progress.percent)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-blue-700 font-bold">
                <span>
                  {progress.stage === 'downloading'
                    ? `ملف ${progress.current} من ${progress.total}`
                    : progress.stage === 'applying'
                    ? 'جاري التطبيق...'
                    : 'جاري التحقق...'}
                </span>
                <span className="font-mono tabular-nums">{progress.percent}%</span>
              </div>
            </div>
          )}
          {!installing && (
            <button
              type="button"
              onClick={handleInstall}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحديث الآن</span>
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={`p-2.5 rounded-xl border text-[11px] font-bold flex items-start gap-1.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-blue-50 border-blue-200 text-blue-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleCheck}
          disabled={checking || installing}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'جاري الفحص...' : 'فحص التحديثات الآن'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowUrlEditor((v) => !v)}
          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
          title="تعديل رابط التحديث"
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>الرابط</span>
        </button>
      </div>

      {showUrlEditor && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <label className="block text-[11px] font-bold text-slate-600">
            رابط ملف التحديث (HTTPS)
          </label>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://raw.githubusercontent.com/user/repo/ota-web/ota-manifest.json"
            dir="ltr"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-[11px] font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={handleSaveUrl}
            disabled={savingUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingUrl ? 'جاري الحفظ...' : 'حفظ الرابط'}</span>
          </button>
        </div>
      )}

      {status?.usingOtaBundle && (
        <div className="pt-2 border-t border-slate-100">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>العودة للنسخة المدمجة</span>
            </button>
          ) : (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <p className="text-[11px] font-bold text-amber-900">
                سيتم إزالة التحديث الأونلاين والعودة للواجهة الأصلية داخل ملف البرنامج.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetBundled}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                >
                  تأكيد العودة
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
