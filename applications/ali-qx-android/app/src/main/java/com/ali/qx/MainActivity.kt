package com.ali.qx

import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : Activity() {
    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(248, 246, 242)
        window.navigationBarColor = Color.WHITE
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        val store = ProjectStore(this)
        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(248, 246, 242))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = false
                databaseEnabled = false
                allowFileAccess = false
                allowContentAccess = false
                javaScriptCanOpenWindowsAutomatically = false
                setSupportMultipleWindows(false)
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                safeBrowsingEnabled = true
            }
            addJavascriptInterface(AndroidHostBridge(store), "AndroidHost")
            webViewClient = LocalAssetsClient()
        }
        setContentView(webView)
        webView.loadUrl(APP_URL)
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("AndroidHost")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private inner class LocalAssetsClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            return !isLocalAsset(request.url)
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
            val uri = request.url
            if (request.method != "GET" || !isLocalAsset(uri)) return blockedResponse()
            val encodedPath = uri.encodedPath ?: return notFoundResponse()
            val relativePath = encodedPath.removePrefix("/assets/")
            if (relativePath.isBlank() || relativePath.contains('\\') ||
                relativePath.split('/').any { it == "." || it == ".." }) {
                return notFoundResponse()
            }
            return try {
                val stream = assets.open(relativePath)
                WebResourceResponse(
                    mimeType(relativePath),
                    "UTF-8",
                    200,
                    "OK",
                    mapOf(
                        "Cache-Control" to "no-store",
                        "X-Content-Type-Options" to "nosniff",
                        "Content-Security-Policy" to "default-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'"
                    ),
                    stream
                )
            } catch (_: Exception) {
                notFoundResponse()
            }
        }
    }

    private fun isLocalAsset(uri: Uri): Boolean =
        uri.scheme == "https" &&
            uri.host == ASSET_HOST &&
            (uri.encodedPath ?: "").startsWith("/assets/")

    private fun blockedResponse(): WebResourceResponse =
        WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), null)

    private fun notFoundResponse(): WebResourceResponse =
        WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)

    private fun mimeType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
        "html" -> "text/html"
        "css" -> "text/css"
        "js", "mjs" -> "application/javascript"
        "json" -> "application/json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        else -> "application/octet-stream"
    }

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val APP_URL = "https://appassets.androidplatform.net/assets/index.html"
    }
}

private class AndroidHostBridge(private val store: ProjectStore) {
    @JavascriptInterface
    fun listProjects(): String = JSONArray().apply {
        store.listProjects().forEach { put(projectJson(it)) }
    }.toString()

    @JavascriptInterface
    fun createProject(title: String): String = runCatching {
        val project = store.createProject(title)
        JSONObject().put("ok", true).put("project", projectJson(project)).toString()
    }.getOrElse { errorJson(it) }

    @JavascriptInterface
    fun readSource(projectId: String): String = runCatching {
        JSONObject()
            .put("ok", true)
            .put("source", store.readSource(projectId))
            .toString()
    }.getOrElse { errorJson(it) }

    @JavascriptInterface
    fun saveSource(projectId: String, source: String): String = runCatching {
        val project = store.saveSource(projectId, source)
        JSONObject().put("ok", true).put("project", projectJson(project)).toString()
    }.getOrElse { errorJson(it) }

    private fun projectJson(project: LocalProject): JSONObject =
        JSONObject()
            .put("id", project.id)
            .put("title", project.title)
            .put("createdAt", project.createdAt)
            .put("updatedAt", project.updatedAt)

    private fun errorJson(error: Throwable): String =
        JSONObject()
            .put("ok", false)
            .put("error", error.message ?: "تعذرت العملية المحلية")
            .toString()
}
