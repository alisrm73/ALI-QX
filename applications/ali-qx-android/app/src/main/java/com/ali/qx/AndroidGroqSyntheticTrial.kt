package com.ali.qx

import android.app.Activity

/**
 * Executes only the fixed, one-shot synthetic Groq trial.
 *
 * It is intentionally separate from MainActivity's ordinary local conversation path:
 * no chat history is read or appended, and the broker requires a second exact per-request
 * consent before it loads the encrypted credential or opens HTTPS.
 */
internal class AndroidGroqSyntheticTrial(
    private val activity: Activity
) {
    private val gate = AndroidSyntheticProviderTrialGate()

    fun prepare(): SyntheticProviderTrialPreview = gate.prepare()

    fun execute(
        reviewedPreview: SyntheticProviderTrialPreview,
        cancellation: ProviderRequestCancellation
    ): ProviderBrokerResult {
        val appContext = activity.applicationContext
        val configured = AndroidProviderSettingsStore(appContext).list()
            .singleOrNull { it.providerId == AndroidSyntheticProviderTrialGate.PROVIDER_ID }
            ?: throw IllegalStateException("QX_GROQ_NOT_CONFIGURED")
        check(configured.modelId == reviewedPreview.modelId &&
            configured.modelId == AndroidSyntheticProviderTrialGate.MODEL_ID) {
            "QX_GROQ_MODEL_NOT_CONFIGURED"
        }
        check(AndroidProviderCredentialStore(appContext)
            .hasCredential(AndroidSyntheticProviderTrialGate.PROVIDER_ID)) {
            "QX_PROVIDER_CREDENTIAL_UNAVAILABLE"
        }

        // Called only after the user advances from the first synthetic-preview screen.
        val proposal = gate.confirm(reviewedPreview, confirmed = true)
        val endpoint = AndroidProviderEndpoint(
            providerId = reviewedPreview.providerId,
            endpoint = reviewedPreview.endpointIdentity,
            allowedModels = setOf(reviewedPreview.modelId),
            includeReasoning = false,
            disableToolChoice = true
        )
        val transport = AndroidProviderHttpTransport(
            endpoint = endpoint,
            connectionFactory = AndroidProviderHttpTransport.platformConnectionFactory()
        )
        val useStore = AndroidSyntheticProviderTrialUseStore(appContext)
        var attemptClaimed = false
        return AndroidProviderBrokerSession(activity, transport)
            .execute(proposal, cancellation) {
                if (!attemptClaimed) {
                    useStore.claimOnce()
                    attemptClaimed = true
                }
            }
    }
}
