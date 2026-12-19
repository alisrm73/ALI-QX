package com.ali.qx

import java.security.MessageDigest

data class AndroidWorkspaceFile(
    val relativePath: String,
    val content: String,
    val contentDigest: String,
    val sizeBytes: Int
)

data class AndroidWorkspaceWriteReceipt(
    val relativePath: String,
    val contentDigest: String,
    val backupPreserved: Boolean,
    val backupId: String? = null,
    val publicationMode: String = "atomic-rename"
)

/**
 * Android-native adapter for the approved QX project workspace.
 *
 * QX Core remains responsible for canonical project-manifest validation.
 * This adapter rechecks the approved manifest envelope, confines all paths
 * through ProjectStore, and uses content-digest compare-and-swap before writes.
 */
internal class AndroidProjectWorkspaceAdapter(private val store: ProjectStore) {

    fun readFile(
        projectId: String,
        expectedProjectDigest: String,
        relativePath: String
    ): AndroidWorkspaceFile {
        store.assertProjectModelApproved(projectId, expectedProjectDigest)
        val content = store.readProjectFile(projectId, relativePath)
        return AndroidWorkspaceFile(
            relativePath = relativePath,
            content = content,
            contentDigest = digest(content),
            sizeBytes = content.toByteArray(Charsets.UTF_8).size
        )
    }

    fun writeFile(
        projectId: String,
        expectedProjectDigest: String,
        relativePath: String,
        content: String,
        expectedContentDigest: String,
        ownerConfirmed: Boolean
    ): AndroidWorkspaceWriteReceipt {
        require(ownerConfirmed) { "تعديل مساحة العمل يتطلب موافقة صريحة من المالك" }
        store.assertProjectModelApproved(projectId, expectedProjectDigest)
        require(DIGEST_PATTERN.matches(expectedContentDigest)) {
            "بصمة محتوى الملف المتوقعة غير صالحة"
        }
        val current = store.readProjectFile(projectId, relativePath)
        require(digest(current) == expectedContentDigest) {
            "تغير محتوى الملف منذ آخر قراءة؛ أعد تحميله قبل الحفظ"
        }
        store.saveProjectFile(projectId, relativePath, content)
        return AndroidWorkspaceWriteReceipt(
            relativePath = relativePath,
            contentDigest = digest(content),
            backupPreserved = true
        )
    }

    /** Applies only the exact change previously approved by the native owner UI. */
    fun applyRepairFile(
        projectId: String,
        expectedProjectDigest: String,
        relativePath: String,
        mode: String,
        content: String,
        expectedContentDigest: String?,
        ownerConfirmed: Boolean
    ): AndroidWorkspaceWriteReceipt {
        require(ownerConfirmed) { "تطبيق الإصلاح يتطلب موافقة صريحة من المالك" }
        store.assertProjectModelApproved(projectId, expectedProjectDigest)
        require(mode == "create" || mode == "replace") { "نوع عملية الإصلاح غير صالح" }
        val bytes = content.toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_REPAIR_FILE_BYTES) { "حجم ملف الإصلاح يتجاوز الحد المحلي" }
        return if (mode == "create") {
            require(expectedContentDigest == null) { "إنشاء الملف يجب أن يتوقع غياب الملف" }
            store.createProjectFileForRepair(projectId, relativePath, content)
            AndroidWorkspaceWriteReceipt(
                relativePath = relativePath,
                contentDigest = digest(content),
                backupPreserved = false,
                backupId = null,
                publicationMode = "exclusive-create"
            )
        } else {
            require(expectedContentDigest != null && DIGEST_PATTERN.matches(expectedContentDigest)) {
                "بصمة الملف الحالية المطلوبة للاستبدال غير صالحة"
            }
            val current = store.readProjectFile(projectId, relativePath)
            require(digest(current) == expectedContentDigest) {
                "تغير محتوى الملف منذ المعاينة؛ أعد تحميله واطلب موافقة جديدة"
            }
            val backupId = store.saveProjectFileForRepair(projectId, relativePath, content)
            AndroidWorkspaceWriteReceipt(
                relativePath = relativePath,
                contentDigest = digest(content),
                backupPreserved = true,
                backupId = backupId,
                publicationMode = "atomic-rename"
            )
        }
    }

    private fun digest(value: String): String {
        val bytes = MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
        return "sha256:" + bytes.joinToString("") { byte ->
            (byte.toInt() and 0xff).toString(16).padStart(2, '0')
        }
    }

    companion object {
        private val DIGEST_PATTERN = Regex("sha256:[0-9a-f]{64}")
        private const val MAX_REPAIR_FILE_BYTES = 1024 * 1024
    }
}
