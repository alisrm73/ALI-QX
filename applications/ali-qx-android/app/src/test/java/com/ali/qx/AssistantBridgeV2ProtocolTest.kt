package com.ali.qx

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class AssistantBridgeV2ProtocolTest {
    private val fixtureText by lazy {
        javaClass.getResourceAsStream("/assistant-bridge-v2-fixtures.json")!!
            .bufferedReader(Charsets.UTF_8).use { it.readText() }
    }
    private val fixture by lazy { JSONObject(fixtureText) }
    private val requestId get() = fixture.getString("requestId")

    private fun envelope(operation: String, payload: JSONObject, id: String = requestId) = JSONObject()
        .put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
        .put("requestId", id)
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

    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

    @Test fun matchesSharedProposalAndResponseGoldenFramesAndDigests() {
        val proposal = fixture.getJSONObject("proposal")
        assertEquals(fixture.getString("proposalFrameHex"), hex(AssistantBridgeV2Protocol.proposalFrame(requestId, proposal)))
        assertEquals(proposal.getString("proposalDigest"), AssistantBridgeV2Protocol.proposalDigest(requestId, proposal))
        val response = fixture.getJSONObject("response")
        assertEquals(fixture.getString("responseFrameHex"), hex(AssistantBridgeV2Protocol.responseFrame(requestId, response)))
        assertEquals(response.getString("responseDigest"), AssistantBridgeV2Protocol.responseDigest(requestId, response))
    }

    @Test fun acceptsPrepareAndProviderRequest() {
        val proposal = fixture.getJSONObject("proposal")
        val prepare = JSONObject()
            .put("providerId", proposal.getString("providerId"))
            .put("modelId", proposal.getString("modelId"))
            .put("messages", proposal.getJSONArray("messages"))
            .put("dataSummary", proposal.getString("dataSummary"))
            .put("limits", proposal.getJSONObject("limits"))
        assertTrue(AssistantBridgeV2Protocol.validate(envelope("prepare", JSONObject().put("messages", prepare.getJSONArray("messages"))
            .put("providerId", prepare.getString("providerId")).put("modelId", prepare.getString("modelId"))
            .put("dataSummary", prepare.getString("dataSummary")).put("limits", prepare.getJSONObject("limits")))))
        assertTrue(AssistantBridgeV2Protocol.validate(envelope("provider_request", proposal)))
    }

    @Test fun acceptsResponseResumeCancelAndStatus() {
        val response = fixture.getJSONObject("response")
        assertTrue(AssistantBridgeV2Protocol.validate(envelope("provider_response", response)))
        assertTrue(AssistantBridgeV2Protocol.validate(envelope("resume", JSONObject()
            .put("proposalDigest", response.getString("proposalDigest"))
            .put("responseDigest", response.getString("responseDigest"))
            .put("text", response.getString("text")))))
        assertTrue(AssistantBridgeV2Protocol.validate(envelope("cancel", JSONObject().put("reason", "user_cancelled"))))
        assertTrue(AssistantBridgeV2Protocol.validate(envelope("status", JSONObject().put("queryNonce", "0123456789abcdef"))))
    }

    @Test fun createsCanonicalRandomRequestIds() {
        val id = AssistantBridgeV2Protocol.createRequestId()
        assertTrue(Regex("^[A-Za-z0-9_-]{43}$").matches(id))
        assertNotEquals(id, AssistantBridgeV2Protocol.createRequestId())
    }

    @Test fun rejectsDuplicateJsonKeysBeforeJSONObjectParsing() {
        val raw = """{"protocol":"qx-assistant-bridge-v2","requestId":"$requestId","operation":"status","payload":{"queryNonce":"0123456789abcdef","queryNonce":"fedcba9876543210"}}"""
        expectCode("QX_BRIDGE_V2_DUPLICATE_JSON_KEY") { AssistantBridgeV2Protocol.validateJson(raw) }
        val duplicateRoot = """{"protocol":"qx-assistant-bridge-v2","protocol":"qx-assistant-bridge-v2","requestId":"$requestId","operation":"status","payload":{"queryNonce":"0123456789abcdef"}}"""
        expectCode("QX_BRIDGE_V2_DUPLICATE_JSON_KEY") { AssistantBridgeV2Protocol.validateJson(duplicateRoot) }
    }

    @Test fun rejectsAlteredProposalResponseAndUnsupportedFields() {
        val proposal = JSONObject(fixture.getJSONObject("proposal").toString())
        proposal.getJSONArray("messages").getJSONObject(0).put("content", "tampered")
        expectCode("QX_BRIDGE_V2_DIGEST_MISMATCH") { AssistantBridgeV2Protocol.validate(envelope("provider_request", proposal)) }
        val response = JSONObject(fixture.getJSONObject("response").toString()).put("text", "tampered")
        expectCode("QX_BRIDGE_V2_DIGEST_MISMATCH") { AssistantBridgeV2Protocol.validate(envelope("provider_response", response)) }
        expectCode("QX_BRIDGE_V2_FIELD_NOT_ALLOWED") {
            AssistantBridgeV2Protocol.validate(envelope("cancel", JSONObject().put("reason", "user_cancelled").put("apiKey", "secret")))
        }
    }

    @Test fun rejectsExpiredRequestsAndClockRollback() {
        val proposal = fixture.getJSONObject("proposal")
        expectCode("QX_BRIDGE_V2_REQUEST_EXPIRED") {
            AssistantBridgeV2Protocol.validate(envelope("provider_request", proposal), proposal.getLong("expiresAtEpochMs"))
        }
        expectCode("QX_BRIDGE_V2_TIME_INVALID") {
            AssistantBridgeV2Protocol.validate(envelope("provider_request", proposal), proposal.getLong("createdAtEpochMs") - 5001)
        }
    }

    @Test fun enforcesLifecycleAndTerminalImmutability() {
        assertTrue(AssistantBridgeV2Protocol.validateTransition("prepared", "awaiting_consent"))
        assertTrue(AssistantBridgeV2Protocol.validateTransition("awaiting_consent", "running"))
        assertTrue(AssistantBridgeV2Protocol.validateTransition("running", "completed"))
        expectCode("QX_BRIDGE_V2_STATE_INVALID") { AssistantBridgeV2Protocol.validateTransition("completed", "running") }
        expectCode("QX_BRIDGE_V2_STATE_INVALID") { AssistantBridgeV2Protocol.validateTransition("prepared", "completed") }
        assertTrue(AssistantBridgeV2Protocol.isTerminal("completed"))
        assertFalse(AssistantBridgeV2Protocol.isTerminal("running"))
    }
}


    @Test fun rejectsDuplicateRequestIdsAsReplayOrConflict() {
        val digest = fixture.getJSONObject("proposal").getString("proposalDigest")
        assertTrue(AssistantBridgeV2Protocol.assertRequestIsNew(requestId, digest))
        expectCode("QX_BRIDGE_V2_REQUEST_REPLAYED") {
            AssistantBridgeV2Protocol.assertRequestIsNew(requestId, digest, requestId, digest)
        }
        expectCode("QX_BRIDGE_V2_REQUEST_CONFLICT") {
            AssistantBridgeV2Protocol.assertRequestIsNew(requestId, "f".repeat(64), requestId, digest)
        }
    }
