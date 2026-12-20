package com.ali.qx

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID

internal data class AssistantMessage(
    val id: String,
    val role: String,
    val content: String,
    val createdAt: Long
)

/** Bounded, app-private conversation storage. It never accesses network or shared storage. */
internal class AssistantConversationStore private constructor(
    private val filesDirectory: File,
    @Suppress("UNUSED_PARAMETER") marker: Unit
) {
    constructor(context: Context) : this(context.filesDir, Unit)
    internal constructor(filesDirectory: File) : this(filesDirectory, Unit)

    private val directory = File(filesDirectory, DIRECTORY_NAME)
    private val conversationFile = File(directory, CONVERSATION_FILE)

    @Synchronized
    fun load(): List<AssistantMessage> {
        if (!directory.exists()) return emptyList()
        requireSafeDirectory()
        if (!conversationFile.exists()) return emptyList()
        require(!Files.isSymbolicLink(conversationFile.toPath()) && conversationFile.isFile) {
            "ملف المحادثة المحلي غير صالح"
        }
        require(conversationFile.length() <= MAX_STORAGE_BYTES) {
            "ملف المحادثة يتجاوز الحد المحلي المسموح"
        }
        val root = runCatching { JSONObject(conversationFile.readText(Charsets.UTF_8)) }
            .getOrElse { throw IllegalStateException("تعذر قراءة سجل المحادثة؛ احتُفظ بالملف دون تغييره", it) }
        require(root.optInt("version", -1) == FORMAT_VERSION) { "إصدار سجل المحادثة غير مدعوم" }
        val array = root.optJSONArray("messages")
            ?: throw IllegalStateException("سجل المحادثة لا يحتوي على قائمة رسائل صالحة")
        require(array.length() <= MAX_MESSAGES) { "سجل المحادثة يتجاوز عدد الرسائل المسموح" }
        val messages = ArrayList<AssistantMessage>(array.length())
        var totalBytes = 0
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index)
                ?: throw IllegalStateException("توجد رسالة غير صالحة في سجل المحادثة")
            val id = item.opt("id") as? String
                ?: throw IllegalStateException("معرّف رسالة المحادثة غير صالح")
            val role = item.opt("role") as? String
                ?: throw IllegalStateException("نوع رسالة المحادثة غير صالح")
            val content = item.opt("content") as? String
                ?: throw IllegalStateException("محتوى رسالة المحادثة غير صالح")
            val createdAtValue = item.opt("createdAt")
            val createdAt = (createdAtValue as? Number)?.toLong()
                ?: throw IllegalStateException("تاريخ رسالة المحادثة غير صالح")
            validateMessage(id, role, content)
            totalBytes += content.toByteArray(Charsets.UTF_8).size
            require(totalBytes <= MAX_STORAGE_BYTES) { "محتوى المحادثة يتجاوز الحد المحلي المسموح" }
            messages.add(AssistantMessage(id, role, content, createdAt))
        }
        return messages
    }

    @Synchronized
    fun appendUserMessage(content: String): List<AssistantMessage> {
        val cleanContent = content.trim()
        require(cleanContent.isNotEmpty()) { "اكتب رسالة قبل الإرسال" }
        require(cleanContent.toByteArray(Charsets.UTF_8).size <= MAX_MESSAGE_BYTES) {
            "الرسالة أطول من الحد المسموح (8 كيلوبايت)"
        }
        val current = load()
        require(current.size < MAX_MESSAGES) { "وصلت المحادثة إلى الحد الأقصى للرسائل؛ امسح جلسة قديمة للمتابعة" }
        val updated = current + AssistantMessage(
            id = UUID.randomUUID().toString(),
            role = ROLE_USER,
            content = cleanContent,
            createdAt = System.currentTimeMillis()
        )
        val totalBytes = updated.sumOf { it.content.toByteArray(Charsets.UTF_8).size }
        require(totalBytes <= MAX_STORAGE_BYTES) { "وصلت المحادثة إلى الحد الأقصى للتخزين المحلي" }
        save(updated)
        return updated
    }

    @Synchronized
    fun clear() {
        if (!directory.exists()) return
        requireSafeDirectory()
        if (!conversationFile.exists()) return
        require(!Files.isSymbolicLink(conversationFile.toPath()) && conversationFile.isFile) {
            "ملف المحادثة المحلي غير صالح؛ لم يتم حذفه"
        }
        check(conversationFile.delete()) { "تعذر مسح سجل المحادثة المحلي" }
    }

    private fun save(messages: List<AssistantMessage>) {
        requireSafeDirectory(create = true)
        val array = JSONArray()
        messages.forEach { message ->
            array.put(JSONObject()
                .put("id", message.id)
                .put("role", message.role)
                .put("content", message.content)
                .put("createdAt", message.createdAt))
        }
        val bytes = JSONObject()
            .put("version", FORMAT_VERSION)
            .put("messages", array)
            .toString()
            .toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_STORAGE_BYTES) { "ملف المحادثة يتجاوز الحد المحلي المسموح" }

        val temporary = File(directory, ".conversation-${UUID.randomUUID()}.tmp")
        check(temporary.createNewFile()) { "تعذر إنشاء ملف مؤقت لحفظ المحادثة" }
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
                output.fd.sync()
            }
            try {
                Files.move(temporary.toPath(), conversationFile.toPath(),
                    StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary.toPath(), conversationFile.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            if (temporary.exists()) temporary.delete()
        }
    }

    private fun requireSafeDirectory(create: Boolean = false) {
        if (create && !directory.exists()) {
            check(directory.mkdir()) { "تعذر إنشاء مساحة المحادثة المحلية" }
        }
        require(directory.isDirectory && !Files.isSymbolicLink(directory.toPath()) &&
            directory.canonicalFile.parentFile == filesDirectory.canonicalFile) {
            "مساحة المحادثة المحلية غير صالحة"
        }
    }

    private fun validateMessage(id: String, role: String, content: String) {
        require(id.isNotBlank() && id.length <= 64) { "معرّف رسالة المحادثة غير صالح" }
        require(role == ROLE_USER || role == ROLE_ASSISTANT) { "نوع رسالة المحادثة غير مسموح" }
        require(content.isNotBlank() && content.toByteArray(Charsets.UTF_8).size <= MAX_MESSAGE_BYTES) {
            "محتوى رسالة المحادثة غير صالح"
        }
    }

    companion object {
        private const val DIRECTORY_NAME = "assistant-conversations"
        private const val CONVERSATION_FILE = "conversation.json"
        private const val FORMAT_VERSION = 1
        private const val ROLE_USER = "user"
        private const val ROLE_ASSISTANT = "assistant"
        private const val MAX_MESSAGES = 100
        private const val MAX_MESSAGE_BYTES = 8 * 1024
        private const val MAX_STORAGE_BYTES = 128 * 1024
    }
}
