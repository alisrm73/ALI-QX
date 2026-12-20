package com.ali.qx

import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantConversationStoreTest {
    @Test
    fun appendsAndRestoresMessagesInOrder() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val store = AssistantConversationStore(root)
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
            repeat(100) { store.appendUserMessage("رسالة $it") }

            assertThrows(IllegalArgumentException::class.java) { store.appendUserMessage("رسالة إضافية") }
            assertEquals(100, store.load().size)
            assertEquals("رسالة 0", store.load().first().content)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun clearRemovesOnlyConversationFile() {
        val root = Files.createTempDirectory("qx-assistant-store").toFile()
        try {
            val store = AssistantConversationStore(root)
            store.appendUserMessage("رسالة")
            val directory = root.resolve("assistant-conversations")
            val conversation = directory.resolve("conversation.json")
            assertTrue(conversation.isFile)

            store.clear()

            assertFalse(conversation.exists())
            assertTrue(directory.isDirectory)
            assertTrue(store.load().isEmpty())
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
            val conversation = directory.resolve("conversation.json")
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
