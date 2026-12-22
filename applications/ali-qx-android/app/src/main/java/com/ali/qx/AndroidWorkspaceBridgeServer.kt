package com.ali.qx

import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.IOException
import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

private fun JSONObject.toBridgeMap(): Map<String, Any?> {
    val result = linkedMapOf<String, Any?>()
    keys().forEach { key ->
        val value = opt(key)
        result[key] = when (value) {
            JSONObject.NULL -> null
            is JSONObject -> value.toBridgeMap()
            is JSONArray -> value.toBridgeList()
            else -> value
        }
    }
    return result
}

private fun Map<String, Any?>.toBridgeJsonObject(): JSONObject {
    val result = JSONObject()
    forEach { (key, value) ->
        result.put(key, when (value) {
            null -> JSONObject.NULL
            is Map<*, *> -> {
                val nested = linkedMapOf<String, Any?>()
                value.forEach { (nestedKey, nestedValue) ->
                    if (nestedKey is String) nested[nestedKey] = nestedValue
                }
                nested.toBridgeJsonObject()
            }
            is List<*> -> JSONArray().apply {
                value.forEach { item ->
                    put(when (item) {
                        null -> JSONObject.NULL
                        is Map<*, *> -> {
                            val nested = linkedMapOf<String, Any?>()
                            item.forEach { (nestedKey, nestedValue) ->
                                if (nestedKey is String) nested[nestedKey] = nestedValue
                            }
                            nested.toBridgeJsonObject()
                        }
                        is List<*> -> JSONArray(item)
                        else -> item
                    })
                }
            }
            else -> value
        })
    }
    return result
}

private fun JSONArray.toBridgeList(): List<Any?> =
    (0 until length()).map { index ->
        when (val value = opt(index)) {
            JSONObject.NULL -> null
            is JSONObject -> value.toBridgeMap()
            is JSONArray -> value.toBridgeList()
            else -> value
        }
    }

/**
 * One-session bridge from Termux's Node process to the native app's private
 * ProjectStore. Reads are available to the fixed assistant profile; writes are
 * possible only after the native approval callback signs an exact change set.
 * It uses a per-request TCP socket bound exclusively to IPv4 loopback, with a
 * random per-session token; it does not expose a network service to other devices.
 */
internal class AndroidWorkspaceBridgeServer(
    store: ProjectStore,
    approvalHandler: ((AndroidWorkspaceRepairApprovalRequest) -> Boolean)? = null,
    private val artifactStore: AndroidBuildArtifactStore? = null
) : Closeable {
    private val token = newSessionToken()
    private val server = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
    private val signer = if (approvalHandler != null) runCatching { AndroidRepairApprovalSigner() }.getOrNull() else null
    private val dispatcher = AndroidWorkspaceBridgeDispatcher(store, token, signer, approvalHandler)
    private val closed = AtomicBoolean(false)
    private val clients = ThreadPoolExecutor(
        1, 4, 30L, TimeUnit.SECONDS, ArrayBlockingQueue(8)
    )
    private val acceptThread = Thread({
        while (!closed.get()) {
            val socket = try {
                server.accept()
            } catch (error: IOException) {
                if (!closed.get()) continue
                break
            }
            try {
                clients.execute { handleClient(socket) }
            } catch (_: Exception) {
                runCatching { socket.close() }
            }
        }
    }, "ali-qx-workspace-accept").apply { isDaemon = true; start() }

    val config: JSONObject
        get() = JSONObject()
            .put("transport", "tcp-loopback")
            .put("host", "127.0.0.1")
            .put("port", server.localPort)
            .put("token", token)

    private fun handleClient(socket: Socket) {
        socket.use { client ->
            runCatching {
                client.soTimeout = CLIENT_TIMEOUT_MS
                val requestLine = readBoundedLine(client.inputStream, MAX_REQUEST_BYTES)
                val request = JSONObject(requestLine)
                val requestToken = request.optString("token")
                val method = request.optString("method")
                val path = request.optString("path")
                val payload = if (method == "PUT" && path == "/v1/build-artifacts/receive") {
                    if (!MessageDigest.isEqual(token.toByteArray(StandardCharsets.UTF_8),
                            requestToken.toByteArray(StandardCharsets.UTF_8))) {
                        throw SecurityException("Workspace session token is invalid")
                    }
                    val body = request.optJSONObject("body")
                        ?: throw IllegalArgumentException("Build artifact metadata is missing")
                    val expectedKeys = setOf(
                        "jobId", "projectId", "projectDigest", "sizeBytes", "sha256",
                        "signatureVerified", "zipalignVerified"
                    )
                    require(body.keys().asSequence().toSet() == expectedKeys) {
                        "Build artifact metadata contains missing or unexpected fields"
                    }
                    val sizeNumber = body.opt("sizeBytes") as? Number
                        ?: throw IllegalArgumentException("Build artifact size must be an integer")
                    val sizeBytes = sizeNumber.toLong()
                    require(sizeNumber.toDouble().isFinite() &&
                        sizeNumber.toDouble() == sizeBytes.toDouble()) {
                        "Build artifact size must be an integer"
                    }
                    val receiver = artifactStore
                        ?: throw IllegalStateException("Build artifact receiving is unavailable")
                    val transfer = AndroidBuildArtifactTransferRequest(
                        jobId = body.opt("jobId") as? String ?: "",
                        projectId = body.opt("projectId") as? String ?: "",
                        projectDigest = body.opt("projectDigest") as? String ?: "",
                        sizeBytes = sizeBytes,
                        sha256 = body.opt("sha256") as? String ?: "",
                        signatureVerified = body.opt("signatureVerified") == true,
                        zipalignVerified = body.opt("zipalignVerified") == true
                    )
                    val receipt = receiver.receive(client.inputStream, transfer)
                    JSONObject().put("status", 200).put("body", JSONObject()
                        .put("jobId", receipt.jobId)
                        .put("projectId", receipt.projectId)
                        .put("projectDigest", receipt.projectDigest)
                        .put("fileName", receipt.fileName)
                        .put("sizeBytes", receipt.sizeBytes)
                        .put("sha256", receipt.sha256)
                        .put("signatureVerified", receipt.signatureVerified)
                        .put("zipalignVerified", receipt.zipalignVerified))
                } else {
                    val bodyPresent = request.has("body") && !request.isNull("body")
                    val bodyObject = request.optJSONObject("body")
                    val response = dispatcher.dispatch(AndroidWorkspaceBridgeRequest(
                        token = requestToken,
                        method = method,
                        path = path,
                        bodyPresent = bodyPresent,
                        body = bodyObject?.toBridgeMap()
                    ))
                    JSONObject().put("status", response.status)
                        .put("body", response.body.toBridgeJsonObject())
                }
                val bytes = (payload.toString() + "\n").toByteArray(StandardCharsets.UTF_8)
                require(bytes.size <= MAX_RESPONSE_BYTES) { "Workspace bridge response exceeds its limit" }
                client.outputStream.write(bytes)
                client.outputStream.flush()
            }.onFailure { error ->
                runCatching {
                    val response = JSONObject()
                        .put("status", 400)
                        .put("body", JSONObject()
                            .put("error", "workspace_request_failed")
                            .put("message", (error.message ?: "Workspace request failed").take(300)))
                    client.outputStream.write((response.toString() + "\n").toByteArray(StandardCharsets.UTF_8))
                    client.outputStream.flush()
                }
            }
        }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        runCatching { server.close() }
        clients.shutdownNow()
        runCatching { acceptThread.join(500L) }
        signer?.close()
    }

    companion object {
        private const val CLIENT_TIMEOUT_MS = 300_000
        private const val MAX_REQUEST_BYTES = 112 * 1024
        private const val MAX_RESPONSE_BYTES = 56 * 1024

        private fun newSessionToken(): String {
            val bytes = ByteArray(32)
            SecureRandom().nextBytes(bytes)
            return Base64.encodeToString(
                bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
            )
        }

        private fun readBoundedLine(input: java.io.InputStream, limit: Int): String {
            val output = ByteArrayOutputStream()
            while (true) {
                val value = input.read()
                if (value < 0) throw IOException("Workspace request ended before its delimiter")
                if (value == 10) break
                require(output.size() < limit) { "Workspace request exceeds its limit" }
                output.write(value)
            }
            return String(output.toByteArray(), StandardCharsets.UTF_8)
        }
    }
}

/** Pure request/response values keep the security policy testable without Android JSON stubs. */
internal data class AndroidWorkspaceBridgeRequest(
    val token: String,
    val method: String,
    val path: String,
    val bodyPresent: Boolean,
    val body: Map<String, Any?>? = null
)

internal data class AndroidWorkspaceBridgeResponse(
    val status: Int,
    val body: Map<String, Any?>
)

/** Android-independent request dispatcher; write routes require a signed native approval. */
internal class AndroidWorkspaceBridgeDispatcher(
    private val store: ProjectStore,
    private val sessionToken: String,
    signer: AndroidWorkspaceRepairSigner? = null,
    approvalHandler: ((AndroidWorkspaceRepairApprovalRequest) -> Boolean)? = null
) {
    private val workspaceAdapter = AndroidProjectWorkspaceAdapter(store)
    private val repairDispatcher = AndroidWorkspaceRepairDispatcher(store, signer, approvalHandler)

    fun dispatch(request: AndroidWorkspaceBridgeRequest): AndroidWorkspaceBridgeResponse {
        if (!constantTimeEquals(sessionToken, request.token)) {
            return response(401, error("workspace_unauthorized", "Workspace session token is invalid"))
        }
        val rawPath = request.path
        if (rawPath.isBlank() || rawPath.length > 2048 || !rawPath.startsWith("/v1/")) {
            return response(400, error("workspace_path_invalid", "Workspace path is invalid"))
        }
        val repairResponse = repairDispatcher.dispatch(request)
        if (repairResponse != null) return repairResponse
        if (request.method != "GET" || request.bodyPresent) {
            return response(405, error("workspace_method_not_allowed", "Only approved Workspace routes are available"))
        }
        return try {
            val uri = URI(rawPath)
            val result = when {
                uri.path == "/v1/projects" -> listProjects()
                uri.path.matches(Regex("/v1/projects/[^/]+/entries")) -> {
                    val projectId = decode(uri.path.split("/")[3])
                    listEntries(projectId)
                }
                uri.path.matches(Regex("/v1/projects/[^/]+/file")) -> {
                    val projectId = decode(uri.path.split("/")[3])
                    val relativePath = queryParameter(uri.rawQuery, "path")
                        ?: throw WorkspaceBridgeException(400, "workspace_path_invalid", "File path is required")
                    readFile(projectId, relativePath)
                }
                uri.path.matches(Regex("/v1/projects/[^/]+/analysis")) -> {
                    val projectId = decode(uri.path.split("/")[3])
                    analyzeProject(projectId)
                }
                else -> throw WorkspaceBridgeException(404, "workspace_not_found", "Workspace route was not found")
            }
            response(200, result)
        } catch (error: WorkspaceBridgeException) {
            response(error.status, error(error.code, error.message ?: "Workspace request failed"))
        } catch (error: Exception) {
            response(400, error("workspace_request_failed", (error.message ?: "Workspace request failed").take(300)))
        }
    }

    private fun listProjects(): Map<String, Any?> {
        val projects = store.listProjects().mapNotNull { project ->
            val model = store.readApprovedProjectModel(project.id) ?: return@mapNotNull null
            if (model.title != project.title) return@mapNotNull null
            mapOf("id" to project.id, "name" to project.title)
        }.take(MAX_PROJECTS)
        return mapOf("projects" to projects)
    }

    private fun listEntries(projectId: String): Map<String, Any?> {
        val project = requireApprovedProject(projectId)
        val entries = store.listProjectEntries(projectId)
            .asSequence()
            .filter { isSafeRelativePath(it.name) }
            .take(MAX_ENTRIES)
            .map { entry ->
                mapOf(
                    "path" to entry.name,
                    "directory" to entry.isDirectory,
                    "sizeBytes" to entry.sizeBytes
                )
            }.toList()
        return mapOf(
            "project" to mapOf("id" to projectId, "name" to project.title),
            "entries" to entries
        )
    }

    private fun readFile(projectId: String, relativePath: String): Map<String, Any?> {
        val project = requireApprovedProject(projectId)
        if (relativePath == ".qx-project.json") {
            val raw = project.rawJson
            val size = raw.toByteArray(Charsets.UTF_8).size
            if (size > MAX_READ_BYTES) {
                throw WorkspaceBridgeException(413, "workspace_manifest_too_large",
                    "Mobile MCP project manifests are limited to $MAX_READ_BYTES UTF-8 bytes")
            }
            return mapOf(
                "path" to relativePath,
                "content" to raw,
                "contentDigest" to digest(raw),
                "sizeBytes" to size
            )
        }
        if (!isSafeRelativePath(relativePath)) {
            throw WorkspaceBridgeException(403, "workspace_sensitive_path_blocked",
                "Sensitive or unsafe project path is blocked")
        }
        val file = try {
            workspaceAdapter.readFile(projectId, project.digest, relativePath)
        } catch (error: Exception) {
            throw WorkspaceBridgeException(404, "file_not_found_or_unreadable",
                (error.message ?: "Project file is not readable").take(250))
        }
        if (file.sizeBytes > MAX_READ_BYTES) {
            throw WorkspaceBridgeException(413, "workspace_file_too_large",
                "Mobile MCP file reads are limited to $MAX_READ_BYTES UTF-8 bytes")
        }
        return mapOf(
            "path" to file.relativePath,
            "content" to file.content,
            "contentDigest" to file.contentDigest,
            "sizeBytes" to file.sizeBytes
        )
    }

    private fun analyzeProject(projectId: String): Map<String, Any?> {
        val project = requireApprovedProject(projectId)
        val entries = store.listProjectEntries(projectId).filter { isSafeRelativePath(it.name) }
        val files = entries.filterNot { it.isDirectory }
        val extensions = mutableMapOf<String, Int>()
        files.forEach { file ->
            val extension = file.name.substringAfterLast('.', "").lowercase()
            if (extension.isNotBlank()) extensions[extension] = (extensions[extension] ?: 0) + 1
        }
        val analysis = mapOf(
            "fileCount" to files.size,
            "directoryCount" to entries.count { it.isDirectory },
            "entryCount" to entries.size,
            "totalBytes" to files.sumOf { it.sizeBytes },
            "extensions" to extensions,
            "hasMainQx" to files.any { it.name == "main.qx" }
        )
        return mapOf(
            "project" to mapOf("id" to projectId, "name" to project.title),
            "analysis" to analysis
        )
    }

    private fun requireApprovedProject(projectId: String): ApprovedProjectModel =
        store.readApprovedProjectModel(projectId) ?: throw WorkspaceBridgeException(
            403, "workspace_project_not_approved",
            "The selected project has no valid, currently approved QX manifest"
        )

    private fun isSafeRelativePath(value: String): Boolean {
        if (value.isBlank() || value.length > 255 || value.startsWith("/") ||
            value.contains('\\') || value.split('/').any { it.isBlank() || it == "." || it == ".." }) {
            return false
        }
        val segments = value.split('/').map { it.lowercase() }
        val blocked = setOf(".git", ".qx-workspace", ".ssh", ".aws", ".azure",
            ".kube", ".docker", "secrets", "secret", "credentials", "credential")
        if (segments.any { it in blocked }) return false
        val name = segments.last()
        val sensitiveName = Regex("(?i)(?:^|[-_.])(?:secret|token|password|credential|private[-_]key)(?:[-_.]|$)")
        return segments.none { sensitiveName.containsMatchIn(it) } &&
            !name.startsWith(".env") && !name.endsWith(".keystore") &&
            !name.endsWith(".jks") && !name.endsWith(".pem") &&
            !name.endsWith(".key") && !name.endsWith(".properties")
    }

    private fun JSONObject.toMap(): Map<String, Any?> {
        val result = linkedMapOf<String, Any?>()
        keys().forEach { key ->
            val value = opt(key)
            result[key] = when (value) {
                JSONObject.NULL -> null
                is JSONObject -> value.toMap()
                is JSONArray -> value.toList()
                else -> value
            }
        }
        return result
    }

    private fun JSONArray.toList(): List<Any?> =
        (0 until length()).map { index ->
            when (val value = opt(index)) {
                JSONObject.NULL -> null
                is JSONObject -> value.toMap()
                is JSONArray -> value.toList()
                else -> value
            }
        }

    private fun queryParameter(rawQuery: String?, key: String): String? {
        if (rawQuery.isNullOrBlank()) return null
        return rawQuery.split('&').firstNotNullOfOrNull { item ->
            val pair = item.split('=', limit = 2)
            if (decode(pair[0]) == key) decode(pair.getOrElse(1) { "" }) else null
        }
    }

    private fun decode(value: String): String = URLDecoder.decode(value, "UTF-8")

    private fun response(status: Int, body: Map<String, Any?>) =
        AndroidWorkspaceBridgeResponse(status, body)

    private fun error(code: String, message: String): Map<String, Any?> =
        mapOf("error" to code, "message" to message)

    private fun digest(value: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        return "sha256:" + bytes.joinToString("") { byte ->
            (byte.toInt() and 0xff).toString(16).padStart(2, '0')
        }
    }

    private fun constantTimeEquals(expected: String, actual: String): Boolean =
        MessageDigest.isEqual(expected.toByteArray(Charsets.UTF_8), actual.toByteArray(Charsets.UTF_8))

    private class WorkspaceBridgeException(
        val status: Int,
        val code: String,
        message: String
    ) : Exception(message)

    companion object {
        private const val MAX_PROJECTS = 100
        private const val MAX_ENTRIES = 100
        private const val MAX_READ_BYTES = 20 * 1024
    }
}
