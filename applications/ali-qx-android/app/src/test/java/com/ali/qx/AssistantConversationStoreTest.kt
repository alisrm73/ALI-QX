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

            val restored = AssistantConversationStore(root).load()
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
            val store = AssistantConversationStore(root)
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
            val store = AssistantConversationStore(root)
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
            val store = AssistantConversationStore(root)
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
                AssistantConversationStore(root).load()
            }
            assertEquals("{broken", conversation.readText(Charsets.UTF_8))
        } finally {
            root.deleteRecursively()
        }
    }
}
