package com.ali.qx

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
            credentialLoader = { "test-only-memory-credential".toCharArray() },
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
    fun lifecycleControllerSuccessPathAppendsOneAssistantReplyExactlyOnce() {
        val root = Files.createTempDirectory("qx-assistant-controller-success").toFile()
        val controller = AssistantExecutionController()
        val completionCount = java.util.concurrent.atomic.AtomicInteger(0)
        val completionLatch = CountDownLatch(1)
        try {
            val store = AssistantConversationStore(root, ::TestAtomicFile)
            val authorizer = ProviderConsentAuthorizer { review ->
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
            val (coordinator, _) = coordinator(root, authorizer)
            store.appendUserMessage("سؤال تجريبي")
            val submitted = controller.submit(
                operation = { cancellation ->
                    coordinator.execute(
                        listOf(ProviderBrokerMessage("user", "سؤال تجريبي")),
                        "offline-test",
                        "fixture-model",
                        cancellation = cancellation
                    )
                },
                completion = { result ->
                    assertTrue(result.isSuccess)
                    completionCount.incrementAndGet()
                    completionLatch.countDown()
                }
            )
            assertTrue(submitted)
            assertTrue(completionLatch.await(5, TimeUnit.SECONDS))
            val messages = store.load()
            val snapshot = store.loadSnapshot()
            assertEquals(2, messages.size)
            assertEquals("سؤال تجريبي", messages.first().content)
            assertEquals("رد تجريبي", messages.last().content)
            assertEquals(snapshot.pending?.requestId, messages.last().sourceRequestId)
            assertEquals("completed", snapshot.pending?.state)
            assertEquals(1, snapshot.completedReceipts.size)
            assertEquals(1, completionCount.get())
        } finally {
            controller.close()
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
                credentialLoader = { credentialReads++; "never-read".toCharArray() },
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

    @Test
    fun cancellationDuringTransportPreventsLateAssistantAppend() {
        val root = Files.createTempDirectory("qx-assistant-cancel-race").toFile()
        val executor = Executors.newSingleThreadExecutor()
        val enteredTransport = CountDownLatch(1)
        val releaseTransport = CountDownLatch(1)
        val requestIdRef = AtomicReference<String?>()
        try {
            val store = AssistantConversationStore(root, ::TestAtomicFile)
            val now = { 1_800_000_000_000L }
            val baseBridge = bridge(now)
            val observingBridge = AssistantTextBridge { envelope, cancellation ->
                if (envelope.optString("operation") == "prepare") requestIdRef.set(envelope.optString("requestId"))
                baseBridge.exchange(envelope, cancellation)
            }
            val broker = AndroidProviderBroker(
                credentialLoader = { "test-only-memory-credential".toCharArray() },
                transport = ProviderTransport { request, cancellation ->
                    enteredTransport.countDown()
                    check(releaseTransport.await(5, TimeUnit.SECONDS))
                    cancellation.throwIfCancelled()
                    ProviderTransportResponse(request.providerId, request.modelId, "late answer")
                }
            )
            val authorizer = ProviderConsentAuthorizer { review ->
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
            val coordinator = AssistantConversationCoordinator(
                store, observingBridge, broker, authorizer, "process-test", "boot-test", now
            )
            store.appendUserMessage("سؤال")
            val future = executor.submit<List<AssistantMessage>> {
                coordinator.execute(listOf(ProviderBrokerMessage("user", "سؤال")), "offline-test", "fixture-model")
            }
            assertTrue(enteredTransport.await(5, TimeUnit.SECONDS))
            val requestId = requestIdRef.get()!!
            assertTrue(coordinator.cancel(requestId))
            releaseTransport.countDown()
            assertThrows(java.util.concurrent.ExecutionException::class.java) { future.get(5, TimeUnit.SECONDS) }
            assertEquals(1, store.load().size)
            assertEquals("cancelled", store.loadSnapshot().pending?.state)
            assertTrue(store.loadSnapshot().completedReceipts.isEmpty())
        } finally {
            releaseTransport.countDown()
            executor.shutdownNow()
            root.deleteRecursively()
        }
    }


    @Test
    fun lifecycleControllerCancellationReachesBrokerAndPreventsAssistantAppend() {
        val root = Files.createTempDirectory("qx-assistant-controller-cancel").toFile()
        val controller = AssistantExecutionController()
        val enteredTransport = CountDownLatch(1)
        val transportExited = CountDownLatch(1)
        try {
            val store = AssistantConversationStore(root, ::TestAtomicFile)
            val now = { 1_800_000_000_000L }
            val broker = AndroidProviderBroker(
                credentialLoader = { "test-only-memory-credential".toCharArray() },
                transport = ProviderTransport { request, cancellation ->
                    enteredTransport.countDown()
                    try {
                        CountDownLatch(1).await()
                        cancellation.throwIfCancelled()
                        ProviderTransportResponse(request.providerId, request.modelId, "must-not-append")
                    } finally {
                        transportExited.countDown()
                    }
                }
            )
            val authorizer = ProviderConsentAuthorizer { review ->
                ProviderConsentGrant(review.requestId, review.payloadDigest, true)
            }
            val coordinator = AssistantConversationCoordinator(
                store, bridge(now), broker, authorizer, "process-test", "boot-test", now
            )
            store.appendUserMessage("سؤال")
            val completionCalled = AtomicBoolean(false)
            assertTrue(controller.submit(
                operation = { cancellation ->
                    coordinator.execute(
                        listOf(ProviderBrokerMessage("user", "سؤال")),
                        "offline-test",
                        "fixture-model",
                        cancellation = cancellation
                    )
                },
                completion = { completionCalled.set(true) }
            ))
            assertTrue(enteredTransport.await(5, TimeUnit.SECONDS))
            assertTrue(controller.cancelActive())
            assertTrue(transportExited.await(5, TimeUnit.SECONDS))
            Thread.sleep(30)
            assertFalse(completionCalled.get())
            assertEquals(1, store.load().size)
            assertEquals("cancelled", store.loadSnapshot().pending?.state)
            assertTrue(store.loadSnapshot().completedReceipts.isEmpty())
        } finally {
            controller.close()
            root.deleteRecursively()
        }
    }

    @Test
    fun localOnlyPreparationUsesCoordinatorWithoutBrokerConsentOrAssistantReply() {
        val root = Files.createTempDirectory("qx-assistant-local-only").toFile()
        try {
            val now = { 1_800_000_000_000L }
            val localBridge = AssistantTextBridge { envelope, _ ->
                AssistantBridgeV2Protocol.validate(envelope)
                val requestId = envelope.getString("requestId")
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
            val store = AssistantConversationStore(root, ::TestAtomicFile)
            store.appendUserMessage("رسالة محلية")
            val coordinator = AssistantConversationCoordinator(
                store, localBridge, null, null, "process-local", "boot-local", now
            )

            val snapshot = coordinator.prepareLocalOnly(
                listOf(ProviderBrokerMessage("user", "رسالة محلية"))
            )

            assertEquals(1, snapshot.messages.size)
            assertEquals("رسالة محلية", snapshot.messages.single().content)
            assertEquals("failed", snapshot.pending?.state)
            assertEquals("unconfigured", snapshot.pending?.providerId)
            assertTrue(snapshot.completedReceipts.isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

}
