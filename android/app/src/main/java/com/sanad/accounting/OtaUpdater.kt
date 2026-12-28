package com.sanad.accounting

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.WebResourceResponse
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Pure-Android differential HTTPS OTA web bundle updater.
 * Shares the exact same `ota-manifest.json` (SHA-256) published to `ota-web` branch
 * as the Windows Electron desktop app — zero extra Gradle dependencies.
 *
 * Bundles live inside `context.filesDir/ota-web/bundles/<buildId>/`.
 * Unchanged files fall back seamlessly to the APK's bundled `assets/public/`.
 */
class OtaUpdater(
    private val context: Context,
    private val emitEvent: (eventName: String, payloadJson: String) -> Unit,
    private val reloadWebView: () -> Unit
) {
    companion object {
        private const val LOCAL_PREFIX = "file:///android_asset/public/"
        private const val PREFS_NAME = "sanad_ota_prefs"
        private const val KEY_CUSTOM_URL = "custom_manifest_url"
        private const val KEY_ACTIVE_BUILD_ID = "active_build_id"
        private const val KEY_ACTIVE_VERSION = "active_version"
        private const val KEY_ACTIVE_DIR = "active_dir"
        private const val KEY_LAST_CHECKED_AT = "last_checked_at"
        private const val KEY_LAST_ERROR = "last_error"

        private const val REQUEST_TIMEOUT_MS = 15000
        private const val MAX_REDIRECTS = 5
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val isApplying = AtomicBoolean(false)
    private val otaRoot = File(context.filesDir, "ota-web")
    private val bundlesDir = File(otaRoot, "bundles")

    private fun appVersionName(): String {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo(
                    context.packageName,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo(context.packageName, 0)
            }
            info.versionName ?: "1.0.1"
        } catch (e: Exception) {
            "1.0.1"
        }
    }

    private fun isoNow(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date())
    }

    private fun readAssetText(assetPath: String): String? {
        return try {
            context.assets.open(assetPath).use { input ->
                input.bufferedReader(Charsets.UTF_8).use { it.readText() }
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun readJsonAsset(assetPath: String): JSONObject? {
        return try {
            val text = readAssetText(assetPath) ?: return null
            JSONObject(text)
        } catch (e: Exception) {
            null
        }
    }

    private fun readJsonFile(file: File): JSONObject? {
        return try {
            if (!file.exists()) return null
            JSONObject(file.readText(Charsets.UTF_8))
        } catch (e: Exception) {
            null
        }
    }

    private fun isValidHttpsUrl(raw: String?): Boolean {
        if (raw.isNullOrBlank()) return false
        return try {
            val u = URL(raw.trim())
            u.protocol.equals("https", ignoreCase = true) && !u.host.isNullOrBlank()
        } catch (e: Exception) {
            false
        }
    }

    private fun isSafeRelativePath(rel: String): Boolean {
        if (rel.isEmpty() || rel.contains('\u0000') || rel.contains('\\')) return false
        if (rel.startsWith("/") || Regex("^[a-zA-Z]:").containsMatchIn(rel)) return false
        val parts = rel.split('/')
        for (p in parts) {
            if (p.isEmpty() || p == "." || p == "..") return false
        }
        return true
    }

    private fun sanitizeBuildId(id: String): String {
        val safe = id.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(80)
        return safe.ifBlank { "build-${System.currentTimeMillis()}" }
    }

    private fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        val sb = StringBuilder(digest.size * 2)
        for (b in digest) {
            sb.append(String.format(Locale.US, "%02x", b))
        }
        return sb.toString()
    }

    private fun getBundledConfigUrl(): String {
        val cfg = readJsonAsset("ota-config.json") ?: return ""
        val url = cfg.optString("manifestUrl", "").trim()
        return if (isValidHttpsUrl(url)) url else ""
    }

    private fun getActiveManifestUrl(): String {
        val custom = prefs.getString(KEY_CUSTOM_URL, "")?.trim() ?: ""
        if (isValidHttpsUrl(custom)) return custom
        return getBundledConfigUrl()
    }

    fun getActiveBundleDir(): File? {
        val dirPath = prefs.getString(KEY_ACTIVE_DIR, "") ?: ""
        if (dirPath.isBlank()) return null
        val dir = File(dirPath)
        val index = File(dir, "index.html")
        return if (dir.exists() && index.exists()) dir else null
    }

    private fun getLocalManifest(activeDir: File?): JSONObject? {
        if (activeDir != null) {
            val m = readJsonFile(File(activeDir, "ota-manifest.json"))
            if (m != null && m.has("files")) return m
        }
        return readJsonAsset("public/ota-manifest.json")
    }

    private fun getManifestBaseUrl(manifestUrl: String): String {
        val u = URL(manifestUrl)
        val path = u.path ?: "/"
        val idx = path.lastIndexOf('/')
        val dirPath = if (idx >= 0) path.substring(0, idx + 1) else "/"
        val portPart = if (u.port > 0 && u.port != u.defaultPort) ":${u.port}" else ""
        return "${u.protocol}://${u.host}$portPart$dirPath"
    }

    private fun buildFileUrl(baseUrl: String, relPath: String): String {
        val encoded = relPath.split('/').joinToString("/") { seg ->
            URLEncoder.encode(seg, "UTF-8").replace("+", "%20")
        }
        return "$baseUrl$encoded"
    }

    private fun fetchBytes(urlStr: String, redirectCount: Int = 0): ByteArray {
        if (!isValidHttpsUrl(urlStr)) {
            throw IllegalArgumentException("رابط التحديث غير صالح (يجب أن يبدأ بـ https://)")
        }
        if (redirectCount > MAX_REDIRECTS) {
            throw IllegalStateException("تم تجاوز عدد إعادة التوجيه المسموح به")
        }

        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = REQUEST_TIMEOUT_MS
            readTimeout = REQUEST_TIMEOUT_MS
            instanceFollowRedirects = false
            setRequestProperty("User-Agent", "SanadAccountingAndroid/${appVersionName()}")
            setRequestProperty("Cache-Control", "no-cache")
        }

        try {
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc.isNullOrBlank()) {
                    throw IllegalStateException("إعادة توجيه بدون رابط صالح")
                }
                val nextUrl = URL(URL(urlStr), loc).toString()
                return fetchBytes(nextUrl, redirectCount + 1)
            }
            if (code != HttpURLConnection.HTTP_OK) {
                throw IllegalStateException("فشل الاتصال بخادم التحديث (HTTP $code)")
            }
            conn.inputStream.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(16384)
                var read: Int
                while (input.read(buf).also { read = it } != -1) {
                    out.write(buf, 0, read)
                }
                return out.toByteArray()
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun validateManifest(data: JSONObject): JSONObject {
        val version = data.optString("version", "")
        val buildId = data.optString("buildId", "")
        val files = data.optJSONObject("files")
        if (version.isBlank() || buildId.isBlank() || files == null || files.length() == 0) {
            throw IllegalStateException("ملف بيانات التحديث غير صالح أو ناقص")
        }
        if (!files.has("index.html")) {
            throw IllegalStateException("ملف index.html مفقود في التحديث")
        }
        val keys = files.keys()
        while (keys.hasNext()) {
            val rel = keys.next()
            if (!isSafeRelativePath(rel)) {
                throw IllegalStateException("مسار ملف غير آمن في التحديث: $rel")
            }
            val meta = files.optJSONObject(rel)
                ?: throw IllegalStateException("بيانات ملف غير صالحة: $rel")
            val sha = meta.optString("sha256", "")
            if (!Regex("^[a-fA-F0-9]{64}$").matches(sha)) {
                throw IllegalStateException("بصمة تحقق غير صالحة للملف: $rel")
            }
            if (meta.optLong("size", -1L) < 0L) {
                throw IllegalStateException("حجم غير صالح للملف: $rel")
            }
        }
        return data
    }

    private fun fetchRemoteManifest(manifestUrl: String): JSONObject {
        val sep = if (manifestUrl.contains('?')) "&" else "?"
        val bytes = fetchBytes("${manifestUrl}${sep}t=${System.currentTimeMillis()}")
        val obj = JSONObject(String(bytes, Charsets.UTF_8))
        return validateManifest(obj)
    }

    private data class DiffResult(
        val changed: List<Pair<String, JSONObject>>,
        val reusedFromActive: List<Pair<String, File>>,
        val downloadBytes: Long,
        val totalBytes: Long
    )

    private fun assetExistsAndMatches(rel: String, expectedHash: String, bundledManifest: JSONObject?): Boolean {
        val hashLower = expectedHash.lowercase(Locale.US)
        val manifestHash = bundledManifest?.optJSONObject("files")?.optJSONObject(rel)?.optString("sha256", "")?.lowercase(Locale.US)
        if (manifestHash == hashLower) return true
        return try {
            val bytes = context.assets.open("public/$rel").use { it.readBytes() }
            sha256Hex(bytes) == hashLower
        } catch (e: Exception) {
            false
        }
    }

    private fun computeDiff(remote: JSONObject, activeDir: File?, localManifest: JSONObject?): DiffResult {
        val bundledManifest = readJsonAsset("public/ota-manifest.json")
        val files = remote.getJSONObject("files")
        val changed = mutableListOf<Pair<String, JSONObject>>()
        val reusedFromActive = mutableListOf<Pair<String, File>>()
        var downloadBytes = 0L
        var totalBytes = 0L

        val keys = files.keys()
        while (keys.hasNext()) {
            val rel = keys.next()
            val meta = files.getJSONObject(rel)
            val expectedHash = meta.getString("sha256").lowercase(Locale.US)
            val size = meta.getLong("size")
            totalBytes += size

            // 1. Check active OTA bundle directory
            var matched = false
            if (activeDir != null) {
                val activeFile = File(activeDir, rel)
                if (activeFile.exists() && activeFile.isFile) {
                    val mHash = localManifest?.optJSONObject("files")?.optJSONObject(rel)?.optString("sha256", "")?.lowercase(Locale.US)
                    if (mHash == expectedHash || (try { sha256Hex(activeFile.readBytes()) == expectedHash } catch (hashErr: Exception) { false })) {
                        reusedFromActive.add(rel to activeFile)
                        matched = true
                    }
                }
            }

            // 2. Check APK bundled assets/public/ (served directly via fallback in shouldInterceptRequest)
            if (!matched && assetExistsAndMatches(rel, expectedHash, bundledManifest)) {
                matched = true
            }

            if (!matched) {
                changed.add(rel to meta)
                downloadBytes += size
            }
        }

        return DiffResult(changed, reusedFromActive, downloadBytes, totalBytes)
    }

    fun getStatusJson(): JSONObject {
        val activeDir = getActiveBundleDir()
        val localManifest = getLocalManifest(activeDir)
        val version = if (activeDir != null) {
            prefs.getString(KEY_ACTIVE_VERSION, null)?.takeIf { it.isNotBlank() } ?: appVersionName()
        } else {
            appVersionName()
        }
        val buildId = localManifest?.optString("buildId", "")?.takeIf { it.isNotBlank() }
            ?: prefs.getString(KEY_ACTIVE_BUILD_ID, "")?.takeIf { it.isNotBlank() }
            ?: "${appVersionName()}-bundled"

        return JSONObject().apply {
            put("supported", true)
            put("platform", "android")
            put("currentVersion", version)
            put("currentBuildId", buildId)
            put("manifestUrl", getActiveManifestUrl())
            put("customManifestUrl", prefs.getString(KEY_CUSTOM_URL, "") ?: "")
            put("usingOtaBundle", activeDir != null)
            put("lastCheckedAt", prefs.getString(KEY_LAST_CHECKED_AT, "") ?: "")
            put("lastError", prefs.getString(KEY_LAST_ERROR, "") ?: "")
        }
    }

    fun checkForUpdatesSync(): JSONObject {
        val status = getStatusJson()
        val manifestUrl = status.optString("manifestUrl", "")
        if (manifestUrl.isBlank()) {
            status.put("hasUpdate", false)
            status.put("error", "لم يتم ضبط رابط التحديث الأونلاين بعد")
            return status
        }

        return try {
            val remote = fetchRemoteManifest(manifestUrl)
            val activeDir = getActiveBundleDir()
            val localManifest = getLocalManifest(activeDir)
            val diff = computeDiff(remote, activeDir, localManifest)
            val checkedAt = isoNow()

            prefs.edit()
                .putString(KEY_LAST_CHECKED_AT, checkedAt)
                .putString(KEY_LAST_ERROR, "")
                .apply()

            val isSameBuild = remote.getString("buildId") == status.optString("currentBuildId", "")
            val hasUpdate = !isSameBuild && diff.changed.isNotEmpty()

            status.apply {
                put("lastCheckedAt", checkedAt)
                put("lastError", "")
                put("hasUpdate", hasUpdate)
                put("remoteVersion", remote.getString("version"))
                put("remoteBuildId", remote.getString("buildId"))
                put("notes", remote.optString("notes", ""))
                put("builtAt", remote.optString("builtAt", ""))
                put("changedFileCount", diff.changed.size)
                put("downloadBytes", diff.downloadBytes)
                put("totalBytes", diff.totalBytes)
            }
        } catch (e: Exception) {
            val msg = e.message?.takeIf { it.isNotBlank() } ?: "تعذر التحقق من التحديثات"
            prefs.edit().putString(KEY_LAST_ERROR, msg).apply()
            status.put("hasUpdate", false)
            status.put("error", msg)
            status
        }
    }

    fun checkForUpdatesAsync(notifyBannerIfUpdate: Boolean) {
        Thread {
            val result = checkForUpdatesSync()
            emitEvent("ota:check-result", result.toString())
            if (notifyBannerIfUpdate && result.optBoolean("hasUpdate", false)) {
                emitEvent("ota:update-available", result.toString())
            }
        }.start()
    }

    private fun cleanupOldBundles(keepDirs: List<File?>) {
        try {
            if (!bundlesDir.exists()) return
            val keepPaths = keepDirs.filterNotNull().map { it.canonicalPath }.toSet()
            bundlesDir.listFiles()?.forEach { child ->
                if (child.isDirectory && !keepPaths.contains(child.canonicalPath)) {
                    child.deleteRecursively()
                }
            }
        } catch (e: Exception) {
            // Non-fatal
        }
    }

    private fun emitProgress(stage: String, current: Int, total: Int, downloaded: Long, totalBytes: Long, percent: Int) {
        val obj = JSONObject().apply {
            put("stage", stage)
            put("current", current)
            put("total", total)
            put("bytesDownloaded", downloaded)
            put("bytesTotal", totalBytes)
            put("percent", percent)
        }
        emitEvent("ota:progress", obj.toString())
    }

    fun downloadAndApplyAsync() {
        if (!isApplying.compareAndSet(false, true)) {
            val res = JSONObject().put("ok", false).put("error", "يوجد تحديث قيد التثبيت بالفعل")
            emitEvent("ota:apply-result", res.toString())
            return
        }

        Thread {
            var stagingDir: File? = null
            try {
                val manifestUrl = getActiveManifestUrl()
                if (manifestUrl.isBlank()) {
                    throw IllegalStateException("لم يتم ضبط رابط التحديث الأونلاين بعد")
                }

                emitProgress("checking", 0, 0, 0L, 0L, 0)

                val remote = fetchRemoteManifest(manifestUrl)
                val activeDir = getActiveBundleDir()
                val localManifest = getLocalManifest(activeDir)
                val diff = computeDiff(remote, activeDir, localManifest)

                if (diff.changed.isEmpty()) {
                    val res = JSONObject().put("ok", true).put("alreadyUpToDate", true)
                    emitEvent("ota:apply-result", res.toString())
                    return@Thread
                }

                if (!bundlesDir.exists()) bundlesDir.mkdirs()
                val safeBuildId = sanitizeBuildId(remote.getString("buildId"))
                val finalDir = File(bundlesDir, safeBuildId)
                val workDir = File(bundlesDir, ".tmp-$safeBuildId-${System.currentTimeMillis()}")
                stagingDir = workDir
                workDir.mkdirs()

                val stagingCanonical = workDir.canonicalPath

                // 1. Copy still-valid files from previous active OTA bundle
                for ((rel, srcFile) in diff.reusedFromActive) {
                    val dest = File(workDir, rel)
                    if (!dest.canonicalPath.startsWith(stagingCanonical + File.separator)) {
                        throw IllegalStateException("مسار ملف غير صالح: $rel")
                    }
                    dest.parentFile?.mkdirs()
                    srcFile.copyTo(dest, overwrite = true)
                }

                // 2. Download ONLY changed files over HTTPS and verify SHA-256
                val baseUrl = getManifestBaseUrl(manifestUrl)
                var downloaded = 0L
                val totalCount = diff.changed.size

                for (i in diff.changed.indices) {
                    val (rel, meta) = diff.changed[i]
                    val expectedHash = meta.getString("sha256").lowercase(Locale.US)
                    val fileUrl = buildFileUrl(baseUrl, rel)
                    val bytes = fetchBytes(fileUrl)

                    val actualHash = sha256Hex(bytes)
                    if (actualHash != expectedHash) {
                        throw IllegalStateException("فشل التحقق من سلامة الملف: $rel")
                    }

                    val dest = File(workDir, rel)
                    if (!dest.canonicalPath.startsWith(stagingCanonical + File.separator)) {
                        throw IllegalStateException("مسار ملف غير صالح: $rel")
                    }
                    dest.parentFile?.mkdirs()
                    dest.writeBytes(bytes)

                    downloaded += bytes.size
                    val denom = maxOf(diff.downloadBytes, downloaded, 1L)
                    val pct = minOf(99, ((downloaded * 100L) / denom).toInt())
                    emitProgress("downloading", i + 1, totalCount, downloaded, denom, pct)
                }

                // 3. Save manifest inside bundle for future differential updates
                File(workDir, "ota-manifest.json").writeText(remote.toString(), Charsets.UTF_8)

                // 4. Verify index.html exists before switching
                if (!File(workDir, "index.html").exists()) {
                    throw IllegalStateException("ملف index.html غير موجود بعد التحميل")
                }

                emitProgress("applying", totalCount, totalCount, downloaded, maxOf(diff.downloadBytes, downloaded), 100)

                if (finalDir.exists()) finalDir.deleteRecursively()
                if (!workDir.renameTo(finalDir)) {
                    throw IllegalStateException("تعذر تفعيل ملفات التحديث الجديدة")
                }
                stagingDir = null

                val prevActiveDir = activeDir
                prefs.edit()
                    .putString(KEY_ACTIVE_BUILD_ID, remote.getString("buildId"))
                    .putString(KEY_ACTIVE_VERSION, remote.getString("version"))
                    .putString(KEY_ACTIVE_DIR, finalDir.absolutePath)
                    .putString(KEY_LAST_CHECKED_AT, isoNow())
                    .putString(KEY_LAST_ERROR, "")
                    .apply()

                cleanupOldBundles(listOf(finalDir, prevActiveDir))

                val res = JSONObject()
                    .put("ok", true)
                    .put("buildId", remote.getString("buildId"))
                    .put("version", remote.getString("version"))
                emitEvent("ota:apply-result", res.toString())

                Thread.sleep(450)
                reloadWebView()
            } catch (e: Exception) {
                try {
                    stagingDir?.deleteRecursively()
                } catch (cleanupErr: Exception) {
                    // ignore
                }
                val msg = e.message?.takeIf { it.isNotBlank() } ?: "حدث خطأ أثناء تحميل التحديث"
                prefs.edit().putString(KEY_LAST_ERROR, msg).apply()
                val res = JSONObject().put("ok", false).put("error", msg)
                emitEvent("ota:apply-result", res.toString())
            } finally {
                isApplying.set(false)
            }
        }.start()
    }

    fun setManifestUrl(rawUrl: String): JSONObject {
        val trimmed = rawUrl.trim()
        if (trimmed.isNotEmpty() && !isValidHttpsUrl(trimmed)) {
            return JSONObject()
                .put("ok", false)
                .put("error", "يجب أن يبدأ الرابط بـ https:// وأن يكون رابطاً صحيحاً")
        }
        prefs.edit()
            .putString(KEY_CUSTOM_URL, trimmed)
            .putString(KEY_LAST_ERROR, "")
            .apply()
        return JSONObject()
            .put("ok", true)
            .put("status", getStatusJson())
    }

    fun resetToBundled(reason: String? = null): JSONObject {
        prefs.edit()
            .putString(KEY_ACTIVE_BUILD_ID, "")
            .putString(KEY_ACTIVE_VERSION, "")
            .putString(KEY_ACTIVE_DIR, "")
            .putString(KEY_LAST_ERROR, reason ?: "")
            .apply()
        cleanupOldBundles(emptyList())
        reloadWebView()
        return JSONObject()
            .put("ok", true)
            .put("status", getStatusJson())
    }

    private fun guessMimeType(path: String): String {
        val lower = path.lowercase(Locale.US)
        return when {
            lower.endsWith(".html") || lower.endsWith(".htm") -> "text/html"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "text/javascript"
            lower.endsWith(".css") -> "text/css"
            lower.endsWith(".json") -> "application/json"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".gif") -> "image/gif"
            lower.endsWith(".ico") -> "image/x-icon"
            lower.endsWith(".woff2") -> "font/woff2"
            lower.endsWith(".woff") -> "font/woff"
            lower.endsWith(".ttf") -> "font/ttf"
            lower.endsWith(".otf") -> "font/otf"
            lower.endsWith(".mp3") -> "audio/mpeg"
            lower.endsWith(".wav") -> "audio/wav"
            lower.endsWith(".wasm") -> "application/wasm"
            else -> "application/octet-stream"
        }
    }

    /**
     * Intercepts `file:///android_asset/public/...` requests and serves updated files
     * directly from the active OTA bundle while keeping the WebView origin 100% unchanged
     * (zero localStorage/IndexedDB loss across Android versions!).
     */
    fun interceptRequest(urlStr: String): WebResourceResponse? {
        if (!urlStr.startsWith(LOCAL_PREFIX)) return null
        val activeDir = getActiveBundleDir() ?: return null

        val rawRel = urlStr.removePrefix(LOCAL_PREFIX)
            .substringBefore('?')
            .substringBefore('#')
        val rel = if (rawRel.isEmpty()) "index.html" else rawRel
        if (!isSafeRelativePath(rel)) return null

        return try {
            val file = File(activeDir, rel)
            val activeCanonical = activeDir.canonicalPath
            if (!file.exists() || !file.isFile) return null
            if (!file.canonicalPath.startsWith(activeCanonical + File.separator)) return null

            val mime = guessMimeType(rel)
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Cache-Control" to "no-store"
            )
            WebResourceResponse(mime, "UTF-8", 200, "OK", headers, FileInputStream(file))
        } catch (e: Exception) {
            null
        }
    }
}
