package com.ali.qx

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.FilterInputStream
import java.io.OutputStream
import java.security.MessageDigest
import java.util.Base64
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

data class ProjectPackageResult(
    val projectId: String,
    val title: String,
    val fileCount: Int,
    val directoryCount: Int,
    val revisionCount: Int
)

/**
 * Bounded, digest-verified QX project archive transfer.
 *
 * ZIP entry names are never used as filesystem paths. Every payload is verified
 * in memory before ProjectStore creates a new UUID-scoped project.
 */
class ProjectPackageTransfer(private val store: ProjectStore) {
    fun exportProject(projectId: String, output: OutputStream): ProjectPackageResult {
        val project = store.listProjects().firstOrNull { it.id == projectId }
            ?: throw IllegalArgumentException("المشروع غير موجود")
        val records = mutableListOf<Record>()
        val payloads = linkedMapOf<String, ByteArray>()
        val entrySnapshot = store.listProjectEntries(projectId)
        val fileSnapshot = store.listProjectFiles(projectId)
        val revisionSnapshot = fileSnapshot.associate { file ->
            file.name to store.listRevisions(projectId, file.name)
        }
        val modelSnapshot = store.readProjectModel(projectId)

        entrySnapshot.forEach { entry ->
            if (entry.isDirectory) {
                require(records.size < MAX_ENTRIES) { "عدد عناصر المشروع يتجاوز حد الحزمة" }
                records += Record("D", entry.name, "", 0L, sha256(ByteArray(0)))
            } else {
                val bytes = store.readProjectFile(projectId, entry.name).toByteArray(Charsets.UTF_8)
                addPayload(records, payloads, Record("F", entry.name, "", bytes.size.toLong(), sha256(bytes)), "files/" + entry.name, bytes)
            }
        }

        var revisionCount = 0
        fileSnapshot.forEach { file ->
            revisionSnapshot.getValue(file.name).forEach { revision ->
                val bytes = store.readRevision(projectId, file.name, revision.fileName).toByteArray(Charsets.UTF_8)
                val record = Record("R", file.name, revision.fileName, bytes.size.toLong(), sha256(bytes))
                addPayload(records, payloads, record, "history/" + file.name + "/" + revision.fileName, bytes)
                revisionCount++
            }
        }

        modelSnapshot?.let { raw ->
            val bytes = raw.toByteArray(Charsets.UTF_8)
            require(bytes.size <= MAX_MODEL_BYTES) { "نموذج المشروع يتجاوز الحد المسموح للحزمة" }
            val record = Record("M", "", "", bytes.size.toLong(), sha256(bytes))
            addPayload(records, payloads, record, MODEL_ENTRY, bytes)
        }

        // Re-read the source after collecting the in-memory package snapshot. If a
        // project edit races with export, fail before emitting a mixed-state archive.
        require(store.listProjects().firstOrNull { it.id == projectId } == project) {
            "تغيرت بيانات المشروع أثناء التصدير؛ أعد المحاولة"
        }
        require(store.listProjectEntries(projectId) == entrySnapshot &&
            store.listProjectFiles(projectId) == fileSnapshot) {
            "تغيرت ملفات المشروع أثناء التصدير؛ أعد المحاولة"
        }
        fileSnapshot.forEach { file ->
            val captured = payloads["files/" + file.name] ?: error("لقطة ملف المشروع غير مكتملة")
            require(store.readProjectFile(projectId, file.name).toByteArray(Charsets.UTF_8)
                .contentEquals(captured)) {
                "تغير محتوى ملف المشروع أثناء التصدير؛ أعد المحاولة"
            }
            val revisions = revisionSnapshot.getValue(file.name)
            require(store.listRevisions(projectId, file.name) == revisions) {
                "تغير سجل النسخ أثناء التصدير؛ أعد المحاولة"
            }
            revisions.forEach { revision ->
                val revisionBytes = payloads["history/" + file.name + "/" + revision.fileName]
                    ?: error("لقطة النسخة المحفوظة غير مكتملة")
                require(store.readRevision(projectId, file.name, revision.fileName)
                    .toByteArray(Charsets.UTF_8).contentEquals(revisionBytes)) {
                    "تغيرت نسخة محفوظة أثناء التصدير؛ أعد المحاولة"
                }
            }
        }
        require(store.readProjectModel(projectId) == modelSnapshot) {
            "تغير نموذج المشروع أثناء التصدير؛ أعد المحاولة"
        }

        require(records.size <= MAX_ENTRIES) { "عدد عناصر المشروع يتجاوز حد الحزمة" }
        val total = payloads.values.sumOf { it.size.toLong() }
        require(total <= MAX_PACKAGE_BYTES) { "حجم المشروع يتجاوز حد الحزمة البالغ 50 ميغابايت" }

        ZipOutputStream(output).use { zip ->
            val manifest = encodeManifest(project.title, project.createdAt, records).toByteArray(Charsets.UTF_8)
            require(manifest.size <= MAX_MANIFEST_BYTES) { "بيان الحزمة كبير جداً" }
            zip.putNextEntry(ZipEntry(MANIFEST_ENTRY))
            zip.write(manifest)
            zip.closeEntry()
            records.filter { it.kind != "D" }.forEach { record ->
                val name = entryName(record)
                val bytes = payloads[name] ?: error("محتوى الحزمة غير مكتمل")
                zip.putNextEntry(ZipEntry(name))
                zip.write(bytes)
                zip.closeEntry()
            }
            records.filter { it.kind == "D" }.forEach { record ->
                zip.putNextEntry(ZipEntry("directories/" + record.path + "/"))
                zip.closeEntry()
            }
            zip.finish()
        }
        return ProjectPackageResult(project.id, project.title,
            records.count { it.kind == "F" }, records.count { it.kind == "D" }, revisionCount)
    }

    fun importProject(input: InputStream): ProjectPackageResult {
        val boundedInput = ArchiveInputStream(input, MAX_ARCHIVE_BYTES)
        val zip = ZipInputStream(boundedInput)
        val first = zip.nextEntry ?: throw IllegalArgumentException("حزمة المشروع فارغة")
        require(first.name == MANIFEST_ENTRY && !first.isDirectory) {
            "بيان الحزمة مفقود أو ليس أول عنصر"
        }
        val manifestBytes = readBounded(zip, MAX_MANIFEST_BYTES)
        zip.closeEntry()
        val parsed = parseManifest(String(manifestBytes, Charsets.UTF_8))
        require(parsed.records.size <= MAX_ENTRIES) { "عدد عناصر الحزمة يتجاوز الحد المسموح" }

        val expected = linkedMapOf<String, Record>()
        parsed.records.forEach { record ->
            if (record.kind == "D") {
                store.validatePackageDirectoryPath(record.path)
                require(record.size == 0L && record.digest == sha256(ByteArray(0))) {
                    "بيانات مجلد في الحزمة غير صالحة"
                }
            } else if (record.kind == "F") {
                store.validatePackageFilePath(record.path)
                require(record.name.isEmpty() && record.size in 0..MAX_FILE_BYTES) {
                    "بيانات ملف في الحزمة غير صالحة"
                }
            } else if (record.kind == "R") {
                store.validatePackageFilePath(record.path)
                store.validatePackageRevisionName(record.name)
                require(record.size in 0..MAX_FILE_BYTES) { "حجم نسخة محفوظة غير صالح" }
            } else if (record.kind == "M") {
                require(record.path.isEmpty() && record.name.isEmpty() && record.size in 1..MAX_MODEL_BYTES) {
                    "بيانات نموذج المشروع في الحزمة غير صالحة"
                }
            } else {
                error("نوع عنصر غير مدعوم في الحزمة")
            }
            val name = entryName(record)
            require(!expected.containsKey(name)) { "عنصر مكرر في بيان الحزمة" }
            expected[name] = record
        }
        require(parsed.records.count { it.kind == "F" } in 1..MAX_FILES &&
            parsed.records.count { it.kind == "F" && it.path == "main.qx" } == 1) {
            "الحزمة لا تحتوي على ملف main.qx صالح"
        }
        require(parsed.records.count { it.kind == "M" } <= 1) { "نموذج المشروع مكرر" }
        val filePaths = parsed.records.filter { it.kind == "F" }.map { it.path }.toSet()
        require(parsed.records.filter { it.kind == "R" }.all { it.path in filePaths }) {
            "سجل النسخ يشير إلى ملف غير موجود"
        }

        val payloads = linkedMapOf<String, ByteArray>()
        var totalBytes = 0L
        var entry = zip.nextEntry
        while (entry != null) {
            val name = entry.name
            require(name != MANIFEST_ENTRY) { "بيان الحزمة مكرر" }
            val record = expected.remove(name) ?: throw IllegalArgumentException("عنصر غير معلن في بيان الحزمة")
            if (entry.isDirectory) {
                require(record.kind == "D" && name.endsWith("/")) { "مجلد ZIP غير متوقع" }
                val directoryBytes = readBounded(zip, 1)
                require(directoryBytes.isEmpty()) { "مدخل مجلد ZIP يحتوي بيانات" }
            } else {
                require(record.kind != "D") { "مدخل المجلد يجب أن يكون مجلداً فارغاً" }
                val limit = if (record.kind == "M") MAX_MODEL_BYTES else MAX_FILE_BYTES
                val bytes = readBounded(zip, limit.toInt())
                require(bytes.size.toLong() == record.size && sha256(bytes) == record.digest) {
                    "فشل التحقق من حجم أو بصمة العنصر: " + name
                }
                totalBytes += bytes.size
                require(totalBytes <= MAX_PACKAGE_BYTES) { "الحزمة تتجاوز حد 50 ميغابايت" }
                payloads[name] = bytes
            }
            zip.closeEntry()
            require(expected.size + payloads.size <= MAX_ENTRIES) { "عدد عناصر ZIP يتجاوز الحد المسموح" }
            entry = zip.nextEntry
        }
        require(expected.isEmpty()) { "الحزمة ناقصة؛ بعض العناصر المعلنة غير موجودة" }
        // Count the central directory and any trailing bytes too; ZipInputStream may stop at the directory.
        val drainBuffer = ByteArray(8192)
        while (boundedInput.read(drainBuffer) != -1) { }

        val project = store.createProject(parsed.title)
        try {
            parsed.records.filter { it.kind == "D" }
                .sortedBy { it.path.count { ch -> ch == '/' } }
                .forEach { store.createProjectDirectory(project.id, it.path) }
            parsed.records.filter { it.kind == "F" }.forEach { record ->
                store.importPackageFile(project.id, record.path, payloads.getValue(entryName(record)))
            }
            parsed.records.filter { it.kind == "R" }.forEach { record ->
                store.importPackageRevision(project.id, record.path, record.name,
                    payloads.getValue(entryName(record)))
            }
            parsed.records.firstOrNull { it.kind == "M" }?.let { record ->
                val raw = String(payloads.getValue(entryName(record)), Charsets.UTF_8)
                val draft = store.rebindImportedProjectModel(project.id, raw)
                store.saveProjectModel(project.id, draft, null)
            }
            return ProjectPackageResult(project.id, project.title,
                parsed.records.count { it.kind == "F" }, parsed.records.count { it.kind == "D" },
                parsed.records.count { it.kind == "R" })
        } catch (error: Exception) {
            store.rollbackImportedProject(project.id)
            throw error
        }
    }

    private fun addPayload(records: MutableList<Record>, payloads: MutableMap<String, ByteArray>,
                           record: Record, name: String, bytes: ByteArray) {
        require(bytes.size <= MAX_FILE_BYTES) { "ملف المشروع يتجاوز الحد المحلي" }
        require(records.size < MAX_ENTRIES) { "عدد عناصر المشروع يتجاوز حد الحزمة" }
        require(payloads.values.sumOf { it.size.toLong() } + bytes.size <= MAX_PACKAGE_BYTES) {
            "حجم المشروع يتجاوز حد الحزمة البالغ 50 ميغابايت"
        }
        records += record
        payloads[name] = bytes
    }

    private fun entryName(record: Record): String = when (record.kind) {
        "F" -> "files/" + record.path
        "R" -> "history/" + record.path + "/" + record.name
        "M" -> MODEL_ENTRY
        "D" -> "directories/" + record.path + "/"
        else -> error("نوع عنصر غير معروف")
    }

    private fun encodeManifest(title: String, createdAt: Long, records: List<Record>): String = buildString {
        append("ALI-QX-PACKAGE\t1\n")
        append("TITLE\t").append(b64(title)).append('\n')
        append("CREATED\t").append(createdAt).append('\n')
        records.forEach { record ->
            append("ENTRY\t").append(record.kind).append('\t')
                .append(b64(record.path)).append('\t').append(b64(record.name)).append('\t')
                .append(record.size).append('\t').append(record.digest).append('\n')
        }
    }

    private fun parseManifest(raw: String): ParsedManifest {
        require(raw.toByteArray(Charsets.UTF_8).size <= MAX_MANIFEST_BYTES && !raw.contains('\u0000')) {
            "بيان الحزمة غير صالح"
        }
        val lines = raw.split('\n').filter { it.isNotEmpty() }
        require(lines.size >= 3 && lines[0] == "ALI-QX-PACKAGE\t1") { "إصدار حزمة غير مدعوم" }
        val titleFields = lines[1].split('\t')
        val createdFields = lines[2].split('\t')
        require(titleFields.size == 2 && titleFields[0] == "TITLE" &&
            createdFields.size == 2 && createdFields[0] == "CREATED") { "بيانات تعريف الحزمة غير مكتملة" }
        val title = unb64(titleFields[1])
        require(title.isNotBlank() && title.length <= 80) { "اسم المشروع في الحزمة غير صالح" }
        val createdAt = createdFields[1].toLongOrNull()
            ?: throw IllegalArgumentException("تاريخ إنشاء المشروع في الحزمة غير صالح")
        require(createdAt > 0L) { "تاريخ إنشاء المشروع في الحزمة غير صالح" }
        val records = lines.drop(3).map { line ->
            val fields = line.split('\t')
            require(fields.size == 6 && fields[0] == "ENTRY") { "سجل عنصر في الحزمة غير صالح" }
            val kind = fields[1]
            val path = unb64(fields[2])
            val name = unb64(fields[3])
            val size = fields[4].toLongOrNull() ?: error("حجم عنصر غير صالح")
            require(size >= 0 && fields[5].matches(Regex("[0-9a-f]{64}"))) { "بصمة عنصر غير صالحة" }
            Record(kind, path, name, size, fields[5])
        }
        return ParsedManifest(title, createdAt, records)
    }

    private class ArchiveInputStream(input: InputStream, private val limit: Long) : FilterInputStream(input) {
        private var consumed = 0L

        override fun read(): Int {
            val value = super.read()
            if (value >= 0) account(1)
            return value
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            val count = super.read(buffer, offset, length)
            if (count > 0) account(count)
            return count
        }

        private fun account(count: Int) {
            consumed += count.toLong()
            require(consumed <= limit) { "حجم ملف ZIP المضغوط يتجاوز الحد المسموح" }
        }
    }

    private fun readBounded(input: InputStream, limit: Int): ByteArray {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        var total = 0
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            total += count
            require(total <= limit) { "أحد عناصر الحزمة يتجاوز الحد المسموح" }
            output.write(buffer, 0, count)
        }
        return output.toByteArray()
    }

    private fun b64(value: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(value.toByteArray(Charsets.UTF_8))

    private fun unb64(value: String): String =
        String(Base64.getUrlDecoder().decode(value), Charsets.UTF_8)

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") {
            (it.toInt() and 0xff).toString(16).padStart(2, '0')
        }

    private data class Record(val kind: String, val path: String, val name: String,
                              val size: Long, val digest: String)
    private data class ParsedManifest(val title: String, val createdAt: Long, val records: List<Record>)

    companion object {
        private const val MANIFEST_ENTRY = "qx-package/manifest.tsv"
        private const val MODEL_ENTRY = "project-model.json"
        private const val MAX_FILES = 100
        private const val MAX_ENTRIES = 2000
        private const val MAX_FILE_BYTES = 2_000_000L
        private const val MAX_MODEL_BYTES = 256_000
        private const val MAX_MANIFEST_BYTES = 512_000
        private const val MAX_PACKAGE_BYTES = 50L * 1024L * 1024L
        private const val MAX_ARCHIVE_BYTES = 52L * 1024L * 1024L
    }
}
