package com.ali.qx

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidProviderSettingsStoreTest {
    @Test
    fun addsOnlyTrustedProviderAndAllowlistedModelWithoutPersistingSecrets() {
        val persistence = MemoryPersistence()
        val store = AndroidProviderSettingsStore(persistence, trustedEntries())

        assertTrue(store.add("groq", "openai/gpt-oss-120b"))
        assertEquals(
            listOf(AndroidProviderConfiguration("groq", "openai/gpt-oss-120b")),
            store.list()
        )
        assertFalse(persistence.value.orEmpty().contains("apiKey"))
        assertFalse(persistence.value.orEmpty().contains("credential"))
    }

    @Test
    fun rejectsUnknownProviderAndUnapprovedModel() {
        val store = AndroidProviderSettingsStore(MemoryPersistence(), trustedEntries())

        assertThrows(IllegalArgumentException::class.java) {
            store.add("unknown-provider", "model-a")
        }
        assertThrows(IllegalArgumentException::class.java) {
            store.add("groq", "unapproved-model")
        }
    }

    @Test
    fun duplicateAddIsIdempotentAndDoesNotReplaceExistingModel() {
        val store = AndroidProviderSettingsStore(MemoryPersistence(), trustedEntries())

        assertTrue(store.add("groq", "openai/gpt-oss-120b"))
        assertFalse(store.add("groq", "openai/gpt-oss-20b"))
        assertEquals("openai/gpt-oss-120b", store.list().single().modelId)
    }

    @Test
    fun removingOneProviderPreservesOtherProviderConfiguration() {
        val store = AndroidProviderSettingsStore(MemoryPersistence(), trustedEntries())
        store.add("groq", "openai/gpt-oss-120b")
        store.add("provider-two", "model-two")

        assertTrue(store.remove("groq"))
        assertFalse(store.remove("groq"))
        assertEquals(
            listOf(AndroidProviderConfiguration("provider-two", "model-two")),
            store.list()
        )
    }

    @Test
    fun corruptOrUntrustedPersistedConfigurationFailsClosed() {
        val persistence = MemoryPersistence()
        val store = AndroidProviderSettingsStore(persistence, trustedEntries())
        persistence.value = """{"schemaVersion":1,"providers":[{"providerId":"unknown","modelId":"model"}]}"""

        assertThrows(IllegalStateException::class.java) { store.list() }
        assertEquals(
            """{"schemaVersion":1,"providers":[{"providerId":"unknown","modelId":"model"}]}""",
            persistence.value
        )
    }

    private fun trustedEntries() = listOf(
        AndroidProviderCatalogEntry(
            id = "groq",
            displayName = "Groq",
            endpoint = "https://api.groq.com/openai/v1/chat/completions",
            allowedModels = setOf("openai/gpt-oss-120b", "openai/gpt-oss-20b"),
            description = "Candidate only"
        ),
        AndroidProviderCatalogEntry(
            id = "provider-two",
            displayName = "Provider Two",
            endpoint = "https://provider-two.example.test/v1/chat/completions",
            allowedModels = setOf("model-two"),
            description = "Synthetic test provider"
        )
    )

    private class MemoryPersistence : AndroidProviderSettingsPersistence {
        var value: String? = null
        override fun read(): String? = value
        override fun write(value: String) {
            this.value = value
        }
    }
}
