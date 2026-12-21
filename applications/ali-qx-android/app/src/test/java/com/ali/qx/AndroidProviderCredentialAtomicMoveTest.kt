package com.ali.qx

import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test

class AndroidProviderCredentialAtomicMoveTest {
    @Test
    fun unsupportedAtomicReplacementFailsClosedAndPreservesPreviousCredential() {
        val root = Files.createTempDirectory("qx-provider-atomic")
        val keys = MemoryKeys()
        val initialStore = AndroidProviderCredentialStore(root.toFile(), keys)
        initialStore.save("provider-a", "existing-token")

        val failingStore = AndroidProviderCredentialStore(
            root.toFile(),
            keys,
            ProviderCredentialAtomicMover { source, destination ->
                throw AtomicMoveNotSupportedException(
                    source.toString(), destination.toString(), "atomic replacement unavailable"
                )
            }
        )

        assertThrows(AtomicMoveNotSupportedException::class.java) {
            failingStore.save("provider-a", "replacement-token")
        }
        assertEquals("existing-token", initialStore.load("provider-a"))
        val temporaryFiles = root.resolve("ai-provider-credentials").toFile()
            .listFiles()?.filter { it.name.endsWith(".tmp") }.orEmpty()
        assertFalse(temporaryFiles.isNotEmpty())
    }

    private class MemoryKeys : ProviderCredentialKeyStore {
        private val keys = mutableMapOf<String, SecretKey>()

        override fun getOrCreate(alias: String): SecretKey =
            keys.getOrPut(alias) {
                KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
            }

        override fun getExisting(alias: String): SecretKey? = keys[alias]

        override fun delete(alias: String) {
            keys.remove(alias)
        }
    }
}
