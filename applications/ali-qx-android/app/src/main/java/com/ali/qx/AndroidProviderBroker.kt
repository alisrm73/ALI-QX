package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.CancellationException
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean

internal data class ProviderBrokerMessage(
    val role: String,
    val content: String
)

internal data class ProviderBrokerProposal(
    val requestId: String,
    val providerId: String,
    val modelId: String,
    val messages: List<ProviderBrokerMessage>,
    val dataSummary: String,
    val timeoutMs: Int,
    val maxResponseBytes: Int,
    val payloadDigest: String,
    val endpointIdentity: String? = null,
    val maxCompletionTokens: Int = 256,
    val v2Validated: Boolean = false
)

internal data class ProviderConsentReview(
    val requestId: String,
    val providerId: String,
    val modelId: String,
    val messages: List<ProviderBrokerMessage>,
    val dataSummary: String,
    val timeoutMs: Int,
    val maxResponseBytes: Int,
    val payloadDigest: String,
    val endpointIdentity: String? = null,
    val maxCompletionTokens: Int = 256
)

internal data class ProviderConsentGrant(
    val requestId: String,
    val payloadDigest: String,
    val approved: Boolean
)

internal data class ProviderTransportRequest(
    val requestId: String,
    val providerId: String,
    val modelId: String,
    val messages: List<ProviderBrokerMessage>,
    val credential: CharArray,
    val timeoutMs: Int,
    val maxResponseBytes: Int,
    val endpointIdentity: String? = null,
    val maxCompletionTokens: Int = 256
)

internal data class ProviderTransportResponse(
    val providerId: String,
    val modelId: String,
    val text: String
)

internal data class ProviderBrokerResult(
    val requestId: String,
    val providerId: String,
    val modelId: String,
    val text: String,
    val responseBytes: Int
)

internal fun interface ProviderConsentAuthorizer {
    /** Must display the exact review content and return a grant bound to its request ID and digest. */
    fun requestConsent(review: ProviderConsentReview): ProviderConsentGrant?
}

internal fun interface ProviderTransport {
    /** Validate the consented endpoint against the immutable trusted descriptor before credentials are read. */
    fun validateEndpoint(providerId: String, endpointIdentity: String?) = Unit

    /** Implementations must enforce timeout, cancellation, HTTPS policy, and streaming byte limits. */
    fun execute(request: ProviderTransportRequest, cancellation: ProviderRequestCancellation): ProviderTransportResponse
}

internal class ProviderRequestCancellation {
    private val cancelled = AtomicBoolean(false)
    private val callbacks = CopyOnWriteArrayList<() -> Unit>()

    fun cancel() {
        if (cancelled.compareAndSet(false, true)) {
            callbacks.forEach { callback -> runCatching { callback() } }
            callbacks.clear()
        }
    }

    fun onCancel(callback: () -> Unit) {
        if (cancelled.get()) {
            callback()
            return
        }
        callbacks.add(callback)
        if (cancelled.get() && callbacks.remove(callback)) callback()
    }

    fun isCancelled(): Boolean = cancelled.get()

    fun throwIfCancelled() {
        if (isCancelled()) throw CancellationException("QX_PROVIDER_REQUEST_CANCELLED")
    }
}

/**
 * Provider-neutral broker coordinator.
 *
 * This phase intentionally supplies no production network transport. Tests inject an in-memory
 * fake. Credentials are read only after request validation and exact per-request consent, and
 * are passed only to the injected transport—not to Termux, MCP, QX Core, or conversation storage.
 */
internal class AndroidProviderBroker(
    private val credentialLoader: (String) -> CharArray?,
    private val transport: ProviderTransport
) {
    private val activeRequests = mutableSetOf<String>()

    @Synchronized
    fun execute(
        proposal: ProviderBrokerProposal,
        authorizer: ProviderConsentAuthorizer,
        cancellation: ProviderRequestCancellation = ProviderRequestCancellation(),
        beforeTransport: () -> Unit = {}
    ): ProviderBrokerResult {
        validateProposal(proposal)
        check(activeRequests.add(proposal.requestId)) { "QX_PROVIDER_REQUEST_ALREADY_ACTIVE" }
        try {
            cancellation.throwIfCancelled()

            val review = ProviderConsentReview(
                requestId = proposal.requestId,
                providerId = proposal.providerId,
                modelId = proposal.modelId,
                messages = proposal.messages.toList(),
                dataSummary = proposal.dataSummary,
                timeoutMs = proposal.timeoutMs,
                maxResponseBytes = proposal.maxResponseBytes,
                payloadDigest = proposal.payloadDigest,
                endpointIdentity = proposal.endpointIdentity,
                maxCompletionTokens = proposal.maxCompletionTokens
            )
            transport.validateEndpoint(proposal.providerId, proposal.endpointIdentity)
            val grant = authorizer.requestConsent(review)
                ?: throw SecurityException("QX_PROVIDER_CONSENT_REQUIRED")
            cancellation.throwIfCancelled()
            if (!grant.approved || grant.requestId != proposal.requestId ||
                grant.payloadDigest != proposal.payloadDigest) {
                throw SecurityException("QX_PROVIDER_CONSENT_NOT_GRANTED")
            }

            beforeTransport()
            // Do not touch the credential store until the exact proposal has been approved.
            val credential = credentialLoader(proposal.providerId)
                ?: throw IllegalStateException("QX_PROVIDER_CREDENTIAL_UNAVAILABLE")
            try {
                require(credential.isNotEmpty()) { "QX_PROVIDER_CREDENTIAL_UNAVAILABLE" }
                cancellation.throwIfCancelled()
                beforeTransport()
                val response = try {
                    transport.execute(
                        ProviderTransportRequest(
                            requestId = proposal.requestId,
                            providerId = proposal.providerId,
                            modelId = proposal.modelId,
                            messages = proposal.messages.toList(),
                            credential = credential,
                            timeoutMs = proposal.timeoutMs,
                            maxResponseBytes = proposal.maxResponseBytes,
                            endpointIdentity = proposal.endpointIdentity,
                            maxCompletionTokens = proposal.maxCompletionTokens
                        ),
                        cancellation
                    )
                } catch (error: CancellationException) {
                    throw error
                } catch (error: java.util.concurrent.TimeoutException) {
                    throw error
                } catch (_: Exception) {
                    throw IllegalStateException("QX_PROVIDER_TRANSPORT_FAILED")
                }
                cancellation.throwIfCancelled()
                require(response.providerId == proposal.providerId &&
                    response.modelId == proposal.modelId) {
                    "QX_PROVIDER_RESPONSE_IDENTITY_MISMATCH"
                }
                require(response.text.isNotEmpty() &&
                    response.text.length <= AssistantBridgeProtocol.MAX_MESSAGE_CHARS) {
                    "QX_PROVIDER_RESPONSE_INVALID"
                }
                val responseBytes = response.text.toByteArray(StandardCharsets.UTF_8).size
                require(responseBytes <= proposal.maxResponseBytes &&
                    responseBytes <= AssistantBridgeProtocol.MAX_RESPONSE_BYTES) {
                    "QX_PROVIDER_RESPONSE_TOO_LARGE"
                }
                return ProviderBrokerResult(
                    requestId = proposal.requestId,
                    providerId = proposal.providerId,
                    modelId = proposal.modelId,
                    text = response.text,
                    responseBytes = responseBytes
                )
            } finally {
                credential.fill('\u0000')
            }
        } finally {
            activeRequests.remove(proposal.requestId)
        }
    }

    private fun validateProposal(proposal: ProviderBrokerProposal) {
        require(REQUEST_ID.matches(proposal.requestId)) { "QX_PROVIDER_REQUEST_INVALID" }
        require(PROVIDER_ID.matches(proposal.providerId)) { "QX_PROVIDER_REQUEST_INVALID" }
        require(proposal.modelId.isNotBlank() && proposal.modelId.length <= 120) {
            "QX_PROVIDER_REQUEST_INVALID"
        }
        require(proposal.dataSummary.length <= 2000) { "QX_PROVIDER_REQUEST_INVALID" }
        require(proposal.timeoutMs in 1000..AssistantBridgeProtocol.MAX_TIMEOUT_MS) {
            "QX_PROVIDER_REQUEST_INVALID"
        }
        require(proposal.maxResponseBytes in 1..AssistantBridgeProtocol.MAX_RESPONSE_BYTES) {
            "QX_PROVIDER_REQUEST_INVALID"
        }
        require(proposal.maxCompletionTokens in 1..256) { "QX_PROVIDER_REQUEST_INVALID" }
        require(proposal.messages.isNotEmpty() &&
            proposal.messages.size <= AssistantBridgeProtocol.MAX_MESSAGES) {
            "QX_PROVIDER_REQUEST_INVALID"
        }
        proposal.messages.forEach { message ->
            require(message.role in setOf("user", "assistant") &&
                message.content.isNotEmpty() &&
                message.content.length <= AssistantBridgeProtocol.MAX_MESSAGE_CHARS) {
                "QX_PROVIDER_REQUEST_INVALID"
            }
        }
        require(DIGEST.matches(proposal.payloadDigest)) { "QX_PROVIDER_REQUEST_DIGEST_MISMATCH" }
        if (!proposal.v2Validated) {
            require(digestProposal(proposal) == proposal.payloadDigest) { "QX_PROVIDER_REQUEST_DIGEST_MISMATCH" }
        }
    }

    internal fun digestProposal(proposal: ProviderBrokerProposal): String {
        val messages = JSONArray()
        proposal.messages.forEach { message ->
            messages.put(JSONObject().put("role", message.role).put("content", message.content))
        }
        val payload = JSONObject()
            .put("providerId", proposal.providerId)
            .put("modelId", proposal.modelId)
            .put("messages", messages)
            .put("dataSummary", proposal.dataSummary)
            .apply { proposal.endpointIdentity?.let { put("endpointIdentity", it) } }
            .put("limits", JSONObject()
                .put("timeoutMs", proposal.timeoutMs)
                .put("maxResponseBytes", proposal.maxResponseBytes)
                .put("maxCompletionTokens", proposal.maxCompletionTokens))
        val canonical = canonical(payload).toByteArray(StandardCharsets.UTF_8)
        return MessageDigest.getInstance("SHA-256").digest(canonical)
            .joinToString("") { "%02x".format(it) }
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
        else -> throw IllegalArgumentException("QX_PROVIDER_REQUEST_INVALID")
    }

    companion object {
        private val REQUEST_ID = Regex("^[A-Za-z0-9_-]{16,80}$")
        private val PROVIDER_ID = Regex("^[a-z][a-z0-9._-]{0,79}$")
        private val DIGEST = Regex("^[a-f0-9]{64}$")
    }
}
