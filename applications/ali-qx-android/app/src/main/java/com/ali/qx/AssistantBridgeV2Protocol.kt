package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Pure validator and deterministic digest implementation for qx-assistant-bridge-v2. */
internal object AssistantBridgeV2Protocol {
    const val PROTOCOL = "qx-assistant-bridge-v2"
    const val MAX_BYTES = 128 * 1024
    const val MAX_MESSAGES = 40
    const val MAX_MESSAGE_CODE_POINTS = 20_000
    const val MAX_TOTAL_MESSAGE_BYTES = 128 * 1024
    const val MAX_RESPONSE_BYTES = 1024 * 1024
    const val MAX_PENDING_MS = 120_000L
    const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L

    private val operations = setOf("prepare", "provider_request", "provider_response", "resume", "cancel", "status")
    fun createRequestId(): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })
    private val providerPattern = Regex("^[a-z][a-z0-9._-]{0,79}$")
    private val digestPattern = Regex("^[a-f0-9]{64}$")
    private val requestPattern = Regex("^[A-Za-z0-9_-]{43}$")
    private val terminal = setOf("completed", "denied", "cancelled", "expired", "failed")
    private val transitions = mapOf(
        "prepared" to setOf("awaiting_consent", "cancelled", "expired", "failed"),
        "awaiting_consent" to setOf("running", "denied", "cancelled", "expired", "failed"),
        "running" to setOf("completed", "cancelled", "expired", "failed"),
        "completed" to emptySet(), "denied" to emptySet(), "cancelled" to emptySet(),
        "expired" to emptySet(), "failed" to emptySet()
    )

    private fun reject(code: String): Nothing = throw IllegalArgumentException(code)
    private fun keys(value: JSONObject, expected: Set<String>) {
        val actual = value.keys().asSequence().toSet()
        if (actual.any { it !in expected }) reject("QX_BRIDGE_V2_FIELD_NOT_ALLOWED")
        if (actual != expected) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
    }
    private fun text(value: Any?, maxCodePoints: Int, minCodePoints: Int = 0): String {
        if (value !is String) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        if (!validUnicode(value)) reject("QX_BRIDGE_V2_UTF8_INVALID")
        val count = value.codePointCount(0, value.length)
        if (count < minCodePoints || count > maxCodePoints) reject("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE")
        return value
    }
    private fun validUnicode(value: String): Boolean {
        var i = 0
        while (i < value.length) {
            val c = value[i]
            if (Character.isHighSurrogate(c)) {
                if (i + 1 >= value.length || !Character.isLowSurrogate(value[i + 1])) return false
                i += 2
            } else {
                if (Character.isLowSurrogate(c)) return false
                i++
            }
        }
        return true
    }
    private fun number(value: Any?, min: Long = 0, max: Long = MAX_SAFE_INTEGER): Long {
        val n = when (value) {
            is Int -> value.toLong()
            is Long -> value
            else -> reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        }
        if (n < min || n > max) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        return n
    }
    private fun validateRequestId(value: Any?): String {
        val id = text(value, 43, 43)
        if (!requestPattern.matches(id)) reject("QX_BRIDGE_V2_REQUEST_ID_INVALID")
        val decoded = try { Base64.getUrlDecoder().decode(id) } catch (_: IllegalArgumentException) {
            reject("QX_BRIDGE_V2_REQUEST_ID_INVALID")
        }
        if (decoded.size != 32 || Base64.getUrlEncoder().withoutPadding().encodeToString(decoded) != id) {
            reject("QX_BRIDGE_V2_REQUEST_ID_INVALID")
        }
        return id
    }
    private fun validateMessages(messages: Any?) {
        if (messages !is JSONArray || messages.length() !in 1..MAX_MESSAGES) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        var total = 0
        for (i in 0 until messages.length()) {
            val message = messages.optJSONObject(i) ?: reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
            keys(message, setOf("role", "content"))
            val role = text(message.opt("role"), 9, 1)
            if (role != "user" && role != "assistant") reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
            val content = text(message.opt("content"), MAX_MESSAGE_CODE_POINTS, 1)
            total += content.toByteArray(StandardCharsets.UTF_8).size
            if (total > MAX_TOTAL_MESSAGE_BYTES) reject("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE")
        }
    }
    private fun validateIdentity(provider: Any?, model: Any?) {
        val id = text(provider, 80, 1)
        if (!providerPattern.matches(id)) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        text(model, 120, 1)
    }
    private fun validateLimits(limits: Any?) {
        if (limits !is JSONObject) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        keys(limits, setOf("timeoutMs", "maxResponseBytes"))
        number(limits.opt("timeoutMs"), 1000, 60_000)
        number(limits.opt("maxResponseBytes"), 1, MAX_RESPONSE_BYTES.toLong())
    }
    private fun writeU32(out: DataOutputStream, value: Long) {
        if (value !in 0..0xffffffffL) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        out.writeInt(value.toInt())
    }
    private fun writeU64(out: DataOutputStream, value: Long) {
        if (value !in 1..MAX_SAFE_INTEGER) reject("QX_BRIDGE_V2_TIME_INVALID")
        writeU32(out, value ushr 32)
        writeU32(out, value and 0xffffffffL)
    }
    private fun writeString(out: DataOutputStream, value: String) {
        val encoded = value.toByteArray(StandardCharsets.UTF_8)
        writeU32(out, encoded.size.toLong())
        out.write(encoded)
    }
    private fun frame(kind: String, writer: (DataOutputStream) -> Unit): ByteArray {
        val bytes = ByteArrayOutputStream()
        DataOutputStream(bytes).use { out ->
            out.write(("QX-AI-BRIDGE-V2\u0000" + kind + "\u0000").toByteArray(StandardCharsets.US_ASCII))
            writer(out)
        }
        return bytes.toByteArray()
    }
    fun proposalFrame(requestId: String, payload: JSONObject): ByteArray = frame("proposal") { out ->
        writeString(out, requestId)
        writeString(out, payload.getString("providerId"))
        writeString(out, payload.getString("modelId"))
        val messages = payload.getJSONArray("messages")
        writeU32(out, messages.length().toLong())
        for (i in 0 until messages.length()) {
            val message = messages.getJSONObject(i)
            writeString(out, message.getString("role"))
            writeString(out, message.getString("content"))
        }
        writeString(out, payload.getString("dataSummary"))
        val limits = payload.getJSONObject("limits")
        writeU32(out, limits.getLong("timeoutMs"))
        writeU32(out, limits.getLong("maxResponseBytes"))
        writeU64(out, payload.getLong("createdAtEpochMs"))
        writeU64(out, payload.getLong("expiresAtEpochMs"))
    }
    fun responseFrame(requestId: String, payload: JSONObject): ByteArray = frame("response") { out ->
        writeString(out, requestId)
        writeString(out, payload.getString("proposalDigest"))
        writeString(out, payload.getString("providerId"))
        writeString(out, payload.getString("modelId"))
        writeString(out, payload.getString("text"))
        writeU64(out, payload.getLong("receivedAtEpochMs"))
    }
    fun proposalDigest(requestId: String, payload: JSONObject): String = sha256(proposalFrame(requestId, payload))
    fun responseDigest(requestId: String, payload: JSONObject): String = sha256(responseFrame(requestId, payload))
    private fun sha256(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256")
        .digest(bytes).joinToString("") { "%02x".format(it) }

    fun validate(envelope: JSONObject, nowEpochMs: Long? = null): Boolean {
        if (envelope.optString("protocol") != PROTOCOL) reject("QX_BRIDGE_V2_VERSION_UNSUPPORTED")
        val operation = envelope.opt("operation") as? String ?: reject("QX_BRIDGE_V2_OPERATION_UNSUPPORTED")
        if (operation !in operations) reject("QX_BRIDGE_V2_OPERATION_UNSUPPORTED")
        keys(envelope, setOf("protocol", "requestId", "operation", "payload"))
        val requestId = validateRequestId(envelope.opt("requestId"))
        val payload = envelope.optJSONObject("payload") ?: reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
        when (operation) {
            "prepare" -> {
                keys(payload, setOf("messages", "providerId", "modelId", "dataSummary", "limits"))
                validateMessages(payload.opt("messages")); validateIdentity(payload.opt("providerId"), payload.opt("modelId"))
                text(payload.opt("dataSummary"), 2000); validateLimits(payload.opt("limits"))
            }
            "provider_request" -> {
                keys(payload, setOf("providerId", "modelId", "messages", "dataSummary", "limits",
                    "createdAtEpochMs", "expiresAtEpochMs", "proposalDigest"))
                validateIdentity(payload.opt("providerId"), payload.opt("modelId"))
                validateMessages(payload.opt("messages")); text(payload.opt("dataSummary"), 2000)
                validateLimits(payload.opt("limits"))
                val created = number(payload.opt("createdAtEpochMs"), 1)
                val expires = number(payload.opt("expiresAtEpochMs"), 1)
                if (expires <= created || expires - created > MAX_PENDING_MS) reject("QX_BRIDGE_V2_TIME_INVALID")
                if (nowEpochMs != null) {
                    if (nowEpochMs < created - 5000) reject("QX_BRIDGE_V2_TIME_INVALID")
                    if (nowEpochMs >= expires) reject("QX_BRIDGE_V2_REQUEST_EXPIRED")
                }
                val digest = text(payload.opt("proposalDigest"), 64, 64)
                if (!digestPattern.matches(digest)) reject("QX_BRIDGE_V2_DIGEST_INVALID")
                if (proposalDigest(requestId, payload) != digest) reject("QX_BRIDGE_V2_DIGEST_MISMATCH")
            }
            "provider_response" -> {
                keys(payload, setOf("providerId", "modelId", "proposalDigest", "text", "responseDigest", "receivedAtEpochMs"))
                validateIdentity(payload.opt("providerId"), payload.opt("modelId"))
                val proposal = text(payload.opt("proposalDigest"), 64, 64)
                val response = text(payload.opt("responseDigest"), 64, 64)
                if (!digestPattern.matches(proposal) || !digestPattern.matches(response)) reject("QX_BRIDGE_V2_DIGEST_INVALID")
                val answer = text(payload.opt("text"), 20_000, 1)
                if (answer.toByteArray(StandardCharsets.UTF_8).size > MAX_RESPONSE_BYTES) reject("QX_BRIDGE_V2_RESPONSE_INVALID")
                number(payload.opt("receivedAtEpochMs"), 1)
                if (responseDigest(requestId, payload) != response) reject("QX_BRIDGE_V2_DIGEST_MISMATCH")
            }
            "resume" -> {
                keys(payload, setOf("proposalDigest", "responseDigest", "text"))
                if (!digestPattern.matches(text(payload.opt("proposalDigest"), 64, 64)) ||
                    !digestPattern.matches(text(payload.opt("responseDigest"), 64, 64))) reject("QX_BRIDGE_V2_DIGEST_INVALID")
                val answer = text(payload.opt("text"), 20_000, 1)
                if (answer.toByteArray(StandardCharsets.UTF_8).size > MAX_RESPONSE_BYTES) reject("QX_BRIDGE_V2_RESPONSE_INVALID")
            }
            "cancel" -> {
                keys(payload, setOf("reason"))
                if (text(payload.opt("reason"), 32, 1) !in setOf("user_cancelled", "activity_closed", "request_expired", "owner_shutdown")) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
            }
            "status" -> {
                keys(payload, setOf("queryNonce"))
                if (!Regex("^[A-Za-z0-9_-]{16,64}$").matches(text(payload.opt("queryNonce"), 64, 16))) reject("QX_BRIDGE_V2_PAYLOAD_INVALID")
            }
        }
        if (envelope.toString().toByteArray(StandardCharsets.UTF_8).size > MAX_BYTES) reject("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE")
        return true
    }

    /** Reject duplicate JSON object keys before JSONObject parsing can overwrite them. */
    fun validateJson(raw: String, nowEpochMs: Long? = null): Boolean {
        if (raw.toByteArray(StandardCharsets.UTF_8).size > MAX_BYTES) reject("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE")
        DuplicateKeyScanner(raw).scan()
        val envelope = try { JSONObject(raw) } catch (_: Exception) { reject("QX_BRIDGE_V2_ENVELOPE_INVALID") }
        return validate(envelope, nowEpochMs)
    }

    fun validateTransition(from: String, to: String): Boolean {
        if (from !in transitions || to !in transitions || from in terminal || to !in transitions.getValue(from)) {
            reject("QX_BRIDGE_V2_STATE_INVALID")
        }
        return true
    }
    fun isTerminal(state: String): Boolean = state in terminal
    /** Pure duplicate-ID decision; the durable Android owner supplies any existing record. */
    fun assertRequestIsNew(requestId: String, proposalDigest: String, existingRequestId: String? = null, existingProposalDigest: String? = null): Boolean {
        validateRequestId(requestId)
        if (!digestPattern.matches(proposalDigest)) reject("QX_BRIDGE_V2_DIGEST_INVALID")
        if (existingRequestId == null && existingProposalDigest == null) return true
        if (existingRequestId != requestId) reject("QX_BRIDGE_V2_REQUEST_CONFLICT")
        if (existingProposalDigest == proposalDigest) reject("QX_BRIDGE_V2_REQUEST_REPLAYED")
        reject("QX_BRIDGE_V2_REQUEST_CONFLICT")
    }

    private class DuplicateKeyScanner(private val source: String) {
        private var i = 0
        fun scan() {
            value(); whitespace()
            if (i != source.length) reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
        }
        private fun whitespace() { while (i < source.length && source[i].isWhitespace()) i++ }
        private fun stringToken(): String {
            val start = i
            i++
            while (i < source.length) {
                val c = source[i++]
                if (c == '\\') { if (i < source.length) i++ }
                else if (c == '"') {
                    return try { JSONObject("{\"k\":" + source.substring(start, i) + "}").getString("k") }
                    catch (_: Exception) { reject("QX_BRIDGE_V2_ENVELOPE_INVALID") }
                }
            }
            reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
        }
        private fun value() {
            whitespace()
            when (source.getOrNull(i)) {
                '{' -> {
                    i++; whitespace(); val seen = mutableSetOf<String>()
                    if (source.getOrNull(i) == '}') { i++; return }
                    while (i < source.length) {
                        whitespace(); if (source.getOrNull(i) != '"') reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
                        val key = stringToken()
                        if (!seen.add(key)) reject("QX_BRIDGE_V2_DUPLICATE_JSON_KEY")
                        whitespace(); if (source.getOrNull(i++) != ':') reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
                        value(); whitespace()
                        when (source.getOrNull(i++)) { '}' -> return; ',' -> Unit; else -> reject("QX_BRIDGE_V2_ENVELOPE_INVALID") }
                    }
                    reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
                }
                '[' -> {
                    i++; whitespace(); if (source.getOrNull(i) == ']') { i++; return }
                    while (i < source.length) {
                        value(); whitespace()
                        when (source.getOrNull(i++)) { ']' -> return; ',' -> Unit; else -> reject("QX_BRIDGE_V2_ENVELOPE_INVALID") }
                    }
                    reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
                }
                '"' -> stringToken()
                null -> reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
                else -> {
                    val start = i
                    while (i < source.length && !source[i].isWhitespace() && source[i] !in charArrayOf(',', '}', ']')) i++
                    val token = source.substring(start, i)
                    if (!Regex("^(true|false|null|-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?)$").matches(token)) reject("QX_BRIDGE_V2_ENVELOPE_INVALID")
                }
            }
        }
    }
}
