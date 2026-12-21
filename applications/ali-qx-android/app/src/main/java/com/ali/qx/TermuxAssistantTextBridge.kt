package com.ali.qx

import org.json.JSONObject
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/** Synchronous worker-thread adapter over TermuxMcpClient's asynchronous RUN_COMMAND callback. */
internal class TermuxAssistantTextBridge(
    private val client: TermuxMcpClient
) : AssistantTextBridge {
    override fun exchange(envelope: JSONObject, cancellation: ProviderRequestCancellation?): JSONObject {
        val result = CompletableFuture<Result<JSONObject>>()
        val handle = client.runAssistantTextEnvelope(JSONObject(envelope.toString())) { outcome ->
            result.complete(outcome)
        }
        cancellation?.onCancel { handle.cancel() }
        return try {
            result.get(125, TimeUnit.SECONDS).getOrThrow()
        } catch (error: Exception) {
            handle.cancel()
            throw error
        }
    }
}
