import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, RefreshCw, X, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import {
  isDesktopApp,
  formatBytes,
  applyDesktopUpdate,
  onDesktopUpdateAvailable,
  onDesktopUpdateProgress,
  DesktopUpdateStatus,
  DesktopUpdateProgress,
} from '../utils/desktopUpdater';

export default function DesktopUpdateBanner() {
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<DesktopUpdateProgress | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!isDesktopApp) return;

    const unsubAvailable = onDesktopUpdateAvailable((payload) => {
      if (payload?.hasUpdate) {
        setUpdateInfo(payload);
        setDismissed(false);
        setError('');
        setDone(false);
      }
    });

    const unsubProgress = onDesktopUpdateProgress((prog) => {
      setProgress(prog);
    });

    return () => {
      unsubAvailable();
      unsubProgress();
    };
  }, []);

  if (!isDesktopApp || !updateInfo || dismissed) {
    return null;
  }

  const handleInstall = async () => {
    if (installing) return;
    setInstalling(true);
    setError('');
    setProgress({
      stage: 'checking',
      current: 0,
      total: updateInfo.changedFileCount || 0,
      bytesDownloaded: 0,
      bytesTotal: updateInfo.downloadBytes || 0,
      percent: 0,
    });

    const res = await applyDesktopUpdate();
    if (!res.ok) {
      setInstalling(false);
      setError(res.error || 'تعذر تنزيل التحديث');
      return;
    }

    setDone(true);
    setInstalling(false);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.97 }}
        transition={{ duration: 0.22 }}
        dir="rtl"
        className="fixed bottom-20 lg:bottom-4 left-4 z-[70] w-[calc(100vw-2rem)] max-w-sm rounded-2xl bg-slate-900 text-white border border-blue-500/40 shadow-2xl p-4 no-print"
      >
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-blue-500/20 text-blue-300 shrink-0">
            {done ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : installing ? (
              <RefreshCw className="w-5 h-5 animate-spin text-blue-300" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-black text-white">
                {done ? 'تم تطبيق التحديث' : 'تحديث جديد جاهز للتحميل'}
              </h4>
              {!installing && (
                <button
                  type="button"
                  onClick={() => setDismissed(true)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300 font-mono">
              <span>v{updateInfo.remoteVersion}</span>
              <span className="text-slate-500">·</span>
              <span>{formatBytes(updateInfo.downloadBytes)}</span>
              {typeof updateInfo.changedFileCount === 'number' && updateInfo.changedFileCount > 0 && (
                <>
                  <span className="text-slate-500">·</span>
                  <span className="font-sans">{updateInfo.changedFileCount} ملف متغير</span>
                </>
              )}
            </div>

            {updateInfo.notes && (
              <p className="mt-1.5 text-xs text-slate-200 leading-relaxed line-clamp-2">
                {updateInfo.notes}
              </p>
            )}

            {installing && progress && (
              <div className="mt-3 space-y-1.5">
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-all duration-200"
                    style={{ width: `${Math.max(4, progress.percent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>
                    {progress.stage === 'checking' && 'جاري التحقق من الملفات...'}
                    {progress.stage === 'downloading' &&
                      `جاري تحميل الملف ${progress.current} من ${progress.total}`}
                    {progress.stage === 'applying' && 'جاري تطبيق التحديث وإعادة الفتح...'}
                  </span>
                  <span className="font-mono font-bold tabular-nums">{progress.percent}%</span>
                </div>
              </div>
            )}

            {error && (
              <div className="mt-2.5 px-2.5 py-2 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-200 text-[11px] flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {!installing && !done && (
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleInstall}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تحديث الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissed(true)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
                >
                  لاحقاً
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
