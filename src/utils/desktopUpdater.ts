export interface DesktopUpdateStatus {
  supported: boolean;
  platform?: 'desktop' | 'android';
  currentVersion: string;
  currentBuildId: string;
  manifestUrl: string;
  customManifestUrl: string;
  usingOtaBundle: boolean;
  lastCheckedAt: string;
  lastError: string;
  hasUpdate?: boolean;
  remoteVersion?: string;
  remoteBuildId?: string;
  notes?: string;
  builtAt?: string;
  changedFileCount?: number;
  downloadBytes?: number;
  totalBytes?: number;
  error?: string;
}

export interface DesktopUpdateProgress {
  stage: 'checking' | 'downloading' | 'applying';
  current: number;
  total: number;
  bytesDownloaded: number;
  bytesTotal: number;
  percent: number;
}

interface ElectronIpcRenderer {
  invoke: (channel: string, ...args: unknown[]) => Promise<any>;
  on: (channel: string, listener: (_event: unknown, payload: any) => void) => void;
  removeListener: (channel: string, listener: (_event: unknown, payload: any) => void) => void;
}

interface AndroidOtaBridge {
  otaGetStatus: () => string;
  otaCheckUpdates: () => void;
  otaDownloadAndApply: () => void;
  otaSetManifestUrl: (rawUrl: string) => string;
  otaResetBundled: () => string;
}

function getIpcRenderer(): ElectronIpcRenderer | null {
  try {
    if (typeof window === 'undefined') return null;
    const req = (window as any).require;
    if (typeof req !== 'function') return null;
    const electron = req('electron');
    if (electron && electron.ipcRenderer && typeof electron.ipcRenderer.invoke === 'function') {
      return electron.ipcRenderer as ElectronIpcRenderer;
    }
    return null;
  } catch {
    return null;
  }
}

function getAndroidBridge(): AndroidOtaBridge | null {
  try {
    if (typeof window === 'undefined') return null;
    const bridge = (window as any).AndroidInterface;
    if (
      bridge &&
      typeof bridge.otaGetStatus === 'function' &&
      typeof bridge.otaCheckUpdates === 'function' &&
      typeof bridge.otaDownloadAndApply === 'function'
    ) {
      return bridge as AndroidOtaBridge;
    }
    return null;
  } catch {
    return null;
  }
}

// Single global Android event dispatcher so multiple React listeners stay clean
type AndroidEventListener = (payload: any) => void;
const androidListeners = new Map<string, Set<AndroidEventListener>>();

function ensureAndroidEventHook(): void {
  if (typeof window === 'undefined') return;
  if (!(window as any).__onAndroidOtaEvent) {
    (window as any).__onAndroidOtaEvent = (eventName: string, payload: any) => {
      const set = androidListeners.get(eventName);
      if (!set) return;
      set.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // isolate listener errors
        }
      });
    };
  }
}

function subscribeAndroidEvent(eventName: string, cb: AndroidEventListener): () => void {
  ensureAndroidEventHook();
  let set = androidListeners.get(eventName);
  if (!set) {
    set = new Set();
    androidListeners.set(eventName, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
  };
}

function parseJsonSafe<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const isDesktopApp: boolean = Boolean(getIpcRenderer() || getAndroidBridge());
export const isAndroidOtaApp: boolean = !getIpcRenderer() && Boolean(getAndroidBridge());

export function formatBytes(bytes?: number): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export async function getDesktopUpdateStatus(): Promise<DesktopUpdateStatus | null> {
  const ipc = getIpcRenderer();
  if (ipc) return ipc.invoke('ota:get-status');

  const android = getAndroidBridge();
  if (android) {
    return parseJsonSafe<DesktopUpdateStatus>(android.otaGetStatus());
  }
  return null;
}

export async function checkDesktopUpdates(): Promise<DesktopUpdateStatus | null> {
  const ipc = getIpcRenderer();
  if (ipc) return ipc.invoke('ota:check');

  const android = getAndroidBridge();
  if (android) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        unsub();
        resolve({
          ...(parseJsonSafe<DesktopUpdateStatus>(android.otaGetStatus()) || {
            supported: true,
            platform: 'android',
            currentVersion: '1.0.1',
            currentBuildId: '',
            manifestUrl: '',
            customManifestUrl: '',
            usingOtaBundle: false,
            lastCheckedAt: '',
            lastError: '',
          }),
          hasUpdate: false,
          error: 'انتهت مهلة فحص التحديثات',
        });
      }, 20000);

      const unsub = subscribeAndroidEvent('ota:check-result', (payload: DesktopUpdateStatus) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(payload);
      });

      android.otaCheckUpdates();
    });
  }
  return null;
}

export async function applyDesktopUpdate(): Promise<{
  ok: boolean;
  alreadyUpToDate?: boolean;
  buildId?: string;
  version?: string;
  error?: string;
}> {
  const ipc = getIpcRenderer();
  if (ipc) return ipc.invoke('ota:download-apply');

  const android = getAndroidBridge();
  if (android) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        unsub();
        resolve({ ok: false, error: 'انتهت مهلة تنزيل التحديث، تأكد من اتصال الإنترنت' });
      }, 120000);

      const unsub = subscribeAndroidEvent('ota:apply-result', (payload: any) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(payload || { ok: false, error: 'حدث خطأ غير متوقع' });
      });

      android.otaDownloadAndApply();
    });
  }

  return { ok: false, error: 'التحديث المباشر متاح في تطبيق الكمبيوتر أو الأندرويد فقط' };
}

export async function setDesktopManifestUrl(
  url: string
): Promise<{ ok: boolean; status?: DesktopUpdateStatus; error?: string }> {
  const ipc = getIpcRenderer();
  if (ipc) return ipc.invoke('ota:set-manifest-url', url);

  const android = getAndroidBridge();
  if (android) {
    return (
      parseJsonSafe<{ ok: boolean; status?: DesktopUpdateStatus; error?: string }>(
        android.otaSetManifestUrl(url)
      ) || { ok: false, error: 'تعذر حفظ الرابط' }
    );
  }
  return { ok: false, error: 'غير مدعوم على هذا الجهاز' };
}

export async function resetToBundledUi(): Promise<{
  ok: boolean;
  status?: DesktopUpdateStatus;
  error?: string;
}> {
  const ipc = getIpcRenderer();
  if (ipc) return ipc.invoke('ota:reset-bundled');

  const android = getAndroidBridge();
  if (android) {
    return (
      parseJsonSafe<{ ok: boolean; status?: DesktopUpdateStatus; error?: string }>(
        android.otaResetBundled()
      ) || { ok: false, error: 'تعذر العودة للنسخة المدمجة' }
    );
  }
  return { ok: false, error: 'غير مدعوم على هذا الجهاز' };
}

export function onDesktopUpdateAvailable(
  callback: (payload: DesktopUpdateStatus) => void
): () => void {
  const ipc = getIpcRenderer();
  if (ipc) {
    const listener = (_event: unknown, payload: DesktopUpdateStatus) => callback(payload);
    ipc.on('ota:update-available', listener);
    return () => ipc.removeListener('ota:update-available', listener);
  }

  if (getAndroidBridge()) {
    return subscribeAndroidEvent('ota:update-available', callback);
  }

  return () => {};
}

export function onDesktopUpdateProgress(
  callback: (payload: DesktopUpdateProgress) => void
): () => void {
  const ipc = getIpcRenderer();
  if (ipc) {
    const listener = (_event: unknown, payload: DesktopUpdateProgress) => callback(payload);
    ipc.on('ota:progress', listener);
    return () => ipc.removeListener('ota:progress', listener);
  }

  if (getAndroidBridge()) {
    return subscribeAndroidEvent('ota:progress', callback);
  }

  return () => {};
}
