package com.ali.qx

import android.content.Context

/**
 * Wires the broker to the app-private encrypted credential store.
 * A transport must be explicitly injected; there is deliberately no default network transport.
 */
internal object AndroidProviderBrokerFactory {
    fun create(
        context: Context,
        transport: ProviderTransport
    ): AndroidProviderBroker {
        val credentialStore = AndroidProviderCredentialStore(context.applicationContext)
        return AndroidProviderBroker(
            credentialLoader = { providerId -> credentialStore.loadChars(providerId) },
            transport = transport
        )
    }
}
