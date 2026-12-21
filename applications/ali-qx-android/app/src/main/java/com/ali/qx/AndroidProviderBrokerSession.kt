package com.ali.qx

import android.app.Activity

/**
 * Composes the encrypted credential store, native per-request consent UI, and an injected
 * provider transport. No transport is selected or created implicitly by this class.
 */
internal class AndroidProviderBrokerSession(
    activity: Activity,
    transport: ProviderTransport
) {
    private val broker = AndroidProviderBrokerFactory.create(
        activity.applicationContext,
        transport
    )
    private val consent = AndroidProviderConsentDialog(activity)

    fun execute(
        proposal: ProviderBrokerProposal,
        cancellation: ProviderRequestCancellation = ProviderRequestCancellation()
    ): ProviderBrokerResult = broker.execute(proposal, consent, cancellation)
}
