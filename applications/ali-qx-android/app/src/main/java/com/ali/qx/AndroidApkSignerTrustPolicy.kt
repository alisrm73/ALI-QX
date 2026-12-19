package com.ali.qx

/**
 * Pure signer-pin decisions, kept separate from Android PackageManager and preferences
 * so the security policy can be exercised by local JVM unit tests.
 */
internal object AndroidApkSignerTrustPolicy {
    enum class Status { Trusted, Unpinned, Changed }

    private val fingerprintPattern = Regex("^[a-f0-9]{64}$")

    fun isValidFingerprint(fingerprint: String): Boolean =
        fingerprintPattern.matches(fingerprint)

    fun status(pinnedFingerprint: String?, currentFingerprint: String): Status {
        require(isValidFingerprint(currentFingerprint)) { "بصمة شهادة غير صالحة" }
        require(pinnedFingerprint == null || isValidFingerprint(pinnedFingerprint)) {
            "بصمة الشهادة المحفوظة غير صالحة"
        }
        return when {
            pinnedFingerprint == null -> Status.Unpinned
            pinnedFingerprint == currentFingerprint -> Status.Trusted
            else -> Status.Changed
        }
    }

    fun mayTrust(pinnedFingerprint: String?, requestedFingerprint: String): Boolean {
        if (!isValidFingerprint(requestedFingerprint)) return false
        if (pinnedFingerprint != null && !isValidFingerprint(pinnedFingerprint)) return false
        return pinnedFingerprint == null || pinnedFingerprint == requestedFingerprint
    }
}
