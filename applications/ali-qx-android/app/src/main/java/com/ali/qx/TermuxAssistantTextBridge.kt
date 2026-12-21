package com.ali.qx

import org.json.JSONObject
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/** Synchronous worker-thread adapter over TermuxMcpClient's asynchronous RUN_COMMAND callback. */
internal class TermuxAssistantTextBridge(
    private val client: TermuxMcpClient
) : AssistantTextBridge {
    override fun exchange(envelope: JSONObject): JSONObject {
        val result = CompletableFuture<Result<JSONObject>>()
        client.runAssistantTextEnvelope(JSONObject(envelope.toString())) { outcome ->
            result.complete(outcome)
        }
        return result.get(125, TimeUnit.SECONDS).getOrThrow()
    }
}
