package com.ali.qx

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CancellationException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicBoolean
import java.util.UUID

internal data class McpToolDescriptor(
    val name: String,
    val description: String,
    val inputSchemaJson: String?
)

internal data class McpConnectionSnapshot(
    val serverName: String,
    val serverVersion: String,
    val tools: List<McpToolDescriptor>
)

internal data class TermuxCommandResult(
    val stdout: String,
    val stderr: String,
    val exitCode: Int,
    val internalErrorCode: Int,
    val internalErrorMessage: String,
    val stdoutOriginalLength: Int?,
    val stderrOriginalLength: Int?
)

/** Receives only explicit, one-shot results addressed to this app's private receiver. */
class TermuxMcpResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val requestId = intent.getIntExtra(EXTRA_EXECUTION_ID, INVALID_REQUEST_ID)
        if (requestId == INVALID_REQUEST_ID) return
        val result = intent.getBundleExtra(TERMUX_RESULT_BUNDLE)
        if (result == null) {
            TermuxMcpPendingResults.fail(requestId, IllegalStateException("Termux returned no result bundle"))
        } else {
            TermuxMcpPendingResults.complete(requestId, result)
        }
    }

    companion object {
        const val EXTRA_EXECUTION_ID = "ali.qx.termux_mcp.execution_id"
        const val INVALID_REQUEST_ID = -1
        private const val TERMUX_RESULT_BUNDLE = "result"
    }
}

private object TermuxMcpPendingResults {
    private val pending = ConcurrentHashMap<Int, CompletableFuture<Bundle>>()

    fun register(id: Int, future: CompletableFuture<Bundle>) {
        check(pending.putIfAbsent(id, future) == null) { "Duplicate Termux MCP request id" }
    }

    fun complete(id: Int, bundle: Bundle) {
        pending.remove(id)?.complete(bundle)
    }

    fun fail(id: Int, error: Throwable) {
        pending.remove(id)?.completeExceptionally(error)
    }

    fun remove(id: Int) {
        pending.remove(id)
    }

    fun cancel(id: Int) {
        pending.remove(id)?.completeExceptionally(CancellationException("QX_TERMUX_TEXT_REQUEST_CANCELLED"))
    }
}

internal class TermuxAssistantTextCancellation {
    private val cancelled = AtomicBoolean(false)
    private val executionId = AtomicInteger(TermuxMcpResultReceiver.INVALID_REQUEST_ID)

    fun cancel() {
        cancelled.set(true)
        val id = executionId.get()
        if (id != TermuxMcpResultReceiver.INVALID_REQUEST_ID) TermuxMcpPendingResults.cancel(id)
    }

    fun isCancelled(): Boolean = cancelled.get()

    fun attach(id: Int) {
        executionId.set(id)
        if (cancelled.get()) TermuxMcpPendingResults.cancel(id)
    }
}

/**
 * One-request-per-process MCP client over Termux RUN_COMMAND.
 *
 * This client performs protocol discovery and tools/list against the fixed native
 * assistant profile. Read calls remain restricted to the read-only subset; repair
 * calls use a separate exact allowlist and require the native approval host.
 */
internal class TermuxMcpClient(
    context: Context,
    private val approvalHandler: ((AndroidWorkspaceRepairApprovalRequest) -> Boolean)? = null
) {
    private val appContext = context.applicationContext
    private val executor = Executors.newSingleThreadExecutor { task ->
        Thread(task, "ali-qx-termux-mcp").apply { isDaemon = true }
    }

    fun discoverTools(callback: (Result<McpConnectionSnapshot>) -> Unit) {
        executor.execute {
            val result = runCatching { discoverToolsBlocking() }
            runCatching { callback(result) }
        }
    }

    /** Executes one exact read-only tool after validating its name against the fixed client allowlist. */
    fun callReadOnlyTool(
        name: String,
        arguments: JSONObject,
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                requireTermuxReadyForInvocation()
                TermuxMcpHandshakeGuards.requireReadOnlyToolName(name)
                val requestId = 3
                val params = JSONObject()
                    .put("name", name)
                    .put("arguments", JSONObject(arguments.toString()))
                val response = executeMcpRequest("tools/call", requestId, params)
                requireJsonRpcResult(response, requestId, "tools/call")
            }
            runCatching { callback(result) }
        }
    }

    /** Sends a bounded local conversation to the Termux-side QX Assistant Runtime. */
    fun runAssistantConversation(
        messages: JSONArray,
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                requireTermuxReadyForInvocation()
                require(messages.length() in 1..40) {
                    "يجب أن تحتوي المحادثة على رسالة واحدة إلى 40 رسالة"
                }
                val requestMessages = JSONArray(messages.toString())
                val bridgeRequestId = "qx_assistant_" + UUID.randomUUID().toString().replace("-", "")
                val bridgeEnvelope = JSONObject()
                    .put("protocol", AssistantBridgeProtocol.PROTOCOL)
                    .put("requestId", bridgeRequestId)
                    .put("operation", "prepare")
                    .put("payload", JSONObject().put("messages", requestMessages))
                AssistantBridgeProtocol.validate(bridgeEnvelope)
                val params = JSONObject()
                    .put("messages", requestMessages)
                    .put("bridgeEnvelope", bridgeEnvelope)
                val response = executeMcpRequest("assistant/run", 3, params)
                val result = requireJsonRpcResult(response, 3, "assistant/run")
                check(result.optString("bridgeProtocol") == AssistantBridgeProtocol.PROTOCOL &&
                    result.optString("bridgeRequestId") == bridgeRequestId &&
                    result.optBoolean("bridgeAccepted", false)) {
                    "لم يؤكد مضيف Termux قبول بروتوكول ربط المساعد المحلي"
                }
                result
            }
            runCatching { callback(result) }
        }
    }


    /** Invokes the isolated V2 text-only Termux entry point; no MCP discovery or tools are involved. */
    fun runAssistantTextEnvelope(
        envelope: JSONObject,
        callback: (Result<JSONObject>) -> Unit
    ): TermuxAssistantTextCancellation {
        val cancellation = TermuxAssistantTextCancellation()
        executor.execute {
            val result = runCatching {
                check(!cancellation.isCancelled()) { "QX_TERMUX_TEXT_REQUEST_CANCELLED" }
                requireTermuxReadyForInvocation()
                AssistantBridgeV2Protocol.validate(envelope)
                check(envelope.optString("operation") == "prepare" ||
                    envelope.optString("operation") == "resume") {
                    "QX_TEXT_HOST_OPERATION_UNSUPPORTED"
                }
                executeMcpRequest(
                    "assistant-text",
                    4,
                    JSONObject().put("_rawEnvelope", envelope.toString()),
                    COMMAND_TIMEOUT_SECONDS,
                    cancellation
                )
            }
            runCatching { callback(result) }
        }
        return cancellation
    }

    /** Sends a broker-produced provider_response envelope back to the local Termux bridge. */
    fun submitAssistantBridgeResponse(
        envelope: JSONObject,
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                requireTermuxReadyForInvocation()
                AssistantBridgeProtocol.validate(envelope)
                check(envelope.optString("operation") == "provider_response") {
                    "QX_ASSISTANT_BRIDGE_RESPONSE_REQUIRED"
                }
                val requestId = 3
                val params = JSONObject().put("envelope", JSONObject(envelope.toString()))
                val response = executeMcpRequest("assistant/bridge", requestId, params)
                val accepted = requireJsonRpcResult(response, requestId, "assistant/bridge")
                check(accepted.optString("bridgeProtocol") == AssistantBridgeProtocol.PROTOCOL &&
                    accepted.optString("bridgeRequestId") == envelope.optString("requestId") &&
                    accepted.optString("bridgeOperation") == "provider_response" &&
                    accepted.optBoolean("bridgeAccepted", false)) {
                    "QX_ASSISTANT_BRIDGE_RESPONSE_NOT_ACCEPTED"
                }
                accepted
            }
            runCatching { callback(result) }
        }
    }

    /** Executes only one tool from the fixed native assistant catalogue. */
    fun callAssistantTool(
        name: String,
        arguments: JSONObject,
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                requireTermuxReadyForInvocation()
                TermuxMcpHandshakeGuards.requireAssistantToolName(name)
                val params = JSONObject()
                    .put("name", name)
                    .put("arguments", JSONObject(arguments.toString()))
                val timeout = if (name == TermuxMcpHandshakeGuards.BUILD_ARTIFACT_TRANSFER_TOOL_NAME) {
                    ARTIFACT_TRANSFER_TIMEOUT_SECONDS
                } else COMMAND_TIMEOUT_SECONDS
                val response = executeMcpRequest("tools/call", 3, params, timeout)
                requireJsonRpcResult(response, 3, "tools/call")
            }
            runCatching { callback(result) }
        }
    }

    private fun discoverToolsBlocking(): McpConnectionSnapshot {
        requireTermuxReadyForInvocation()

        val discovery = executeMcpRequest("server/discover", 1)
        val discoveryResult = requireJsonRpcResult(discovery, 1, "server/discover")
        val supportedVersions = discoveryResult.optJSONArray("supportedVersions")
            ?: throw IllegalStateException("MCP discovery returned no supported protocol versions")
        val versions = (0 until supportedVersions.length()).map { index ->
            supportedVersions.opt(index)
        }
        TermuxMcpHandshakeGuards.requireSupportedProtocolVersion(versions)

        val serverInfo = discoveryResult.optJSONObject("_meta")
            ?.optJSONObject("io.modelcontextprotocol/serverInfo")
            ?: throw IllegalStateException("MCP discovery returned no server identity")
        val serverName = serverInfo.opt("name") as? String
            ?: throw IllegalStateException("MCP discovery returned an invalid server name")
        val serverVersion = serverInfo.opt("version") as? String
            ?: throw IllegalStateException("MCP discovery returned an invalid server version")
        TermuxMcpHandshakeGuards.requireServerIdentity(serverName, serverVersion)

        val listing = executeMcpRequest("tools/list", 2)
        val listingResult = requireJsonRpcResult(listing, 2, "tools/list")
        val listingServerInfo = listingResult.optJSONObject("_meta")
            ?.optJSONObject("io.modelcontextprotocol/serverInfo")
            ?: throw IllegalStateException("MCP tools/list returned no server identity")
        val listingServerName = listingServerInfo.opt("name") as? String
            ?: throw IllegalStateException("MCP tools/list returned an invalid server name")
        val listingServerVersion = listingServerInfo.opt("version") as? String
            ?: throw IllegalStateException("MCP tools/list returned an invalid server version")
        TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
            listingServerName, listingServerVersion, serverName, serverVersion
        )
        val toolArray = listingResult.optJSONArray("tools")
            ?: throw IllegalStateException("MCP tools/list returned no tools array")
        val tools = (0 until toolArray.length()).map { index ->
            val tool = toolArray.optJSONObject(index)
                ?: throw IllegalStateException("MCP returned an invalid tool definition")
            val name = tool.opt("name") as? String
                ?: throw IllegalStateException("MCP returned a tool without a valid name")
            require(name.isNotBlank() && name.length <= 120) { "MCP returned an invalid tool name" }
            val description = when (val rawDescription = tool.opt("description")) {
                null, JSONObject.NULL -> ""
                is String -> rawDescription.take(600)
                else -> throw IllegalStateException("MCP returned an invalid tool description")
            }
            val inputSchema = tool.optJSONObject("inputSchema")
                ?: throw IllegalStateException("MCP returned a tool without an input schema")
            McpToolDescriptor(
                name = name,
                description = description,
                inputSchemaJson = inputSchema.toString()
            )
        }
        TermuxMcpHandshakeGuards.requireToolCatalogue(tools.map { it.name })
        return McpConnectionSnapshot(serverName, serverVersion, tools)
    }

    private fun requireTermuxReadyForInvocation() {
        val serviceIntent = Intent(TERMUX_RUN_COMMAND_ACTION).setClassName(
            TERMUX_PACKAGE, TERMUX_RUN_COMMAND_SERVICE
        )
        val resolved = appContext.packageManager.resolveService(
            serviceIntent, PackageManager.MATCH_DEFAULT_ONLY
        )
        check(resolved != null) { "لم يتم العثور على واجهة RUN_COMMAND في Termux" }
        check(appContext.checkSelfPermission(TERMUX_RUN_COMMAND_PERMISSION) ==
            PackageManager.PERMISSION_GRANTED) {
            "صلاحية تشغيل الأوامر في Termux غير ممنوحة لتطبيق ALI-QX"
        }
    }

    private fun executeMcpRequest(
        method: String,
        requestId: Int,
        additionalParams: JSONObject = JSONObject(),
        timeoutSeconds: Long = COMMAND_TIMEOUT_SECONDS,
        cancellationHandle: TermuxAssistantTextCancellation? = null
    ): JSONObject {
        val textOnly = method == "assistant-text"
        val params = JSONObject(additionalParams.toString())
        if (!textOnly) {
            params.put("_meta", JSONObject()
                .put("io.modelcontextprotocol/protocolVersion", MCP_PROTOCOL_VERSION)
                .put("io.modelcontextprotocol/clientCapabilities", JSONObject()))
        }
        val request = if (textOnly) {
            params.getString("_rawEnvelope") + "\n"
        } else {
            JSONObject().put("jsonrpc", "2.0").put("id", requestId)
                .put("method", method).put("params", params).toString() + "\n"
        }
        var workspaceBridgeDiagnostic = "workspaceBridge=not-created"
        val workspaceBridge = if (textOnly) null else runCatching {
            val projectStore = ProjectStore(appContext)
            AndroidWorkspaceBridgeServer(
                projectStore,
                approvalHandler,
                AndroidBuildArtifactStore(appContext, projectStore)
            )
        }.onSuccess {
            workspaceBridgeDiagnostic = "workspaceBridge=created"
        }.onFailure { error ->
            val errorType = error.javaClass.simpleName.take(48).ifBlank { "Exception" }
            val safeMessage = (error.message ?: "no-message")
                .replace(Regex("""(?i)(?:/[^\s,;]+)+"""), "<path>")
                .replace(Regex("""[A-Za-z0-9_-]{40,64}"""), "<redacted>")
                .replace(Regex("""[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}"""), "<redacted>")
                .replace(Regex("""[^A-Za-z0-9 _.,:;()/<>=-]"""), "?")
                .replace(Regex("""\s+"""), " ")
                .take(120)
            workspaceBridgeDiagnostic =
                "workspaceBridge=unavailable,errorType=$errorType,errorMessage=$safeMessage"
        }.getOrNull()
        val envelope = JSONObject().put("aiAssistant", true)
        workspaceBridge?.let { envelope.put("workspaceBridge", it.config) }
        val stdin = if (textOnly) request else envelope.toString() + "\n" + request
        try {
            TermuxMcpTransportGuards.requireRequestWithinLimit(stdin, MAX_REQUEST_BYTES)
        } catch (error: Exception) {
            workspaceBridge?.close()
            throw error
        }

        val executionId = nextExecutionId()
        val resultFuture = CompletableFuture<Bundle>()
        TermuxMcpPendingResults.register(executionId, resultFuture)
        cancellationHandle?.attach(executionId)
        val callbackIntent = Intent(appContext, TermuxMcpResultReceiver::class.java)
            .putExtra(TermuxMcpResultReceiver.EXTRA_EXECUTION_ID, executionId)
        val pendingFlags = PendingIntent.FLAG_ONE_SHOT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val resultPendingIntent = try {
            PendingIntent.getBroadcast(appContext, executionId, callbackIntent, pendingFlags)
        } catch (error: Exception) {
            TermuxMcpPendingResults.remove(executionId)
            workspaceBridge?.close()
            throw error
        }

        val commandIntent = Intent(TERMUX_RUN_COMMAND_ACTION).setClassName(
            TERMUX_PACKAGE, TERMUX_RUN_COMMAND_SERVICE
        ).apply {
            putExtra("com.termux.RUN_COMMAND_PATH", TERMUX_NODE_PATH)
            putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf(
                if (textOnly) TERMUX_ASSISTANT_TEXT_SCRIPT else TERMUX_MOBILE_MCP_SCRIPT
            ))
            putExtra("com.termux.RUN_COMMAND_WORKDIR", TERMUX_MCP_WORKDIR)
            putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            putExtra(
                "com.termux.RUN_COMMAND_STDIN",
                stdin
            )
            putExtra(
                "com.termux.RUN_COMMAND_COMMAND_LABEL",
                when (method) {
                    "tools/call" -> "ALI-QX approved MCP tool"
                    "assistant/run" -> "ALI-QX local assistant conversation"
                    "assistant-text" -> "ALI-QX isolated text assistant"
                    else -> "ALI-QX MCP discovery"
                }
            )
            putExtra(
                "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION",
                when (method) {
                    "tools/call" ->
                        "One exact allowlisted MCP tool; project repair, build start, and APK receive require separate native confirmation and digest-bound checks."
                    "assistant/run" ->
                        "Legacy local assistant handoff; no provider is enabled by this request."
                    "assistant-text" ->
                        "Isolated V2 text-only request validation; no MCP tools, provider, or network transport."
                    else -> "Read-only MCP protocol discovery and tool catalogue."
                }
            )
            putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", resultPendingIntent)
        }

        try {
            appContext.startForegroundService(commandIntent)
            val bundle = TermuxMcpTransportGuards.await(resultFuture, timeoutSeconds, TimeUnit.SECONDS)
            val commandResult = parseCommandResult(bundle)
            val stdoutBytes = commandResult.stdout.toByteArray(Charsets.UTF_8).size
            val stderrBytes = commandResult.stderr.toByteArray(Charsets.UTF_8).size
            val diagnostics = TermuxMcpTransportGuards.safeTransportDiagnostics(
                stdoutBytes,
                stderrBytes,
                commandResult.exitCode,
                commandResult.stdoutOriginalLength?.let { it != stdoutBytes } ?: false,
                commandResult.stderrOriginalLength?.let { it != stderrBytes } ?: false
            ) + ", " + TermuxMcpTransportGuards.safeMobileInputDiagnostics(commandResult.stderr) +
                ", " + TermuxMcpTransportGuards.safeWorkspaceBridgeDiagnostics(commandResult.stderr) +
                ", " + workspaceBridgeDiagnostic
            check(commandResult.internalErrorCode == Activity.RESULT_OK) {
                commandResult.internalErrorMessage.ifBlank { "فشل Termux في بدء أمر MCP" } +
                    " (" + diagnostics + ")"
            }
            val boundedStdout = try {
                TermuxMcpTransportGuards.requireResponseWithinLimit(
                    commandResult.stdout,
                    commandResult.stdoutOriginalLength,
                    MAX_RESPONSE_BYTES
                )
            } catch (error: IllegalStateException) {
                throw IllegalStateException(
                    (error.message ?: "تعذر قبول استجابة MCP") + " (" + diagnostics + ")",
                    error
                )
            }
            check(commandResult.exitCode == 0) {
                "انتهى أمر MCP برمز " + commandResult.exitCode + " (" + diagnostics + ")"
            }
            return try {
                JSONObject(boundedStdout.trim()).put("_qx_transport_diagnostics", diagnostics)
            } catch (_: Exception) {
                throw IllegalStateException("استجابة MCP ليست JSON صالحاً (" + diagnostics + ")")
            }
        } catch (error: Exception) {
            resultPendingIntent.cancel()
            throw when (error) {
                is java.util.concurrent.TimeoutException ->
                    IllegalStateException("انتهت مهلة انتظار رد Termux بعد دقيقتين")
                is SecurityException ->
                    IllegalStateException("رفض Android أو Termux تشغيل قناة الاتصال: " + (error.message ?: "صلاحية مرفوضة"))
                else -> error
            }
        } finally {
            TermuxMcpPendingResults.remove(executionId)
            workspaceBridge?.close()
        }
    }

    private fun parseCommandResult(bundle: Bundle): TermuxCommandResult {
        val stdout = bundle.getString("stdout").orEmpty()
        val stderr = bundle.getString("stderr").orEmpty()
        return TermuxCommandResult(
            stdout = stdout,
            stderr = stderr,
            exitCode = bundle.getInt("exitCode", Int.MIN_VALUE),
            internalErrorCode = bundle.getInt("err", Int.MIN_VALUE),
            internalErrorMessage = bundle.getString("errmsg").orEmpty(),
            stdoutOriginalLength = readLength(bundle, "stdout_original_length"),
            stderrOriginalLength = readLength(bundle, "stderr_original_length")
        )
    }

    private fun readLength(bundle: Bundle, key: String): Int? = when (val value = bundle.get(key)) {
        is Int -> value
        is Long -> value.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        is String -> value.toIntOrNull()
        else -> null
    }

    private fun requireJsonRpcResult(
        response: JSONObject,
        expectedId: Int,
        requestMethod: String
    ): JSONObject {
        val transportDiagnostics = response.optString("_qx_transport_diagnostics", "transportDiagnostics=unavailable")
        val responseKeys = response.keys().asSequence()
            .map { it.toString() }
            .filter { it != "_qx_transport_diagnostics" }
            .toList()
        val rpcError = response.optJSONObject("error")
        try {
            TermuxMcpHandshakeGuards.requireResponseIdentity(
                response.opt("jsonrpc") as? String,
                response.opt("id"),
                expectedId,
                response.has("id"),
                response.has("id") && response.isNull("id"),
                responseKeys,
                requestMethod,
                true,
                true,
                rpcError?.opt("code"),
                rpcError?.opt("message")
            )
        } catch (error: IllegalStateException) {
            throw IllegalStateException(
                (error.message ?: "MCP response validation failed") + " (" + transportDiagnostics + ")",
                error
            )
        }
        val hasError = response.has("error") && !response.isNull("error")
        val hasResult = response.has("result") && !response.isNull("result")
        TermuxMcpHandshakeGuards.requireExclusiveResponsePayload(hasResult, hasError)
        if (hasError) {
            val error = response.optJSONObject("error")
                ?: throw IllegalStateException("MCP returned a malformed JSON-RPC error object")
            val code = error.opt("code")
            val message = error.opt("message")
            TermuxMcpHandshakeGuards.requireRpcError(code, message)
            throw IllegalStateException(
                "MCP " + (code as Number).toLong() + ": " + (message as String).take(400)
                        + " (" + transportDiagnostics + ")"
            )
        }
        val result = response.optJSONObject("result")
            ?: throw IllegalStateException("MCP response did not contain a result object")
        TermuxMcpHandshakeGuards.requireCompleteResultType(
            result.opt("resultType") as? String
        )
        return result
    }

    private fun nextExecutionId(): Int {
        while (true) {
            val candidate = executionIds.incrementAndGet().and(Int.MAX_VALUE)
            if (candidate != 0) return candidate
        }
    }

    companion object {
        private const val TERMUX_PACKAGE = "com.termux"
        private const val TERMUX_RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService"
        private const val TERMUX_RUN_COMMAND_ACTION = "com.termux.RUN_COMMAND"
        private const val TERMUX_RUN_COMMAND_PERMISSION = "com.termux.permission.RUN_COMMAND"
        private const val TERMUX_NODE_PATH = "/data/data/com.termux/files/usr/bin/node"
        private const val TERMUX_MOBILE_MCP_SCRIPT =
            "/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server/src/mobile-stdio.js"
        private const val TERMUX_MCP_WORKDIR =
            "/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server"
        private const val TERMUX_ASSISTANT_TEXT_SCRIPT =
            "/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server/src/assistant-text-stdio.js"
        private const val MCP_PROTOCOL_VERSION = TermuxMcpHandshakeGuards.PROTOCOL_VERSION
        private const val MAX_REQUEST_BYTES = 128 * 1024
        private const val MAX_RESPONSE_BYTES = 64 * 1024
        private const val COMMAND_TIMEOUT_SECONDS = 120L
        private const val ARTIFACT_TRANSFER_TIMEOUT_SECONDS = 300L
        private val executionIds = AtomicInteger((System.nanoTime() and 0x3fffffff).toInt())
    }
}
