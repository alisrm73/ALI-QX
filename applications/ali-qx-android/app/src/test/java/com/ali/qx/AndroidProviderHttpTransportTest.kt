package com.ali.qx

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.URL
import java.security.Principal
import java.security.cert.Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLPeerUnverifiedException

class AndroidProviderHttpTransportTest {
    private val endpoint = AndroidProviderEndpoint(
        providerId = "provider-test",
        endpoint = "https://api.example.test/v1/chat/completions",
        allowedModels = setOf("model-test"),
        includeReasoning = false,
        disableToolChoice = true
    )

    @Test
    fun sendsOnlyApprovedChatFieldsWithBearerHeaderAndReturnsAssistantText() {
        val fake = FakeHttpsConnection(
            response = responseJson(),
            headers = mapOf("Content-Length" to responseJson().toByteArray().size.toString())
        )
        val transport = transport(fake)
        val result = transport.execute(request(), ProviderRequestCancellation())

        assertEquals("synthetic answer", result.text)
        assertEquals("POST", fake.requestMethod)
        assertEquals("application/json", fake.getRequestProperty("Content-Type"))
        assertEquals("application/json", fake.getRequestProperty("Accept"))
        assertEquals("Bearer synthetic-key", fake.getRequestProperty("Authorization"))
        assertFalse(fake.instanceFollowRedirects)
        val body = fake.output.toString(Charsets.UTF_8.name())
        assertTrue(body.contains("\"model\":\"model-test\""))
        assertTrue(body.contains("\"content\":\"synthetic prompt\""))
        assertTrue(body.contains("\"include_reasoning\":false"))
        assertTrue(body.contains("\"tool_choice\":\"none\""))
        assertFalse(body.contains("\"tools\":"))
        assertTrue(fake.disconnected)
    }

    @Test
    fun unapprovedModelIsRejectedBeforeOpeningConnection() {
        var opens = 0
        val transport = AndroidProviderHttpTransport(endpoint, AndroidHttpsConnectionFactory {
            opens++
            FakeHttpsConnection(response = responseJson())
        })
        assertThrows(IllegalArgumentException::class.java) {
            transport.execute(request().copy(modelId = "other-model"), ProviderRequestCancellation())
        }
        assertEquals(0, opens)
    }

    @Test
    fun nonHttpsOrUnexpectedEndpointDescriptorIsRejected() {
        assertThrows(IllegalArgumentException::class.java) {
            AndroidProviderEndpoint("provider-test", "http://api.example.test/v1/chat/completions", setOf("model-test"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            AndroidProviderEndpoint("provider-test", "https://user@api.example.test/v1/chat/completions", setOf("model-test"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            AndroidProviderEndpoint("provider-test", "https://api.example.test:444/v1/chat/completions", setOf("model-test"))
        }
    }


    @Test
    fun factoryCannotSubstituteAnotherHttpsOrigin() {
        val substituted = FakeHttpsConnection(
            response = responseJson(),
            connectionUrl = URL("https://attacker.example.test/v1/chat/completions")
        )
        assertThrows(IllegalStateException::class.java) {
            transport(substituted).execute(request(), ProviderRequestCancellation())
        }
        assertFalse(substituted.inputOpened)
    }

    @Test
    fun redirectsAreNotFollowed() {
        val fake = FakeHttpsConnection(status = 302, headers = mapOf("Location" to "https://elsewhere.test/"))
        assertThrows(IllegalStateException::class.java) {
            transport(fake).execute(request(), ProviderRequestCancellation())
        }
        assertFalse(fake.instanceFollowRedirects)
        assertTrue(fake.disconnected)
    }

    @Test
    fun rejectsNonJsonContentType() {
        val fake = FakeHttpsConnection(response = responseJson(), contentType = "text/plain")
        assertThrows(IllegalStateException::class.java) {
            transport(fake).execute(request(), ProviderRequestCancellation())
        }
    }

    @Test
    fun declaredOversizeIsRejectedBeforeReadingBody() {
        val fake = FakeHttpsConnection(
            response = responseJson(),
            headers = mapOf("Content-Length" to "2048")
        )
        assertThrows(IllegalStateException::class.java) {
            transport(fake).execute(request().copy(maxResponseBytes = 100), ProviderRequestCancellation())
        }
        assertFalse(fake.inputOpened)
    }

    @Test
    fun streamedOversizeDisconnectsImmediately() {
        val fake = FakeHttpsConnection(response = responseJson().repeat(100))
        assertThrows(IllegalStateException::class.java) {
            transport(fake).execute(request().copy(maxResponseBytes = 100), ProviderRequestCancellation())
        }
        assertTrue(fake.disconnected)
    }

    @Test
    fun malformedUtf8AndToolCallResponsesAreRejected() {
        val invalidUtf8 = byteArrayOf(0xC3.toByte(), 0x28)
        val malformed = FakeHttpsConnection(responseBytes = invalidUtf8)
        assertThrows(IllegalStateException::class.java) {
            transport(malformed).execute(request(), ProviderRequestCancellation())
        }

        val toolCall = """{"model":"model-test","choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":"","tool_calls":[]}}]}"""
        assertThrows(IllegalStateException::class.java) {
            transport(FakeHttpsConnection(response = toolCall))
                .execute(request(), ProviderRequestCancellation())
        }
    }

    @Test
    fun responseModelMismatchAndCancellationFailClosed() {
        val mismatch = """{"model":"other-model","choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"no"}}]}"""
        assertThrows(IllegalStateException::class.java) {
            transport(FakeHttpsConnection(response = mismatch))
                .execute(request(), ProviderRequestCancellation())
        }

        val cancellation = ProviderRequestCancellation().apply { cancel() }
        var opens = 0
        val noOpen = AndroidProviderHttpTransport(endpoint, AndroidHttpsConnectionFactory {
            opens++
            FakeHttpsConnection(response = responseJson())
        })
        assertThrows(java.util.concurrent.CancellationException::class.java) {
            noOpen.execute(request(), cancellation)
        }
        assertEquals(0, opens)
    }


    @Test
    fun brokerDenialDoesNotOpenAnyHttpsConnectionOrLoadCredential() {
        var opens = 0
        var credentialReads = 0
        val transport = AndroidProviderHttpTransport(endpoint, AndroidHttpsConnectionFactory {
            opens++
            FakeHttpsConnection(response = responseJson())
        })
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialReads++; "synthetic-key" },
            transport = transport
        )
        val proposal = ProviderBrokerProposal(
            requestId = "synthetic-request-002",
            providerId = "provider-test",
            modelId = "model-test",
            messages = listOf(ProviderBrokerMessage("user", "synthetic prompt")),
            dataSummary = "synthetic only",
            timeoutMs = 5_000,
            maxResponseBytes = 1024,
            payloadDigest = "a".repeat(64),
            v2Validated = true
        )
        assertThrows(SecurityException::class.java) {
            broker.execute(proposal, ProviderConsentAuthorizer {
                ProviderConsentGrant(it.requestId, it.payloadDigest, false)
            })
        }
        assertEquals(0, opens)
        assertEquals(0, credentialReads)
    }

    @Test
    fun rejectsCompressedResponseAndOversizedRequestBeforeNetwork() {
        val compressed = FakeHttpsConnection(
            response = responseJson(),
            headers = mapOf("Content-Encoding" to "gzip")
        )
        assertThrows(IllegalStateException::class.java) {
            transport(compressed).execute(request(), ProviderRequestCancellation())
        }

        var opens = 0
        val noOpen = AndroidProviderHttpTransport(endpoint, AndroidHttpsConnectionFactory {
            opens++
            FakeHttpsConnection(response = responseJson())
        })
        val oversized = request().copy(
            messages = listOf(ProviderBrokerMessage("user", "x".repeat(20_001)))
        )
        assertThrows(IllegalArgumentException::class.java) {
            noOpen.execute(oversized, ProviderRequestCancellation())
        }
        assertEquals(0, opens)
    }

    private fun transport(fake: FakeHttpsConnection) =
        AndroidProviderHttpTransport(endpoint, AndroidHttpsConnectionFactory { url ->
            assertEquals(endpoint.endpoint, url.toString())
            fake
        })

    private fun request() = ProviderTransportRequest(
        requestId = "synthetic-request-001",
        providerId = "provider-test",
        modelId = "model-test",
        messages = listOf(ProviderBrokerMessage("user", "synthetic prompt")),
        credential = "synthetic-key",
        timeoutMs = 5_000,
        maxResponseBytes = 1024
    )

    private fun responseJson() =
        """{"model":"model-test","choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"synthetic answer"}}]}"""

    private class FakeHttpsConnection(
        private val response: String = "",
        private val responseBytes: ByteArray? = null,
        private val status: Int = 200,
        private val contentType: String = "application/json",
        private val headers: Map<String, String> = emptyMap(),
        connectionUrl: URL = URL("https://api.example.test/v1/chat/completions")
    ) : HttpsURLConnection(connectionUrl) {
        val output = ByteArrayOutputStream()
        var disconnected = false
        var inputOpened = false
        private val requestHeaders = mutableMapOf<String, String>()

        override fun connect() {}
        override fun disconnect() { disconnected = true }
        override fun usingProxy(): Boolean = false
        override fun getCipherSuite(): String = "TLS_FAKE"
        override fun getLocalCertificates(): Array<Certificate>? = null
        override fun getServerCertificates(): Array<Certificate> = throw SSLPeerUnverifiedException("fake")
        override fun getPeerPrincipal(): Principal = throw SSLPeerUnverifiedException("fake")
        override fun getLocalPrincipal(): Principal? = null
        override fun getOutputStream(): OutputStream = output
        override fun getInputStream(): InputStream {
            inputOpened = true
            return ByteArrayInputStream(responseBytes ?: response.toByteArray(Charsets.UTF_8))
        }
        override fun getResponseCode(): Int = status
        override fun getContentType(): String = contentType
        override fun getHeaderField(name: String): String? =
            headers.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value
        override fun setRequestProperty(key: String, value: String) {
            requestHeaders[key] = value
        }
        override fun getRequestProperty(key: String): String? = requestHeaders[key]
    }
}
