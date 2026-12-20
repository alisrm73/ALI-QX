package com.ali.qx

import android.content.Context
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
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

        return try {
            DataInputStream(ByteArrayInputStream(conversationFile.readBytes())).use { input ->
                if (input.readInt() != FILE_MAGIC) throw IllegalStateException("تنسيق سجل المحادثة غير صالح")
                if (input.readInt() != FORMAT_VERSION) throw IllegalStateException("إصدار سجل المحادثة غير مدعوم")
                val count = input.readInt()
                if (count !in 0..MAX_MESSAGES) throw IllegalStateException("سجل المحادثة يتجاوز عدد الرسائل المسموح")

                val messages = ArrayList<AssistantMessage>(count)
                var totalBytes = 0
                repeat(count) {
                    val id = input.readUTF()
                    val role = when (input.readUnsignedByte()) {
                        ROLE_USER_CODE -> ROLE_USER
                        ROLE_ASSISTANT_CODE -> ROLE_ASSISTANT
                        else -> throw IllegalStateException("نوع رسالة المحادثة غير مسموح")
                    }
                    val contentLength = input.readInt()
                    if (contentLength !in 1..MAX_MESSAGE_BYTES) {
                        throw IllegalStateException("محتوى رسالة المحادثة غير صالح")
                    }
                    val contentBytes = ByteArray(contentLength)
                    input.readFully(contentBytes)
                    val content = StandardCharsets.UTF_8.newDecoder()
                        .onMalformedInput(CodingErrorAction.REPORT)
                        .onUnmappableCharacter(CodingErrorAction.REPORT)
                        .decode(ByteBuffer.wrap(contentBytes)).toString()
                    val createdAt = input.readLong()
                    if (id.isBlank() || id.length > 64 || content.isBlank()) {
                        throw IllegalStateException("بيانات رسالة المحادثة غير صالحة")
                    }
                    totalBytes += contentLength
                    if (totalBytes > MAX_STORAGE_BYTES) {
                        throw IllegalStateException("محتوى المحادثة يتجاوز الحد المحلي المسموح")
                    }
                    messages.add(AssistantMessage(id, role, content, createdAt))
                }
                if (input.read() != -1) throw IllegalStateException("سجل المحادثة يحتوي بيانات زائدة")
                messages
            }
        } catch (error: IllegalStateException) {
            throw error
        } catch (error: Exception) {
            throw IllegalStateException("تعذر قراءة سجل المحادثة؛ احتُفظ بالملف دون تغييره", error)
        }
    }

    @Synchronized
    fun appendUserMessage(content: String): List<AssistantMessage> {
        val cleanContent = content.trim()
        require(cleanContent.isNotEmpty()) { "اكتب رسالة قبل الإرسال" }
        val contentBytes = cleanContent.toByteArray(Charsets.UTF_8)
        require(contentBytes.size <= MAX_MESSAGE_BYTES) {
            "الرسالة أطول من الحد المسموح (8 كيلوبايت)"
        }
        val current = load()
        require(current.size < MAX_MESSAGES) {
            "وصلت المحادثة إلى الحد الأقصى للرسائل؛ امسح جلسة قديمة للمتابعة"
        }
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
        val buffer = ByteArrayOutputStream()
        DataOutputStream(buffer).use { output ->
            output.writeInt(FILE_MAGIC)
            output.writeInt(FORMAT_VERSION)
            output.writeInt(messages.size)
            messages.forEach { message ->
                val content = message.content.toByteArray(Charsets.UTF_8)
                output.writeUTF(message.id)
                output.writeByte(if (message.role == ROLE_USER) ROLE_USER_CODE else ROLE_ASSISTANT_CODE)
                output.writeInt(content.size)
                output.write(content)
                output.writeLong(message.createdAt)
            }
        }
        val bytes = buffer.toByteArray()
        require(bytes.size <= MAX_STORAGE_BYTES) { "ملف المحادثة يتجاوز الحد المحلي المسموح" }

        val temporary = File(directory, ".conversation-${UUID.randomUUID()}.tmp")
        check(temporary.createNewFile()) { "تعذر إنشاء ملف مؤقت لحفظ المحادثة" }
        try {
            FileOutputStream(temporary).use { output ->
                output.write(bytes)
                output.fd.sync()
            }
            try {
                Files.move(
                    temporary.toPath(), conversationFile.toPath(),
                    StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE
                )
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

    companion object {
        private const val DIRECTORY_NAME = "assistant-conversations"
        private const val CONVERSATION_FILE = "conversation.bin"
        private const val FILE_MAGIC = 0x51584153
        private const val FORMAT_VERSION = 1
        private const val ROLE_USER = "user"
        private const val ROLE_ASSISTANT = "assistant"
        private const val ROLE_USER_CODE = 1
        private const val ROLE_ASSISTANT_CODE = 2
        private const val MAX_MESSAGES = 100
        private const val MAX_MESSAGE_BYTES = 8 * 1024
        private const val MAX_STORAGE_BYTES = 128 * 1024
    }
}
