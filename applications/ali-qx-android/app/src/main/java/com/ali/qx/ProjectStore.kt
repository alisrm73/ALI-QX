package com.ali.qx

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.UUID

data class LocalProject(val id: String, val title: String, val createdAt: Long, val updatedAt: Long)
data class LocalRevision(val fileName: String, val updatedAt: Long, val sizeBytes: Long)
data class LocalRevisionComparison(
    val firstRevision: LocalRevision,
    val secondRevision: LocalRevision,
    val firstContent: String,
    val secondContent: String
)
data class LocalProjectFile(val name: String, val sizeBytes: Long, val updatedAt: Long)
data class LocalProjectEntry(val name: String, val isDirectory: Boolean, val sizeBytes: Long)
data class ApprovedProjectModel(
    val projectId: String,
    val title: String,
    val digest: String,
    val rawJson: String
)
data class LocalTrashEntry(val id: String, val originalPath: String, val isDirectory: Boolean, val deletedAt: Long)

/** Private app-sandbox storage. No network or shared-storage access is used. */
class ProjectStore private constructor(filesDirectory: File, @Suppress("UNUSED_PARAMETER") marker: Unit) {
    constructor(context: Context) : this(context.filesDir, Unit)
    internal constructor(filesDirectory: File) : this(filesDirectory, Unit)

    private val root = File(filesDirectory, "projects").apply {
        if (!exists() && !mkdirs()) error("تعذر إنشاء مساحة المشاريع المحلية")
        if (!isDirectory || isSymbolicLinkCompat()) error("مسار المشاريع المحلي غير صالح")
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

    /** Creates a relative directory path without following or replacing symbolic links. */
    fun createProjectDirectory(projectId: String, relativePath: String) {
        val segments = validateRelativeDirectoryPath(relativePath)
        val project = projectDirectory(projectId).canonicalFile
        var current = project
        segments.forEach { segment ->
            val next = File(current, segment)
            require(!next.isSymbolicLinkCompat()) { "المجلد يحتوي على رابط رمزي غير مسموح" }
            if (!next.exists()) check(next.mkdir()) { "تعذر إنشاء مجلد المشروع" }
            require(next.isDirectory && next.canonicalFile.parentFile == current.canonicalFile) {
                "مسار المجلد غير صالح"
            }
            current = next.canonicalFile
        }
    }

    fun listProjectFiles(projectId: String): List<LocalProjectFile> {
        val directory = projectDirectory(projectId)
        val result = mutableListOf<LocalProjectFile>()
        fun visit(folder: File, prefix: String) {
            (folder.listFiles() ?: emptyArray()).forEach { file ->
                if (file.isSymbolicLinkCompat()) return@forEach
                if (file.isDirectory) {
                    val depth = if (prefix.isEmpty()) 1 else prefix.count { it == '/' } + 2
                    if (depth <= MAX_DIRECTORY_DEPTH && file.name != "revisions" &&
                        file.canonicalFile.parentFile == folder.canonicalFile) {
                        visit(file, if (prefix.isEmpty()) file.name else "$prefix/${file.name}")
                    }
                } else if (file.isFile && PROJECT_FILE_PATTERN.matches(file.name) &&
                    file.canonicalFile.parentFile == folder.canonicalFile) {
                    val relative = if (prefix.isEmpty()) file.name else "$prefix/${file.name}"
                    result.add(LocalProjectFile(relative, file.length(), file.lastModified()))
                }
            }
        }
        visit(directory, "")
        return result.sortedWith(
            compareBy<LocalProjectFile> { if (it.name == "main.qx") 0 else 1 }.thenBy { it.name }
        )
    }

    /** Lists safe project directories (including empty ones) and QX files for the editor tree. */
    fun listProjectEntries(projectId: String): List<LocalProjectEntry> {
        val directory = projectDirectory(projectId)
        val result = mutableListOf<LocalProjectEntry>()
        fun visit(folder: File, prefix: String) {
            (folder.listFiles() ?: emptyArray()).forEach { file ->
                if (file.isSymbolicLinkCompat()) return@forEach
                if (file.isDirectory) {
                    val depth = if (prefix.isEmpty()) 1 else prefix.count { it == '/' } + 2
                    if (depth <= MAX_DIRECTORY_DEPTH && file.name != "revisions" &&
                        DIRECTORY_PATTERN.matches(file.name) &&
                        file.canonicalFile.parentFile == folder.canonicalFile) {
                        val relative = if (prefix.isEmpty()) file.name else "$prefix/${file.name}"
                        if (relative.length <= MAX_RELATIVE_PATH_LENGTH) {
                            result.add(LocalProjectEntry(relative, true, 0L))
                            visit(file, relative)
                        }
                    }
                } else if (file.isFile && PROJECT_FILE_PATTERN.matches(file.name) &&
                    file.canonicalFile.parentFile == folder.canonicalFile) {
                    val relative = if (prefix.isEmpty()) file.name else "$prefix/${file.name}"
                    if (relative.length <= MAX_RELATIVE_PATH_LENGTH) {
                        result.add(LocalProjectEntry(relative, false, file.length()))
                    }
                }
            }
        }
        visit(directory, "")
        return result.sortedWith(compareBy<LocalProjectEntry> { it.name }.thenBy { if (it.isDirectory) 0 else 1 })
    }

    fun createProjectFile(projectId: String, relativePath: String): LocalProjectFile {
        validateRelativeFilePath(relativePath)
        val directory = projectDirectory(projectId)
        require(listProjectFiles(projectId).size < MAX_PROJECT_FILES) {
            "وصل المشروع إلى الحد الأقصى لعدد الملفات"
        }
        val target = resolveProjectFile(projectId, relativePath)
        require(target.parentFile.isDirectory) { "مجلد الملف غير موجود" }
        require(!target.exists() && !target.isSymbolicLinkCompat()) {
            "يوجد ملف بهذا الاسم مسبقاً"
        }
        check(target.createNewFile()) { "تعذر إنشاء ملف المشروع" }
        try {
            FileOutputStream(target).use { it.fd.sync() }
            val now = System.currentTimeMillis()
            writeManifest(directory, readManifest(directory).copy(updatedAt = now))
            return LocalProjectFile(relativePath, 0L, now)
        } catch (error: Exception) {
            target.delete()
            throw error
        }
    }

    fun readProjectFile(projectId: String, relativePath: String): String {
        validateRelativeFilePath(relativePath)
        val target = resolveProjectFile(projectId, relativePath)
        require(!target.isSymbolicLinkCompat() && target.isFile) {
            "ملف المشروع غير موجود أو غير صالح"
        }
        require(target.length() <= MAX_PROJECT_FILE_BYTES) {
            "حجم الملف يتجاوز الحد المحلي المسموح"
        }
        return target.readText(Charsets.UTF_8)
    }

    fun saveProjectFile(projectId: String, relativePath: String, content: String): LocalProject {
        validateRelativeFilePath(relativePath)
        if (relativePath == "main.qx") return saveSource(projectId, content)
        val bytes = content.toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_PROJECT_FILE_BYTES) {
            "حجم الملف يتجاوز الحد المحلي المسموح"
        }
        val directory = projectDirectory(projectId)
        val target = resolveProjectFile(projectId, relativePath)
        require(target.isFile && !target.isSymbolicLinkCompat()) {
            "ملف المشروع غير موجود أو غير صالح"
        }
        require(target.length() <= MAX_PROJECT_FILE_BYTES) {
            "الملف الحالي يتجاوز الحد المحلي؛ لن يتم إنشاء نسخة غير قابلة للاستعادة"
        }

        val fileRevisions = revisionDirectory(projectId, relativePath, create = true)
        val revision = File(
            fileRevisions,
            System.currentTimeMillis().toString() + "-" + UUID.randomUUID().toString() + ".qx"
        )
        target.copyTo(revision, overwrite = false)

        val temporary = File(target.parentFile, target.name + ".tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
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

    /**
     * Applies a single owner-approved repair replacement and returns the UUID
     * of the preserved revision. The expected digest is checked by the caller
     * immediately before this method is invoked.
     */
    fun saveProjectFileForRepair(projectId: String, relativePath: String, content: String): String {
        validateRelativeFilePath(relativePath)
        val bytes = content.toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_PROJECT_FILE_BYTES) {
            "حجم الملف يتجاوز الحد المحلي المسموح"
        }
        val directory = projectDirectory(projectId)
        val target = resolveProjectFile(projectId, relativePath)
        require(target.isFile && !target.isSymbolicLinkCompat()) {
            "ملف المشروع غير موجود أو غير صالح"
        }
        require(target.length() <= MAX_PROJECT_FILE_BYTES) {
            "الملف الحالي يتجاوز الحد المحلي؛ لن يتم إنشاء نسخة غير قابلة للاستعادة"
        }
        val revisions = if (relativePath == "main.qx") {
            File(directory, "revisions").apply {
                if (!exists() && !mkdirs()) error("تعذر إنشاء سجل الإصدارات")
                require(isDirectory && !isSymbolicLinkCompat()) { "سجل النسخ غير صالح" }
            }
        } else {
            revisionDirectory(projectId, relativePath, create = true)
        }
        val backupId = UUID.randomUUID().toString()
        val revision = File(revisions, System.currentTimeMillis().toString() + "-" + backupId + ".qx")
        target.copyTo(revision, overwrite = false)

        val temporary = File(target.parentFile, target.name + ".tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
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
        writeManifest(directory, readManifest(directory).copy(updatedAt = System.currentTimeMillis()))
        return backupId
    }

    /** Creates a new approved repair file without replacing an existing target. */
    fun createProjectFileForRepair(projectId: String, relativePath: String, content: String): LocalProjectFile {
        validateRelativeFilePath(relativePath)
        val bytes = content.toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_PROJECT_FILE_BYTES) {
            "حجم الملف يتجاوز الحد المحلي المسموح"
        }
        val directory = projectDirectory(projectId)
        require(listProjectFiles(projectId).size < MAX_PROJECT_FILES) {
            "وصل المشروع إلى الحد الأقصى لعدد الملفات"
        }
        val target = resolveProjectFile(projectId, relativePath)
        require(target.parentFile.isDirectory && !target.exists() && !target.isSymbolicLinkCompat()) {
            "الملف موجود مسبقاً أو أن مجلده غير صالح"
        }
        val temporary = File(target.parentFile, target.name + ".tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
                output.fd.sync()
            }
            // Deliberately omit REPLACE_EXISTING: a concurrent file creation must fail closed.
            Files.move(temporary.toPath(), target.toPath())
            val now = System.currentTimeMillis()
            writeManifest(directory, readManifest(directory).copy(updatedAt = now))
            return LocalProjectFile(relativePath, bytes.size.toLong(), now)
        } finally {
            if (temporary.exists()) temporary.delete()
        }
    }

    internal fun validatePackageFilePath(path: String) = validateRelativeFilePath(path)

    internal fun validatePackageDirectoryPath(path: String) {
        validateRelativeDirectoryPath(path)
    }

    internal fun validatePackageRevisionName(name: String) {
        require(REVISION_FILE_PATTERN.matches(name)) { "اسم نسخة محفوظة في الحزمة غير صالح" }
    }

    /** Imports into a just-created UUID project; existing user files are never replaced. */
    internal fun importPackageFile(projectId: String, relativePath: String, bytes: ByteArray) {
        validateRelativeFilePath(relativePath)
        require(bytes.size <= MAX_PROJECT_FILE_BYTES) { "حجم ملف الحزمة يتجاوز الحد المحلي" }
        val project = projectDirectory(projectId)
        val target = resolveProjectFile(projectId, relativePath)
        require(target.parentFile.isDirectory && !target.isSymbolicLinkCompat()) {
            "مجلد الملف المستورد غير موجود أو غير صالح"
        }
        if (relativePath == "main.qx") {
            require(target.isFile && target.readText(Charsets.UTF_8) ==
                "# مشروع ALI-QX جديد\\n# اكتب مواصفاتك أو شيفرة QX هنا.\\n") {
                "ملف التشغيل موجود مسبقاً؛ رُفض الاستبدال"
            }
            val temporary = File(target.parentFile, target.name + ".import-" + UUID.randomUUID())
            try {
                FileOutputStream(temporary).use { output -> output.write(bytes); output.fd.sync() }
                try {
                    Files.move(temporary.toPath(), target.toPath(),
                        StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
                } catch (_: AtomicMoveNotSupportedException) {
                    Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
                }
            } finally {
                if (temporary.exists()) temporary.delete()
            }
        } else {
            require(listProjectFiles(projectId).size < MAX_PROJECT_FILES) {
                "عدد ملفات الحزمة يتجاوز الحد المحلي"
            }
            require(!target.exists()) { "يوجد ملف بالمسار نفسه؛ رُفض الاستيراد" }
            check(target.createNewFile()) { "تعذر إنشاء ملف مستورد" }
            try {
                FileOutputStream(target).use { output -> output.write(bytes); output.fd.sync() }
            } catch (error: Exception) {
                target.delete()
                throw error
            }
        }
        writeManifest(project, readManifest(project).copy(updatedAt = System.currentTimeMillis()))
    }

    internal fun importPackageRevision(
        projectId: String,
        relativePath: String,
        revisionName: String,
        bytes: ByteArray
    ) {
        validateRelativeFilePath(relativePath)
        validatePackageRevisionName(revisionName)
        require(bytes.size <= MAX_PROJECT_FILE_BYTES) { "حجم النسخة المستوردة يتجاوز الحد المحلي" }
        val project = projectDirectory(projectId)
        val revisions = if (relativePath == "main.qx") {
            File(project, "revisions").apply {
                if (!exists()) check(mkdir()) { "تعذر إنشاء سجل نسخ main.qx" }
                require(isDirectory && !isSymbolicLinkCompat()) { "سجل نسخ main.qx غير صالح" }
            }
        } else {
            revisionDirectory(projectId, relativePath, create = true)
        }
        val target = File(revisions, revisionName)
        require(!target.exists() && !target.isSymbolicLinkCompat()) { "نسخة مكررة في الحزمة" }
        check(target.createNewFile()) { "تعذر إنشاء نسخة مستوردة" }
        try {
            FileOutputStream(target).use { output -> output.write(bytes); output.fd.sync() }
            revisionName.substringBefore('-').toLongOrNull()?.let { target.setLastModified(it) }
        } catch (error: Exception) {
            target.delete()
            throw error
        }
    }

    /** Rebinds a portable model to its new project UUID and deliberately removes prior approval. */
    internal fun rebindImportedProjectModel(projectId: String, rawJson: String): String {
        require(rawJson.toByteArray(Charsets.UTF_8).size <= MAX_PROJECT_MODEL_BYTES) {
            "نموذج المشروع المستورد كبير جداً"
        }
        val model = ManifestJsonParser(rawJson).readObject().toMutableMap()
        val allowedFields = setOf(
            "schemaVersion", "target", "projectId", "revision", "title", "description",
            "requirements", "pages", "dataRequirements", "integrationRequirements",
            "openQuestions", "status", "digest", "approval"
        )
        require(model.keys.all { it in allowedFields } &&
            model["schemaVersion"] == "1.0.0" &&
            model["projectId"] is String) { "نموذج المشروع المستورد غير صالح أو يحتوي حقولاً غير مدعومة" }
        model["projectId"] = projectId
        model["status"] = "draft"
        model["approval"] = null
        val required = listOf(
            "schemaVersion", "projectId", "revision", "title", "description",
            "requirements", "pages", "dataRequirements", "integrationRequirements", "openQuestions"
        )
        require(required.all(model::containsKey)) { "نموذج المشروع المستورد يفتقد حقولاً أساسية" }
        val content = linkedMapOf<String, Any?>()
        required.forEach { key -> content[key] = model[key] }
        if (model.containsKey("target")) content["target"] = model["target"]
        val digest = "sha256:" + MessageDigest.getInstance("SHA-256")
            .digest(canonicalJson(content).toByteArray(Charsets.UTF_8))
            .joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
        model["digest"] = digest
        validateProjectModelDigest(model)
        return canonicalJson(model)
    }

    /** Roll back only the newly-created UUID directory when an import fails. */
    internal fun rollbackImportedProject(projectId: String) {
        val directory = projectDirectory(projectId)
        require(directory.exists() && directory.isDirectory) { "مشروع الاستيراد المؤقت غير موجود" }
        check(directory.deleteRecursively()) { "تعذر تنظيف مشروع الاستيراد غير المكتمل" }
    }

    /**
     * Recomputes the exact QX Core projectContent digest. QX Core canonicalJSON
     * sorts object keys by JavaScript UTF-16 order, preserves array order and
     * nulls, and uses JSON.stringify-compatible string/number representations.
     */
    private fun validateProjectModelDigest(model: Map<String, Any?>): String {
        val required = listOf(
            "schemaVersion", "projectId", "revision", "title", "description",
            "requirements", "pages", "dataRequirements", "integrationRequirements", "openQuestions"
        )
        require(required.all(model::containsKey)) {
            "نموذج المشروع يفتقد حقول المحتوى المطلوبة"
        }
        val revision = model["revision"] as? Long
        require(revision != null && revision in 1L..9_007_199_254_740_991L) {
            "رقم مراجعة المشروع خارج نطاق الأعداد الصحيحة الآمنة في QX Core"
        }
        require(!model.containsKey("target") ||
            model["target"] == null || model["target"] == "web" || model["target"] == "android") {
            "وجهة نموذج المشروع غير صالحة"
        }
        val content = linkedMapOf<String, Any?>()
        required.forEach { key -> content[key] = model[key] }
        if (model.containsKey("target")) content["target"] = model["target"]
        val calculated = "sha256:" + MessageDigest.getInstance("SHA-256")
            .digest(canonicalJson(content).toByteArray(Charsets.UTF_8))
            .joinToString("") { byte -> (byte.toInt() and 0xff).toString(16).padStart(2, '0') }
        val declared = model["digest"] as? String
        require(declared == calculated) {
            "بصمة محتوى نموذج المشروع لا تطابق المحتوى الفعلي"
        }
        return calculated
    }

    private fun canonicalJson(value: Any?): String = when (value) {
        null -> "null"
        is String -> canonicalJsonString(value)
        is Boolean -> value.toString()
        is Long -> value.toString()
        is Map<*, *> -> {
            val entries = value.entries.map { entry ->
                val key = entry.key as? String ?: error("مفتاح مشروع غير نصي")
                key to entry.value
            }.sortedBy { it.first }
            entries.joinToString(",", "{", "}") { (key, item) ->
                canonicalJsonString(key) + ":" + canonicalJson(item)
            }
        }
        is List<*> -> value.joinToString(",", "[", "]") { canonicalJson(it) }
        else -> error("نوع غير مدعوم في المحتوى القانوني لمشروع QX")
    }

    /** Matches modern JSON.stringify escaping, including lone UTF-16 surrogates. */
    private fun canonicalJsonString(value: String): String = buildString {
        append('"')
        var index = 0
        while (index < value.length) {
            val character = value[index]
            when {
                character == '"' -> { append("\\\""); index++ }
                character == '\\' -> { append("\\\\"); index++ }
                character == '\b' -> { append("\\b"); index++ }
                character == '\u000c' -> { append("\\f"); index++ }
                character == '\n' -> { append("\\n"); index++ }
                character == '\r' -> { append("\\r"); index++ }
                character == '\t' -> { append("\\t"); index++ }
                character < ' ' -> {
                    append("\\u").append(character.code.toString(16).padStart(4, '0'))
                    index++
                }
                Character.isHighSurrogate(character) -> {
                    if (index + 1 < value.length && Character.isLowSurrogate(value[index + 1])) {
                        append(character).append(value[index + 1])
                        index += 2
                    } else {
                        append("\\u").append(character.code.toString(16).padStart(4, '0'))
                        index++
                    }
                }
                Character.isLowSurrogate(character) -> {
                    append("\\u").append(character.code.toString(16).padStart(4, '0'))
                    index++
                }
                else -> { append(character); index++ }
            }
        }
        append('"')
    }

    /**
     * Reads the QX Core project manifest stored beside the legacy local manifest.
     * The core validates the canonical digest after parsing; this layer validates
     * project ownership and the bounded storage envelope before returning bytes.
     */
    fun readProjectModel(projectId: String): String? {
        val directory = projectDirectory(projectId)
        val file = File(directory, "project-model.json")
        if (!file.exists()) return null
        require(!file.isSymbolicLinkCompat() && file.isFile &&
            file.length() <= MAX_PROJECT_MODEL_BYTES) {
            "بيانات نموذج المشروع غير صالحة أو تتجاوز الحد المحلي"
        }
        val raw = file.readText(Charsets.UTF_8)
        val model = ManifestJsonParser(raw).readObject()
        require(model["schemaVersion"] == "1.0.0" &&
            model["projectId"] == projectId &&
            (model["digest"] as? String)?.let(MODEL_DIGEST_PATTERN::matches) == true) {
            "نموذج المشروع لا يطابق هوية المشروع أو بصمته"
        }
        validateProjectModelDigest(model)
        return raw
    }

    /** Native workspace gate. QX Core validates the canonical digest before callers enter this adapter. */
    internal fun assertProjectModelApproved(projectId: String, expectedDigest: String) {
        require(MODEL_DIGEST_PATTERN.matches(expectedDigest)) { "بصمة نموذج المشروع غير صالحة" }
        val raw = readProjectModel(projectId) ?: error("نموذج المشروع غير موجود")
        val model = ManifestJsonParser(raw).readObject()
        val digest = model["digest"] as? String
        val approval = model["approval"] as? Map<*, *>
        require(model["status"] == "approved" && digest == expectedDigest &&
            approval?.get("digest") == digest) {
            "مساحة العمل محجوبة حتى اعتماد نسخة المواصفات الحالية"
        }
    }

    /** Returns a validated approved model snapshot, or null when the project is not approved. */
    fun readApprovedProjectModel(projectId: String): ApprovedProjectModel? {
        val raw = runCatching { readProjectModel(projectId) }.getOrNull() ?: return null
        val model = runCatching { ManifestJsonParser(raw).readObject() }.getOrNull() ?: return null
        if (model["status"] != "approved" || model["projectId"] != projectId) return null
        val digest = model["digest"] as? String ?: return null
        val title = model["title"] as? String ?: return null
        if (runCatching { assertProjectModelApproved(projectId, digest) }.isFailure) return null
        return ApprovedProjectModel(projectId, title, digest, raw)
    }

    /**
     * Stores a QX Core manifest with an optimistic digest precondition.
     * Passing null is create-only; an existing manifest is never silently replaced.
     */
    fun saveProjectModel(projectId: String, modelJson: String, expectedDigest: String?): String {
        val directory = projectDirectory(projectId)
        require(modelJson.toByteArray(Charsets.UTF_8).size <= MAX_PROJECT_MODEL_BYTES) {
            "حجم نموذج المشروع يتجاوز الحد المحلي"
        }
        val model = ManifestJsonParser(modelJson).readObject()
        val digest = model["digest"] as? String ?: ""
        val status = model["status"] as? String ?: ""
        require(model["schemaVersion"] == "1.0.0" &&
            model["projectId"] == projectId &&
            MODEL_DIGEST_PATTERN.matches(digest) &&
            (model["revision"] as? Long ?: 0L) >= 1L &&
            status in setOf("draft", "needs_clarification", "ready_for_review", "approved", "rejected")) {
            "نموذج المشروع أو هويته أو حالته غير صالحة"
        }
        validateProjectModelDigest(model)
        if (status == "approved") {
            val approval = model["approval"] as? Map<*, *>
            require(approval?.get("digest") == digest) {
                "اعتماد المشروع لا يطابق بصمة النسخة الحالية"
            }
        }
        val target = File(directory, "project-model.json")
        if (target.exists()) {
            require(!target.isSymbolicLinkCompat() && target.isFile) { "ملف نموذج المشروع غير صالح" }
            val current = ManifestJsonParser(readProjectModel(projectId) ?: error("نموذج المشروع غير موجود")).readObject()
            require(expectedDigest != null && current["digest"] == expectedDigest) {
                "تغير نموذج المشروع منذ آخر قراءة؛ أعد تحميله قبل الحفظ"
            }
        } else {
            require(expectedDigest == null) { "لا يمكن تحديث نموذج مشروع غير موجود" }
        }
        val temporary = File(directory, "project-model.json.tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(modelJson.toByteArray(Charsets.UTF_8))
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
        writeManifest(directory, readManifest(directory).copy(updatedAt = System.currentTimeMillis()))
        return digest
    }

    fun listRevisions(projectId: String, relativePath: String): List<LocalRevision> {
        validateRelativeFilePath(relativePath)
        if (relativePath == "main.qx") return listRevisions(projectId)
        val revisions = revisionDirectory(projectId, relativePath, create = false)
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

    /** Reads two snapshots only when both belong to the same validated file history. */
    fun compareRevisions(
        projectId: String,
        relativePath: String,
        firstRevisionName: String,
        secondRevisionName: String
    ): LocalRevisionComparison {
        validateRelativeFilePath(relativePath)
        require(firstRevisionName != secondRevisionName) { "اختر نسختين مختلفتين للمقارنة" }
        val revisions = listRevisions(projectId, relativePath)
        val first = revisions.firstOrNull { it.fileName == firstRevisionName }
            ?: throw IllegalArgumentException("النسخة الأولى لا تنتمي إلى سجل هذا الملف")
        val second = revisions.firstOrNull { it.fileName == secondRevisionName }
            ?: throw IllegalArgumentException("النسخة الثانية لا تنتمي إلى سجل هذا الملف")
        return LocalRevisionComparison(
            first,
            second,
            readRevision(projectId, relativePath, first.fileName),
            readRevision(projectId, relativePath, second.fileName)
        )
    }

    /** Restores a revision while preserving the current content as another revision. */
    fun restoreProjectFile(projectId: String, relativePath: String, revisionName: String): LocalProject {
        val restoredContent = readRevision(projectId, relativePath, revisionName)
        return saveProjectFile(projectId, relativePath, restoredContent)
    }

    fun readRevision(projectId: String, relativePath: String, revisionName: String): String {
        validateRelativeFilePath(relativePath)
        if (relativePath == "main.qx") return readRevision(projectId, revisionName)
        require(REVISION_FILE_PATTERN.matches(revisionName)) { "اسم نسخة الملف غير صالح" }
        val revisions = revisionDirectory(projectId, relativePath, create = false)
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

    fun readSource(projectId: String): String {
        val source = File(projectDirectory(projectId), "main.qx")
        require(source.isFile && !source.isSymbolicLinkCompat()) { "ملف المصدر غير موجود أو غير صالح" }
        return source.readText(Charsets.UTF_8)
    }

    fun saveSource(projectId: String, content: String): LocalProject {
        val bytes = content.toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_PROJECT_FILE_BYTES) { "حجم الملف يتجاوز الحد المحلي المسموح" }
        val directory = projectDirectory(projectId)
        val source = File(directory, "main.qx")
        require(source.isFile && !source.isSymbolicLinkCompat()) { "ملف المصدر غير موجود أو غير صالح" }
        require(source.length() <= MAX_PROJECT_FILE_BYTES) {
            "ملف المصدر الحالي يتجاوز الحد المحلي؛ لن يتم إنشاء نسخة غير قابلة للاستعادة"
        }

        val revisions = File(directory, "revisions")
        if (!revisions.exists() && !revisions.mkdirs()) error("تعذر إنشاء سجل الإصدارات")
        require(revisions.isDirectory && !revisions.isSymbolicLinkCompat()) { "سجل النسخ غير صالح" }
        val revision = File(
            revisions,
            System.currentTimeMillis().toString() + "-" + UUID.randomUUID().toString() + ".qx"
        )
        source.copyTo(revision, overwrite = false)

        val temporary = File(directory, "main.qx.tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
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


    /** Renames or moves a file/directory inside the same project, preserving its revision tree. */
    fun moveProjectEntry(projectId: String, sourcePath: String, targetPath: String, isDirectory: Boolean) {
        if (isDirectory) {
            validateRelativeDirectoryPath(sourcePath)
            validateRelativeDirectoryPath(targetPath)
        } else {
            validateRelativeFilePath(sourcePath)
            validateRelativeFilePath(targetPath)
            require(sourcePath != "main.qx" && targetPath != "main.qx") {
                "لا يمكن نقل أو إعادة تسمية ملف التشغيل main.qx"
            }
        }
        require(sourcePath != targetPath) { "المسار الجديد مطابق للمسار الحالي" }
        require(!isDirectory || !targetPath.startsWith(sourcePath + "/")) {
            "لا يمكن نقل مجلد إلى داخل نفسه أو أحد مجلداته"
        }
        val project = projectDirectory(projectId)
        val source = resolveProjectEntry(projectId, sourcePath, isDirectory)
        require(source.exists() && !source.isSymbolicLinkCompat()) { "العنصر المراد نقله غير موجود أو غير صالح" }
        require(if (isDirectory) source.isDirectory else source.isFile) { "نوع العنصر لا يطابق المسار" }
        if (isDirectory) validateManagedDirectoryTree(source, sourcePath, targetPath)
        val target = resolveProjectEntry(projectId, targetPath, isDirectory)
        require(!target.exists() && !target.isSymbolicLinkCompat()) { "يوجد عنصر بالمسار الجديد مسبقاً" }
        require(target.parentFile.isDirectory && target.parentFile.canonicalFile.parentFile != null) {
            "المجلد الوجهة غير موجود"
        }
        val sourceHistory = revisionStorage(project, sourcePath, isDirectory)
        val targetHistory = revisionStorage(project, targetPath, isDirectory, createParent = true)
        require(!targetHistory.exists()) { "يوجد سجل نسخ بالمسار الجديد" }
        moveWithoutReplace(source, target)
        try {
            if (sourceHistory.exists()) {
                require(!sourceHistory.isSymbolicLinkCompat() && sourceHistory.isDirectory) {
                    "سجل النسخ المصدر غير صالح"
                }
                moveWithoutReplace(sourceHistory, targetHistory)
            }
        } catch (error: Exception) {
            runCatching { moveWithoutReplace(target, source) }
            throw error
        }
        val manifest = readManifest(project).copy(updatedAt = System.currentTimeMillis())
        writeManifest(project, manifest)
    }

    /** Moves an item and its revision history into private recoverable trash; no permanent delete. */
    fun moveProjectEntryToTrash(projectId: String, relativePath: String, isDirectory: Boolean): LocalTrashEntry {
        if (isDirectory) validateRelativeDirectoryPath(relativePath) else validateRelativeFilePath(relativePath)
        require(isDirectory || relativePath != "main.qx") { "لا يمكن حذف ملف التشغيل main.qx" }
        val project = projectDirectory(projectId)
        val source = resolveProjectEntry(projectId, relativePath, isDirectory)
        require(source.exists() && !source.isSymbolicLinkCompat()) { "العنصر المراد حذفه غير موجود أو غير صالح" }
        require(if (isDirectory) source.isDirectory else source.isFile) { "نوع العنصر لا يطابق المسار" }
        if (isDirectory) validateManagedDirectoryTree(source, relativePath, relativePath)
        val trashRoot = File(project, ".trash")
        if (!trashRoot.exists()) check(trashRoot.mkdir()) { "تعذر إنشاء سلة المحذوفات" }
        require(trashRoot.isDirectory && !trashRoot.isSymbolicLinkCompat() &&
            trashRoot.canonicalFile.parentFile == project.canonicalFile) { "سلة المحذوفات غير صالحة" }
        val id = UUID.randomUUID().toString()
        val entryDirectory = File(trashRoot, id)
        check(entryDirectory.mkdir()) { "تعذر تجهيز عنصر سلة المحذوفات" }
        val payload = File(entryDirectory, "payload")
        val history = revisionStorage(project, relativePath, isDirectory)
        val historyPayload = File(entryDirectory, "history")
        val deletedAt = System.currentTimeMillis()
        try {
            moveWithoutReplace(source, payload)
            if (history.exists()) moveWithoutReplace(history, historyPayload)
            val metadata = listOf(relativePath, isDirectory.toString(), deletedAt.toString()).joinToString("\n")
            File(entryDirectory, "metadata").writeText(metadata, Charsets.UTF_8)
        } catch (error: Exception) {
            if (historyPayload.exists()) runCatching {
                history.parentFile.mkdirs()
                moveWithoutReplace(historyPayload, history)
            }
            if (payload.exists()) runCatching { moveWithoutReplace(payload, source) }
            runCatching { entryDirectory.deleteRecursively() }
            throw error
        }
        writeManifest(project, readManifest(project).copy(updatedAt = deletedAt))
        return LocalTrashEntry(id, relativePath, isDirectory, deletedAt)
    }

    fun listProjectTrash(projectId: String): List<LocalTrashEntry> {
        val project = projectDirectory(projectId)
        val trashRoot = File(project, ".trash")
        if (!trashRoot.exists()) return emptyList()
        require(trashRoot.isDirectory && !trashRoot.isSymbolicLinkCompat() &&
            trashRoot.canonicalFile.parentFile == project.canonicalFile) { "سلة المحذوفات غير صالحة" }
        return (trashRoot.listFiles() ?: emptyArray()).mapNotNull { entry ->
            if (!entry.isDirectory || entry.isSymbolicLinkCompat() ||
                entry.canonicalFile.parentFile != trashRoot.canonicalFile) return@mapNotNull null
            val metadata = File(entry, "metadata")
            if (!metadata.isFile || metadata.isSymbolicLinkCompat()) return@mapNotNull null
            runCatching {
                val fields = metadata.readLines(Charsets.UTF_8)
                require(fields.size == 3)
                val directory = fields[1].toBooleanStrict()
                if (directory) validateRelativeDirectoryPath(fields[0]) else validateRelativeFilePath(fields[0])
                val deletedAt = fields[2].toLong()
                require(File(entry, "payload").exists() && !File(entry, "payload").isSymbolicLinkCompat())
                LocalTrashEntry(entry.name, fields[0], directory, deletedAt)
            }.getOrNull()
        }.sortedByDescending { it.deletedAt }
    }

    /** Restores a trashed item to its original path without replacing existing content. */
    fun restoreProjectTrash(projectId: String, trashId: String): LocalTrashEntry {
        require(runCatching { UUID.fromString(trashId).toString() }.getOrNull() == trashId) {
            "معرّف عنصر سلة المحذوفات غير صالح"
        }
        val project = projectDirectory(projectId)
        val trashRoot = File(project, ".trash")
        require(trashRoot.isDirectory && !trashRoot.isSymbolicLinkCompat() &&
            trashRoot.canonicalFile.parentFile == project.canonicalFile) { "سلة المحذوفات غير صالحة" }
        val entry = File(trashRoot, trashId)
        require(!entry.isSymbolicLinkCompat() && entry.isDirectory &&
            entry.canonicalFile.parentFile == trashRoot.canonicalFile) { "عنصر سلة المحذوفات غير موجود" }
        val metadata = File(entry, "metadata")
        require(metadata.isFile && !metadata.isSymbolicLinkCompat()) { "بيانات الاستعادة غير صالحة" }
        val fields = metadata.readLines(Charsets.UTF_8)
        require(fields.size == 3)
        val relativePath = fields[0]
        val isDirectory = fields[1].toBooleanStrict()
        val deletedAt = fields[2].toLong()
        if (isDirectory) validateRelativeDirectoryPath(relativePath) else validateRelativeFilePath(relativePath)
        require(isDirectory || relativePath != "main.qx") { "لا يمكن استعادة عنصر إلى ملف التشغيل المحمي" }
        val target = resolveProjectEntry(projectId, relativePath, isDirectory)
        require(!target.exists() && !target.isSymbolicLinkCompat() && target.parentFile.isDirectory) {
            "تعذرت الاستعادة: المسار الأصلي مشغول أو مجلده غير موجود"
        }
        val payload = File(entry, "payload")
        require(payload.exists() && !payload.isSymbolicLinkCompat()) { "محتوى العنصر المحذوف غير موجود" }
        val historyPayload = File(entry, "history")
        val targetHistory = revisionStorage(project, relativePath, isDirectory, createParent = true)
        require(!targetHistory.exists()) { "تعذرت الاستعادة: سجل النسخ الأصلي مشغول" }
        moveWithoutReplace(payload, target)
        try {
            if (historyPayload.exists()) {
                moveWithoutReplace(historyPayload, targetHistory)
            }
            check(entry.deleteRecursively()) { "تعذرت إزالة بيانات الاستعادة المؤقتة" }
        } catch (error: Exception) {
            if (targetHistory.exists() && !historyPayload.exists()) runCatching { moveWithoutReplace(targetHistory, historyPayload) }
            if (target.exists()) runCatching { moveWithoutReplace(target, payload) }
            throw error
        }
        writeManifest(project, readManifest(project).copy(updatedAt = System.currentTimeMillis()))
        return LocalTrashEntry(trashId, relativePath, isDirectory, deletedAt)
    }


    /** Refuse to move opaque, linked, or out-of-policy descendants as part of a directory operation. */
    private fun validateManagedDirectoryTree(directory: File, sourcePath: String, targetPath: String) {
        require(directory.isDirectory && !directory.isSymbolicLinkCompat()) { "المجلد المصدر غير صالح" }
        (directory.listFiles() ?: error("تعذرت قراءة محتويات المجلد")).forEach { child ->
            require(!child.isSymbolicLinkCompat() && child.canonicalFile.parentFile == directory.canonicalFile) {
                "لا يمكن نقل مجلد يحتوي على رابط رمزي أو مسار غير آمن"
            }
            val sourceChild = "$sourcePath/${child.name}"
            val targetChild = "$targetPath/${child.name}"
            if (child.isDirectory) {
                require(DIRECTORY_PATTERN.matches(child.name) && child.name != "revisions" && child.name != ".trash") {
                    "المجلد يحتوي على عنصر داخلي غير مدعوم؛ لم يتم نقله"
                }
                validateRelativeDirectoryPath(sourceChild)
                validateRelativeDirectoryPath(targetChild)
                validateManagedDirectoryTree(child, sourceChild, targetChild)
            } else {
                require(child.isFile && PROJECT_FILE_PATTERN.matches(child.name)) {
                    "المجلد يحتوي على ملف غير مدعوم؛ لم يتم نقله"
                }
                validateRelativeFilePath(sourceChild)
                validateRelativeFilePath(targetChild)
            }
        }
    }

    private fun resolveProjectEntry(projectId: String, relativePath: String, isDirectory: Boolean): File {
        val project = projectDirectory(projectId).canonicalFile
        val segments = relativePath.split('/')
        var parent = project
        segments.dropLast(1).forEach { segment ->
            val next = File(parent, segment)
            require(!next.isSymbolicLinkCompat() && next.isDirectory &&
                next.canonicalFile.parentFile == parent) { "مسار المجلد غير موجود أو غير صالح" }
            parent = next.canonicalFile
        }
        val target = File(parent, segments.last())
        require(!target.isSymbolicLinkCompat()) { "الروابط الرمزية غير مسموحة" }
        require(target.canonicalFile.parentFile == parent) { "مسار العنصر خارج مجلد المشروع" }
        return target
    }

    private fun revisionStorage(
        project: File,
        relativePath: String,
        isDirectory: Boolean,
        createParent: Boolean = false
    ): File {
        val segments = relativePath.split('/')
        val mapped = if (segments.size == 1 && !isDirectory) listOf("revisions", segments.single())
            else listOf("revisions", "paths") + segments
        var current = project.canonicalFile
        mapped.dropLast(1).forEachIndexed { index, segment ->
            val next = File(current, segment)
            require(!next.isSymbolicLinkCompat()) { "مسار سجل النسخ يحتوي على رابط رمزي" }
            if (!next.exists() && createParent) check(next.mkdir()) { "تعذر تجهيز مجلد سجل النسخ" }
            if (next.exists()) {
                require(next.isDirectory && next.canonicalFile.parentFile == current) {
                    "مسار سجل النسخ خارج مساحة المشروع أو غير صالح"
                }
                current = next.canonicalFile
            } else {
                val remaining = mapped.drop(index + 1)
                return remaining.fold(next) { parent, child -> File(parent, child) }
            }
        }
        val result = File(current, mapped.last())
        require(!result.isSymbolicLinkCompat()) { "سجل النسخ يحتوي على رابط رمزي" }
        if (result.exists()) require(result.canonicalFile.parentFile == current) {
            "مسار سجل النسخ خارج مساحة المشروع"
        }
        return result
    }

    private fun moveWithoutReplace(source: File, target: File) {
        require(!target.exists() && !target.isSymbolicLinkCompat()) { "المسار الوجهة مستخدم مسبقاً" }
        require(source.exists() && !source.isSymbolicLinkCompat()) { "المصدر غير موجود أو غير صالح" }
        target.parentFile?.let { require(it.isDirectory && !it.isSymbolicLinkCompat()) { "المجلد الوجهة غير صالح" } }
        try {
            Files.move(source.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE)
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(source.toPath(), target.toPath())
        }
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

    fun readRevision(projectId: String, revisionName: String): String {
        require(REVISION_FILE_PATTERN.matches(revisionName)) { "اسم نسخة المشروع غير صالح" }
        val revisionsDirectory = File(projectDirectory(projectId), "revisions")
        require(revisionsDirectory.isDirectory && !revisionsDirectory.isSymbolicLinkCompat()) {
            "سجل النسخ غير موجود أو غير صالح"
        }
        val directory = revisionsDirectory.canonicalFile
        val candidate = File(revisionsDirectory, revisionName)
        require(!candidate.isSymbolicLinkCompat()) { "نسخة المشروع غير صالحة" }
        val revision = candidate.canonicalFile
        require(revision.parentFile == directory && revision.isFile) {
            "نسخة المشروع غير موجودة أو غير صالحة"
        }
        require(revision.length() <= MAX_PROJECT_FILE_BYTES) { "حجم النسخة يتجاوز الحد المحلي المسموح" }
        return revision.readText(Charsets.UTF_8)
    }

    private fun validateRelativeFilePath(path: String) {
        require(path.isNotBlank() && !path.startsWith("/") && !path.contains('\\') &&
            !path.contains(':')) { "مسار الملف غير صالح" }
        val segments = path.split('/')
        require(segments.none { it.isEmpty() || it == "." || it == ".." }) {
            "مسار الملف غير صالح"
        }
        require(segments.dropLast(1).size <= MAX_DIRECTORY_DEPTH) {
            "عمق مجلدات الملف يتجاوز الحد المسموح"
        }
        require(segments.dropLast(1).all { DIRECTORY_PATTERN.matches(it) && it != "revisions" } &&
            PROJECT_FILE_PATTERN.matches(segments.last())) {
            "اسم الملف أو المجلد غير صالح؛ استخدم امتداد .qx واسم مجلد بسيطاً"
        }
        require(path.length <= MAX_RELATIVE_PATH_LENGTH) { "مسار الملف طويل جداً" }
    }

    private fun validateRelativeDirectoryPath(path: String): List<String> {
        require(path.isNotBlank() && !path.startsWith("/") && !path.contains('\\') &&
            !path.contains(':')) { "مسار المجلد غير صالح" }
        val segments = path.split('/')
        require(segments.size <= MAX_DIRECTORY_DEPTH && segments.all {
            DIRECTORY_PATTERN.matches(it) && it != "revisions"
        } && path.length <= MAX_RELATIVE_PATH_LENGTH) {
            "اسم المجلد أو مساره غير صالح"
        }
        return segments
    }

    private fun resolveProjectFile(projectId: String, relativePath: String): File {
        val project = projectDirectory(projectId).canonicalFile
        val segments = relativePath.split('/')
        var parent = project
        segments.dropLast(1).forEach { segment ->
            val next = File(parent, segment)
            require(!next.isSymbolicLinkCompat() && next.isDirectory) {
                "مجلد الملف غير موجود أو غير صالح"
            }
            require(next.canonicalFile.parentFile == parent) { "مسار الملف خارج مجلد المشروع" }
            parent = next.canonicalFile
        }
        val target = File(parent, segments.last())
        require(!target.isSymbolicLinkCompat()) { "الروابط الرمزية غير مسموحة" }
        val canonical = target.canonicalFile
        require(canonical.path.startsWith(project.path + File.separator)) {
            "مسار الملف خارج مجلد المشروع"
        }
        return target
    }

    private fun revisionDirectory(projectId: String, relativePath: String, create: Boolean): File {
        val project = projectDirectory(projectId)
        val segments = relativePath.split('/')
        val revisionsRoot = File(project, "revisions")
        if (create && !revisionsRoot.exists()) check(revisionsRoot.mkdir()) { "تعذر إنشاء سجل النسخ" }
        require(!revisionsRoot.isSymbolicLinkCompat() &&
            (!revisionsRoot.exists() || revisionsRoot.isDirectory)) { "سجل النسخ غير صالح" }
        val mapped = if (segments.size == 1) listOf("revisions", segments.single())
            else listOf("revisions", "paths") + segments
        var current = project
        mapped.forEach { segment ->
            val next = File(current, segment)
            require(!next.isSymbolicLinkCompat()) { "سجل النسخ يحتوي على رابط رمزي" }
            if (create && !next.exists()) check(next.mkdir()) { "تعذر إنشاء سجل نسخ الملف" }
            if (next.exists()) {
                require(next.isDirectory && next.canonicalFile.parentFile == current.canonicalFile) {
                    "مسار سجل النسخ غير صالح"
                }
            }
            current = next
        }
        return current
    }

    private fun projectDirectory(projectId: String): File {
        val validId = runCatching { UUID.fromString(projectId).toString() }.getOrNull()
        require(validId == projectId) { "معرّف المشروع غير صالح" }
        val base = root.canonicalFile
        // Check the original path before canonicalization: canonicalFile follows symlinks.
        val unresolved = File(root, validId)
        require(!unresolved.isSymbolicLinkCompat()) { "روابط مجلدات المشاريع غير مسموحة" }
        val candidate = unresolved.canonicalFile
        require(candidate.parentFile == base) { "مسار المشروع خارج مساحة التطبيق" }
        if (candidate.exists()) {
            require(candidate.isDirectory) { "مجلد المشروع غير صالح" }
        }
        return candidate
    }

    private fun readManifest(directory: File): LocalProject {
        val file = File(directory, "project.json")
        require(file.isFile && !file.isSymbolicLinkCompat()) { "بيانات المشروع غير صالحة" }
        val fields = ManifestJsonParser(file.readText(Charsets.UTF_8)).readObject()
        val id = fields["id"] as? String ?: error("معرّف المشروع مفقود أو غير صالح")
        val title = fields["title"] as? String ?: error("اسم المشروع مفقود أو غير صالح")
        val createdAt = fields["createdAt"] as? Long ?: error("تاريخ إنشاء المشروع غير صالح")
        val updatedAt = fields["updatedAt"] as? Long ?: error("تاريخ تحديث المشروع غير صالح")
        require(directory.canonicalFile == projectDirectory(id).canonicalFile) {
            "معرّف المشروع لا يطابق مجلده"
        }
        return LocalProject(id, title, createdAt, updatedAt)
    }

    private fun writeManifest(directory: File, project: LocalProject) {
        val json = buildString {
            append("{\"schemaVersion\":1,")
            append("\"id\":").append(encodeJsonString(project.id)).append(',')
            append("\"title\":").append(encodeJsonString(project.title)).append(',')
            append("\"createdAt\":").append(project.createdAt).append(',')
            append("\"updatedAt\":").append(project.updatedAt).append('}')
        }
        val target = File(directory, "project.json")
        val temporary = File(directory, "project.json.tmp-" + UUID.randomUUID().toString())
        try {
            FileOutputStream(temporary).use { output ->
                output.write(json.toByteArray(Charsets.UTF_8))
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

    private fun encodeJsonString(value: String): String = buildString {
        append('"')
        value.forEach { character ->
            when (character) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\b' -> append("\\b")
                '\u000c' -> append("\\f")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> if (character < ' ') {
                    append("\\u").append(character.code.toString(16).padStart(4, '0'))
                } else append(character)
            }
        }
        append('"')
    }

    /**
     * Strict, dependency-free JSON object reader for the stable project manifest.
     * It reads only top-level fields and validates the complete JSON document.
     */
    private class ManifestJsonParser(private val source: String) {
        private var index = 0

        fun readObject(): Map<String, Any?> {
            skipWhitespace()
            expect('{')
            val values = linkedMapOf<String, Any?>()
            skipWhitespace()
            if (peek('}')) {
                index++
                finish()
                return values
            }
            while (true) {
                skipWhitespace()
                val key = readString()
                skipWhitespace()
                expect(':')
                skipWhitespace()
                val value = readValue()
                require(!values.containsKey(key)) { "مفتاح JSON مكرر: " + key }
                values[key] = value
                skipWhitespace()
                if (peek('}')) {
                    index++
                    finish()
                    return values
                }
                expect(',')
            }
        }

        private fun readValue(): Any? = when {
            peek('"') -> readString()
            peek('{') -> readObjectValue()
            peek('[') -> readArrayValue()
            match("true") -> true
            match("false") -> false
            match("null") -> null
            else -> readLong()
        }

        private fun readObjectValue(): Map<String, Any?> {
            expect('{')
            val values = linkedMapOf<String, Any?>()
            skipWhitespace()
            if (peek('}')) { index++; return values }
            while (true) {
                skipWhitespace()
                val key = readString()
                skipWhitespace()
                expect(':')
                skipWhitespace()
                require(!values.containsKey(key)) { "مفتاح JSON متكرر: " + key }
                values[key] = readValue()
                skipWhitespace()
                if (peek('}')) { index++; return values }
                expect(',')
            }
        }

        private fun readArrayValue(): List<Any?> {
            expect('[')
            val values = mutableListOf<Any?>()
            skipWhitespace()
            if (peek(']')) { index++; return values }
            while (true) {
                skipWhitespace()
                values.add(readValue())
                skipWhitespace()
                if (peek(']')) { index++; return values }
                expect(',')
            }
        }

        private fun readLong(): Long {
            val start = index
            if (peek('-')) index++
            require(index < source.length && source[index] in '0'..'9') { "قيمة JSON غير صالحة" }
            if (source[index] == '0') index++ else while (index < source.length && source[index].isDigit()) index++
            require(index == source.length || source[index] !in ".eE+") { "نوع رقمي غير مدعوم في بيانات المشروع" }
            return source.substring(start, index).toLongOrNull() ?: error("رقم JSON خارج النطاق")
        }

        private fun readString(): String {
            expect('"')
            val result = StringBuilder()
            while (index < source.length) {
                val ch = source[index++]
                when {
                    ch == '"' -> return result.toString()
                    ch == '\\' -> {
                        require(index < source.length) { "تسلسل JSON غير مكتمل" }
                        when (val escaped = source[index++]) {
                            '"', '\\', '/' -> result.append(escaped)
                            'b' -> result.append('\b')
                            'f' -> result.append('\u000c')
                            'n' -> result.append('\n')
                            'r' -> result.append('\r')
                            't' -> result.append('\t')
                            'u' -> {
                                require(index + 4 <= source.length) { "تسلسل Unicode غير مكتمل" }
                                val code = source.substring(index, index + 4).toIntOrNull(16)
                                    ?: error("تسلسل Unicode غير صالح")
                                result.append(code.toChar())
                                index += 4
                            }
                            else -> error("تسلسل هروب JSON غير معروف")
                        }
                    }
                    ch < ' ' -> error("محرف تحكم غير صالح في JSON")
                    else -> result.append(ch)
                }
            }
            error("سلسلة JSON غير مغلقة")
        }

        private fun match(token: String): Boolean {
            if (!source.startsWith(token, index)) return false
            index += token.length
            return true
        }

        private fun skipWhitespace() {
            while (index < source.length && source[index] in charArrayOf(' ', '\n', '\r', '\t')) index++
        }

        private fun peek(ch: Char) = index < source.length && source[index] == ch
        private fun expect(ch: Char) {
            require(peek(ch)) { "بنية JSON غير صالحة؛ المتوقع " + ch }
            index++
        }
        private fun finish() {
            skipWhitespace()
            require(index == source.length) { "بيانات زائدة بعد كائن JSON" }
        }
    }

    companion object {
        private const val MAX_PROJECT_FILES = 100
        private const val MAX_PROJECT_MODEL_BYTES = 256_000
        private const val MAX_PROJECT_FILE_BYTES = 2_000_000L
        private const val MAX_RELATIVE_PATH_LENGTH = 255
        private const val MAX_DIRECTORY_DEPTH = 16
        private val MODEL_DIGEST_PATTERN = Regex("sha256:[0-9a-f]{64}")
        private val PROJECT_FILE_PATTERN = Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,62}\\.qx")
        private val DIRECTORY_PATTERN = Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,62}")
        private val REVISION_FILE_PATTERN = Regex("[0-9]{13}-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.qx")
    }

    private fun File.isSymbolicLinkCompat(): Boolean =
        runCatching { Files.isSymbolicLink(toPath()) }.getOrDefault(true)
}
