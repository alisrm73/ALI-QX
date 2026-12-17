package com.ali.qx

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID

data class LocalProject(val id: String, val title: String, val createdAt: Long, val updatedAt: Long)
data class LocalRevision(val fileName: String, val updatedAt: Long, val sizeBytes: Long)
data class LocalProjectFile(val name: String, val sizeBytes: Long, val updatedAt: Long)

/** Private app-sandbox storage. No network or shared-storage access is used. */
class ProjectStore(context: Context) {
    private val root = File(context.filesDir, "projects").apply {
        if (!exists() && !mkdirs()) error("تعذر إنشاء مساحة المشاريع المحلية")
        if (!isDirectory) error("مسار المشاريع المحلي غير صالح")
    }

    fun listProjects(): List<LocalProject> =
        (root.listFiles() ?: emptyArray())
            .asSequence()
            .filter { it.isDirectory && !it.isSymbolicLinkCompat() }
            .mapNotNull { runCatching { readManifest(it) }.getOrNull() }
            .sortedByDescending { it.updatedAt }
            .toList()

    fun createProject(title: String): LocalProject {
        val cleanTitle = title.trim()
        require(cleanTitle.isNotEmpty() && cleanTitle.length <= 80) {
            "اسم المشروع يجب أن يكون بين حرف واحد و80 حرفاً"
        }
        val id = UUID.randomUUID().toString()
        val directory = projectDirectory(id)
        check(directory.mkdir()) { "تعذر إنشاء مجلد المشروع" }
        val now = System.currentTimeMillis()
        File(directory, "main.qx").writeText(
            "# مشروع ALI-QX جديد\n# اكتب مواصفاتك أو شيفرة QX هنا.\n",
            Charsets.UTF_8
        )
        val project = LocalProject(id, cleanTitle, now, now)
        writeManifest(directory, project)
        return project
    }

    fun listProjectFiles(projectId: String): List<LocalProjectFile> {
        val directory = projectDirectory(projectId)
        return (directory.listFiles() ?: emptyArray())
            .asSequence()
            .filter { file ->
                file.isFile && !file.isSymbolicLinkCompat() &&
                    PROJECT_FILE_PATTERN.matches(file.name) &&
                    file.canonicalFile.parentFile == directory.canonicalFile
            }
            .map { LocalProjectFile(it.name, it.length(), it.lastModified()) }
            .sortedWith(compareBy<LocalProjectFile> { if (it.name == "main.qx") 0 else 1 }.thenBy { it.name })
            .toList()
    }

    fun createProjectFile(projectId: String, fileName: String): LocalProjectFile {
        validateProjectFileName(fileName)
        val directory = projectDirectory(projectId)
        require(listProjectFiles(projectId).size < MAX_PROJECT_FILES) {
            "وصل المشروع إلى الحد الأقصى لعدد الملفات"
        }
        val target = File(directory, fileName)
        require(!target.exists() && !target.isSymbolicLinkCompat()) {
            "يوجد ملف بهذا الاسم مسبقاً"
        }
        check(target.createNewFile()) { "تعذر إنشاء ملف المشروع" }
        try {
            FileOutputStream(target).use { it.fd.sync() }
            val now = System.currentTimeMillis()
            writeManifest(directory, readManifest(directory).copy(updatedAt = now))
            return LocalProjectFile(fileName, 0L, now)
        } catch (error: Exception) {
            target.delete()
            throw error
        }
    }

    fun readProjectFile(projectId: String, fileName: String): String {
        validateProjectFileName(fileName)
        val directory = projectDirectory(projectId)
        val target = File(directory, fileName)
        require(!target.isSymbolicLinkCompat() && target.isFile &&
            target.canonicalFile.parentFile == directory.canonicalFile) {
            "ملف المشروع غير موجود أو غير صالح"
        }
        require(target.length() <= MAX_PROJECT_FILE_BYTES) {
            "حجم الملف يتجاوز الحد المحلي المسموح"
        }
        return target.readText(Charsets.UTF_8)
    }

    fun saveProjectFile(projectId: String, fileName: String, content: String): LocalProject {
        validateProjectFileName(fileName)
        if (fileName == "main.qx") return saveSource(projectId, content)
        require(content.toByteArray(Charsets.UTF_8).size <= MAX_PROJECT_FILE_BYTES) {
            "حجم الملف يتجاوز الحد المحلي المسموح"
        }
        val directory = projectDirectory(projectId)
        val target = File(directory, fileName)
        require(target.isFile && !target.isSymbolicLinkCompat() &&
            target.canonicalFile.parentFile == directory.canonicalFile) {
            "ملف المشروع غير موجود أو غير صالح"
        }

        val revisionsRoot = File(directory, "revisions")
        if (!revisionsRoot.exists() && !revisionsRoot.mkdirs()) {
            error("تعذر إنشاء سجل نسخ الملفات")
        }
        require(revisionsRoot.isDirectory && !revisionsRoot.isSymbolicLinkCompat()) {
            "سجل النسخ غير صالح"
        }
        val fileRevisions = File(revisionsRoot, fileName)
        if (!fileRevisions.exists() && !fileRevisions.mkdir()) {
            error("تعذر إنشاء سجل نسخ الملف")
        }
        require(fileRevisions.isDirectory && !fileRevisions.isSymbolicLinkCompat()) {
            "مجلد نسخ الملف غير صالح"
        }
        val revision = File(
            fileRevisions,
            System.currentTimeMillis().toString() + "-" + UUID.randomUUID().toString() + ".qx"
        )
        target.copyTo(revision, overwrite = false)

        val temporary = File(directory, fileName + ".tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(content.toByteArray(Charsets.UTF_8))
                output.fd.sync()
            }
            try {
                Files.move(temporary.toPath(), target.toPath(),
                    StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            if (temporary.exists()) temporary.delete()
        }

        val updated = readManifest(directory).copy(updatedAt = System.currentTimeMillis())
        writeManifest(directory, updated)
        return updated
    }

    fun listRevisions(projectId: String, fileName: String): List<LocalRevision> {
        validateProjectFileName(fileName)
        if (fileName == "main.qx") return listRevisions(projectId)
        val revisions = File(projectDirectory(projectId), "revisions/$fileName")
        if (!revisions.exists()) return emptyList()
        require(revisions.isDirectory && !revisions.isSymbolicLinkCompat()) {
            "سجل نسخ الملف غير صالح"
        }
        return (revisions.listFiles() ?: emptyArray())
            .asSequence()
            .filter { file ->
                file.isFile && !file.isSymbolicLinkCompat() &&
                    REVISION_FILE_PATTERN.matches(file.name) &&
                    file.canonicalFile.parentFile == revisions.canonicalFile
            }
            .map { LocalRevision(it.name, it.lastModified(), it.length()) }
            .sortedByDescending { it.updatedAt }
            .toList()
    }

    /**
     * Restores a saved revision while preserving the current file as a new revision.
     * The current content is never discarded by a restore operation.
     */
    fun restoreProjectFile(projectId: String, fileName: String, revisionName: String): LocalProject {
        val restoredContent = readRevision(projectId, fileName, revisionName)
        return saveProjectFile(projectId, fileName, restoredContent)
    }

    fun readRevision(projectId: String, fileName: String, revisionName: String): String {
        validateProjectFileName(fileName)
        if (fileName == "main.qx") return readRevision(projectId, revisionName)
        require(REVISION_FILE_PATTERN.matches(revisionName)) { "اسم نسخة الملف غير صالح" }
        val revisions = File(projectDirectory(projectId), "revisions/$fileName")
        require(revisions.isDirectory && !revisions.isSymbolicLinkCompat()) {
            "سجل نسخ الملف غير موجود أو غير صالح"
        }
        val candidate = File(revisions, revisionName)
        require(!candidate.isSymbolicLinkCompat() && candidate.isFile &&
            candidate.canonicalFile.parentFile == revisions.canonicalFile) {
            "نسخة الملف غير موجودة أو غير صالحة"
        }
        require(candidate.length() <= MAX_PROJECT_FILE_BYTES) {
            "حجم النسخة يتجاوز الحد المحلي المسموح"
        }
        return candidate.readText(Charsets.UTF_8)
    }

    private fun validateProjectFileName(fileName: String) {
        require(PROJECT_FILE_PATTERN.matches(fileName) && fileName != "." && fileName != "..") {
            "اسم الملف غير صالح؛ استخدم اسماً بسيطاً بامتداد .qx"
        }
    }

    fun readSource(projectId: String): String {
        val source = File(projectDirectory(projectId), "main.qx")
        require(source.isFile && !source.isSymbolicLinkCompat()) { "ملف المصدر غير موجود أو غير صالح" }
        return source.readText(Charsets.UTF_8)
    }

    fun renameProject(projectId: String, title: String): LocalProject {
        val cleanTitle = title.trim()
        require(cleanTitle.isNotEmpty() && cleanTitle.length <= 80) {
            "اسم المشروع يجب أن يكون بين حرف واحد و80 حرفاً"
        }
        val directory = projectDirectory(projectId)
        val current = readManifest(directory)
        val updated = current.copy(title = cleanTitle, updatedAt = System.currentTimeMillis())
        writeManifest(directory, updated)
        return updated
    }

    fun listRevisions(projectId: String): List<LocalRevision> {
        val directory = File(projectDirectory(projectId), "revisions")
        if (!directory.exists()) return emptyList()
        require(directory.isDirectory && !directory.isSymbolicLinkCompat()) {
            "سجل النسخ غير صالح"
        }
        return (directory.listFiles() ?: emptyArray())
            .asSequence()
            .filter { file ->
                file.isFile && !file.isSymbolicLinkCompat() &&
                    REVISION_FILE_PATTERN.matches(file.name) &&
                    file.canonicalFile.parentFile == directory.canonicalFile
            }
            .map { LocalRevision(it.name, it.lastModified(), it.length()) }
            .sortedByDescending { it.updatedAt }
            .toList()
    }

    fun readRevision(projectId: String, fileName: String): String {
        require(REVISION_FILE_PATTERN.matches(fileName)) { "اسم نسخة المشروع غير صالح" }
        val revisionsDirectory = File(projectDirectory(projectId), "revisions")
        require(revisionsDirectory.isDirectory && !revisionsDirectory.isSymbolicLinkCompat()) {
            "سجل النسخ غير موجود أو غير صالح"
        }
        val directory = revisionsDirectory.canonicalFile
        val candidate = File(revisionsDirectory, fileName)
        require(!candidate.isSymbolicLinkCompat()) { "نسخة المشروع غير صالحة" }
        val revision = candidate.canonicalFile
        require(revision.parentFile == directory && revision.isFile) {
            "نسخة المشروع غير موجودة أو غير صالحة"
        }
        require(revision.length() <= 2_000_000L) { "حجم النسخة يتجاوز الحد المحلي المسموح" }
        return revision.readText(Charsets.UTF_8)
    }

    fun saveSource(projectId: String, content: String): LocalProject {
        require(content.length <= 2_000_000) { "حجم الملف يتجاوز الحد المحلي المسموح" }
        val directory = projectDirectory(projectId)
        val source = File(directory, "main.qx")
        require(source.isFile && !source.isSymbolicLinkCompat()) { "ملف المصدر غير موجود أو غير صالح" }

        val revisions = File(directory, "revisions")
        if (!revisions.exists() && !revisions.mkdirs()) error("تعذر إنشاء سجل الإصدارات")
        val revision = File(
            revisions,
            System.currentTimeMillis().toString() + "-" + UUID.randomUUID().toString() + ".qx"
        )
        source.copyTo(revision, overwrite = false)

        val temporary = File(directory, "main.qx.tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(content.toByteArray(Charsets.UTF_8))
                output.fd.sync()
            }
            try {
                Files.move(temporary.toPath(), source.toPath(),
                    StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary.toPath(), source.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            if (temporary.exists()) temporary.delete()
        }

        val updated = readManifest(directory).copy(updatedAt = System.currentTimeMillis())
        writeManifest(directory, updated)
        return updated
    }

    private fun projectDirectory(projectId: String): File {
        val validId = runCatching { UUID.fromString(projectId).toString() }.getOrNull()
        require(validId == projectId) { "معرّف المشروع غير صالح" }
        val base = root.canonicalFile
        val candidate = File(root, validId).canonicalFile
        require(candidate.parentFile == base) { "مسار المشروع خارج مساحة التطبيق" }
        if (candidate.exists()) {
            require(candidate.isDirectory && !candidate.isSymbolicLinkCompat()) { "مجلد المشروع غير صالح" }
        }
        return candidate
    }

    private fun readManifest(directory: File): LocalProject {
        val file = File(directory, "project.json")
        require(file.isFile && !file.isSymbolicLinkCompat()) { "بيانات المشروع غير صالحة" }
        val json = JSONObject(file.readText(Charsets.UTF_8))
        val id = json.getString("id")
        require(directory.canonicalFile == projectDirectory(id).canonicalFile) {
            "معرّف المشروع لا يطابق مجلده"
        }
        return LocalProject(id, json.getString("title"),
            json.getLong("createdAt"), json.getLong("updatedAt"))
    }

    private fun writeManifest(directory: File, project: LocalProject) {
        val json = JSONObject()
            .put("schemaVersion", 1)
            .put("id", project.id)
            .put("title", project.title)
            .put("createdAt", project.createdAt)
            .put("updatedAt", project.updatedAt)
        val target = File(directory, "project.json")
        val temporary = File(directory, "project.json.tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(json.toString().toByteArray(Charsets.UTF_8))
                output.fd.sync()
            }
            try {
                Files.move(temporary.toPath(), target.toPath(),
                    StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            if (temporary.exists()) temporary.delete()
        }
    }

    companion object {
        private const val MAX_PROJECT_FILES = 100
        private const val MAX_PROJECT_FILE_BYTES = 2_000_000L
        private val PROJECT_FILE_PATTERN = Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,62}\\.qx")

        private val REVISION_FILE_PATTERN = Regex("[0-9]{13}-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.qx")
    }

    private fun File.isSymbolicLinkCompat(): Boolean =
        runCatching { Files.isSymbolicLink(toPath()) }.getOrDefault(true)
}
