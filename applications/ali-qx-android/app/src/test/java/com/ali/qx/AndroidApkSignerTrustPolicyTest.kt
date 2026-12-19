package com.ali.qx

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidApkSignerTrustPolicyTest {
    private val first = "a".repeat(64)
    private val second = "b".repeat(64)

    @Test
    fun validFingerprintMustBeLowercaseSha256Hex() {
        assertTrue(AndroidApkSignerTrustPolicy.isValidFingerprint(first))
        assertFalse(AndroidApkSignerTrustPolicy.isValidFingerprint("A".repeat(64)))
        assertFalse(AndroidApkSignerTrustPolicy.isValidFingerprint("a".repeat(63)))
        assertFalse(AndroidApkSignerTrustPolicy.isValidFingerprint("g".repeat(64)))
    }

    @Test
    fun missingPinIsUnpinned() {
        assertEquals(
            AndroidApkSignerTrustPolicy.Status.Unpinned,
            AndroidApkSignerTrustPolicy.status(null, first)
        )
    }

    @Test
    fun matchingPinIsTrusted() {
        assertEquals(
            AndroidApkSignerTrustPolicy.Status.Trusted,
            AndroidApkSignerTrustPolicy.status(first, first)
        )
    }

    @Test
    fun differentPinIsChanged() {
        assertEquals(
            AndroidApkSignerTrustPolicy.Status.Changed,
            AndroidApkSignerTrustPolicy.status(first, second)
        )
    }

    @Test
    fun firstPinCanBeCreated() {
        assertTrue(AndroidApkSignerTrustPolicy.mayTrust(null, first))
    }

    @Test
    fun existingPinCanOnlyBeConfirmedNotReplaced() {
        assertTrue(AndroidApkSignerTrustPolicy.mayTrust(first, first))
        assertFalse(AndroidApkSignerTrustPolicy.mayTrust(first, second))
    }

    @Test
    fun invalidFingerprintCannotBeTrusted() {
        assertFalse(AndroidApkSignerTrustPolicy.mayTrust(null, "not-a-fingerprint"))
    }

    @Test(expected = IllegalArgumentException::class)
    fun invalidCurrentFingerprintCannotBeInspected() {
        AndroidApkSignerTrustPolicy.status(null, "invalid")
    }

    @Test(expected = IllegalArgumentException::class)
    fun corruptStoredPinFailsClosed() {
        AndroidApkSignerTrustPolicy.status("corrupt", first)
    }
}
