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
    val backupId: String?,
    val publicationMode: String,
    val backupPreserved: Boolean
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
    ): AndroidWorkspaceWriteReceipt = applyApprovedChange(
        projectId = projectId,
        expectedProjectDigest = expectedProjectDigest,
        relativePath = relativePath,
        content = content,
        mode = "replace",
        expectedContentDigest = expectedContentDigest,
        ownerConfirmed = ownerConfirmed
    )

    fun applyApprovedChange(
        projectId: String,
        expectedProjectDigest: String,
        relativePath: String,
        content: String,
        mode: String,
        expectedContentDigest: String?,
        ownerConfirmed: Boolean
    ): AndroidWorkspaceWriteReceipt {
        require(ownerConfirmed) { "تعديل مساحة العمل يتطلب موافقة صريحة من المالك" }
        store.assertProjectModelApproved(projectId, expectedProjectDigest)
        val contentDigest = digest(content)
        return when (mode) {
            "create" -> {
                require(expectedContentDigest == null) {
                    "إنشاء ملف جديد يتطلب تأكيد أن الملف غير موجود"
                }
                store.createProjectFileWithContent(projectId, relativePath, content)
                AndroidWorkspaceWriteReceipt(
                    relativePath = relativePath,
                    contentDigest = contentDigest,
                    backupId = null,
                    publicationMode = "exclusive-create",
                    backupPreserved = false
                )
            }
            "replace" -> {
                require(expectedContentDigest != null && DIGEST_PATTERN.matches(expectedContentDigest)) {
                    "بصمة محتوى الملف المتوقعة غير صالحة"
                }
                val current = store.readProjectFile(projectId, relativePath)
                require(digest(current) == expectedContentDigest) {
                    "تغير محتوى الملف منذ آخر قراءة؛ أعد تحميله قبل الحفظ"
                }
                val saved = store.saveProjectFileWithReceipt(projectId, relativePath, content)
                AndroidWorkspaceWriteReceipt(
                    relativePath = relativePath,
                    contentDigest = contentDigest,
                    backupId = saved.backupId,
                    publicationMode = "atomic-rename",
                    backupPreserved = true
                )
            }
            else -> throw IllegalArgumentException("وضع تغيير الملف غير مدعوم")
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
    }
}
