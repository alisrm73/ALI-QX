package com.ali.qx

import android.content.Context

internal interface AndroidSyntheticProviderTrialUsePersistence {
    fun isUsed(): Boolean
    fun markUsed(): Boolean
}

/**
 * Durable one-attempt latch for the owner-approved synthetic Groq trial.
 * It is claimed only after the final broker consent and before credential decryption.
 */
internal class AndroidSyntheticProviderTrialUseStore private constructor(
    private val persistence: AndroidSyntheticProviderTrialUsePersistence
) {
    constructor(context: Context) : this(
        object : AndroidSyntheticProviderTrialUsePersistence {
            private val preferences = context.applicationContext.getSharedPreferences(
                PREFERENCES_NAME,
                Context.MODE_PRIVATE
            )

            override fun isUsed(): Boolean = preferences.getBoolean(USED_KEY, false)

            override fun markUsed(): Boolean =
                preferences.edit().putBoolean(USED_KEY, true).commit()
        }
    )

    internal constructor(persistence: AndroidSyntheticProviderTrialUsePersistence, testOnly: Boolean) : this(persistence)

    fun isUsed(): Boolean = synchronized(LOCK) { persistence.isUsed() }

    fun claimOnce() = synchronized(LOCK) {
        check(!persistence.isUsed()) { "QX_SYNTHETIC_TRIAL_ALREADY_USED" }
        check(persistence.markUsed()) { "QX_SYNTHETIC_TRIAL_STATE_WRITE_FAILED" }
    }

    private companion object {
        const val PREFERENCES_NAME = "qx_synthetic_provider_trial"
        const val USED_KEY = "groq_trial_used_v1"
        val LOCK = Any()
    }
}
