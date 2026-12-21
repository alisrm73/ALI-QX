package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/**
 * Local-only validator for qx-assistant-bridge-v1.
 * This class does not perform network I/O or hold provider credentials.
 */
internal object AssistantBridgeProtocol {
    const val PROTOCOL = "qx-assistant-bridge-v1"
    const val MAX_BYTES = 128 * 1024
    const val MAX_MESSAGES = 40
    const val MAX_MESSAGE_CHARS = 20_000
    const val MAX_RESPONSE_BYTES = 1024 * 1024
    const val MAX_TIMEOUT_MS = 60_000

    private val requestIdPattern = Regex("^[A-Za-z0-9_-]{16,80}$")
    private val providerIdPattern = Regex("^[a-z][a-z0-9._-]{0,79}$")
    private val operations = setOf("prepare", "provider_request", "provider_response", "cancel", "status")

    fun validate(envelope: JSONObject): Boolean {
        require(envelope.keys().asSequence().all { it in setOf("protocol", "requestId", "operation", "payload") }) {
            "QX_BRIDGE_FIELD_NOT_ALLOWED"
        }
        require(envelope.optString("protocol") == PROTOCOL) { "QX_BRIDGE_ENVELOPE_INVALID" }
        val requestId = envelope.optString("requestId")
        require(requestIdPattern.matches(requestId)) { "QX_BRIDGE_ENVELOPE_INVALID" }
        val operation = envelope.optString("operation")
        require(operation in operations) { "QX_BRIDGE_ENVELOPE_INVALID" }
        val payload = envelope.optJSONObject("payload")
            ?: throw IllegalArgumentException("QX_BRIDGE_PAYLOAD_INVALID")

        when (operation) {
            "prepare" -> {
                require(payload.keys().asSequence().all { it == "messages" }) { "QX_BRIDGE_FIELD_NOT_ALLOWED" }
                validateMessages(payload.optJSONArray("messages"))
            }
            "provider_request" -> {
                val allowed = setOf("providerId", "modelId", "messages", "dataSummary", "limits", "payloadDigest")
                require(payload.keys().asSequence().all { it in allowed }) { "QX_BRIDGE_FIELD_NOT_ALLOWED" }
                val providerId = payload.optString("providerId")
                val modelId = payload.optString("modelId")
                val summary = payload.optString("dataSummary")
                val limits = payload.optJSONObject("limits")
                    ?: throw IllegalArgumentException("QX_BRIDGE_PROVIDER_REQUEST_INVALID")
                require(providerIdPattern.matches(providerId) && modelId.isNotBlank() && modelId.length <= 120 &&
                    summary.length <= 2000) { "QX_BRIDGE_PROVIDER_REQUEST_INVALID" }
                require(limits.keys().asSequence().all { it in setOf("timeoutMs", "maxResponseBytes", "maxCompletionTokens") }) {
                    "QX_BRIDGE_PROVIDER_REQUEST_INVALID"
                }
                val timeout = limits.optInt("timeoutMs", -1)
                val responseBytes = limits.optInt("maxResponseBytes", -1)
                val completionTokens = limits.optInt("maxCompletionTokens", -1)
                require(timeout in 1000..MAX_TIMEOUT_MS && responseBytes in 1..MAX_RESPONSE_BYTES &&
                    completionTokens in 1..256) {
                    "QX_BRIDGE_PROVIDER_REQUEST_INVALID"
                }
                validateMessages(payload.optJSONArray("messages"))
                val digest = payload.optString("payloadDigest")
                require(Regex("^[a-f0-9]{64}$").matches(digest)) { "QX_BRIDGE_PROVIDER_REQUEST_INVALID" }
                val digestPayload = JSONObject()
                    .put("providerId", providerId)
                    .put("modelId", modelId)
                    .put("messages", payload.getJSONArray("messages"))
                    .put("dataSummary", summary)
                    .put("limits", limits)
                require(digest(digestPayload) == digest) { "QX_BRIDGE_DIGEST_MISMATCH" }
            }
            "provider_response" -> {
                val allowed = setOf("providerId", "modelId", "text", "payloadDigest")
                require(payload.keys().asSequence().all { it in allowed }) { "QX_BRIDGE_FIELD_NOT_ALLOWED" }
                require(providerIdPattern.matches(payload.optString("providerId")) &&
                    payload.optString("modelId").isNotBlank() && payload.optString("modelId").length <= 120 &&
                    payload.optString("text").length <= MAX_MESSAGE_CHARS &&
                    Regex("^[a-f0-9]{64}$").matches(payload.optString("payloadDigest"))) {
                    "QX_BRIDGE_PROVIDER_RESPONSE_INVALID"
                }
            }
            "cancel", "status" -> require(payload.length() == 0) { "QX_BRIDGE_FIELD_NOT_ALLOWED" }
        }

        val encodedBytes = envelope.toString().toByteArray(StandardCharsets.UTF_8).size
        require(encodedBytes <= MAX_BYTES) { "QX_BRIDGE_ENVELOPE_TOO_LARGE" }
        return true
    }

    private fun validateMessages(messages: JSONArray?) {
        require(messages != null && messages.length() in 1..MAX_MESSAGES) {
            "QX_BRIDGE_MESSAGES_INVALID"
        }
        for (index in 0 until messages.length()) {
            val message = messages.optJSONObject(index)
                ?: throw IllegalArgumentException("QX_BRIDGE_MESSAGE_INVALID")
            require(message.keys().asSequence().all { it in setOf("role", "content") } &&
                message.optString("role") in setOf("user", "assistant") &&
                message.optString("content").isNotEmpty() &&
                message.optString("content").length <= MAX_MESSAGE_CHARS) {
                "QX_BRIDGE_MESSAGE_INVALID"
            }
        }
    }

    private fun digest(value: JSONObject): String {
        val bytes = canonical(value).toByteArray(StandardCharsets.UTF_8)
        return MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    }

    private fun canonical(value: Any?): String = when (value) {
        null, JSONObject.NULL -> "null"
        is JSONObject -> value.keys().asSequence().toList().sorted().joinToString(
            prefix = "{", postfix = "}"
        ) { key -> JSONObject.quote(key) + ":" + canonical(value.get(key)) }
        is JSONArray -> (0 until value.length()).joinToString(prefix = "[", postfix = "]") {
            canonical(value.get(it))
        }
        is String -> JSONObject.quote(value)
        is Number, is Boolean -> value.toString()
        else -> throw IllegalArgumentException("QX_BRIDGE_PAYLOAD_INVALID")
    }
}
