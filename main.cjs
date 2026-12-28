const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');

const BUNDLED_DIST = path.join(__dirname, 'dist');
const BUNDLED_INDEX = path.join(BUNDLED_DIST, 'index.html');
const BUNDLED_CONFIG_PATH = path.join(__dirname, 'ota-config.json');

const REQUEST_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;
const AUTO_CHECK_DELAY_MS = 4000;

let mainWindow = null;
let loadedFromOta = false;
let isApplyingUpdate = false;
let didAutoCheck = false;

function getOtaRoot() {
  return path.join(app.getPath('userData'), 'ota-web');
}

function getBundlesDir() {
  return path.join(getOtaRoot(), 'bundles');
}

function getStatePath() {
  return path.join(getOtaRoot(), 'ota-state.json');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function getState() {
  return readJsonSafe(getStatePath(), {
    customManifestUrl: '',
    activeBuildId: '',
    activeVersion: '',
    activeDir: '',
    lastCheckedAt: '',
    lastError: '',
  });
}

function saveState(patch) {
  const next = { ...getState(), ...patch };
  writeJsonAtomic(getStatePath(), next);
  return next;
}

function getBundledConfig() {
  return readJsonSafe(BUNDLED_CONFIG_PATH, { manifestUrl: '', channel: 'ota-web' });
}

function getActiveManifestUrl() {
  const state = getState();
  if (state.customManifestUrl && isValidHttpsUrl(state.customManifestUrl)) {
    return state.customManifestUrl.trim();
  }
  const cfg = getBundledConfig();
  if (cfg.manifestUrl && isValidHttpsUrl(cfg.manifestUrl)) {
    return cfg.manifestUrl.trim();
  }
  return '';
}

function isValidHttpsUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function isSafeRelativePath(rel) {
  if (typeof rel !== 'string' || !rel.length) return false;
  if (rel.includes('\0') || rel.includes('\\')) return false;
  if (rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) return false;
  const parts = rel.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return false;
  }
  const normalized = path.posix.normalize(rel);
  if (normalized !== rel || normalized.startsWith('..') || normalized.startsWith('/')) {
    return false;
  }
  return true;
}

function sanitizeBuildId(id) {
  const safe = String(id || '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
  return safe || `build-${Date.now()}`;
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function copyFileSafe(src, dest) {
  ensureDir(path.dirname(dest));
  const buf = fs.readFileSync(src);
  fs.writeFileSync(dest, buf);
}

function getActiveBundleDir() {
  const state = getState();
  if (!state.activeDir) return '';
  try {
    const indexPath = path.join(state.activeDir, 'index.html');
    if (fs.existsSync(indexPath)) return state.activeDir;
  } catch {
    return '';
  }
  return '';
}

function getLocalManifest(bundleDir) {
  if (bundleDir) {
    const otaManifest = readJsonSafe(path.join(bundleDir, 'ota-manifest.json'), null);
    if (otaManifest && otaManifest.files) return otaManifest;
  }
  return readJsonSafe(path.join(BUNDLED_DIST, 'ota-manifest.json'), null);
}

function getManifestBaseUrl(manifestUrl) {
  const u = new URL(manifestUrl);
  const dirPath = u.pathname.replace(/\/[^/]*$/, '/');
  return `${u.origin}${dirPath}`;
}

function buildFileUrl(baseUrl, relPath) {
  const encoded = relPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${baseUrl}${encoded}`;
}

function fetchBuffer(urlStr, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (!isValidHttpsUrl(urlStr)) {
      reject(new Error('رابط التحديث غير صالح (يجب أن يبدأ بـ https://)'));
      return;
    }
    if (redirectCount > MAX_REDIRECTS) {
      reject(new Error('تم تجاوز عدد إعادة التوجيه المسموح به'));
      return;
    }

    const req = https.get(
      urlStr,
      {
        headers: {
          'User-Agent': `SanadAccounting/${app.getVersion()}`,
          'Cache-Control': 'no-cache',
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, urlStr).toString();
            resolve(fetchBuffer(nextUrl, redirectCount + 1));
          } catch (err) {
            reject(err);
          }
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`فشل الاتصال بخادم التحديث (HTTP ${status})`));
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('انتهت مهلة الاتصال بخادم التحديث'));
    });
    req.on('error', (err) => reject(err));
  });
}

function validateManifest(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('ملف بيانات التحديث غير صالح');
  }
  if (!data.version || !data.buildId || !data.files || typeof data.files !== 'object') {
    throw new Error('ملف بيانات التحديث ناقص');
  }
  const entries = Object.entries(data.files);
  if (entries.length === 0) {
    throw new Error('قائمة ملفات التحديث فارغة');
  }
  if (!Object.prototype.hasOwnProperty.call(data.files, 'index.html')) {
    throw new Error('ملف index.html مفقود في التحديث');
  }
  for (const [rel, meta] of entries) {
    if (!isSafeRelativePath(rel)) {
      throw new Error(`مسار ملف غير آمن في التحديث: ${rel}`);
    }
    if (!meta || typeof meta.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(meta.sha256)) {
      throw new Error(`بصمة تحقق غير صالحة للملف: ${rel}`);
    }
    if (typeof meta.size !== 'number' || meta.size < 0) {
      throw new Error(`حجم غير صالح للملف: ${rel}`);
    }
  }
  return data;
}

function getLocalFileSource(rel, expectedHash, activeBundleDir, localManifest) {
  const hashLower = expectedHash.toLowerCase();

  // Check active OTA bundle first
  if (activeBundleDir) {
    const activePath = path.join(activeBundleDir, ...rel.split('/'));
    if (fs.existsSync(activePath)) {
      const manifestHash = localManifest?.files?.[rel]?.sha256?.toLowerCase();
      if (manifestHash === hashLower) return activePath;
      try {
        if (sha256Hex(fs.readFileSync(activePath)) === hashLower) return activePath;
      } catch {
        // Ignore read error and fall back to bundled dist or download
      }
    }
  }

  // Check bundled dist/
  const bundledPath = path.join(BUNDLED_DIST, ...rel.split('/'));
  if (fs.existsSync(bundledPath)) {
    const bundledManifest = readJsonSafe(path.join(BUNDLED_DIST, 'ota-manifest.json'), null);
    const bundledHash = bundledManifest?.files?.[rel]?.sha256?.toLowerCase();
    if (bundledHash === hashLower) return bundledPath;
    try {
      if (sha256Hex(fs.readFileSync(bundledPath)) === hashLower) return bundledPath;
    } catch {
      // Ignore
    }
  }

  return '';
}

function computeDiff(remoteManifest, activeBundleDir, localManifest) {
  const changed = [];
  const reused = [];
  let downloadBytes = 0;
  let totalBytes = 0;

  for (const [rel, meta] of Object.entries(remoteManifest.files)) {
    totalBytes += meta.size;
    const localSrc = getLocalFileSource(rel, meta.sha256, activeBundleDir, localManifest);
    if (localSrc) {
      reused.push({ rel, src: localSrc, meta });
    } else {
      changed.push({ rel, meta });
      downloadBytes += meta.size;
    }
  }

  return { changed, reused, downloadBytes, totalBytes };
}

function getStatusPayload() {
  const state = getState();
  const activeDir = getActiveBundleDir();
  const localManifest = getLocalManifest(activeDir);
  return {
    supported: true,
    currentVersion: activeDir && state.activeVersion ? state.activeVersion : app.getVersion(),
    currentBuildId: localManifest?.buildId || state.activeBuildId || `${app.getVersion()}-bundled`,
    manifestUrl: getActiveManifestUrl(),
    customManifestUrl: state.customManifestUrl || '',
    usingOtaBundle: Boolean(activeDir),
    lastCheckedAt: state.lastCheckedAt || '',
    lastError: state.lastError || '',
  };
}

async function fetchRemoteManifest(manifestUrl) {
  const urlObj = new URL(manifestUrl);
  urlObj.searchParams.set('t', String(Date.now()));
  const buf = await fetchBuffer(urlObj.toString());
  const parsed = JSON.parse(buf.toString('utf8'));
  return validateManifest(parsed);
}

async function checkForUpdates() {
  const status = getStatusPayload();
  const manifestUrl = status.manifestUrl;
  if (!manifestUrl) {
    return {
      ...status,
      hasUpdate: false,
      error: 'لم يتم ضبط رابط التحديث الأونلاين بعد',
    };
  }

  try {
    const remote = await fetchRemoteManifest(manifestUrl);
    const activeDir = getActiveBundleDir();
    const localManifest = getLocalManifest(activeDir);
    const diff = computeDiff(remote, activeDir, localManifest);
    const checkedAt = new Date().toISOString();

    saveState({ lastCheckedAt: checkedAt, lastError: '' });

    const isSameBuild = remote.buildId === status.currentBuildId;
    const hasUpdate = !isSameBuild && diff.changed.length > 0;

    return {
      ...status,
      lastCheckedAt: checkedAt,
      lastError: '',
      hasUpdate,
      remoteVersion: String(remote.version),
      remoteBuildId: String(remote.buildId),
      notes: String(remote.notes || ''),
      builtAt: String(remote.builtAt || ''),
      changedFileCount: diff.changed.length,
      downloadBytes: diff.downloadBytes,
      totalBytes: diff.totalBytes,
    };
  } catch (err) {
    const msg = err?.message || 'تعذر التحقق من التحديثات';
    saveState({ lastError: msg });
    return {
      ...status,
      hasUpdate: false,
      error: msg,
    };
  }
}

function sendToRenderer(channel, payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, payload);
    }
  } catch {
    // Window may be closing
  }
}

function cleanupOldBundles(keepDirs) {
  try {
    const bundlesDir = getBundlesDir();
    if (!fs.existsSync(bundlesDir)) return;
    const keepSet = new Set(keepDirs.filter(Boolean).map((d) => path.resolve(d)));
    for (const entry of fs.readdirSync(bundlesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const fullPath = path.resolve(path.join(bundlesDir, entry.name));
      if (!keepSet.has(fullPath)) {
        fs.rmSync(fullPath, { recursive: true, force: true });
      }
    }
  } catch {
    // Non-fatal cleanup
  }
}

async function downloadAndApplyUpdate() {
  if (isApplyingUpdate) {
    return { ok: false, error: 'يوجد تحديث قيد التثبيت بالفعل' };
  }

  const manifestUrl = getActiveManifestUrl();
  if (!manifestUrl) {
    return { ok: false, error: 'لم يتم ضبط رابط التحديث الأونلاين بعد' };
  }

  isApplyingUpdate = true;
  let stagingDir = '';

  try {
    sendToRenderer('ota:progress', {
      stage: 'checking',
      current: 0,
      total: 0,
      bytesDownloaded: 0,
      bytesTotal: 0,
      percent: 0,
    });

    const remote = await fetchRemoteManifest(manifestUrl);
    const activeDir = getActiveBundleDir();
    const localManifest = getLocalManifest(activeDir);
    const { changed, reused, downloadBytes } = computeDiff(remote, activeDir, localManifest);

    if (changed.length === 0) {
      return { ok: true, alreadyUpToDate: true };
    }

    const bundlesDir = getBundlesDir();
    ensureDir(bundlesDir);
    const safeBuildId = sanitizeBuildId(remote.buildId);
    const finalDir = path.join(bundlesDir, safeBuildId);
    stagingDir = path.join(bundlesDir, `.tmp-${safeBuildId}-${Date.now()}`);
    ensureDir(stagingDir);

    // 1. Copy unchanged files locally (instant, zero bandwidth)
    for (const item of reused) {
      const destPath = path.resolve(stagingDir, ...item.rel.split('/'));
      if (!destPath.startsWith(path.resolve(stagingDir) + path.sep)) {
        throw new Error(`مسار ملف غير صالح: ${item.rel}`);
      }
      copyFileSafe(item.src, destPath);
    }

    // 2. Download ONLY changed files over HTTPS and verify SHA-256
    const baseUrl = getManifestBaseUrl(manifestUrl);
    let bytesDownloaded = 0;

    for (let i = 0; i < changed.length; i += 1) {
      const { rel, meta } = changed[i];
      const fileUrl = buildFileUrl(baseUrl, rel);
      const buf = await fetchBuffer(fileUrl);

      const actualHash = sha256Hex(buf);
      if (actualHash !== meta.sha256.toLowerCase()) {
        throw new Error(`فشل التحقق من سلامة الملف: ${rel}`);
      }

      const destPath = path.resolve(stagingDir, ...rel.split('/'));
      if (!destPath.startsWith(path.resolve(stagingDir) + path.sep)) {
        throw new Error(`مسار ملف غير صالح: ${rel}`);
      }
      ensureDir(path.dirname(destPath));
      fs.writeFileSync(destPath, buf);

      bytesDownloaded += buf.length;
      const totalForPct = Math.max(downloadBytes, bytesDownloaded, 1);
      sendToRenderer('ota:progress', {
        stage: 'downloading',
        current: i + 1,
        total: changed.length,
        bytesDownloaded,
        bytesTotal: totalForPct,
        percent: Math.min(99, Math.round((bytesDownloaded / totalForPct) * 100)),
      });
    }

    // 3. Save manifest inside staging bundle for future diffs
    fs.writeFileSync(
      path.join(stagingDir, 'ota-manifest.json'),
      JSON.stringify(remote, null, 2),
      'utf8'
    );

    // 4. Verify index.html exists before committing
    if (!fs.existsSync(path.join(stagingDir, 'index.html'))) {
      throw new Error('ملف index.html غير موجود بعد التحميل');
    }

    sendToRenderer('ota:progress', {
      stage: 'applying',
      current: changed.length,
      total: changed.length,
      bytesDownloaded,
      bytesTotal: Math.max(downloadBytes, bytesDownloaded),
      percent: 100,
    });

    if (fs.existsSync(finalDir)) {
      fs.rmSync(finalDir, { recursive: true, force: true });
    }
    fs.renameSync(stagingDir, finalDir);
    stagingDir = '';

    const prevActiveDir = activeDir;
    saveState({
      activeBuildId: String(remote.buildId),
      activeVersion: String(remote.version),
      activeDir: finalDir,
      lastCheckedAt: new Date().toISOString(),
      lastError: '',
    });

    // Keep current + previous bundle for safety
    cleanupOldBundles([finalDir, prevActiveDir]);

    if (mainWindow && !mainWindow.isDestroyed()) {
      loadedFromOta = true;
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadFile(path.join(finalDir, 'index.html'));
        }
      }, 450);
    }

    return { ok: true, buildId: remote.buildId, version: remote.version };
  } catch (err) {
    if (stagingDir && fs.existsSync(stagingDir)) {
      try {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
    const msg = err?.message || 'حدث خطأ أثناء تحميل التحديث';
    saveState({ lastError: msg });
    return { ok: false, error: msg };
  } finally {
    isApplyingUpdate = false;
  }
}

function registerIpcHandlers() {
  ipcMain.handle('ota:get-status', () => getStatusPayload());

  ipcMain.handle('ota:check', async () => checkForUpdates());

  ipcMain.handle('ota:download-apply', async () => downloadAndApplyUpdate());

  ipcMain.handle('ota:set-manifest-url', (_event, rawUrl) => {
    const trimmed = String(rawUrl || '').trim();
    if (trimmed && !isValidHttpsUrl(trimmed)) {
      return {
        ok: false,
        error: 'يجب أن يبدأ الرابط بـ https:// وأن يكون رابطاً صحيحاً',
      };
    }
    saveState({ customManifestUrl: trimmed, lastError: '' });
    return { ok: true, status: getStatusPayload() };
  });

  ipcMain.handle('ota:reset-bundled', () => {
    saveState({
      activeBuildId: '',
      activeVersion: '',
      activeDir: '',
      lastError: '',
    });
    cleanupOldBundles([]);
    if (mainWindow && !mainWindow.isDestroyed()) {
      loadedFromOta = false;
      mainWindow.loadFile(BUNDLED_INDEX);
    }
    return { ok: true, status: getStatusPayload() };
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Sanad Accounting',
    icon: path.join(BUNDLED_DIST, 'pwa-512.png'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  mainWindow = win;

  const activeDir = getActiveBundleDir();
  if (activeDir) {
    loadedFromOta = true;
    win.loadFile(path.join(activeDir, 'index.html'));
  } else {
    loadedFromOta = false;
    win.loadFile(BUNDLED_INDEX);
  }

  // Automatic rollback to bundled dist/ if an OTA bundle fails to load
  win.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
      if (isMainFrame && loadedFromOta && errorCode !== -3) {
        loadedFromOta = false;
        saveState({
          activeBuildId: '',
          activeVersion: '',
          activeDir: '',
          lastError: `تم الرجوع تلقائياً للنسخة المدمجة (${errorDescription || errorCode})`,
        });
        win.loadFile(BUNDLED_INDEX);
      }
    }
  );

  // Silent background check once after initial render
  win.webContents.on('did-finish-load', () => {
    if (didAutoCheck) return;
    didAutoCheck = true;
    setTimeout(async () => {
      const result = await checkForUpdates();
      if (result.hasUpdate) {
        sendToRenderer('ota:update-available', result);
      }
    }, AUTO_CHECK_DELAY_MS);
  });

  win.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
