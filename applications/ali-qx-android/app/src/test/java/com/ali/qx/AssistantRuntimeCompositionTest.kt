package com.ali.qx

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantRuntimeCompositionTest {
    private class MemoryPersistence : AndroidProviderSettingsPersistence {
        var value: String? = null
        override fun read(): String? = value
        override fun write(value: String) { this.value = value }
    }

    private class TestAtomicFile(private val base: File) : AssistantAtomicFile {
        private val backup = File(base.path + ".bak")
        override fun openRead(): FileInputStream {
            if (!base.exists() && backup.exists()) Files.move(backup.toPath(), base.toPath(), StandardCopyOption.REPLACE_EXISTING)
            return FileInputStream(base)
        }
        override fun startWrite(): FileOutputStream {
            base.parentFile?.mkdirs()
            if (base.exists()) Files.copy(base.toPath(), backup.toPath(), StandardCopyOption.REPLACE_EXISTING)
            return FileOutputStream(base)
        }
        override fun finishWrite(stream: FileOutputStream) {
            stream.fd.sync(); stream.close(); backup.delete()
        }
        override fun failWrite(stream: FileOutputStream) {
            runCatching { stream.close() }; base.delete()
            if (backup.exists()) Files.move(backup.toPath(), base.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    }

    private val persistence = MemoryPersistence()
    private val settings = AndroidProviderSettingsStore(
        persistence,
        listOf(AndroidProviderCatalogEntry(
            id = "test-provider",
            displayName = "Test Provider",
            endpoint = "https://provider.invalid/v1/chat/completions",
            allowedModels = setOf("test-model"),
            description = "Deterministic test fixture"
        ))
    )

    private fun composition(
        credentialPresent: Boolean,
        broker: AndroidProviderBroker? = null,
        authorizer: ProviderConsentAuthorizer? = null
    ) = AssistantRuntimeComposition(
        settings,
        ProviderCredentialPresence { credentialPresent },
        broker,
        authorizer
    )

    private fun bridge(now: () -> Long) = AssistantTextBridge { envelope, cancellation ->
        cancellation?.throwIfCancelled()
        AssistantBridgeV2Protocol.validate(envelope)
        val requestId = envelope.getString("requestId")
        when (envelope.getString("operation")) {
            "prepare" -> {
                val input = envelope.getJSONObject("payload")
                val payload = JSONObject()
                    .put("providerId", input.getString("providerId"))
                    .put("modelId", input.getString("modelId"))
                    .put("messages", JSONArray(input.getJSONArray("messages").toString()))
                    .put("dataSummary", input.getString("dataSummary"))
                    .put("limits", JSONObject(input.getJSONObject("limits").toString()))
                    .put("createdAtEpochMs", now())
                    .put("expiresAtEpochMs", now() + AssistantBridgeV2Protocol.MAX_PENDING_MS)
                payload.put("proposalDigest", AssistantBridgeV2Protocol.proposalDigest(requestId, payload))
                JSONObject().put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
                    .put("requestId", requestId).put("operation", "provider_request").put("payload", payload)
            }
            "resume" -> JSONObject().put("protocol", AssistantBridgeV2Protocol.PROTOCOL)
                .put("requestId", requestId).put("operation", "resume")
                .put("result", JSONObject().put("role", "assistant")
                    .put("content", envelope.getJSONObject("payload").getString("text")))
            else -> error("unexpected bridge operation")
        }
    }

    private fun store(root: File): AssistantConversationStore =
        AssistantConversationStore(root, ::TestAtomicFile)

    @Test
    fun readinessDistinguishesNoCandidateAndAlwaysKeepsLocalMode() {
        val status = composition(credentialPresent = false).readiness()
        assertEquals(AssistantProviderReadinessState.NO_PROVIDER_CONFIGURED, status.state)
        assertEquals(0, status.configuredProviderCount)
        assertEquals(0, status.credentialPresentProviderCount)
        assertTrue(status.localOnlyAvailable)
        assertFalse(status.providerActivated)
    }

    @Test
    fun readinessReportsConfiguredCandidateWithoutCredentialAsInactive() {
        settings.add("test-provider", "test-model")
        val status = composition(credentialPresent = false).readiness()
        assertEquals(AssistantProviderReadinessState.CANDIDATE_CONFIGURED_NO_CREDENTIAL, status.state)
        assertEquals(1, status.configuredProviderCount)
        assertEquals(0, status.credentialPresentProviderCount)
        assertTrue(status.localOnlyAvailable)
        assertFalse(status.providerActivated)
    }

    @Test
    fun readinessReportsEncryptedCredentialPresenceWithoutActivatingProvider() {
        settings.add("test-provider", "test-model")
        val status = composition(credentialPresent = true).readiness()
        assertEquals(AssistantProviderReadinessState.CANDIDATE_CONFIGURED_CREDENTIAL_PRESENT, status.state)
        assertEquals(1, status.configuredProviderCount)
        assertEquals(1, status.credentialPresentProviderCount)
        assertTrue(status.localOnlyAvailable)
        assertFalse(status.providerActivated)
    }

    @Test
    fun unknownProviderOrModelIsRejectedBeforeConsentAndTransport() {
        settings.add("test-provider", "test-model")
        val consentCalls = AtomicInteger()
        val transportCalls = AtomicInteger()
        val broker = AndroidProviderBroker(
            credentialLoader = { "fake-credential".toCharArray() },
            transport = ProviderTransport { request, _ ->
                transportCalls.incrementAndGet()
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )
        val runtime = composition(
            credentialPresent = true,
            broker = broker,
            authorizer = ProviderConsentAuthorizer { review ->
                consentCalls.incrementAndGet()
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
        )
        val root = Files.createTempDirectory("qx-d10-invalid-selection").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("سؤال")
            val now = { 1_800_000_000_000L }
            assertThrows(IllegalArgumentException::class.java) {
                runtime.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "unknown-provider", "test-model", "process", "boot", now = now
                )
            }
            assertThrows(IllegalArgumentException::class.java) {
                runtime.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "test-provider", "untrusted-model", "process", "boot", now = now
                )
            }
            assertEquals(0, consentCalls.get())
            assertEquals(0, transportCalls.get())
            assertEquals(1, conversation.load().size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun missingCredentialFailsBeforeConsentAndTransport() {
        settings.add("test-provider", "test-model")
        val credentialLoads = AtomicInteger()
        val consentCalls = AtomicInteger()
        val transportCalls = AtomicInteger()
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialLoads.incrementAndGet(); "fake-credential".toCharArray() },
            transport = ProviderTransport { request, _ ->
                transportCalls.incrementAndGet()
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )
        val runtime = composition(
            credentialPresent = false,
            broker = broker,
            authorizer = ProviderConsentAuthorizer { consentCalls.incrementAndGet(); null }
        )
        val root = Files.createTempDirectory("qx-d10-missing-credential").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("سؤال")
            val now = { 1_800_000_000_000L }
            assertThrows(IllegalStateException::class.java) {
                runtime.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "test-provider", "test-model", "process", "boot", now = now
                )
            }
            assertEquals(0, credentialLoads.get())
            assertEquals(0, consentCalls.get())
            assertEquals(0, transportCalls.get())
            assertEquals(1, conversation.load().size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun deniedConsentDoesNotLoadCredentialOrCallTransport() {
        settings.add("test-provider", "test-model")
        val credentialLoads = AtomicInteger()
        val transportCalls = AtomicInteger()
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialLoads.incrementAndGet(); "fake-credential".toCharArray() },
            transport = ProviderTransport { request, _ ->
                transportCalls.incrementAndGet()
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )
        val runtime = composition(
            credentialPresent = true,
            broker = broker,
            authorizer = ProviderConsentAuthorizer { null }
        )
        val root = Files.createTempDirectory("qx-d10-denied").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("سؤال")
            val now = { 1_800_000_000_000L }
            assertThrows(SecurityException::class.java) {
                runtime.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "test-provider", "test-model", "process", "boot", now = now
                )
            }
            assertEquals(0, credentialLoads.get())
            assertEquals(0, transportCalls.get())
            assertEquals(1, conversation.load().size)
            assertEquals("denied", conversation.loadSnapshot().pending?.state)
            assertTrue(conversation.loadSnapshot().completedReceipts.isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun approvedFakeTransportAppendsExactlyOnceAndProductionModeFailsClosed() {
        settings.add("test-provider", "test-model")
        val credentialLoads = AtomicInteger()
        val transportCalls = AtomicInteger()
        val broker = AndroidProviderBroker(
            credentialLoader = { credentialLoads.incrementAndGet(); "fake-credential".toCharArray() },
            transport = ProviderTransport { request, cancellation ->
                transportCalls.incrementAndGet()
                cancellation.throwIfCancelled()
                ProviderTransportResponse(request.providerId, request.modelId, "إجابة اختبارية")
            }
        )
        val approved = ProviderConsentAuthorizer { review ->
            ProviderConsentGrant(review.requestId, review.payloadDigest, true)
        }
        val runtime = composition(true, broker, approved)
        val root = Files.createTempDirectory("qx-d10-success").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("سؤال")
            val now = { 1_800_000_000_000L }
            val result = runtime.executeConfiguredCandidate(
                conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                "test-provider", "test-model", "process", "boot", now = now
            )
            val snapshot = conversation.loadSnapshot()
            assertEquals(2, result.size)
            assertEquals("إجابة اختبارية", result.last().content)
            assertEquals("completed", snapshot.pending?.state)
            assertEquals(1, snapshot.completedReceipts.size)
            assertEquals(1, credentialLoads.get())
            assertEquals(1, transportCalls.get())
            assertFalse(runtime.readiness().providerActivated)
            assertTrue(runtime.readiness().localOnlyAvailable)

            val productionLike = composition(true)
            assertThrows(IllegalStateException::class.java) {
                productionLike.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "test-provider", "test-model", "process", "boot", now = now
                )
            }
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun localOnlyCoordinatorNeverReadsCredentialMetadataOrInvokesProvider() {
        val credentialChecks = AtomicInteger()
        val consentCalls = AtomicInteger()
        val transportCalls = AtomicInteger()
        val broker = AndroidProviderBroker(
            credentialLoader = { "fake-credential".toCharArray() },
            transport = ProviderTransport { request, _ ->
                transportCalls.incrementAndGet()
                ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
            }
        )
        val runtime = AssistantRuntimeComposition(
            settings,
            ProviderCredentialPresence { credentialChecks.incrementAndGet(); false },
            broker,
            ProviderConsentAuthorizer { consentCalls.incrementAndGet(); null }
        )
        val root = Files.createTempDirectory("qx-d10-local-only").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("رسالة محلية")
            val now = { 1_800_000_000_000L }
            val coordinator = runtime.createLocalOnlyCoordinator(
                conversation, bridge(now), "process-local", "boot-local", now
            )
            val snapshot = coordinator.prepareLocalOnly(
                listOf(ProviderBrokerMessage("user", "رسالة محلية"))
            )
            assertEquals("failed", snapshot.pending?.state)
            assertEquals(0, credentialChecks.get())
            assertEquals(0, consentCalls.get())
            assertEquals(0, transportCalls.get())
            assertEquals(1, conversation.load().size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun removingCandidateDuringTransportCancelsAndPreventsLateAppend() {
        settings.add("test-provider", "test-model")
        val transportCalls = AtomicInteger()
        val broker = AndroidProviderBroker(
            credentialLoader = { "fake-credential".toCharArray() },
            transport = ProviderTransport { request, cancellation ->
                transportCalls.incrementAndGet()
                settings.remove("test-provider")
                cancellation.throwIfCancelled()
                ProviderTransportResponse(request.providerId, request.modelId, "late answer")
            }
        )
        val runtime = composition(
            credentialPresent = true,
            broker = broker,
            authorizer = ProviderConsentAuthorizer { review ->
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
        )
        val root = Files.createTempDirectory("qx-d10-remove-during-request").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("سؤال")
            val now = { 1_800_000_000_000L }
            assertThrows(java.util.concurrent.CancellationException::class.java) {
                runtime.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "test-provider", "test-model", "process", "boot", now = now
                )
            }
            assertEquals(1, transportCalls.get())
            assertEquals(1, conversation.load().size)
            assertEquals("cancelled", conversation.loadSnapshot().pending?.state)
            assertTrue(conversation.loadSnapshot().completedReceipts.isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun removingCandidateBlocksFutureExecution() {
        settings.add("test-provider", "test-model")
        settings.remove("test-provider")
        val consentCalls = AtomicInteger()
        val runtime = composition(
            credentialPresent = true,
            broker = AndroidProviderBroker(
                credentialLoader = { "fake-credential".toCharArray() },
                transport = ProviderTransport { request, _ ->
                    ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
                }
            ),
            authorizer = ProviderConsentAuthorizer { consentCalls.incrementAndGet(); null }
        )
        val root = Files.createTempDirectory("qx-d10-removed").toFile()
        try {
            val conversation = store(root)
            conversation.appendUserMessage("سؤال")
            val now = { 1_800_000_000_000L }
            assertThrows(IllegalArgumentException::class.java) {
                runtime.executeConfiguredCandidate(
                    conversation, bridge(now), listOf(ProviderBrokerMessage("user", "سؤال")),
                    "test-provider", "test-model", "process", "boot", now = now
                )
            }
            assertEquals(0, consentCalls.get())
            assertEquals(1, conversation.load().size)
        } finally {
            root.deleteRecursively()
        }
    }
}
