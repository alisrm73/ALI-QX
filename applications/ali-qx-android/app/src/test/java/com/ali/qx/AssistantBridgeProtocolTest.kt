package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.security.MessageDigest

class AssistantBridgeProtocolTest {
    private val requestId = "12345678-1234-4234-8234-123456789abc"

    private fun envelope(operation: String, payload: JSONObject = JSONObject()) = JSONObject()
        .put("protocol", AssistantBridgeProtocol.PROTOCOL)
        .put("requestId", requestId)
        .put("operation", operation)
        .put("payload", payload)

    private fun expectCode(code: String, block: () -> Unit) {
        try {
            block()
            fail("Expected $code")
        } catch (error: IllegalArgumentException) {
            assertTrue(error.message.orEmpty().contains(code))
        }
    }

    @Test fun acceptsPrepareStatusAndCancel() {
        assertTrue(AssistantBridgeProtocol.validate(envelope("prepare", JSONObject().put(
            "messages", JSONArray().put(JSONObject().put("role", "user").put("content", "hello"))
        ))))
        assertTrue(AssistantBridgeProtocol.validate(envelope("status")))
        assertTrue(AssistantBridgeProtocol.validate(envelope("cancel")))
    }

    @Test fun rejectsUnknownProtocolAndOperation() {
        expectCode("QX_BRIDGE_ENVELOPE_INVALID") {
            AssistantBridgeProtocol.validate(envelope("status").put("protocol", "qx-assistant-bridge-v2"))
        }
        expectCode("QX_BRIDGE_ENVELOPE_INVALID") {
            AssistantBridgeProtocol.validate(envelope("execute"))
        }
    }

    @Test fun rejectsCredentialFieldsAndSystemMessages() {
        expectCode("QX_BRIDGE_FIELD_NOT_ALLOWED") {
            AssistantBridgeProtocol.validate(envelope("status").put("apiKey", "secret"))
        }
        expectCode("QX_BRIDGE_MESSAGE_INVALID") {
            AssistantBridgeProtocol.validate(envelope("prepare", JSONObject().put(
                "messages", JSONArray().put(JSONObject().put("role", "system").put("content", "no"))
            )))
        }
    }

    @Test fun validatesProviderRequestDigestAndLimits() {
        val messages = JSONArray().put(JSONObject().put("role", "user").put("content", "hello"))
        val limits = JSONObject().put("timeoutMs", 30000).put("maxResponseBytes", 1024 * 1024).put("maxCompletionTokens", 256)
        val core = JSONObject().put("providerId", "vendor.example").put("modelId", "model-1")
            .put("messages", messages).put("dataSummary", "One user message").put("limits", limits)
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(canonical(core).toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val payload = JSONObject(core.toString()).put("payloadDigest", digest)
        assertTrue(AssistantBridgeProtocol.validate(envelope("provider_request", payload)))
        expectCode("QX_BRIDGE_DIGEST_MISMATCH") {
            AssistantBridgeProtocol.validate(envelope("provider_request", JSONObject(payload.toString())
                .put("payloadDigest", "0".repeat(64))))
        }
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
        else -> error("unsupported")
    }
}
