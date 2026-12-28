import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PKG_PATH = path.join(ROOT_DIR, 'package.json');

if (!fs.existsSync(DIST_DIR)) {
  console.error('dist/ directory not found. Run "npm run build" first.');
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
const version = String(pkg.version || '1.0.0');
const runNumber = process.env.GITHUB_RUN_NUMBER || process.env.OTA_BUILD_NUMBER || 'local';
const shortSha = (process.env.GITHUB_SHA || '').slice(0, 7) || 'dev';
const buildId = process.env.OTA_BUILD_ID || `${version}-${runNumber}-${shortSha}`;
const notes =
  (process.env.OTA_NOTES || process.env.GITHUB_COMMIT_MESSAGE || '').trim() ||
  `تحديث الواجهة رقم ${version}`;

const files = {};

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.isFile()) {
      const rel = path.relative(DIST_DIR, fullPath).split(path.sep).join('/');
      if (rel === 'ota-manifest.json') continue;
      // Skip large sourcemaps if any
      if (rel.endsWith('.map')) continue;
      const buf = fs.readFileSync(fullPath);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      files[rel] = {
        size: buf.length,
        sha256,
      };
    }
  }
}

walk(DIST_DIR);

const manifest = {
  schemaVersion: 1,
  appId: pkg.build?.appId || 'com.sanad.accounting',
  version,
  buildId,
  builtAt: new Date().toISOString(),
  notes,
  fileCount: Object.keys(files).length,
  totalSize: Object.values(files).reduce((sum, f) => sum + f.size, 0),
  files,
};

const outPath = path.join(DIST_DIR, 'ota-manifest.json');
fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2), 'utf8');
console.log(
  `Generated ${outPath}: version=${version}, buildId=${buildId}, files=${manifest.fileCount}, totalKB=${Math.round(
    manifest.totalSize / 1024
  )}`
);
