package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject

/**
 * Converts a validated local-runtime provider proposal into a broker request and
 * returns a response envelope over the same local bridge contract.
 *
 * This dispatcher has no network implementation. Its broker transport is injected,
 * and every proposal still passes through the native per-request consent authorizer.
 */
internal class AndroidProviderBridgeDispatcher(
    private val broker: AndroidProviderBroker,
    private val consentAuthorizer: ProviderConsentAuthorizer
) {
    fun dispatch(envelope: JSONObject): JSONObject {
        AssistantBridgeProtocol.validate(envelope)
        require(envelope.optString("operation") == "provider_request") {
            "QX_BRIDGE_OPERATION_NOT_SUPPORTED"
        }

        val requestId = envelope.getString("requestId")
        val payload = envelope.getJSONObject("payload")
        val messagesJson = payload.getJSONArray("messages")
        val messages = (0 until messagesJson.length()).map { index ->
            val message = messagesJson.getJSONObject(index)
            ProviderBrokerMessage(
                role = message.getString("role"),
                content = message.getString("content")
            )
        }
        val limits = payload.getJSONObject("limits")
        val proposal = ProviderBrokerProposal(
            requestId = requestId,
            providerId = payload.getString("providerId"),
            modelId = payload.getString("modelId"),
            messages = messages,
            dataSummary = payload.getString("dataSummary"),
            timeoutMs = limits.getInt("timeoutMs"),
            maxResponseBytes = limits.getInt("maxResponseBytes"),
            maxCompletionTokens = limits.getInt("maxCompletionTokens"),
            payloadDigest = payload.getString("payloadDigest")
        )

        val result = broker.execute(proposal, consentAuthorizer)
        val response = JSONObject()
            .put("protocol", AssistantBridgeProtocol.PROTOCOL)
            .put("requestId", requestId)
            .put("operation", "provider_response")
            .put("payload", JSONObject()
                .put("providerId", result.providerId)
                .put("modelId", result.modelId)
                .put("text", result.text)
                .put("payloadDigest", proposal.payloadDigest))
        AssistantBridgeProtocol.validate(response)
        return response
    }
}
