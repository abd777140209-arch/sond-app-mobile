export interface DesktopUpdateStatus {
  supported: boolean;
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

export const isDesktopApp: boolean = Boolean(getIpcRenderer());

export function formatBytes(bytes?: number): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export async function getDesktopUpdateStatus(): Promise<DesktopUpdateStatus | null> {
  const ipc = getIpcRenderer();
  if (!ipc) return null;
  return ipc.invoke('ota:get-status');
}

export async function checkDesktopUpdates(): Promise<DesktopUpdateStatus | null> {
  const ipc = getIpcRenderer();
  if (!ipc) return null;
  return ipc.invoke('ota:check');
}

export async function applyDesktopUpdate(): Promise<{
  ok: boolean;
  alreadyUpToDate?: boolean;
  buildId?: string;
  version?: string;
  error?: string;
}> {
  const ipc = getIpcRenderer();
  if (!ipc) return { ok: false, error: 'التحديث المباشر متاح في نسخة سطح المكتب فقط' };
  return ipc.invoke('ota:download-apply');
}

export async function setDesktopManifestUrl(
  url: string
): Promise<{ ok: boolean; status?: DesktopUpdateStatus; error?: string }> {
  const ipc = getIpcRenderer();
  if (!ipc) return { ok: false, error: 'غير مدعوم على هذا الجهاز' };
  return ipc.invoke('ota:set-manifest-url', url);
}

export async function resetToBundledUi(): Promise<{
  ok: boolean;
  status?: DesktopUpdateStatus;
  error?: string;
}> {
  const ipc = getIpcRenderer();
  if (!ipc) return { ok: false, error: 'غير مدعوم على هذا الجهاز' };
  return ipc.invoke('ota:reset-bundled');
}

export function onDesktopUpdateAvailable(
  callback: (payload: DesktopUpdateStatus) => void
): () => void {
  const ipc = getIpcRenderer();
  if (!ipc) return () => {};
  const listener = (_event: unknown, payload: DesktopUpdateStatus) => callback(payload);
  ipc.on('ota:update-available', listener);
  return () => ipc.removeListener('ota:update-available', listener);
}

export function onDesktopUpdateProgress(
  callback: (payload: DesktopUpdateProgress) => void
): () => void {
  const ipc = getIpcRenderer();
  if (!ipc) return () => {};
  const listener = (_event: unknown, payload: DesktopUpdateProgress) => callback(payload);
  ipc.on('ota:progress', listener);
  return () => ipc.removeListener('ota:progress', listener);
}
