package com.ali.qx

import android.content.Context

/** Metadata-only view of whether a provider-scoped encrypted credential exists. */
internal fun interface ProviderCredentialPresence {
    fun hasCredential(providerId: String): Boolean
}

internal enum class AssistantProviderReadinessState {
    NO_PROVIDER_CONFIGURED,
    CANDIDATE_CONFIGURED_NO_CREDENTIAL,
    CANDIDATE_CONFIGURED_CREDENTIAL_PRESENT
}

/**
 * Readiness deliberately describes configuration, not activation. Production construction has
 * no broker or transport, so this boundary cannot perform a provider request in D10.
 */
internal data class AssistantProviderReadiness(
    val state: AssistantProviderReadinessState,
    val configuredProviderCount: Int,
    val credentialPresentProviderCount: Int,
    val localOnlyAvailable: Boolean = true,
    val providerActivated: Boolean = false
)

internal class AssistantRuntimeComposition(
    private val settingsStore: AndroidProviderSettingsStore,
    private val credentialPresence: ProviderCredentialPresence,
    private val broker: AndroidProviderBroker? = null,
    private val consentAuthorizer: ProviderConsentAuthorizer? = null
) {
    fun readiness(): AssistantProviderReadiness {
        val configured = settingsStore.list()
        val credentialsPresent = configured.count { credentialPresence.hasCredential(it.providerId) }
        val state = when {
            configured.isEmpty() -> AssistantProviderReadinessState.NO_PROVIDER_CONFIGURED
            credentialsPresent == 0 -> AssistantProviderReadinessState.CANDIDATE_CONFIGURED_NO_CREDENTIAL
            else -> AssistantProviderReadinessState.CANDIDATE_CONFIGURED_CREDENTIAL_PRESENT
        }
        return AssistantProviderReadiness(
            state = state,
            configuredProviderCount = configured.size,
            credentialPresentProviderCount = credentialsPresent
        )
    }

    /** The production MainActivity path remains explicitly local-only for D10. */
    fun createLocalOnlyCoordinator(
        store: AssistantConversationStore,
        textBridge: AssistantTextBridge,
        processMarker: String,
        bootMarker: String,
        now: () -> Long = { System.currentTimeMillis() }
    ): AssistantConversationCoordinator = AssistantConversationCoordinator(
        store = store,
        textBridge = textBridge,
        broker = null,
        consentAuthorizer = null,
        processMarker = processMarker,
        bootMarker = bootMarker,
        now = now
    )

    /**
     * Provider execution is dependency-injected and intended for deterministic integration tests.
     * Production composition does not provide a broker/authorizer; it therefore fails closed.
     */
    fun executeConfiguredCandidate(
        store: AssistantConversationStore,
        textBridge: AssistantTextBridge,
        messages: List<ProviderBrokerMessage>,
        providerId: String,
        modelId: String,
        processMarker: String,
        bootMarker: String,
        dataSummary: String = "",
        cancellation: ProviderRequestCancellation = ProviderRequestCancellation(),
        now: () -> Long = { System.currentTimeMillis() }
    ): List<AssistantMessage> {
        val configured = settingsStore.list().singleOrNull { it.providerId == providerId }
            ?: throw IllegalArgumentException("QX_PROVIDER_NOT_CONFIGURED")
        require(configured.modelId == modelId) { "QX_PROVIDER_MODEL_NOT_CONFIGURED" }
        check(credentialPresence.hasCredential(providerId)) {
            "QX_PROVIDER_CREDENTIAL_UNAVAILABLE"
        }
        val activeBroker = checkNotNull(broker) { "QX_PROVIDER_DISABLED" }
        val activeConsent = checkNotNull(consentAuthorizer) { "QX_PROVIDER_DISABLED" }
        val ensureCandidateStillConfigured = {
            val stillConfigured = runCatching {
                settingsStore.list().any { it.providerId == providerId && it.modelId == modelId } &&
                    credentialPresence.hasCredential(providerId)
            }.getOrDefault(false)
            if (!stillConfigured) {
                cancellation.cancel()
                throw java.util.concurrent.CancellationException("QX_PROVIDER_CONFIGURATION_CHANGED")
            }
        }
        return AssistantConversationCoordinator(
            store = store,
            textBridge = textBridge,
            broker = activeBroker,
            consentAuthorizer = activeConsent,
            processMarker = processMarker,
            bootMarker = bootMarker,
            now = now
        ).execute(
            messages, providerId, modelId, dataSummary, cancellation,
            providerGuard = ensureCandidateStillConfigured
        )
    }

    companion object {
        /** Production D10 composition intentionally injects no broker and no transport. */
        fun production(context: Context): AssistantRuntimeComposition {
            val appContext = context.applicationContext
            val credentials = AndroidProviderCredentialStore(appContext)
            return AssistantRuntimeComposition(
                settingsStore = AndroidProviderSettingsStore(appContext),
                credentialPresence = ProviderCredentialPresence { providerId ->
                    credentials.hasCredential(providerId)
                }
            )
        }
    }
}
