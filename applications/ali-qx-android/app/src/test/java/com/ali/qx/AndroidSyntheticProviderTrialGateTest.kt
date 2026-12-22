package com.ali.qx

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidSyntheticProviderTrialGateTest {
    @Test
    fun previewContainsOnlyFixedSyntheticPromptAndAllSafetyDisclosure() {
        val preview = AndroidSyntheticProviderTrialGate().prepare()
        assertTrue(preview.requestId.matches(Regex("^[A-Za-z0-9_-]{43}$")))
        assertEquals("groq", preview.providerId)
        assertEquals("openai/gpt-oss-120b", preview.modelId)
        assertEquals("https://api.groq.com/openai/v1/chat/completions", preview.endpointIdentity)
        assertEquals("اكتب جملة عربية قصيرة تشرح معنى الطاقة المتجددة.", preview.prompt)
        assertTrue(preview.prompt.toByteArray(Charsets.UTF_8).size <= 512)
        assertEquals(30_000, preview.timeoutMs)
        assertEquals(16 * 1024, preview.maxResponseBytes)
        assertEquals(256, AndroidSyntheticProviderTrialGate.MAX_COMPLETION_TOKENS)
        assertEquals(256, preview.maxCompletionTokens)
        assertTrue(preview.disclosure.contains("محادثات سابقة"))
        assertTrue(preview.disclosure.contains("Free بسعر"))
        assertTrue(preview.disclosure.contains("وسيلة الدفع غير ظاهرة"))
        assertTrue(preview.disclosure.contains("Global ZDR"))
        assertTrue(preview.disclosure.contains("دون ترقية أو شراء"))
        assertEquals(64, preview.payloadDigest.length)
    }

    @Test
    fun alteredPreviewAndMissingExplicitConfirmationAreRejectedWithoutConsumingGate() {
        val gate = AndroidSyntheticProviderTrialGate()
        val preview = gate.prepare()
        assertThrows(SecurityException::class.java) { gate.confirm(preview, false) }
        assertThrows(IllegalArgumentException::class.java) {
            gate.confirm(preview.copy(endpointIdentity = "https://attacker.invalid/"), true)
        }
        val proposal = gate.confirm(preview, true)
        assertEquals(preview.payloadDigest, proposal.payloadDigest)
        assertEquals(preview.endpointIdentity, proposal.endpointIdentity)
        assertEquals(1, proposal.messages.size)
        assertEquals("user", proposal.messages.single().role)
        assertEquals(preview.prompt, proposal.messages.single().content)
        assertThrows(IllegalStateException::class.java) { gate.confirm(preview, true) }
    }

    @Test
    fun approvedProposalRunsOnlyThroughInjectedFakeBrokerAndDoesNotPersistAChatMessage() {
        val gate = AndroidSyntheticProviderTrialGate()
        val preview = gate.prepare()
        val proposal = gate.confirm(preview, true)
        var credentialBuffer: CharArray? = null
        var fakeTransportCalls = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { "fake-only-secret".toCharArray().also { credentialBuffer = it } },
            transport = ProviderTransport { request, _ ->
                fakeTransportCalls++
                assertEquals(1, request.messages.size)
                assertEquals("user", request.messages.single().role)
                assertEquals(preview.prompt, request.messages.single().content)
                assertEquals("fake-only-secret", String(request.credential))
                ProviderTransportResponse(request.providerId, request.modelId, "رد عربي اصطناعي")
            }
        )
        val result = broker.execute(proposal, ProviderConsentAuthorizer { review ->
            assertEquals(preview.endpointIdentity, review.endpointIdentity)
            assertEquals(256, review.maxCompletionTokens)
            assertEquals(preview.prompt, review.messages.single().content)
            assertEquals(preview.payloadDigest, review.payloadDigest)
            assertTrue(review.dataSummary.contains("Free بسعر"))
            assertTrue(review.dataSummary.contains("وسيلة الدفع غير ظاهرة"))
            ProviderConsentGrant(review.requestId, review.payloadDigest, true)
        })
        assertEquals("رد عربي اصطناعي", result.text)
        assertEquals(1, fakeTransportCalls)
        assertTrue(credentialBuffer!!.all { it == '\u0000' })
        assertFalse(proposal.messages.any { it.content.contains("previous chat") })
    }

    @Test
    fun consentDenialDoesNotLoadCredentialOrCallTheInjectedTransport() {
        val proposal = AndroidSyntheticProviderTrialGate().run { confirm(prepare(), true) }
        var credentialReads = 0
        var transportCalls = 0
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "fake-secret".toCharArray() },
            transport = ProviderTransport { _, _ -> transportCalls++; error("must not run") }
        )
        var beforeCredentialLoadCalls = 0
        assertThrows(SecurityException::class.java) {
            broker.execute(
                proposal,
                ProviderConsentAuthorizer {
                    ProviderConsentGrant(it.requestId, it.payloadDigest, false)
                },
                beforeTransport = { beforeCredentialLoadCalls++ }
            )
        }
        assertEquals(0, beforeCredentialLoadCalls)
        assertEquals(0, credentialReads)
        assertEquals(0, transportCalls)
    }

    @Test
    fun transportFailureDoesNotPermitASecondProposalFromTheSameGate() {
        val gate = AndroidSyntheticProviderTrialGate()
        val preview = gate.prepare()
        val proposal = gate.confirm(preview, true)
        val broker = AndroidProviderBroker(
            credentialLoader = { "fake-secret".toCharArray() },
            transport = ProviderTransport { _, _ -> error("synthetic transport failure") }
        )
        assertThrows(IllegalStateException::class.java) {
            broker.execute(proposal, ProviderConsentAuthorizer {
                ProviderConsentGrant(it.requestId, it.payloadDigest, true)
            })
        }
        assertThrows(IllegalStateException::class.java) { gate.confirm(preview, true) }
    }
}
