package com.ali.qx

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.CancellationException

class AndroidProviderBrokerTest {
    @Test
    fun approvedRequestLoadsCredentialOnlyAfterConsentAndUsesInjectedTransport() {
        var credentialReads = 0
        var capturedCredential: String? = null
        var captured: ProviderTransportRequest? = null
        var reviewed: ProviderConsentReview? = null
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                captured = request
                capturedCredential = String(request.credential)
                ProviderTransportResponse(request.providerId, request.modelId, "رد تجريبي")
            }
        )

        val result = broker.execute(proposal(), ProviderConsentAuthorizer { review ->
            reviewed = review
            assertEquals(0, credentialReads)
            ProviderConsentGrant(review.requestId, review.payloadDigest, true)
        })

        assertEquals(1, credentialReads)
        assertEquals("provider-a", reviewed?.providerId)
        assertEquals("hello QX", reviewed?.messages?.single()?.content)
        assertEquals("test-secret", capturedCredential)
        assertTrue(captured?.credential?.all { it == '\u0000' } == true)
        assertEquals("رد تجريبي", result.text)
        assertEquals(result.requestId, captured?.requestId)
    }

    @Test
    fun denialNeverReadsCredentialOrCallsTransport() {
        var credentialReads = 0
        var transportCalls = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "test-secret".toCharArray() },
            transport = ProviderTransport { _, _ ->
                transportCalls++
                error("transport must not run")
            }
        )

        assertThrows(SecurityException::class.java) {
            broker.execute(proposal(), ProviderConsentAuthorizer {
                ProviderConsentGrant(it.requestId, it.payloadDigest, false)
            })
        }
        assertEquals(0, credentialReads)
        assertEquals(0, transportCalls)
    }

    @Test
    fun mismatchedConsentGrantIsRejectedBeforeCredentialRead() {
        var credentialReads = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )

        assertThrows(SecurityException::class.java) {
            broker.execute(proposal(), ProviderConsentAuthorizer {
                ProviderConsentGrant("different-request-id", it.payloadDigest, true)
            })
        }
        assertEquals(0, credentialReads)
    }

    @Test
    fun changedPayloadWithOldDigestIsRejectedBeforeConsent() {
        var consentCalls = 0
        val original = proposal()
        val changed = original.copy(messages = listOf(ProviderBrokerMessage("user", "changed")))
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )

        assertThrows(IllegalArgumentException::class.java) {
            broker.execute(changed, ProviderConsentAuthorizer {
                consentCalls++
                ProviderConsentGrant(it.requestId, it.payloadDigest, true)
            })
        }
        assertEquals(0, consentCalls)
    }

    @Test
    fun changedOutputTokenCeilingWithOldDigestIsRejectedBeforeConsent() {
        var consentCalls = 0
        val original = proposal()
        val changed = original.copy(maxCompletionTokens = 255)
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )
        assertThrows(IllegalArgumentException::class.java) {
            broker.execute(changed, ProviderConsentAuthorizer {
                consentCalls++
                approving().requestConsent(it)
            })
        }
        assertEquals(0, consentCalls)
    }

    @Test
    fun missingCredentialFailsWithoutCallingTransport() {
        var transportCalls = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { null },
            transport = ProviderTransport { _, _ ->
                transportCalls++
                error("transport must not run")
            }
        )

        assertThrows(IllegalStateException::class.java) {
            broker.execute(proposal(), approving())
        }
        assertEquals(0, transportCalls)
    }

    @Test
    fun cancellationBeforeConsentPreventsConsentCredentialAndTransport() {
        var consentCalls = 0
        var credentialReads = 0
        var transportCalls = 0
        val cancellation = ProviderRequestCancellation().apply { cancel() }
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "test-secret".toCharArray() },
            transport = ProviderTransport { _, _ ->
                transportCalls++
                error("transport must not run")
            }
        )

        assertThrows(CancellationException::class.java) {
            broker.execute(proposal(), ProviderConsentAuthorizer {
                consentCalls++
                approving().requestConsent(it)
            }, cancellation)
        }
        assertEquals(0, consentCalls)
        assertEquals(0, credentialReads)
        assertEquals(0, transportCalls)
    }

    @Test
    fun responseByteLimitIsEnforcedAfterTransportReturns() {
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-secret".toCharArray() },
            transport = ProviderTransport { request, _ ->
                ProviderTransportResponse(request.providerId, request.modelId, "é".repeat(20))
            }
        )
        val limited = proposal().copy(maxResponseBytes = 10).withFreshDigest()

        assertThrows(IllegalArgumentException::class.java) {
            broker.execute(limited, approving())
        }
    }

    @Test
    fun mismatchedProviderResponseIdentityIsRejected() {
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-secret".toCharArray() },
            transport = ProviderTransport { _, _ ->
                ProviderTransportResponse("other-provider", "other-model", "unexpected")
            }
        )

        assertThrows(IllegalArgumentException::class.java) {
            broker.execute(proposal(), approving())
        }
    }

    @Test
    fun transportFailureIsRedacted() {
        val broker = AndroidProviderBroker(
            credentialLoader = { "do-not-leak-this-secret".toCharArray() },
            transport = ProviderTransport { _, _ -> error("secret and message must not escape") }
        )

        val error = assertThrows(IllegalStateException::class.java) {
            broker.execute(proposal(), approving())
        }
        assertEquals("QX_PROVIDER_TRANSPORT_FAILED", error.message)
        assertFalse(error.message.orEmpty().contains("secret"))
    }

    @Test
    fun cancellationDuringTransportIsPropagatedAndRequestCanBeRetried() {
        val cancellation = ProviderRequestCancellation()
        var calls = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-secret".toCharArray() },
            transport = ProviderTransport { request, token ->
                calls++
                if (calls == 1) {
                    token.cancel()
                    token.throwIfCancelled()
                }
                ProviderTransportResponse(request.providerId, request.modelId, "رد تجريبي")
            }
        )

        assertThrows(CancellationException::class.java) {
            broker.execute(proposal(), approving(), cancellation)
        }
        assertTrue(cancellation.isCancelled())
        // A fresh request ID can proceed; the cancelled request was released from the in-flight set.
        val next = proposal(requestId = "request_identifier_002")
        val result = broker.execute(next, approving())
        assertEquals("رد تجريبي", result.text)
        assertEquals(2, calls)
    }

    private fun approving() = ProviderConsentAuthorizer {
        ProviderConsentGrant(it.requestId, it.payloadDigest, true)
    }

    private fun proposal(requestId: String = "request_identifier_001"): ProviderBrokerProposal {
        val base = ProviderBrokerProposal(
            requestId = requestId,
            providerId = "provider-a",
            modelId = "model-test",
            messages = listOf(ProviderBrokerMessage("user", "hello QX")),
            dataSummary = "سيتم إرسال رسالة واحدة فقط إلى المزوّد المحدد.",
            timeoutMs = 10_000,
            maxResponseBytes = 1024,
            payloadDigest = ""
        )
        return base.withFreshDigest()
    }

    private fun ProviderBrokerProposal.withFreshDigest(): ProviderBrokerProposal =
        copy(payloadDigest = digest(this))

    private fun digest(proposal: ProviderBrokerProposal): String {
        val messages = JSONArray()
        proposal.messages.forEach { messages.put(
            JSONObject().put("role", it.role).put("content", it.content)
        ) }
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
        else -> error("unsupported JSON value")
    }

    @Test
    fun cancellationCallbacksRunOnceAndLateRegistrationsRunImmediately() {
        val cancellation = ProviderRequestCancellation()
        var callbacks = 0
        cancellation.onCancel { callbacks++ }
        cancellation.cancel()
        cancellation.cancel()
        assertEquals(1, callbacks)

        cancellation.onCancel { callbacks++ }
        assertEquals(2, callbacks)
        assertTrue(cancellation.isCancelled())
    }

}
