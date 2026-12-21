package com.ali.qx

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.URL
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

/**
 * Native, provider-neutral OpenAI-compatible HTTPS transport.
 *
 * It is deliberately not registered or constructed by production UI code in this offline phase.
 * A trusted descriptor must be supplied by application code; untrusted bridge data never chooses
 * the URL, host, path, headers, or model allow-list.
 */
internal data class AndroidProviderEndpoint(
    val providerId: String,
    val endpoint: String,
    val allowedModels: Set<String>,
    val maxRequestBytes: Int = 128 * 1024,
    val connectTimeoutMs: Int = 15_000,
    /** Trusted provider-edge mapping; null omits the optional wire field. */
    val includeReasoning: Boolean? = null,
    /** Emits tool_choice=none without ever supplying a tools catalogue. */
    val disableToolChoice: Boolean = false
) {
    init {
        require(providerId.matches(Regex("^[a-z][a-z0-9._-]{0,79}$")))
        require(allowedModels.isNotEmpty() && allowedModels.all { it.isNotBlank() && it.length <= 120 })
        require(maxRequestBytes in 1..(128 * 1024))
        require(connectTimeoutMs in 1..30_000)

        val parsed = URL(endpoint)
        require(parsed.protocol == "https")
        require(parsed.host.isNotBlank() && parsed.host == parsed.host.lowercase())
        require(!parsed.host.matches(Regex("^[0-9.]+$")) && !parsed.host.contains(":"))
        require(parsed.port == -1 || parsed.port == 443)
        require(parsed.userInfo == null && parsed.query == null && parsed.ref == null)
        require(parsed.path.startsWith("/") && parsed.path.isNotEmpty())
    }
}

internal fun interface AndroidHttpsConnectionFactory {
    fun open(url: URL): HttpsURLConnection
}

internal class AndroidProviderHttpTransport(
    private val endpoint: AndroidProviderEndpoint,
    private val connectionFactory: AndroidHttpsConnectionFactory,
    private val monotonicNanos: () -> Long = System::nanoTime
) : ProviderTransport {

    override fun validateEndpoint(providerId: String, endpointIdentity: String?) {
        require(providerId == endpoint.providerId && endpointIdentity == endpoint.endpoint) {
            "QX_PROVIDER_ENDPOINT_MISMATCH"
        }
    }

    override fun execute(
        request: ProviderTransportRequest,
        cancellation: ProviderRequestCancellation
    ): ProviderTransportResponse {
        cancellation.throwIfCancelled()
        require(request.providerId == endpoint.providerId) { "QX_PROVIDER_ENDPOINT_MISMATCH" }
        validateEndpoint(request.providerId, request.endpointIdentity)
        require(request.maxCompletionTokens in 1..256) { "QX_PROVIDER_TOKEN_LIMIT_INVALID" }
        require(request.modelId in endpoint.allowedModels) { "QX_PROVIDER_MODEL_NOT_ALLOWED" }
        require(request.timeoutMs in 1..120_000) { "QX_PROVIDER_TIMEOUT_INVALID" }
        require(request.maxResponseBytes in 1..(1024 * 1024)) { "QX_PROVIDER_RESPONSE_LIMIT_INVALID" }
        require(request.credential.isNotEmpty()) { "QX_PROVIDER_CREDENTIAL_UNAVAILABLE" }
        require(request.messages.isNotEmpty() && request.messages.size <= 40) {
            "QX_PROVIDER_REQUEST_INVALID"
        }
        var messageBytes = 0L
        request.messages.forEach {
            require(it.role in setOf("user", "assistant") && it.content.isNotEmpty() &&
                it.content.length <= 20_000) {
                "QX_PROVIDER_REQUEST_INVALID"
            }
            messageBytes += it.content.toByteArray(StandardCharsets.UTF_8).size
        }
        require(messageBytes <= 128L * 1024L) { "QX_PROVIDER_REQUEST_TOO_LARGE" }

        val url = URL(endpoint.endpoint)
        require(url.protocol == "https" && url.host == URL(endpoint.endpoint).host &&
            (url.port == -1 || url.port == 443) && url.path == URL(endpoint.endpoint).path &&
            url.userInfo == null && url.query == null && url.ref == null) {
            "QX_PROVIDER_ENDPOINT_INVALID"
        }

        val bodyJson = JSONObject()
            .put("model", request.modelId)
            .put("max_completion_tokens", request.maxCompletionTokens)
            .put("messages", org.json.JSONArray().apply {
                request.messages.forEach { message ->
                    put(JSONObject().put("role", message.role).put("content", message.content))
                }
            })
            .apply {
                endpoint.includeReasoning?.let { put("include_reasoning", it) }
                if (endpoint.disableToolChoice) put("tool_choice", "none")
            }
        val body = bodyJson.toString().toByteArray(StandardCharsets.UTF_8)
        require(body.size <= endpoint.maxRequestBytes) { "QX_PROVIDER_REQUEST_TOO_LARGE" }

        val start = monotonicNanos()
        val deadline = start + request.timeoutMs.toLong() * 1_000_000L
        val deadlineExpired = AtomicBoolean(false)
        val watchdog = ScheduledThreadPoolExecutor(1) { task ->
            Thread(task, "qx-provider-deadline").apply { isDaemon = true }
        }.apply { removeOnCancelPolicy = true }
        val watchdogFuture = watchdog.schedule({
            deadlineExpired.set(true)
            cancellation.cancel()
        }, request.timeoutMs.toLong(), TimeUnit.MILLISECONDS)

        fun checkActive() {
            if (deadlineExpired.get()) throw java.util.concurrent.TimeoutException("QX_PROVIDER_TIMEOUT")
            cancellation.throwIfCancelled()
        }
        fun remainingMs(): Int {
            checkActive()
            val remaining = deadline - monotonicNanos()
            if (remaining <= 0L) throw java.util.concurrent.TimeoutException("QX_PROVIDER_TIMEOUT")
            return ((remaining + 999_999L) / 1_000_000L).coerceIn(1L, Int.MAX_VALUE.toLong()).toInt()
        }

        var connection: HttpsURLConnection? = null
        try {
            remainingMs()
            connection = connectionFactory.open(url)
            val activeConnection = connection
            require(activeConnection.url.toString() == endpoint.endpoint) {
                "QX_PROVIDER_CONNECTION_ENDPOINT_MISMATCH"
            }
            cancellation.onCancel { activeConnection.disconnect() }
            checkActive()

            activeConnection.requestMethod = "POST"
            activeConnection.doOutput = true
            activeConnection.doInput = true
            activeConnection.useCaches = false
            activeConnection.instanceFollowRedirects = false
            activeConnection.connectTimeout = minOf(endpoint.connectTimeoutMs, remainingMs())
            activeConnection.readTimeout = remainingMs()
            activeConnection.setRequestProperty("Content-Type", "application/json")
            activeConnection.setRequestProperty("Accept", "application/json")
            activeConnection.setRequestProperty("Accept-Encoding", "identity")
            // HttpsURLConnection requires an immutable header String. Convert at the last
            // responsible moment; the broker clears the source CharArray after execute.
            activeConnection.setRequestProperty("Authorization", "Bearer " + String(request.credential))
            activeConnection.setFixedLengthStreamingMode(body.size)

            activeConnection.outputStream.use { output ->
                var offset = 0
                while (offset < body.size) {
                    remainingMs()
                    val count = minOf(WRITE_CHUNK_BYTES, body.size - offset)
                    output.write(body, offset, count)
                    offset += count
                    remainingMs()
                }
                output.flush()
                remainingMs()
            }
            checkActive()
            val status = activeConnection.responseCode
            if (status !in 200..299) throw IllegalStateException("QX_PROVIDER_HTTP_ERROR")

            val contentType = activeConnection.contentType.orEmpty()
            require(JSON_CONTENT_TYPE.matches(contentType.trim())) {
                "QX_PROVIDER_CONTENT_TYPE_INVALID"
            }
            val contentEncoding = activeConnection.getHeaderField("Content-Encoding")
            require(contentEncoding.isNullOrBlank() || contentEncoding.equals("identity", ignoreCase = true)) {
                "QX_PROVIDER_CONTENT_ENCODING_INVALID"
            }
            val contentLength = activeConnection.getHeaderField("Content-Length")
            if (contentLength != null) {
                require(contentLength.matches(Regex("^[0-9]+$"))) {
                    "QX_PROVIDER_CONTENT_LENGTH_INVALID"
                }
                require(contentLength.toLongOrNull()?.let { it <= request.maxResponseBytes.toLong() } == true) {
                    "QX_PROVIDER_RESPONSE_TOO_LARGE"
                }
            }

            val effectiveCap = minOf(request.maxResponseBytes, GLOBAL_RESPONSE_CAP)
            val bytes = ByteArrayOutputStream(minOf(effectiveCap, 8192))
            val input: InputStream = activeConnection.inputStream
            input.use { stream ->
                val buffer = ByteArray(8192)
                while (true) {
                    activeConnection.readTimeout = remainingMs()
                    val count = stream.read(buffer)
                    cancellation.throwIfCancelled()
                    if (count < 0) break
                    if (bytes.size().toLong() + count > effectiveCap.toLong()) {
                        activeConnection.disconnect()
                        throw IllegalStateException("QX_PROVIDER_RESPONSE_TOO_LARGE")
                    }
                    bytes.write(buffer, 0, count)
                }
            }
            checkActive()
            val decoded = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes.toByteArray()))
                .toString()
            val json = JSONObject(decoded)
            require(json.optString("model") == request.modelId) {
                "QX_PROVIDER_RESPONSE_IDENTITY_MISMATCH"
            }
            val choices = json.optJSONArray("choices")
                ?: throw IllegalArgumentException("QX_PROVIDER_RESPONSE_INVALID")
            require(choices.length() == 1) { "QX_PROVIDER_RESPONSE_INVALID" }
            val choice = choices.getJSONObject(0)
            require(choice.optString("finish_reason") != "tool_calls" &&
                choice.optString("finish_reason") != "function_call") {
                "QX_PROVIDER_TOOL_CALL_REJECTED"
            }
            val message = choice.getJSONObject("message")
            require(message.length() == 2 &&
                message.optString("role") == "assistant" &&
                message.opt("content") is String) {
                "QX_PROVIDER_RESPONSE_INVALID"
            }
            val text = message.getString("content")
            require(text.isNotEmpty()) { "QX_PROVIDER_RESPONSE_INVALID" }
            require(text.toByteArray(StandardCharsets.UTF_8).size <= effectiveCap) {
                "QX_PROVIDER_RESPONSE_TOO_LARGE"
            }
            return ProviderTransportResponse(request.providerId, request.modelId, text)
        } catch (error: java.util.concurrent.CancellationException) {
            if (deadlineExpired.get()) throw java.util.concurrent.TimeoutException("QX_PROVIDER_TIMEOUT")
            throw error
        } catch (error: java.util.concurrent.TimeoutException) {
            throw error
        } catch (_: Exception) {
            if (deadlineExpired.get()) throw java.util.concurrent.TimeoutException("QX_PROVIDER_TIMEOUT")
            if (cancellation.isCancelled()) throw java.util.concurrent.CancellationException("QX_PROVIDER_REQUEST_CANCELLED")
            throw IllegalStateException("QX_PROVIDER_TRANSPORT_FAILED")
        } finally {
            watchdogFuture.cancel(false)
            watchdog.shutdownNow()
            try {
                watchdog.awaitTermination(WATCHDOG_SHUTDOWN_WAIT_MS, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
            }
            runCatching { connection?.disconnect() }
        }
    }

    companion object {
        /** Platform factory; opening is deferred until an explicitly invoked transport request. */
        fun platformConnectionFactory() = AndroidHttpsConnectionFactory { url ->
            url.openConnection() as? HttpsURLConnection
                ?: throw IllegalStateException("QX_PROVIDER_HTTPS_REQUIRED")
        }

        private const val GLOBAL_RESPONSE_CAP = 1024 * 1024
        private const val WRITE_CHUNK_BYTES = 4 * 1024
        private const val WATCHDOG_SHUTDOWN_WAIT_MS = 1_000L
        private val JSON_CONTENT_TYPE =
            Regex("^application/(?:[a-z0-9.+-]+\\+)?json(?:\\s*;.*)?$", RegexOption.IGNORE_CASE)
    }
}
