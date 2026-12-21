package com.ali.qx

import android.content.Context
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

internal fun interface AssistantTextBridge {
    fun exchange(envelope: JSONObject, cancellation: ProviderRequestCancellation?): JSONObject
}

/** Process-local identity changes on every Android process start. */
internal object AssistantProcessIdentity {
    val marker: String = UUID.randomUUID().toString()
    fun bootMarker(context: Context): String {
        val count = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
        check(count >= 0) { "QX_ASSISTANT_BOOT_MARKER_UNAVAILABLE" }
        return count.toString()
    }
}

/**
 * Offline/test-injectable D3 orchestration. Production must not construct this with a transport
 * until a separately approved provider transport and provider activation phase exists.
 */
internal class AssistantConversationCoordinator(
    private val store: AssistantConversationStore,
    private val textBridge: AssistantTextBridge,
    private val broker: AndroidProviderBroker?,
    private val consentAuthorizer: ProviderConsentAuthorizer?,
    private val processMarker: String,
    private val bootMarker: String,
    private val now: () -> Long = { System.currentTimeMillis() }
) {
    init {
        val pending = store.loadSnapshot().pending
        if (pending != null && pending.state !in TERMINAL_STATES &&
            (pending.processMarker != processMarker || pending.bootMarker != bootMarker)) {
            store.updatePendingRequest(pending.requestId, pending.proposalDigest, "cancelled")
        }
    }

    private val cancellations = ConcurrentHashMap<String, ProviderRequestCancellation>()

    /**
     * Local-only UI path: validates and records the V2 prepare handshake without a provider,
     * consent prompt, credential read, or transport invocation. It never creates an assistant reply.
     */
    fun prepareLocalOnly(
        messages: List<ProviderBrokerMessage>,
        cancellation: ProviderRequestCancellation? = null
    ): AssistantConversationSnapshot {
        cancellation?.throwIfCancelled()
        require(messages.isNotEmpty() && messages.size <= 6) { "QX_ASSISTANT_REQUEST_INVALID" }
        require(messages.all { it.role in setOf("user", "assistant") && it.content.isNotBlank() && it.content.length <= 20_000 }) {
            "QX_ASSISTANT_REQUEST_INVALID"
        }
        require(processMarker.isNotBlank() && bootMarker.isNotBlank())
        val requestId = AssistantBridgeV2Protocol.createRequestId()
        val messageArray = JSONArray()
        messages.forEach { message ->
            messageArray.put(JSONObject().put("role", message.role).put("content", message.content))
        }
        val prepare = JSONObject()
            .put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
            .put("requestId", requestId)
            .put("operation", "prepare")
            .put("payload", JSONObject()
                .put("messages", messageArray)
                .put("providerId", "unconfigured")
                .put("modelId", "unconfigured")
                .put("dataSummary", "لا توجد بيانات إضافية خارج الرسائل المحددة.")
                .put("limits", JSONObject().put("timeoutMs", 30_000).put("maxResponseBytes", 8192)))
        AssistantBridgeV2Protocol.validate(prepare)
        val proposal = textBridge.exchange(prepare, cancellation)
        cancellation?.throwIfCancelled()
        AssistantBridgeV2Protocol.validate(proposal, now())
        check(proposal.optString("operation") == "provider_request" &&
            proposal.optString("requestId") == requestId) { "QX_ASSISTANT_PROPOSAL_IDENTITY_MISMATCH" }
        val payload = proposal.getJSONObject("payload")
        check(payload.getString("providerId") == "unconfigured" &&
            payload.getString("modelId") == "unconfigured" &&
            payload.getJSONArray("messages").toString() == messageArray.toString()) {
            "QX_ASSISTANT_PROPOSAL_CONTENT_MISMATCH"
        }
        val limits = payload.getJSONObject("limits")
        val pending = AssistantPendingRequest(
            requestId = requestId,
            providerId = payload.getString("providerId"),
            modelId = payload.getString("modelId"),
            messages = messages.toList(),
            dataSummary = payload.getString("dataSummary"),
            timeoutMs = limits.getInt("timeoutMs"),
            maxResponseBytes = limits.getInt("maxResponseBytes"),
            proposalDigest = payload.getString("proposalDigest"),
            createdAtEpochMs = payload.getLong("createdAtEpochMs"),
            expiresAtEpochMs = payload.getLong("expiresAtEpochMs"),
            state = "prepared",
            processMarker = processMarker,
            bootMarker = bootMarker
        )
        store.beginPendingRequest(pending)
        return try {
            cancellation?.throwIfCancelled()
            store.updatePendingRequest(requestId, pending.proposalDigest, "failed")
            store.loadSnapshot()
        } catch (error: Exception) {
            val current = runCatching { store.loadSnapshot().pending }.getOrNull()
            if (current?.requestId == requestId && current.state !in TERMINAL_STATES) {
                runCatching { store.updatePendingRequest(requestId, pending.proposalDigest, "cancelled") }
            }
            throw error
        }
    }

    fun execute(
        messages: List<ProviderBrokerMessage>,
        providerId: String,
        modelId: String,
        dataSummary: String = "",
        cancellation: ProviderRequestCancellation = ProviderRequestCancellation(),
        providerGuard: () -> Unit = {}
    ): List<AssistantMessage> {
        require(processMarker.isNotBlank() && bootMarker.isNotBlank())
        val activeBroker = checkNotNull(broker) { "QX_PROVIDER_DISABLED" }
        val activeConsentAuthorizer = checkNotNull(consentAuthorizer) { "QX_PROVIDER_DISABLED" }
        val requestId = AssistantBridgeV2Protocol.createRequestId()
        val messageArray = JSONArray()
        messages.forEach { message ->
            messageArray.put(JSONObject().put("role", message.role).put("content", message.content))
        }
        val prepare = JSONObject()
            .put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
            .put("requestId", requestId)
            .put("operation", "prepare")
            .put("payload", JSONObject()
                .put("messages", messageArray)
                .put("providerId", providerId)
                .put("modelId", modelId)
                .put("dataSummary", dataSummary)
                .put("limits", JSONObject().put("timeoutMs", 30_000).put("maxResponseBytes", 8192)))
        AssistantBridgeV2Protocol.validate(prepare)
        val proposalEnvelope = textBridge.exchange(prepare, null)
        AssistantBridgeV2Protocol.validate(proposalEnvelope, now())
        check(proposalEnvelope.optString("operation") == "provider_request" &&
            proposalEnvelope.optString("requestId") == requestId) { "QX_ASSISTANT_PROPOSAL_IDENTITY_MISMATCH" }
        val payload = proposalEnvelope.getJSONObject("payload")
        check(payload.getString("providerId") == providerId && payload.getString("modelId") == modelId)
        check(payload.getJSONArray("messages").toString() == messageArray.toString())
        check(payload.getJSONObject("limits").getInt("maxResponseBytes") == 8192)
        val limits = payload.getJSONObject("limits")
        val digest = payload.getString("proposalDigest")
        val pendingMessages = (0 until payload.getJSONArray("messages").length()).map { index ->
            val item = payload.getJSONArray("messages").getJSONObject(index)
            ProviderBrokerMessage(item.getString("role"), item.getString("content"))
        }
        val created = payload.getLong("createdAtEpochMs")
        val expires = payload.getLong("expiresAtEpochMs")
        val pending = AssistantPendingRequest(
            requestId, providerId, modelId, pendingMessages, payload.getString("dataSummary"),
            limits.getInt("timeoutMs"), limits.getInt("maxResponseBytes"), digest, created, expires,
            "prepared", processMarker, bootMarker
        )
        store.beginPendingRequest(pending)
        check(cancellations.putIfAbsent(requestId, cancellation) == null)
        try {
            providerGuard()
            ensureCurrent(requestId, digest)
            store.updatePendingRequest(requestId, digest, "awaiting_consent")
            val proposal = ProviderBrokerProposal(
                requestId, providerId, modelId, pendingMessages, pending.dataSummary,
                pending.timeoutMs, pending.maxResponseBytes, digest, v2Validated = true
            )
            val stateAwareAuthorizer = ProviderConsentAuthorizer { review ->
                val grant = activeConsentAuthorizer.requestConsent(review)
                if (grant?.approved == true && grant.requestId == requestId && grant.payloadDigest == digest) {
                    providerGuard()
                    ensureCurrent(requestId, digest)
                    store.updatePendingRequest(requestId, digest, "running")
                } else {
                    store.updatePendingRequest(requestId, digest, "denied")
                }
                grant
            }
            val result = activeBroker.execute(proposal, stateAwareAuthorizer, cancellation) {
                providerGuard()
                ensureCurrent(requestId, digest)
            }
            providerGuard()
            ensureCurrent(requestId, digest)
            val responsePayload = JSONObject()
                .put("providerId", result.providerId)
                .put("modelId", result.modelId)
                .put("proposalDigest", digest)
                .put("text", result.text)
                .put("receivedAtEpochMs", now())
            responsePayload.put("responseDigest",
                AssistantBridgeV2Protocol.responseDigest(requestId, responsePayload))
            val responseEnvelope = JSONObject()
                .put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
                .put("requestId", requestId)
                .put("operation", "provider_response")
                .put("payload", responsePayload)
            AssistantBridgeV2Protocol.validate(responseEnvelope, now())
            store.updatePendingRequest(requestId, digest, "running", result.text, responsePayload.getString("responseDigest"))

            val resumeEnvelope = JSONObject()
                .put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
                .put("requestId", requestId)
                .put("operation", "resume")
                .put("payload", JSONObject()
                    .put("proposalDigest", digest)
                    .put("responseDigest", responsePayload.getString("responseDigest"))
                    .put("text", result.text))
            AssistantBridgeV2Protocol.validate(resumeEnvelope)
            val resumed = textBridge.exchange(resumeEnvelope, cancellation)
            check(resumed.optString("requestId") == requestId &&
                resumed.optString("operation") == "resume") { "QX_ASSISTANT_RESUME_IDENTITY_MISMATCH" }
            providerGuard()
            val message = resumed.getJSONObject("result")
            check(message.optString("role") == "assistant" && message.optString("content") == result.text) {
                "QX_ASSISTANT_RESUME_TEXT_MISMATCH"
            }
            ensureCurrent(requestId, digest)
            return store.completePendingRequest(
                requestId, digest, result.text, responsePayload.getString("responseDigest"),
                processMarker, bootMarker, now()
            )
        } catch (error: Exception) {
            val current = runCatching { store.loadSnapshot().pending }.getOrNull()
            if (current?.requestId == requestId && current.state !in TERMINAL_STATES) {
                val terminal = if (cancellation.isCancelled()) "cancelled" else "failed"
                runCatching { store.updatePendingRequest(requestId, digest, terminal) }
            }
            throw error
        } finally {
            cancellations.remove(requestId)
        }
    }

    fun cancelActive(): Int {
        val activeIds = cancellations.keys.toList()
        return activeIds.count { cancel(it) }
    }

    fun cancel(requestId: String): Boolean {
        val cancellation = cancellations[requestId]
        cancellation?.cancel()
        val pending = runCatching { store.loadSnapshot().pending }.getOrNull() ?: return false
        if (pending.requestId != requestId || pending.state in TERMINAL_STATES) return false
        store.updatePendingRequest(requestId, pending.proposalDigest, "cancelled")
        return true
    }

    private fun ensureCurrent(requestId: String, digest: String) {
        val pending = store.loadSnapshot().pending ?: error("QX_ASSISTANT_PENDING_REQUEST_MISSING")
        check(pending.requestId == requestId && pending.proposalDigest == digest &&
            pending.processMarker == processMarker && pending.bootMarker == bootMarker) {
            "QX_ASSISTANT_PENDING_REQUEST_STALE"
        }
        check(now() < pending.expiresAtEpochMs) { "QX_BRIDGE_V2_REQUEST_EXPIRED" }
    }

    private companion object {
        val TERMINAL_STATES = setOf("completed", "denied", "cancelled", "expired", "failed")
    }
}
