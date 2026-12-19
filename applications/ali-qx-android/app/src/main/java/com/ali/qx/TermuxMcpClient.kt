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
 * This client never invokes tools/call. It performs protocol discovery and
 * tools/list only. Tool execution is intentionally a separate approval-gated step.
 */
internal class TermuxMcpClient(context: Context) {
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

    private fun discoverToolsBlocking(): McpConnectionSnapshot {
        requireTermuxReadyForInvocation()

        val discovery = executeMcpRequest("server/discover", 1)
        val discoveryResult = requireJsonRpcResult(discovery, 1)
        val serverInfo = discoveryResult.optJSONObject("_meta")
            ?.optJSONObject("io.modelcontextprotocol/serverInfo")
        val serverName = serverInfo?.optString("name")?.takeIf { it.isNotBlank() } ?: "ALI-QX MCP"
        val serverVersion = serverInfo?.optString("version")?.takeIf { it.isNotBlank() } ?: "unknown"

        val listing = executeMcpRequest("tools/list", 2)
        val listingResult = requireJsonRpcResult(listing, 2)
        val toolArray = listingResult.optJSONArray("tools")
            ?: throw IllegalStateException("MCP tools/list returned no tools array")
        require(toolArray.length() in 1..128) { "MCP returned an empty or oversized tool catalogue" }

        val tools = (0 until toolArray.length()).map { index ->
            val tool = toolArray.optJSONObject(index)
                ?: throw IllegalStateException("MCP returned an invalid tool definition")
            val name = tool.optString("name").trim()
            require(name.isNotEmpty() && name.length <= 120) { "MCP returned an invalid tool name" }
            McpToolDescriptor(
                name = name,
                description = tool.optString("description").take(600),
                inputSchemaJson = tool.optJSONObject("inputSchema")?.toString()
            )
        }.distinctBy { it.name }
        require(tools.isNotEmpty()) { "MCP did not advertise any usable tools" }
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

    private fun executeMcpRequest(method: String, requestId: Int): JSONObject {
        val request = JSONObject()
            .put("jsonrpc", "2.0")
            .put("id", requestId)
            .put("method", method)
            .put("params", JSONObject().put(
                "_meta",
                JSONObject()
                    .put("io.modelcontextprotocol/protocolVersion", MCP_PROTOCOL_VERSION)
                    .put("io.modelcontextprotocol/clientCapabilities", JSONObject())
            ))
            .toString() + "\n"
        val stdin = JSONObject().put("aiReadOnly", true).toString() + "\n" + request
        require(stdin.toByteArray(Charsets.UTF_8).size <= MAX_REQUEST_BYTES) {
            "MCP request envelope exceeds the Android transport limit"
        }

        val executionId = nextExecutionId()
        val resultFuture = CompletableFuture<Bundle>()
        TermuxMcpPendingResults.register(executionId, resultFuture)
        val callbackIntent = Intent(appContext, TermuxMcpResultReceiver::class.java)
            .putExtra(TermuxMcpResultReceiver.EXTRA_EXECUTION_ID, executionId)
        val pendingFlags = PendingIntent.FLAG_ONE_SHOT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val resultPendingIntent = PendingIntent.getBroadcast(
            appContext, executionId, callbackIntent, pendingFlags
        )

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
            putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "ALI-QX MCP discovery")
            putExtra(
                "com.termux.RUN_COMMAND_COMMAND_DESCRIPTION",
                "Read-only MCP protocol discovery and tool catalogue; no tool execution."
            )
            putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", resultPendingIntent)
        }

        try {
            appContext.startService(commandIntent)
            val bundle = resultFuture.get(COMMAND_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            val commandResult = parseCommandResult(bundle)
            check(commandResult.internalErrorCode == Activity.RESULT_OK) {
                commandResult.internalErrorMessage.ifBlank { "فشل Termux في بدء أمر MCP" }
            }
            check(commandResult.exitCode == 0) {
                commandResult.stderr.take(500).ifBlank { "انتهى أمر MCP برمز " + commandResult.exitCode }
            }
            check(commandResult.stdout.isNotBlank()) { "لم يُرجع خادم MCP أي استجابة" }
            check(
                commandResult.stdoutOriginalLength == null ||
                    commandResult.stdoutOriginalLength == commandResult.stdout.toByteArray(Charsets.UTF_8).size
            ) { "استجابة MCP اقتُطعت بسبب حد نقل Termux؛ لم تُقبل النتيجة" }
            check(commandResult.stdout.toByteArray(Charsets.UTF_8).size <= MAX_RESPONSE_BYTES) {
                "استجابة MCP تجاوزت الحد الآمن المعتمد في تطبيق Android"
            }
            return try {
                JSONObject(commandResult.stdout.trim())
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
        require(response.optString("jsonrpc") == "2.0" && response.optInt("id", -1) == expectedId) {
            "MCP returned a response with an unexpected JSON-RPC identity"
        }
        val error = response.optJSONObject("error")
        if (error != null) {
            throw IllegalStateException(
                "MCP " + error.optInt("code") + ": " + error.optString("message").take(400)
            )
        }
        return response.optJSONObject("result")
            ?: throw IllegalStateException("MCP response did not contain a result object")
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
        private const val MCP_PROTOCOL_VERSION = "2026-07-28"
        private const val MAX_REQUEST_BYTES = 128 * 1024
        private const val MAX_RESPONSE_BYTES = 64 * 1024
        private const val COMMAND_TIMEOUT_SECONDS = 120L
        private val executionIds = AtomicInteger((System.nanoTime() and 0x3fffffff).toInt())
    }
}
