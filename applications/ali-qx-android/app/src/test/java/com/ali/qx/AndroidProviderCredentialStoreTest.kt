package com.ali.qx

import java.io.File
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidProviderCredentialStoreTest {
    @Test
    fun storesCiphertextAndRestoresCredentialWithTheSameKeystore() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val keys = InMemoryCredentialKeyStore()
        try {
            val store = AndroidProviderCredentialStore(root, keys)
            store.save("provider-a", "secret-token-123")

            val files = credentialFiles(root)
            assertEquals(1, files.size)
            assertFalse(String(files.single().readBytes(), Charsets.ISO_8859_1).contains("secret-token-123"))
            assertEquals("secret-token-123", AndroidProviderCredentialStore(root, keys).load("provider-a"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun savingAgainReplacesTheCredentialAndUsesANewNonce() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val keys = InMemoryCredentialKeyStore()
        try {
            val store = AndroidProviderCredentialStore(root, keys)
            store.save("provider-a", "old-token")
            val first = credentialFiles(root).single().readBytes()

            store.save("provider-a", "new-token")
            val second = credentialFiles(root).single().readBytes()

            assertFalse(first.contentEquals(second))
            assertEquals("new-token", store.load("provider-a"))
            assertFalse(String(second, Charsets.ISO_8859_1).contains("new-token"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun rejectsInvalidProviderIdsAndCredentialsBeforeWriting() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val store = AndroidProviderCredentialStore(root, InMemoryCredentialKeyStore())
        try {
            assertThrows(IllegalArgumentException::class.java) { store.save("../provider", "token") }
            assertThrows(IllegalArgumentException::class.java) { store.save("provider-a", "") }
            assertThrows(IllegalArgumentException::class.java) {
                store.save("provider-a", "x".repeat(8 * 1024 + 1))
            }
            assertThrows(IllegalArgumentException::class.java) {
                store.save("provider-a", "token\nforged")
            }
            assertTrue(credentialFiles(root).isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun mutableCredentialBufferIsClearedAndOnlyCiphertextIsPersisted() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val keys = InMemoryCredentialKeyStore()
        try {
            val store = AndroidProviderCredentialStore(root, keys)
            val secret = "mutable-secret-42".toCharArray()

            store.save("provider-a", secret)

            assertTrue(secret.all { it == '\u0000' })
            assertTrue(store.hasCredential("provider-a"))
            val persisted = credentialFiles(root).single().readBytes()
            assertFalse(String(persisted, Charsets.ISO_8859_1).contains("mutable-secret-42"))
            assertEquals("mutable-secret-42", store.load("provider-a"))
            store.delete("provider-a")
            assertFalse(store.hasCredential("provider-a"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun mutableCredentialBufferIsClearedWhenValidationFails() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val store = AndroidProviderCredentialStore(root, InMemoryCredentialKeyStore())
        try {
            val empty = charArrayOf()
            assertThrows(IllegalArgumentException::class.java) {
                store.save("provider-a", empty)
            }
            assertTrue(empty.all { it == '\u0000' })

            val oversized = CharArray(8 * 1024 + 1) { 'x' }
            assertThrows(IllegalArgumentException::class.java) {
                store.save("provider-a", oversized)
            }
            assertTrue(oversized.all { it == '\u0000' })
            assertTrue(credentialFiles(root).isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun tamperedCiphertextFailsClosedAndLeavesTheFileUntouched() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val store = AndroidProviderCredentialStore(root, InMemoryCredentialKeyStore())
        try {
            store.save("provider-a", "secret-token")
            val file = credentialFiles(root).single()
            val tampered = file.readBytes().also { it[it.lastIndex] = (it.last().toInt() xor 1).toByte() }
            file.writeBytes(tampered)

            assertThrows(IllegalStateException::class.java) { store.load("provider-a") }
            assertArrayEquals(tampered, file.readBytes())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun missingKeystoreKeyDoesNotGenerateAReplacementKey() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val keys = InMemoryCredentialKeyStore()
        val store = AndroidProviderCredentialStore(root, keys)
        try {
            store.save("provider-a", "secret-token")
            keys.clear()

            assertThrows(IllegalStateException::class.java) { store.load("provider-a") }
            assertEquals(0, keys.size)
            assertEquals(1, credentialFiles(root).size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun keystoreFailureDoesNotPersistCredentialMaterial() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val keys = InMemoryCredentialKeyStore().apply { failCreation = true }
        val store = AndroidProviderCredentialStore(root, keys)
        try {
            assertThrows(IllegalStateException::class.java) { store.save("provider-a", "secret-token") }
            assertTrue(credentialFiles(root).isEmpty())
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun deleteRemovesCiphertextAndTheMatchingKeystoreKeyOnly() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val keys = InMemoryCredentialKeyStore()
        val store = AndroidProviderCredentialStore(root, keys)
        try {
            store.save("provider-a", "token-a")
            store.save("provider-b", "token-b")
            assertEquals(2, keys.size)

            store.delete("provider-a")

            assertEquals(1, keys.size)
            assertEquals(null, store.load("provider-a"))
            assertEquals("token-b", store.load("provider-b"))
            assertEquals(1, credentialFiles(root).size)
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun corruptEnvelopeIsRejectedAndPreserved() {
        val root = Files.createTempDirectory("qx-provider-credentials").toFile()
        val store = AndroidProviderCredentialStore(root, InMemoryCredentialKeyStore())
        try {
            store.save("provider-a", "secret-token")
            val file = credentialFiles(root).single()
            val corrupt = byteArrayOf(1, 2, 3, 4)
            file.writeBytes(corrupt)

            assertThrows(IllegalStateException::class.java) { store.load("provider-a") }
            assertArrayEquals(corrupt, file.readBytes())
        } finally {
            root.deleteRecursively()
        }
    }

    private fun credentialFiles(root: File): List<File> =
        root.resolve("ai-provider-credentials").listFiles()
            ?.filter { it.isFile && it.extension == "bin" }
            .orEmpty()

    private class InMemoryCredentialKeyStore : ProviderCredentialKeyStore {
        private val keys = mutableMapOf<String, SecretKey>()
        var failCreation = false
        val size: Int get() = keys.size

        override fun getOrCreate(alias: String): SecretKey {
            if (failCreation) throw IllegalStateException("keystore unavailable")
            return keys.getOrPut(alias) {
                KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
            }
        }

        override fun getExisting(alias: String): SecretKey? = keys[alias]

        override fun delete(alias: String) {
            keys.remove(alias)
        }

        fun clear() {
            keys.clear()
        }
    }

    @Test
    fun loadCharsReturnsMutableCredentialCharactersForSingleRequestUse() {
        val directory = Files.createTempDirectory("qx-provider-credential-chars").toFile()
        val store = AndroidProviderCredentialStore(directory, InMemoryCredentialKeyStore())
        try {
            store.save("provider-a", "mutable-secret".toCharArray())
            val characters = store.loadChars("provider-a")!!
            assertEquals("mutable-secret", String(characters))
            characters.fill('\\u0000')
            assertTrue(characters.all { it == '\\u0000' })
            assertEquals("mutable-secret", store.load("provider-a"))
        } finally {
            directory.deleteRecursively()
        }
    }
}
