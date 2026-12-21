package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.MessageDigest

class AndroidProviderBridgeDispatcherTest {
    @Test
    fun validProposalPassesThroughConsentBrokerAndReturnsBoundResponse() {
        var reviewedRequestId: String? = null
        var credentialReads = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                ProviderTransportResponse(request.providerId, request.modelId, "رد محلي تجريبي")
            }
        )
        val dispatcher = AndroidProviderBridgeDispatcher(
            broker,
            ProviderConsentAuthorizer { review ->
                reviewedRequestId = review.requestId
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
        )

        val response = dispatcher.dispatch(proposalEnvelope())
        val payload = response.getJSONObject("payload")
        assertEquals("provider_response", response.getString("operation"))
        assertEquals("request_identifier_001", response.getString("requestId"))
        assertEquals("request_identifier_001", reviewedRequestId)
        assertEquals(1, credentialReads)
        assertEquals("provider-a", payload.getString("providerId"))
        assertEquals("model-test", payload.getString("modelId"))
        assertEquals("رد محلي تجريبي", payload.getString("text"))
        assertEquals(proposalDigest(), payload.getString("payloadDigest"))
        assertTrue(AssistantBridgeProtocol.validate(response))
    }

    @Test
    fun consentDenialStopsDispatchBeforeCredentialRead() {
        var credentialReads = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "test-secret".toCharArray() },
            transport = ProviderTransport { _, _ -> error("must not execute") }
        )
        val dispatcher = AndroidProviderBridgeDispatcher(
            broker,
            ProviderConsentAuthorizer {
                ProviderConsentGrant(it.requestId, it.payloadDigest, false)
            }
        )

        assertThrows(SecurityException::class.java) {
            dispatcher.dispatch(proposalEnvelope())
        }
        assertEquals(0, credentialReads)
    }

    @Test
    fun rejectsNonProposalOperationsAndInvalidDigests() {
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                ProviderTransportResponse(request.providerId, request.modelId, "unused")
            }
        )
        val dispatcher = AndroidProviderBridgeDispatcher(broker, ProviderConsentAuthorizer {
            ProviderConsentGrant(it.requestId, it.payloadDigest, true)
        })

        assertThrows(IllegalArgumentException::class.java) {
            dispatcher.dispatch(JSONObject()
                .put("protocol", AssistantBridgeProtocol.PROTOCOL)
                .put("requestId", "request_identifier_001")
                .put("operation", "status")
                .put("payload", JSONObject()))
        }
        val invalid = proposalEnvelope()
        invalid.getJSONObject("payload").put("payloadDigest", "0".repeat(64))
        assertThrows(IllegalArgumentException::class.java) { dispatcher.dispatch(invalid) }
    }

    private fun proposalEnvelope(): JSONObject {
        val messages = JSONArray().put(
            JSONObject().put("role", "user").put("content", "hello QX")
        )
        val limits = JSONObject()
            .put("timeoutMs", 10_000)
            .put("maxResponseBytes", 1024)
            .put("maxCompletionTokens", 256)
        val core = JSONObject()
            .put("providerId", "provider-a")
            .put("modelId", "model-test")
            .put("messages", messages)
            .put("dataSummary", "سيتم إرسال رسالة واحدة فقط إلى المزوّد المحدد.")
            .put("limits", limits)
        return JSONObject()
            .put("protocol", AssistantBridgeProtocol.PROTOCOL)
            .put("requestId", "request_identifier_001")
            .put("operation", "provider_request")
            .put("payload", JSONObject(core.toString())
                .put("payloadDigest", digest(core)))
    }

    private fun proposalDigest(): String {
        val messages = JSONArray().put(
            JSONObject().put("role", "user").put("content", "hello QX")
        )
        val core = JSONObject()
            .put("providerId", "provider-a")
            .put("modelId", "model-test")
            .put("messages", messages)
            .put("dataSummary", "سيتم إرسال رسالة واحدة فقط إلى المزوّد المحدد.")
            .put("limits", JSONObject()
                .put("timeoutMs", 10_000)
                .put("maxResponseBytes", 1024)
                .put("maxCompletionTokens", 256))
        return digest(core)
    }

    private fun digest(value: JSONObject): String =
        MessageDigest.getInstance("SHA-256")
            .digest(canonical(value).toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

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
        else -> error("unsupported JSON value")
    }
}
