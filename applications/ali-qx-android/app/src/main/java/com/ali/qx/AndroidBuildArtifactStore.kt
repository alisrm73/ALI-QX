package com.ali.qx

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.file.Files
import java.security.MessageDigest
import java.util.UUID
import java.util.Properties
import java.util.zip.CRC32
import java.util.zip.ZipFile

internal data class AndroidBuildArtifactTransferRequest(
    val jobId: String,
    val projectId: String,
    val projectDigest: String,
    val sizeBytes: Long,
    val sha256: String,
    val signatureVerified: Boolean,
    val zipalignVerified: Boolean
)

internal data class AndroidBuildArtifactInfo(
    val jobId: String,
    val fileName: String,
    val sizeBytes: Long,
    val sha256: String,
    val lastModified: Long
)

internal data class AndroidBuildArtifactReceipt(
    val jobId: String,
    val projectId: String,
    val projectDigest: String,
    val fileName: String,
    val sizeBytes: Long,
    val sha256: String,
    val signatureVerified: Boolean,
    val zipalignVerified: Boolean
)

/**
 * Receives one already-built APK into app-private storage.
 *
 * The caller must provide the exact metadata returned by the local Termux
 * build-job record. The project approval is rechecked natively, the byte count
 * and SHA-256 are recomputed while streaming, and publication is create-only.
 * This class never starts a build and never installs or opens an APK.
 */
internal class AndroidBuildArtifactStore(
    private val filesDirectory: File,
    private val assertApprovedProject: (String, String) -> Unit
) {
    constructor(context: Context, projectStore: ProjectStore) : this(context.filesDir, { projectId, digest ->
        projectStore.assertProjectModelApproved(projectId, digest)
    })

    fun receive(input: InputStream, request: AndroidBuildArtifactTransferRequest): AndroidBuildArtifactReceipt {
        validateRequest(request)
        assertApprovedProject(request.projectId, request.projectDigest)

        val root = File(filesDirectory, ARTIFACT_DIRECTORY)
        if (!root.exists() && !root.mkdirs()) error("تعذر إنشاء مساحة ملفات البناء الخاصة بالتطبيق")
        require(root.isDirectory && !Files.isSymbolicLink(root.toPath())) {
            "مساحة ملفات البناء غير آمنة"
        }
        val canonicalRoot = root.canonicalFile
        require(canonicalRoot.parentFile == filesDirectory.canonicalFile) {
            "مسار ملفات البناء خرج من مساحة التطبيق الخاصة"
        }

        val target = File(canonicalRoot, request.jobId + ".apk")
        if (Files.isSymbolicLink(target.toPath())) {
            throw IllegalArgumentException("ملف APK موجود بمسار غير آمن")
        }
        if (target.exists()) {
            require(target.isFile && target.length() == request.sizeBytes &&
                sha256(target) == request.sha256) {
                "يوجد ملف APK مختلف لهذا المعرّف؛ لن يتم استبداله"
            }
            verifyApkArchive(target)
            ensureReceipt(canonicalRoot, request)
            return receiptFor(target, request)
        }
        val temporary = File(canonicalRoot, "." + request.jobId + "." + UUID.randomUUID() + ".part")
        require(temporary.createNewFile()) { "تعذر إنشاء ملف استقبال مؤقت حصري" }

        var published = false
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            var received = 0L
            FileOutputStream(temporary).use { output ->
                val buffer = ByteArray(64 * 1024)
                while (received < request.sizeBytes) {
                    val remaining = request.sizeBytes - received
                    val count = input.read(buffer, 0, minOf(buffer.size.toLong(), remaining).toInt())
                    if (count < 0) throw IllegalArgumentException("انتهى نقل APK قبل اكتمال الحجم المتوقع")
                    if (count == 0) continue
                    output.write(buffer, 0, count)
                    digest.update(buffer, 0, count)
                    received += count
                }
                output.fd.sync()
            }
            require(input.read() == -1) { "وصلت بيانات إضافية بعد نهاية ملف APK" }
            require(received == request.sizeBytes) { "حجم ملف APK المستلم لا يطابق الإفادة" }
            val actualDigest = digest.digest().joinToString("") { byte ->
                (byte.toInt() and 0xff).toString(16).padStart(2, '0')
            }
            require(actualDigest == request.sha256) { "بصمة SHA-256 لملف APK لا تطابق الإفادة" }
            verifyApkArchive(temporary)

            // Same-directory move without REPLACE_EXISTING: a prior artifact is never overwritten.
            Files.move(temporary.toPath(), target.toPath())
            published = true
            require(target.isFile && target.length() == request.sizeBytes) {
                "تعذر التحقق من ملف APK بعد نشره في مساحة التطبيق"
            }
            ensureReceipt(canonicalRoot, request)
            return receiptFor(target, request)
        } catch (error: Exception) {
            if (published) target.delete()
            throw error
        } finally {
            temporary.delete()
        }
    }

    /**
     * Re-inspects a previously received artifact before it is displayed or
     * handed to another Android app. The directory is app-private and the
     * file name is derived only from a validated build-job UUID.
     */
    fun inspect(jobId: String): AndroidBuildArtifactInfo {
        require(JOB_ID_PATTERN.matches(jobId)) { "معرّف مهمة البناء غير صالح" }
        val root = File(filesDirectory, ARTIFACT_DIRECTORY)
        require(root.isDirectory && !Files.isSymbolicLink(root.toPath())) {
            "مساحة ملفات البناء غير متاحة أو غير آمنة"
        }
        val canonicalRoot = root.canonicalFile
        require(canonicalRoot.parentFile == filesDirectory.canonicalFile) {
            "مسار ملفات البناء خرج من مساحة التطبيق الخاصة"
        }
        val file = File(canonicalRoot, "$jobId.apk")
        require(!Files.isSymbolicLink(file.toPath()) && file.isFile) {
            "ملف APK المطلوب غير موجود أو مساره غير آمن"
        }
        require(file.canonicalFile.parentFile == canonicalRoot && file.length() in 1..MAX_APK_BYTES) {
            "ملف APK خارج المساحة الخاصة أو حجمه غير صالح"
        }
        val storedReceipt = readReceipt(canonicalRoot, jobId)
        val actualDigest = sha256(file)
        require(file.length() == storedReceipt.sizeBytes && actualDigest == storedReceipt.sha256) {
            "ملف APK لا يطابق إيصال الاستلام الأصلي المحفوظ"
        }
        verifyApkArchive(file)
        return AndroidBuildArtifactInfo(
            jobId = jobId,
            fileName = file.name,
            sizeBytes = file.length(),
            sha256 = actualDigest,
            lastModified = file.lastModified()
        )
    }

    /** Returns only locally re-verified APKs; malformed or modified entries are omitted. */
    fun listVerifiedArtifacts(): List<AndroidBuildArtifactInfo> {
        val root = File(filesDirectory, ARTIFACT_DIRECTORY)
        if (!root.exists()) return emptyList()
        require(root.isDirectory && !Files.isSymbolicLink(root.toPath())) {
            "مساحة ملفات البناء غير متاحة أو غير آمنة"
        }
        val candidates = root.listFiles().orEmpty()
            .asSequence()
            .filter { file ->
                file.name.endsWith(".apk") &&
                    JOB_ID_PATTERN.matches(file.name.removeSuffix(".apk")) &&
                    file.isFile && !Files.isSymbolicLink(file.toPath())
            }
            .sortedByDescending { it.lastModified() }
            .take(MAX_LISTED_ARTIFACTS)
            .toList()
        return candidates.mapNotNull { file ->
            runCatching { inspect(file.name.removeSuffix(".apk")) }.getOrNull()
        }
    }

    private fun ensureReceipt(root: File, request: AndroidBuildArtifactTransferRequest) {
        val receiptFile = File(root, request.jobId + ".receipt")
        if (Files.isSymbolicLink(receiptFile.toPath())) {
            throw IllegalArgumentException("إيصال APK موجود بمسار غير آمن")
        }
        if (receiptFile.exists()) {
            require(readReceipt(root, request.jobId) == request) {
                "إيصال الاستلام المحفوظ لا يطابق مهمة البناء الحالية"
            }
            return
        }
        val temporary = File(root, "." + request.jobId + "." + UUID.randomUUID() + ".receipt.part")
        require(temporary.createNewFile()) { "تعذر إنشاء إيصال APK مؤقت" }
        try {
            val properties = Properties().apply {
                setProperty("jobId", request.jobId)
                setProperty("projectId", request.projectId)
                setProperty("projectDigest", request.projectDigest)
                setProperty("sizeBytes", request.sizeBytes.toString())
                setProperty("sha256", request.sha256)
                setProperty("signatureVerified", request.signatureVerified.toString())
                setProperty("zipalignVerified", request.zipalignVerified.toString())
            }
            FileOutputStream(temporary).use { output ->
                properties.store(output, "ALI-QX verified Android build artifact receipt")
                output.fd.sync()
            }
            Files.move(temporary.toPath(), receiptFile.toPath())
        } finally {
            temporary.delete()
        }
    }

    private fun readReceipt(root: File, jobId: String): AndroidBuildArtifactTransferRequest {
        val file = File(root, jobId + ".receipt")
        require(!Files.isSymbolicLink(file.toPath()) && file.isFile &&
            file.length() in 1..MAX_RECEIPT_BYTES &&
            file.canonicalFile.parentFile == root.canonicalFile) {
            "إيصال APK الأصلي غير موجود أو غير آمن"
        }
        val properties = Properties().apply {
            file.inputStream().use { load(it) }
        }
        val expectedKeys = setOf(
            "jobId", "projectId", "projectDigest", "sizeBytes",
            "sha256", "signatureVerified", "zipalignVerified"
        )
        require(properties.stringPropertyNames() == expectedKeys) {
            "إيصال APK يحتوي حقولاً غير متوقعة"
        }
        val size = properties.getProperty("sizeBytes").toLongOrNull()
            ?: throw IllegalArgumentException("حجم إيصال APK غير صالح")
        val signatureVerified = properties.getProperty("signatureVerified")
        val zipalignVerified = properties.getProperty("zipalignVerified")
        require(signatureVerified == "true" && zipalignVerified == "true") {
            "إيصال APK لا يثبت نجاح التحقق من التوقيع والمحاذاة"
        }
        return AndroidBuildArtifactTransferRequest(
            jobId = properties.getProperty("jobId"),
            projectId = properties.getProperty("projectId"),
            projectDigest = properties.getProperty("projectDigest"),
            sizeBytes = size,
            sha256 = properties.getProperty("sha256"),
            signatureVerified = true,
            zipalignVerified = true
        ).also(::validateRequest)
    }

    private fun receiptFor(
        file: File,
        request: AndroidBuildArtifactTransferRequest
    ) = AndroidBuildArtifactReceipt(
        jobId = request.jobId,
        projectId = request.projectId,
        projectDigest = request.projectDigest,
        fileName = file.name,
        sizeBytes = file.length(),
        sha256 = request.sha256,
        signatureVerified = request.signatureVerified,
        zipalignVerified = request.zipalignVerified
    )

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                if (count == 0) continue
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { byte ->
            (byte.toInt() and 0xff).toString(16).padStart(2, '0')
        }
    }

    private fun validateRequest(request: AndroidBuildArtifactTransferRequest) {
        require(JOB_ID_PATTERN.matches(request.jobId)) { "معرّف مهمة البناء غير صالح" }
        require(request.projectId.isNotBlank() && request.projectId.length <= 128) {
            "معرّف المشروع غير صالح"
        }
        require(PROJECT_DIGEST_PATTERN.matches(request.projectDigest)) { "بصمة المشروع غير صالحة" }
        require(request.sizeBytes in 1..MAX_APK_BYTES) { "حجم APK خارج الحد المحلي المسموح" }
        require(SHA256_PATTERN.matches(request.sha256)) { "بصمة APK غير صالحة" }
        require(request.signatureVerified && request.zipalignVerified) {
            "لا يمكن استلام APK قبل نجاح التحقق من التوقيع والمحاذاة في مضيف البناء"
        }
    }

    private fun verifyApkArchive(file: File) {
        ZipFile(file).use { archive ->
            val names = HashSet<String>()
            var entryCount = 0
            var totalExpandedBytes = 0L
            var hasManifest = false
            val entries = archive.entries()
            val buffer = ByteArray(64 * 1024)
            while (entries.hasMoreElements()) {
                val entry = entries.nextElement()
                entryCount += 1
                require(entryCount <= MAX_APK_ENTRIES) {
                    "حزمة APK تحتوي عدداً غير متوقع من الإدخالات"
                }
                val name = entry.name
                require(name.isNotBlank() && !name.startsWith("/") && !name.contains('\\') &&
                    name.split('/').none { it == "." || it == ".." }) {
                    "حزمة APK تحتوي مسار إدخال غير آمن"
                }
                require(names.add(name)) { "حزمة APK تحتوي إدخالات مكررة" }
                if (name == "AndroidManifest.xml") hasManifest = true
                require(entry.size >= 0L && entry.compressedSize >= 0L) {
                    "حزمة APK تحتوي إدخالاً بحجم غير معروف"
                }
                require(entry.size <= MAX_APK_BYTES) {
                    "أحد إدخالات APK يتجاوز الحد المحلي المسموح"
                }
                totalExpandedBytes += entry.size
                require(totalExpandedBytes <= MAX_APK_UNCOMPRESSED_BYTES) {
                    "الحجم المفكوك لحزمة APK يتجاوز الحد المحلي المسموح"
                }
                require(entry.crc >= 0L) { "إدخال APK لا يحتوي بصمة CRC صالحة" }
                var actualEntryBytes = 0L
                val actualCrc = CRC32()
                archive.getInputStream(entry).use { input ->
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        if (count == 0) continue
                        actualEntryBytes += count
                        actualCrc.update(buffer, 0, count)
                        require(actualEntryBytes <= entry.size) {
                            "إدخال APK تجاوز حجمه المعلن"
                        }
                    }
                }
                require(actualEntryBytes == entry.size) {
                    "محتوى أحد إدخالات APK لا يطابق حجمه المعلن"
                }
                require(actualCrc.value == entry.crc) {
                    "فشل التحقق من CRC لأحد إدخالات APK"
                }
            }
            require(hasManifest) {
                "الملف المستلم ليس حزمة APK صالحة: AndroidManifest.xml مفقود"
            }
        }
    }

    companion object {
        const val MAX_APK_BYTES = 150L * 1024L * 1024L
        private const val ARTIFACT_DIRECTORY = "android-build-artifacts"
        private const val MAX_LISTED_ARTIFACTS = 10
        private const val MAX_RECEIPT_BYTES = 4096L
        private const val MAX_APK_ENTRIES = 100_000
        private const val MAX_APK_UNCOMPRESSED_BYTES = 512L * 1024L * 1024L
        private val JOB_ID_PATTERN = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", RegexOption.IGNORE_CASE)
        private val PROJECT_DIGEST_PATTERN = Regex("^sha256:[0-9a-f]{64}$")
        private val SHA256_PATTERN = Regex("^[0-9a-f]{64}$")
    }
}
