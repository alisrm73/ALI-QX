package com.ali.qx

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantConversationCoordinatorTest {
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

    private fun bridge(now: () -> Long) = AssistantTextBridge { envelope, _ ->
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
            else -> error("unexpected text bridge operation")
        }
    }

    private fun coordinator(
        root: File,
        authorizer: ProviderConsentAuthorizer,
        now: () -> Long = { 1_800_000_000_000L }
    ): Pair<AssistantConversationCoordinator, AssistantConversationStore> {
        val store = AssistantConversationStore(root, ::TestAtomicFile)
        val broker = AndroidProviderBroker(
            credentialLoader = { "test-only-memory-credential" },
            transport = ProviderTransport { request, cancellation ->
                cancellation.throwIfCancelled()
                ProviderTransportResponse(request.providerId, request.modelId, "رد تجريبي")
            }
        )
        return AssistantConversationCoordinator(
            store, bridge(now), broker, authorizer, "process-test", "boot-test", now
        ) to store
    }

    @Test
    fun fakeBrokerResponseIsValidatedAndAppendedExactlyOnce() {
        val root = Files.createTempDirectory("qx-assistant-coordinator").toFile()
        try {
            val authorizer = ProviderConsentAuthorizer { review ->
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
            val (coordinator, store) = coordinator(root, authorizer)
            store.appendUserMessage("سؤال")
            val result = coordinator.execute(
                listOf(ProviderBrokerMessage("user", "سؤال")),
                "offline-test", "fixture-model"
            )
            assertEquals(2, result.size)
            assertEquals("رد تجريبي", result.last().content)
            assertEquals(store.loadSnapshot().pending?.requestId, result.last().sourceRequestId)
            assertEquals("completed", store.loadSnapshot().pending?.state)
            assertEquals(1, store.loadSnapshot().completedReceipts.size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun deniedConsentDoesNotReadCredentialOrAppendAssistantMessage() {
        val root = Files.createTempDirectory("qx-assistant-denied").toFile()
        try {
            var credentialReads = 0
            val store = AssistantConversationStore(root, ::TestAtomicFile)
            val authorizer = ProviderConsentAuthorizer { null }
            val broker = AndroidProviderBroker(
                credentialLoader = { credentialReads++; "never-read" },
                transport = ProviderTransport { request, _ ->
                    ProviderTransportResponse(request.providerId, request.modelId, "unexpected")
                }
            )
            val now = { 1_800_000_000_000L }
            val coordinator = AssistantConversationCoordinator(
                store, bridge(now), broker, authorizer, "process-test", "boot-test", now
            )
            store.appendUserMessage("سؤال")
            assertThrows(SecurityException::class.java) {
                coordinator.execute(listOf(ProviderBrokerMessage("user", "سؤال")), "offline-test", "fixture-model")
            }
            assertEquals(0, credentialReads)
            assertEquals(1, store.load().size)
            assertEquals("denied", store.loadSnapshot().pending?.state)
            assertTrue(store.loadSnapshot().completedReceipts.isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }
}
