package com.ali.qx

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

internal data class AssistantMessage(
    val id: String,
    val role: String,
    val content: String,
    val createdAt: Long,
    val sourceRequestId: String? = null
)

internal data class AssistantCompletedReceipt(val requestId: String, val proposalDigest: String)

internal data class AssistantPendingRequest(
    val requestId: String,
    val providerId: String,
    val modelId: String,
    val messages: List<ProviderBrokerMessage>,
    val dataSummary: String,
    val timeoutMs: Int,
    val maxResponseBytes: Int,
    val proposalDigest: String,
    val createdAtEpochMs: Long,
    val expiresAtEpochMs: Long,
    val state: String,
    val processMarker: String,
    val bootMarker: String,
    val responseText: String? = null,
    val responseDigest: String? = null
)

internal data class AssistantConversationSnapshot(
    val messages: List<AssistantMessage>,
    val pending: AssistantPendingRequest?,
    val completedReceipts: List<AssistantCompletedReceipt>,
    val transactionId: String
)

/**
 * One app-private AtomicFile snapshot owns conversation, pending request and replay receipts.
 * All instances in this process share a lock for the canonical path.
 */
internal class AssistantConversationStore private constructor(
    private val filesDirectory: File,
    private val atomicFileFactory: (File) -> AssistantAtomicFile,
    @Suppress("UNUSED_PARAMETER") marker: Unit
) {
    constructor(context: Context) : this(context.filesDir, ::PlatformAssistantAtomicFile, Unit)
    internal constructor(filesDirectory: File) : this(filesDirectory, ::PlatformAssistantAtomicFile, Unit)
    internal constructor(filesDirectory: File, atomicFileFactory: (File) -> AssistantAtomicFile) :
        this(filesDirectory, atomicFileFactory, Unit)

    private val directory = File(filesDirectory, DIRECTORY_NAME)
    private val conversationFile = File(directory, CONVERSATION_FILE)
    private val atomicFile = atomicFileFactory(conversationFile)
    private val lock = processLocks.computeIfAbsent(conversationFile.absolutePath) { Any() }

    fun load(): List<AssistantMessage> = synchronized(lock) { loadSnapshotLocked().messages }

    fun loadSnapshot(): AssistantConversationSnapshot = synchronized(lock) { loadSnapshotLocked() }

    fun appendUserMessage(content: String): List<AssistantMessage> = synchronized(lock) {
        val cleanContent = content.trim()
        require(cleanContent.isNotEmpty()) { "اكتب رسالة قبل الإرسال" }
        val contentBytes = cleanContent.toByteArray(Charsets.UTF_8)
        require(contentBytes.size <= MAX_MESSAGE_BYTES) { "الرسالة أطول من الحد المسموح (8 كيلوبايت)" }
        val current = loadSnapshotLocked()
        require(current.messages.size <= MAX_MESSAGES - 2) {
            "لا توجد مساحة كافية لرسالة المستخدم ورد المساعد ضمن حد المحادثة"
        }
        val totalBytes = current.messages.sumOf { it.content.toByteArray(Charsets.UTF_8).size }
        require(totalBytes + contentBytes.size + MAX_MESSAGE_BYTES <= MAX_CONVERSATION_BYTES) {
            "لا توجد مساحة كافية للرسالة والرد المحتمل ضمن حد التخزين المحلي"
        }
        val updated = current.copy(
            messages = current.messages + AssistantMessage(UUID.randomUUID().toString(), ROLE_USER, cleanContent, System.currentTimeMillis()),
            transactionId = UUID.randomUUID().toString()
        )
        saveSnapshotLocked(updated)
        updated.messages
    }

    fun beginPendingRequest(pending: AssistantPendingRequest) = synchronized(lock) {
        validatePending(pending)
        val current = loadSnapshotLocked()
        require(current.pending == null || current.pending.state in TERMINAL_STATES) { "يوجد طلب مساعد آخر قيد التنفيذ" }
        require(current.completedReceipts.size < MAX_RECEIPTS) { "QX_ASSISTANT_REPLAY_LEDGER_FULL" }
        require(current.completedReceipts.none { it.requestId == pending.requestId }) { "QX_BRIDGE_V2_REQUEST_REPLAYED" }
        require(current.messages.size <= MAX_MESSAGES - 2) { "لا توجد مساحة كافية لإكمال المحادثة" }
        val contentBytes = current.messages.sumOf { it.content.toByteArray(Charsets.UTF_8).size }
        require(contentBytes + MAX_MESSAGE_BYTES <= MAX_CONVERSATION_BYTES) { "لا توجد مساحة كافية للرد المحتمل" }
        saveSnapshotLocked(current.copy(pending = pending, transactionId = UUID.randomUUID().toString()))
    }

    fun updatePendingRequest(
        requestId: String,
        proposalDigest: String,
        nextState: String,
        responseText: String? = null,
        responseDigest: String? = null
    ) = synchronized(lock) {
        val current = loadSnapshotLocked()
        val pending = current.pending ?: error("QX_ASSISTANT_PENDING_REQUEST_MISSING")
        check(pending.requestId == requestId && pending.proposalDigest == proposalDigest) { "QX_ASSISTANT_PENDING_REQUEST_MISMATCH" }
        if (nextState == pending.state) {
            check(nextState == "running" && responseText != null && responseDigest != null) {
                "QX_ASSISTANT_PENDING_STATE_REPLAY"
            }
        } else {
            AssistantBridgeV2Protocol.validateTransition(pending.state, nextState)
        }
        if (responseText != null) {
            require(responseText.toByteArray(Charsets.UTF_8).size <= MAX_MESSAGE_BYTES) { "QX_ASSISTANT_RESPONSE_TOO_LARGE" }
            require(responseDigest == null || responseDigest.matches(Regex("^[a-f0-9]{64}$"))) {
                "QX_BRIDGE_V2_DIGEST_INVALID"
            }
        }
        saveSnapshotLocked(current.copy(
            pending = pending.copy(state = nextState, responseText = responseText ?: pending.responseText,
                responseDigest = responseDigest ?: pending.responseDigest),
            transactionId = UUID.randomUUID().toString()
        ))
    }

    /** Assistant message, terminal pending state and replay receipt commit in one AtomicFile snapshot. */
    fun completePendingRequest(
        requestId: String,
        proposalDigest: String,
        responseText: String,
        responseDigest: String,
        expectedProcessMarker: String? = null,
        expectedBootMarker: String? = null,
        nowEpochMs: Long? = null
    ): List<AssistantMessage> =
        synchronized(lock) {
            val current = loadSnapshotLocked()
            val pending = current.pending ?: error("QX_ASSISTANT_PENDING_REQUEST_MISSING")
            check(pending.requestId == requestId && pending.proposalDigest == proposalDigest && pending.state == "running") {
                "QX_ASSISTANT_PENDING_REQUEST_MISMATCH"
            }
            if (expectedProcessMarker != null) check(pending.processMarker == expectedProcessMarker) {
                "QX_ASSISTANT_PROCESS_CHANGED"
            }
            if (expectedBootMarker != null) check(pending.bootMarker == expectedBootMarker) {
                "QX_ASSISTANT_BOOT_CHANGED"
            }
            if (nowEpochMs != null) check(nowEpochMs < pending.expiresAtEpochMs) {
                "QX_BRIDGE_V2_REQUEST_EXPIRED"
            }
            check(current.completedReceipts.none { it.requestId == requestId }) { "QX_BRIDGE_V2_REQUEST_REPLAYED" }
            val responseBytes = responseText.toByteArray(Charsets.UTF_8)
            require(responseBytes.isNotEmpty() && responseBytes.size <= MAX_MESSAGE_BYTES) { "QX_ASSISTANT_RESPONSE_TOO_LARGE" }
            require(responseDigest.matches(Regex("^[a-f0-9]{64}$"))) { "QX_BRIDGE_V2_DIGEST_INVALID" }
            require(current.messages.size < MAX_MESSAGES) { "QX_ASSISTANT_MESSAGE_LIMIT" }
            val total = current.messages.sumOf { it.content.toByteArray(Charsets.UTF_8).size } + responseBytes.size
            require(total <= MAX_CONVERSATION_BYTES) { "QX_ASSISTANT_CONVERSATION_LIMIT" }
            check(current.messages.none { it.sourceRequestId == requestId }) { "QX_BRIDGE_V2_REQUEST_REPLAYED" }
            val updatedMessages = current.messages + AssistantMessage(
                UUID.randomUUID().toString(), ROLE_ASSISTANT, responseText,
                System.currentTimeMillis(), requestId
            )
            val receipts = current.completedReceipts + AssistantCompletedReceipt(requestId, proposalDigest)
            require(receipts.size <= MAX_RECEIPTS) { "QX_ASSISTANT_REPLAY_LEDGER_FULL" }
            saveSnapshotLocked(current.copy(
                messages = updatedMessages,
                pending = pending.copy(state = "completed", responseText = responseText, responseDigest = responseDigest),
                completedReceipts = receipts,
                transactionId = UUID.randomUUID().toString()
            ))
            updatedMessages
        }


    /** Fail closed on Activity/process recreation; never resume an old provider operation. */
    fun invalidateActivePendingRequest(): Boolean = synchronized(lock) {
        val current = loadSnapshotLocked()
        val pending = current.pending ?: return@synchronized false
        if (pending.state in TERMINAL_STATES) return@synchronized false
        AssistantBridgeV2Protocol.validateTransition(pending.state, "cancelled")
        saveSnapshotLocked(current.copy(
            pending = pending.copy(state = "cancelled", responseText = null, responseDigest = null),
            transactionId = UUID.randomUUID().toString()
        ))
        true
    }

    /** Clearing visible history deliberately retains pending state and all replay receipts. */
    fun clear() = synchronized(lock) {
        val current = loadSnapshotLocked()
        saveSnapshotLocked(current.copy(messages = emptyList(), transactionId = UUID.randomUUID().toString()))
    }

    private fun loadSnapshotLocked(): AssistantConversationSnapshot {
        if ((!conversationFile.exists() && !File(conversationFile.path + ".bak").exists()) || !directory.exists()) return emptySnapshot()
        requireSafeDirectory()
        require(!java.nio.file.Files.isSymbolicLink(conversationFile.toPath()) || !conversationFile.exists()) {
            "ملف المحادثة المحلي غير صالح"
        }
        return try {
            val bytes = atomicFile.openRead().use { input ->
                val output = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                var total = 0
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    total += count
                    check(total <= MAX_SNAPSHOT_BYTES) { "QX_ASSISTANT_SNAPSHOT_TOO_LARGE" }
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            }
            if (bytes.size >= 8 && ByteBuffer.wrap(bytes, 0, 4).int == FILE_MAGIC) {
                val migrated = readLegacyV1(bytes)
                saveSnapshotLocked(migrated)
                migrated
            } else {
                decodeSnapshot(bytes)
            }
        } catch (error: IllegalStateException) {
            throw error
        } catch (error: Exception) {
            throw IllegalStateException("تعذر قراءة سجل المحادثة؛ احتُفظ بملفات الاسترداد دون تغيير", error)
        }
    }

    private fun readLegacyV1(bytes: ByteArray): AssistantConversationSnapshot {
        val messages = DataInputStream(ByteArrayInputStream(bytes)).use { input ->
            check(input.readInt() == FILE_MAGIC && input.readInt() == LEGACY_FORMAT_VERSION) { "تنسيق سجل المحادثة غير مدعوم" }
            val count = input.readInt()
            check(count in 0..MAX_MESSAGES) { "سجل المحادثة يتجاوز عدد الرسائل المسموح" }
            val result = ArrayList<AssistantMessage>(count)
            var total = 0
            repeat(count) {
                val id = input.readUTF()
                val role = when (input.readUnsignedByte()) {
                    ROLE_USER_CODE -> ROLE_USER
                    ROLE_ASSISTANT_CODE -> ROLE_ASSISTANT
                    else -> error("نوع رسالة المحادثة غير مسموح")
                }
                val length = input.readInt()
                check(length in 1..MAX_MESSAGE_BYTES) { "محتوى رسالة المحادثة غير صالح" }
                val contentBytes = ByteArray(length); input.readFully(contentBytes)
                val content = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(contentBytes)).toString()
                val createdAt = input.readLong()
                check(id.isNotBlank() && id.length <= 64 && content.isNotBlank()) { "بيانات رسالة المحادثة غير صالحة" }
                total += length; check(total <= MAX_CONVERSATION_BYTES) { "محتوى المحادثة يتجاوز الحد المحلي" }
                result.add(AssistantMessage(id, role, content, createdAt))
            }
            check(input.read() == -1) { "سجل المحادثة يحتوي بيانات زائدة" }
            result
        }
        return AssistantConversationSnapshot(messages, null, emptyList(), UUID.randomUUID().toString())
    }

    private fun decodeSnapshot(bytes: ByteArray): AssistantConversationSnapshot {
        val json = JSONObject(String(bytes, StandardCharsets.UTF_8))
        check(json.optInt("schemaVersion") == FORMAT_VERSION) { "إصدار سجل المحادثة غير مدعوم" }
        val messagesJson = json.getJSONArray("messages")
        check(messagesJson.length() <= MAX_MESSAGES) { "سجل المحادثة يتجاوز عدد الرسائل المسموح" }
        val messages = ArrayList<AssistantMessage>(messagesJson.length())
        var total = 0
        for (i in 0 until messagesJson.length()) {
            val item = messagesJson.getJSONObject(i)
            val role = item.getString("role")
            check(role == ROLE_USER || role == ROLE_ASSISTANT)
            val content = item.getString("content")
            val contentBytes = content.toByteArray(Charsets.UTF_8)
            check(content.isNotBlank() && contentBytes.size in 1..MAX_MESSAGE_BYTES)
            total += contentBytes.size; check(total <= MAX_CONVERSATION_BYTES)
            val sourceRequestId = item.optString("sourceRequestId").takeIf { !item.isNull("sourceRequestId") }
            if (role == ROLE_USER) check(sourceRequestId == null)
            if (sourceRequestId != null) check(sourceRequestId.matches(Regex("^[A-Za-z0-9_-]{43}$")))
            messages.add(AssistantMessage(item.getString("id"), role, content, item.getLong("createdAt"), sourceRequestId))
        }
        val receiptsJson = json.getJSONArray("completedReceipts")
        check(receiptsJson.length() <= MAX_RECEIPTS) { "QX_ASSISTANT_REPLAY_LEDGER_INVALID" }
        val receipts = (0 until receiptsJson.length()).map { i ->
            val item = receiptsJson.getJSONObject(i)
            AssistantCompletedReceipt(item.getString("requestId"), item.getString("proposalDigest"))
        }
        check(receipts.map { it.requestId }.toSet().size == receipts.size)
        val pending = json.optJSONObject("pending")?.let(::decodePending)
        pending?.let(::validatePending)
        val transactionId = json.getString("transactionId")
        check(transactionId.isNotBlank() && transactionId.length <= 64)
        return AssistantConversationSnapshot(messages, pending, receipts, transactionId)
    }

    private fun encodeSnapshot(snapshot: AssistantConversationSnapshot): ByteArray {
        val messages = JSONArray()
        snapshot.messages.forEach { message ->
            messages.put(JSONObject().put("id", message.id).put("role", message.role)
                .put("content", message.content).put("createdAt", message.createdAt)
                .put("sourceRequestId", message.sourceRequestId ?: JSONObject.NULL))
        }
        val receipts = JSONArray()
        snapshot.completedReceipts.forEach { receipt ->
            receipts.put(JSONObject().put("requestId", receipt.requestId).put("proposalDigest", receipt.proposalDigest))
        }
        val json = JSONObject().put("schemaVersion", FORMAT_VERSION).put("transactionId", snapshot.transactionId)
            .put("messages", messages).put("pending", snapshot.pending?.let(::encodePending))
            .put("completedReceipts", receipts)
        return (json.toString() + "\n").toByteArray(StandardCharsets.UTF_8)
    }

    private fun encodePending(p: AssistantPendingRequest): JSONObject {
        val messages = JSONArray()
        p.messages.forEach { messages.put(JSONObject().put("role", it.role).put("content", it.content)) }
        return JSONObject().put("requestId", p.requestId).put("providerId", p.providerId).put("modelId", p.modelId)
            .put("messages", messages).put("dataSummary", p.dataSummary).put("timeoutMs", p.timeoutMs)
            .put("maxResponseBytes", p.maxResponseBytes).put("proposalDigest", p.proposalDigest)
            .put("createdAtEpochMs", p.createdAtEpochMs).put("expiresAtEpochMs", p.expiresAtEpochMs)
            .put("state", p.state).put("processMarker", p.processMarker).put("bootMarker", p.bootMarker)
            .put("responseText", p.responseText).put("responseDigest", p.responseDigest)
    }

    private fun decodePending(o: JSONObject): AssistantPendingRequest {
        val messages = o.getJSONArray("messages")
        check(messages.length() in 1..40)
        val parsed = (0 until messages.length()).map { i ->
            val item = messages.getJSONObject(i)
            ProviderBrokerMessage(item.getString("role"), item.getString("content"))
        }
        return AssistantPendingRequest(o.getString("requestId"), o.getString("providerId"), o.getString("modelId"),
            parsed, o.getString("dataSummary"), o.getInt("timeoutMs"), o.getInt("maxResponseBytes"),
            o.getString("proposalDigest"), o.getLong("createdAtEpochMs"), o.getLong("expiresAtEpochMs"),
            o.getString("state"), o.getString("processMarker"), o.getString("bootMarker"),
            o.optString("responseText").takeIf { !o.isNull("responseText") },
            o.optString("responseDigest").takeIf { !o.isNull("responseDigest") })
    }

    private fun validatePending(p: AssistantPendingRequest) {
        check(p.requestId.matches(Regex("^[A-Za-z0-9_-]{43}$")))
        check(p.proposalDigest.matches(Regex("^[a-f0-9]{64}$")))
        check(p.providerId.matches(Regex("^[a-z][a-z0-9._-]{0,79}$")))
        check(p.modelId.isNotBlank() && p.modelId.length <= 120)
        check(p.messages.isNotEmpty() && p.messages.size <= 40)
        var pendingMessageBytes = 0
        check(p.messages.all {
            val size = it.content.toByteArray(Charsets.UTF_8).size
            pendingMessageBytes += size
            (it.role == ROLE_USER || it.role == ROLE_ASSISTANT) &&
                it.content.isNotBlank() && size <= 20_000
        } && pendingMessageBytes <= 128 * 1024)
        check(p.dataSummary.length <= 2000 && p.timeoutMs in 1000..60_000)
        check(p.maxResponseBytes in 1..MAX_MESSAGE_BYTES)
        check(p.expiresAtEpochMs > p.createdAtEpochMs && p.expiresAtEpochMs - p.createdAtEpochMs <= 120_000)
        check(p.state in setOf("prepared", "awaiting_consent", "running") + TERMINAL_STATES)
        check(p.processMarker.isNotBlank() && p.processMarker.length <= 64)
        check(p.bootMarker.isNotBlank() && p.bootMarker.length <= 128)
        check((p.responseText == null) == (p.responseDigest == null))
        p.responseText?.let { check(it.toByteArray(Charsets.UTF_8).size in 1..MAX_MESSAGE_BYTES) }
        p.responseDigest?.let { check(it.matches(Regex("^[a-f0-9]{64}$"))) }
        check(encodePending(p).toString().toByteArray(Charsets.UTF_8).size <= MAX_PENDING_BYTES) {
            "QX_ASSISTANT_PENDING_RECORD_TOO_LARGE"
        }
    }

    private fun saveSnapshotLocked(snapshot: AssistantConversationSnapshot) {
        requireSafeDirectory(create = true)
        check(conversationFile.absolutePath !in unavailablePaths) {
            "QX_ASSISTANT_STORE_READ_ONLY_AFTER_UNKNOWN_COMMIT"
        }
        val bytes = encodeSnapshot(snapshot)
        check(bytes.size <= MAX_SNAPSHOT_BYTES) { "QX_ASSISTANT_SNAPSHOT_TOO_LARGE" }
        var stream: FileOutputStream? = null
        var finishAttempted = false
        try {
            stream = atomicFile.startWrite()
            stream.write(bytes)
            stream.flush()
            stream.fd.sync()
            finishAttempted = true
            atomicFile.finishWrite(stream)
            stream = null
            val verified = decodeSnapshot(atomicFile.openRead().use { it.readBytes() })
            check(verified.transactionId == snapshot.transactionId) { "QX_ASSISTANT_COMMIT_VERIFY_FAILED" }
        } catch (error: Exception) {
            if (!finishAttempted && stream != null) {
                runCatching { atomicFile.failWrite(stream) }
            }
            if (finishAttempted) {
                val reconciled = runCatching { decodeSnapshot(atomicFile.openRead().use { it.readBytes() }) }.getOrNull()
                if (reconciled?.transactionId == snapshot.transactionId) return
                unavailablePaths.add(conversationFile.absolutePath)
                throw IllegalStateException("QX_ASSISTANT_COMMIT_OUTCOME_UNKNOWN; storage is unavailable pending recovery", error)
            }
            throw IllegalStateException("تعذر حفظ سجل المحادثة ذرياً؛ حُفظت ملفات الاسترداد", error)
        }
    }

    private fun requireSafeDirectory(create: Boolean = false) {
        if (create && !directory.exists()) check(directory.mkdir()) { "تعذر إنشاء مساحة المحادثة المحلية" }
        require(directory.isDirectory && !java.nio.file.Files.isSymbolicLink(directory.toPath()) &&
            directory.canonicalFile.parentFile == filesDirectory.canonicalFile) { "مساحة المحادثة المحلية غير صالحة" }
        val backup = File(conversationFile.path + ".bak")
        require(!backup.exists() || (!java.nio.file.Files.isSymbolicLink(backup.toPath()) && backup.isFile)) {
            "ملف استرداد المحادثة المحلي غير صالح"
        }
    }

    private fun emptySnapshot() = AssistantConversationSnapshot(emptyList(), null, emptyList(), UUID.randomUUID().toString())

    companion object {
        private const val DIRECTORY_NAME = "assistant-conversations"
        private const val CONVERSATION_FILE = "conversation.bin"
        private const val FILE_MAGIC = 0x51584153
        private const val LEGACY_FORMAT_VERSION = 1
        private const val FORMAT_VERSION = 2
        private const val ROLE_USER = "user"
        private const val ROLE_ASSISTANT = "assistant"
        private const val ROLE_USER_CODE = 1
        private const val ROLE_ASSISTANT_CODE = 2
        private const val MAX_MESSAGES = 100
        private const val MAX_MESSAGE_BYTES = 8 * 1024
        private const val MAX_CONVERSATION_BYTES = 128 * 1024
        private const val MAX_SNAPSHOT_BYTES = 512 * 1024
        private const val MAX_PENDING_BYTES = 160 * 1024
        private const val MAX_RECEIPTS = 256
        private val TERMINAL_STATES = setOf("completed", "denied", "cancelled", "expired", "failed")
        private val processLocks = ConcurrentHashMap<String, Any>()
        private val unavailablePaths = ConcurrentHashMap.newKeySet<String>()
    }
}
