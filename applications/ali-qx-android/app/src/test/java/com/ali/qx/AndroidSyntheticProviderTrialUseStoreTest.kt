package com.ali.qx

import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidSyntheticProviderTrialUseStoreTest {
    private class MemoryPersistence(
        var used: Boolean = false,
        var writeSucceeds: Boolean = true
    ) : AndroidSyntheticProviderTrialUsePersistence {
        override fun isUsed(): Boolean = used
        override fun markUsed(): Boolean {
            if (!writeSucceeds) return false
            used = true
            return true
        }
    }

    @Test
    fun trialCanBeClaimedExactlyOnceAndPersistsTheUsedState() {
        val persistence = MemoryPersistence()
        val store = AndroidSyntheticProviderTrialUseStore(persistence, testOnly = true)

        assertFalse(store.isUsed())
        store.claimOnce()
        assertTrue(store.isUsed())
        assertThrows(IllegalStateException::class.java) { store.claimOnce() }
        assertTrue(persistence.used)
    }

    @Test
    fun failedPersistenceDoesNotPretendTheAttemptWasClaimed() {
        val persistence = MemoryPersistence(writeSucceeds = false)
        val store = AndroidSyntheticProviderTrialUseStore(persistence, testOnly = true)

        assertThrows(IllegalStateException::class.java) { store.claimOnce() }
        assertFalse(store.isUsed())
    }
}
