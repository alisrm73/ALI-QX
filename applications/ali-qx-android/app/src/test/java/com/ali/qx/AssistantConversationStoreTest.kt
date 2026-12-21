package com.ali.qx

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantConversationStoreTest {
    private fun store(root: File) = AssistantConversationStore(root, ::TestAtomicFile)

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
            stream.fd.sync()
            stream.close()
            backup.delete()
        }
        override fun failWrite(stream: FileOutputStream) {
            runCatching { stream.close() }
            base.delete()
            if (backup.exists()) Files.move(backup.toPath(), base.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    }
    @Test
    fun appendsAndRestoresMessagesInOrder() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val store = store(root)
            store.appendUserMessage("  مرحباً  ")
            store.appendUserMessage("السؤال الثاني")

            val restored = store(root).load()
            assertEquals(2, restored.size)
            assertEquals("مرحباً", restored[0].content)
            assertEquals("السؤال الثاني", restored[1].content)
            assertTrue(restored.all { it.role == "user" && it.id.isNotBlank() && it.createdAt > 0L })
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsBlankAndOversizedMessagesWithoutChangingSavedHistory() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val store = store(root)
            store.appendUserMessage("رسالة محفوظة")

            assertThrows(IllegalArgumentException::class.java) { store.appendUserMessage("   ") }
            assertThrows(IllegalArgumentException::class.java) {
                store.appendUserMessage("x".repeat(8 * 1024 + 1))
            }
            assertEquals(listOf("رسالة محفوظة"), store.load().map { it.content })
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun enforcesMessageCountLimitWithoutDroppingEarlierMessages() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val store = store(root)
            repeat(99) { store.appendUserMessage("رسالة $it") }

            assertThrows(IllegalArgumentException::class.java) { store.appendUserMessage("رسالة إضافية") }
            assertEquals(99, store.load().size)
            assertEquals("رسالة 0", store.load().first().content)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun clearRetainsAuthoritativeSnapshotAndLeavesConversationEmpty() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val store = store(root)
            store.appendUserMessage("رسالة")
            val directory = root.resolve("assistant-conversations")
            val conversation = directory.resolve("conversation.bin")
            assertTrue(conversation.isFile)

            store.clear()

            assertTrue(conversation.isFile)
            assertTrue(directory.isDirectory)
            assertTrue(store.load().isEmpty())
            assertTrue(store.loadSnapshot().completedReceipts.isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun corruptHistoryFailsClosedAndIsPreserved() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val directory = root.resolve("assistant-conversations")
            assertTrue(directory.mkdir())
            val conversation = directory.resolve("conversation.bin")
            conversation.writeText("{broken", Charsets.UTF_8)

            assertThrows(IllegalStateException::class.java) {
                store(root).load()
            }
            assertEquals("{broken", conversation.readText(Charsets.UTF_8))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun migratesLegacyV1WithoutChangingMessageIdentityOrContent() {
        val root = Files.createTempDirectory("qx-assistant-migration").toFile()
        try {
            val directory = root.resolve("assistant-conversations")
            assertTrue(directory.mkdir())
            val file = directory.resolve("conversation.bin")
            val bytes = ByteArrayOutputStream()
            DataOutputStream(bytes).use { output ->
                output.writeInt(0x51584153)
                output.writeInt(1)
                output.writeInt(1)
                output.writeUTF("legacy-message-id")
                output.writeByte(1)
                val content = "مرحبا".toByteArray(Charsets.UTF_8)
                output.writeInt(content.size)
                output.write(content)
                output.writeLong(1234L)
            }
            file.writeBytes(bytes.toByteArray())

            val restored = store(root).load()
            assertEquals("legacy-message-id", restored.single().id)
            assertEquals("مرحبا", restored.single().content)
            assertEquals(1234L, restored.single().createdAt)
            assertEquals(2, JSONObject(file.readText()).getInt("schemaVersion"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun completionAppendsExactlyOnceAndClearKeepsReplayReceipt() {
        val root = Files.createTempDirectory("qx-assistant-exactly-once").toFile()
        try {
            val store = store(root)
            store.appendUserMessage("سؤال")
            val fixtureText = AssistantConversationStoreTest::class.java
                .getResourceAsStream("/assistant-bridge-v2-fixtures.json")!!
                .bufferedReader().use { it.readText() }
            val fixture = JSONObject(fixtureText)
            val requestId = fixture.getString("requestId")
            val digest = fixture.getJSONObject("proposal").getString("proposalDigest")
            val pending = AssistantPendingRequest(
                requestId, "local-test", "offline-fixture",
                listOf(ProviderBrokerMessage("user", "سؤال")), "ملخص محدود",
                1000, 8192, digest, 1_800_000_000_000L, 1_800_000_120_000L,
                "prepared", "process-1", "boot-1"
            )
            store.beginPendingRequest(pending)
            store.updatePendingRequest(requestId, digest, "awaiting_consent")
            store.updatePendingRequest(requestId, digest, "running")
            val messages = store.completePendingRequest(requestId, digest, "جواب", "a".repeat(64))
            assertEquals("جواب", messages.last().content)
            assertEquals("completed", store.loadSnapshot().pending?.state)
            assertEquals(1, store.loadSnapshot().completedReceipts.size)

            store.clear()
            assertTrue(store.load().isEmpty())
            assertEquals(1, store.loadSnapshot().completedReceipts.size)
            assertThrows(IllegalArgumentException::class.java) {
                store.beginPendingRequest(pending)
            }
        } finally {
            root.deleteRecursively()
        }
    }


    @Test
    fun startupInvalidationCancelsActiveRequestAndDiscardsResponseCandidate() {
        val root = Files.createTempDirectory("qx-assistant-restart").toFile()
        try {
            val store = store(root)
            val fixtureText = AssistantConversationStoreTest::class.java
                .getResourceAsStream("/assistant-bridge-v2-fixtures.json")!!
                .bufferedReader().use { it.readText() }
            val fixture = JSONObject(fixtureText)
            val requestId = fixture.getString("requestId")
            val digest = fixture.getJSONObject("proposal").getString("proposalDigest")
            store.beginPendingRequest(AssistantPendingRequest(
                requestId, "local-test", "offline-fixture",
                listOf(ProviderBrokerMessage("user", "سؤال")), "ملخص",
                1000, 8192, digest, 1_800_000_000_000L, 1_800_000_120_000L,
                "prepared", "old-process", "old-boot"
            ))
            store.updatePendingRequest(requestId, digest, "awaiting_consent")
            store.updatePendingRequest(requestId, digest, "running")
            store.updatePendingRequest(requestId, digest, "running", "مرشح غير ملتزم", "b".repeat(64))

            assertTrue(store.invalidateActivePendingRequest())
            val pending = store.loadSnapshot().pending!!
            assertEquals("cancelled", pending.state)
            assertEquals(null, pending.responseText)
            assertEquals(null, pending.responseDigest)
            assertTrue(!store.invalidateActivePendingRequest())
        } finally {
            root.deleteRecursively()
        }
    }

}
