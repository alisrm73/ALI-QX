package com.ali.qx

import android.app.Activity
import org.json.JSONObject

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
    private val dispatcher = AndroidProviderBridgeDispatcher(broker, consent)

    fun execute(
        proposal: ProviderBrokerProposal,
        cancellation: ProviderRequestCancellation = ProviderRequestCancellation(),
        beforeCredentialLoad: () -> Unit = {}
    ): ProviderBrokerResult = broker.execute(
        proposal,
        consent,
        cancellation,
        beforeTransport = beforeCredentialLoad
    )

    /** Dispatches a validated provider_request envelope through the same consent-bound broker. */
    fun dispatch(envelope: JSONObject): JSONObject = dispatcher.dispatch(envelope)
}
