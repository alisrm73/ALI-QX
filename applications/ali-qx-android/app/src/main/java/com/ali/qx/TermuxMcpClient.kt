package com.ali.qx

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import org.json.JSONObject
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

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
}

/**
 * One-request-per-process MCP client over Termux RUN_COMMAND.
 *
 * The client supports two fixed profiles: the six core plus four optional
 * Workspace read-only tools, and a constrained assistant profile. Repair writes
 * are reachable only through the assistant profile and an explicit native approval dialog.
 */
internal class TermuxMcpClient(
    context: Context,
    private val approvalHandler: (RepairApprovalPrompt) -> Boolean = { false }
) {
    private val appContext = context.applicationContext
    private val approvalSigner by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        AndroidRepairApprovalSigner(appContext)
    }
    @Volatile private var assistantAllowedTools: Set<String> = emptySet()
    private val executor = Executors.newSingleThreadExecutor { task ->
        Thread(task, "ali-qx-termux-mcp").apply { isDaemon = true }
    }

    fun discoverTools(callback: (Result<McpConnectionSnapshot>) -> Unit) {
        executor.execute {
            val result = runCatching { discoverToolsBlocking() }
            runCatching { callback(result) }
        }
    }

    fun discoverAssistantTools(callback: (Result<McpConnectionSnapshot>) -> Unit) {
        assistantAllowedTools = emptySet()
        executor.execute {
            val result = runCatching {
                discoverToolsBlocking(assistantMode = true).also { snapshot ->
                    assistantAllowedTools = snapshot.tools.map { it.name }.toSet()
                }
            }
            runCatching { callback(result) }
        }
    }

    fun close() {
        assistantAllowedTools = emptySet()
        executor.shutdownNow()
    }

    /** Executes an assistant-profile tool only if it was present in the last strict assistant catalogue. */
    fun callAssistantTool(
        name: String,
        arguments: JSONObject,
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                requireTermuxReadyForInvocation()
                TermuxMcpHandshakeGuards.requireAssistantToolName(name)
                check(name in SAFE_ASSISTANT_READ_TOOLS) {
                    "This client method only permits non-mutating assistant tools"
                }
                check(name in assistantAllowedTools) {
                    "MCP assistant tool was not present in the last verified catalogue"
                }
                val params = JSONObject()
                    .put("name", name)
                    .put("arguments", JSONObject(arguments.toString()))
                val response = executeMcpRequest("tools/call", 3, params, assistantMode = true)
                requireJsonRpcResult(response, 3)
            }
            runCatching { callback(result) }
        }
    }

    /** Executes repair only after the caller has presented the exact preview and the server confirms native approval. */
    fun executeApprovedRepair(
        arguments: JSONObject,
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                requireTermuxReadyForInvocation()
                check("qx_repair_execute" in assistantAllowedTools) {
                    "Repair execution is unavailable until the signed assistant profile is verified"
                }
                val params = JSONObject()
                    .put("name", "qx_repair_execute")
                    .put("arguments", JSONObject(arguments.toString()))
                val response = executeMcpRequest("tools/call", 3, params, assistantMode = true)
                requireJsonRpcResult(response, 3)
            }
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
                requireJsonRpcResult(response, requestId)
            }
            runCatching { callback(result) }
        }
    }

    private fun discoverToolsBlocking(assistantMode: Boolean = false): McpConnectionSnapshot {
        requireTermuxReadyForInvocation()

        val discovery = executeMcpRequest("server/discover", 1, assistantMode = assistantMode)
        val discoveryResult = requireJsonRpcResult(discovery, 1)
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
        if (assistantMode) {
            TermuxMcpHandshakeGuards.requireAssistantServerIdentity(serverName, serverVersion)
        } else {
            TermuxMcpHandshakeGuards.requireServerIdentity(serverName, serverVersion)
        }

        val listing = executeMcpRequest("tools/list", 2, assistantMode = assistantMode)
        val listingResult = requireJsonRpcResult(listing, 2)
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
        if (assistantMode) {
            TermuxMcpHandshakeGuards.requireAssistantToolCatalogue(tools.map { it.name })
        } else {
            TermuxMcpHandshakeGuards.requireToolCatalogue(tools.map { it.name })
        }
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
        assistantMode: Boolean = false
    ): JSONObject {
        val params = JSONObject(additionalParams.toString()).put(
            "_meta",
            JSONObject()
                .put("io.modelcontextprotocol/protocolVersion", MCP_PROTOCOL_VERSION)
                .put("io.modelcontextprotocol/clientCapabilities", JSONObject())
        )
        val request = JSONObject()
            .put("jsonrpc", "2.0")
            .put("id", requestId)
            .put("method", method)
            .put("params", params)
            .toString() + "\n"
        val workspaceBridge = runCatching {
            AndroidWorkspaceBridgeServer(
                ProjectStore(appContext),
                approvalSigner,
                approvalHandler
            )
        }.getOrNull()
        val envelope = JSONObject().put("aiReadOnly", !assistantMode)
        if (assistantMode) envelope.put("aiAssistant", true)
        workspaceBridge?.let { envelope.put("workspaceBridge", it.config) }
        val stdin = envelope.toString() + "\n" + request
        try {
            TermuxMcpTransportGuards.requireRequestWithinLimit(stdin, MAX_REQUEST_BYTES)
        } catch (error: Exception) {
            workspaceBridge?.close()
            throw error
        }

        val executionId = nextExecutionId()
        val resultFuture = CompletableFuture<Bundle>()
        TermuxMcpPendingResults.register(executionId, resultFuture)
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
            putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf(TERMUX_MOBILE_MCP_SCRIPT))
            putExtra("com.termux.RUN_COMMAND_WORKDIR", TERMUX_MCP_WORKDIR)
            putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            putExtra(
                "com.termux.RUN_COMMAND_STDIN",
                stdin
            )
            putExtra(
                "com.termux.RUN_COMMAND_COMMAND_LABEL",
                when {
                    assistantMode && method == "tools/call" -> "ALI-QX assistant MCP tool"
                    assistantMode -> "ALI-QX assistant MCP discovery"
                    method == "tools/call" -> "ALI-QX read-only MCP tool"
                    else -> "ALI-QX MCP discovery"
                }
            )
            putExtra(
                "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION",
                when {
                    assistantMode && method == "tools/call" ->
                        "Bounded assistant MCP tool. Repair execution requires an explicit native approval dialog."
                    assistantMode -> "Assistant MCP discovery with optional local workspace approval capability."
                    method == "tools/call" ->
                        "One explicitly allowlisted read-only MCP tool; no file writes or repair execution."
                    else -> "Read-only MCP protocol discovery and tool catalogue."
                }
            )
            putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", resultPendingIntent)
        }

        try {
            appContext.startService(commandIntent)
            val bundle = TermuxMcpTransportGuards.await(resultFuture, COMMAND_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            val commandResult = parseCommandResult(bundle)
            check(commandResult.internalErrorCode == Activity.RESULT_OK) {
                commandResult.internalErrorMessage.ifBlank { "فشل Termux في بدء أمر MCP" }
            }
            check(commandResult.exitCode == 0) {
                commandResult.stderr.take(500).ifBlank { "انتهى أمر MCP برمز " + commandResult.exitCode }
            }
            val boundedStdout = TermuxMcpTransportGuards.requireResponseWithinLimit(
                commandResult.stdout,
                commandResult.stdoutOriginalLength,
                MAX_RESPONSE_BYTES
            )
            return try {
                JSONObject(boundedStdout.trim())
            } catch (_: Exception) {
                throw IllegalStateException(
                    commandResult.stderr.take(500).ifBlank { "استجابة MCP ليست JSON صالحاً" }
                )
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

    private fun requireJsonRpcResult(response: JSONObject, expectedId: Int): JSONObject {
        TermuxMcpHandshakeGuards.requireResponseIdentity(
            response.opt("jsonrpc") as? String,
            response.opt("id"),
            expectedId
        )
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
        private val SAFE_ASSISTANT_READ_TOOLS = setOf(
            "qx_environment_list",
            "qx_android_toolchain_probe",
            "qx_project_list",
            "qx_project_select",
            "qx_project_manifest_validate",
            "qx_project_diagnose",
            "qx_repair_propose",
            "qx_repair_preview",
            "qx_workspace_project_list",
            "qx_workspace_entries",
            "qx_workspace_read",
            "qx_workspace_analyze"
        )
        private const val TERMUX_PACKAGE = "com.termux"
        private const val TERMUX_RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService"
        private const val TERMUX_RUN_COMMAND_ACTION = "com.termux.RUN_COMMAND"
        private const val TERMUX_RUN_COMMAND_PERMISSION = "com.termux.permission.RUN_COMMAND"
        private const val TERMUX_NODE_PATH = "/data/data/com.termux/files/usr/bin/node"
        private const val TERMUX_MOBILE_MCP_SCRIPT =
            "/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server/src/mobile-stdio.js"
        private const val TERMUX_MCP_WORKDIR =
            "/data/data/com.termux/files/home/ALI-QX/integrations/mcp-server"
        private const val MCP_PROTOCOL_VERSION = TermuxMcpHandshakeGuards.PROTOCOL_VERSION
        private const val MAX_REQUEST_BYTES = 128 * 1024
        private const val MAX_RESPONSE_BYTES = 64 * 1024
        private const val COMMAND_TIMEOUT_SECONDS = 120L
        private val executionIds = AtomicInteger((System.nanoTime() and 0x3fffffff).toInt())
    }
}
