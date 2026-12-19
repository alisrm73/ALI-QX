package com.ali.qx

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.file.Files
import java.security.MessageDigest
import java.util.UUID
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
        require(!target.exists() && !Files.isSymbolicLink(target.toPath())) {
            "يوجد ملف APK لهذا المعرّف مسبقاً؛ لن يتم استبداله"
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
            return AndroidBuildArtifactReceipt(
                jobId = request.jobId,
                projectId = request.projectId,
                projectDigest = request.projectDigest,
                fileName = target.name,
                sizeBytes = target.length(),
                sha256 = request.sha256,
                signatureVerified = request.signatureVerified,
                zipalignVerified = request.zipalignVerified
            )
        } catch (error: Exception) {
            if (published) target.delete()
            throw error
        } finally {
            temporary.delete()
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
            require(archive.getEntry("AndroidManifest.xml") != null) {
                "الملف المستلم ليس حزمة APK صالحة: AndroidManifest.xml مفقود"
            }
            require(archive.entries().asSequence().count() <= MAX_APK_ENTRIES) {
                "حزمة APK تحتوي عدداً غير متوقع من الإدخالات"
            }
        }
    }

    companion object {
        const val MAX_APK_BYTES = 150L * 1024L * 1024L
        private const val ARTIFACT_DIRECTORY = "android-build-artifacts"
        private const val MAX_APK_ENTRIES = 100_000
        private val JOB_ID_PATTERN = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", RegexOption.IGNORE_CASE)
        private val PROJECT_DIGEST_PATTERN = Regex("^sha256:[0-9a-f]{64}$")
        private val SHA256_PATTERN = Regex("^[0-9a-f]{64}$")
    }
}
