import { createHash } from "node:crypto";

const WEB_ASSETS = Object.freeze(["index.html", "styles.css", "app.js"]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function safeTitle(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 120) {
    fail("QX_ANDROID_TITLE_INVALID", "Android project title is invalid");
  }
  return value.trim().replace(/[<>&"]/g, "");
}

function packageIdentity(projectId) {
  const digest = createHash("sha256").update(String(projectId)).digest("hex");
  return {
    namespace: "com.aliqx.generated.p" + digest.slice(0, 10)
  };
}

function kotlinSource(namespace) {
  return `package ${namespace}

import android.app.Activity
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.io.ByteArrayInputStream

class MainActivity : Activity() {
    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler(
                "/assets/",
                WebViewAssetLoader.AssetsPathHandler(this)
            )
            .build()

        webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = false
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }

        webView.addJavascriptInterface(QXBridge(), "QXNative")

        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url
                if (uri.scheme == "https" &&
                    uri.host == "appassets.androidplatform.net") {
                    return assetLoader.shouldInterceptRequest(uri)
                        ?: blockedResponse(404, "Not Found")
                }
                return blockedResponse(403, "Network access blocked")
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                return !(uri.scheme == "https" &&
                    uri.host == "appassets.androidplatform.net" &&
                    uri.path?.startsWith("/assets/") == true)
            }

            override fun onRenderProcessGone(
                view: WebView,
                detail: android.webkit.RenderProcessGoneDetail
            ): Boolean {
                view.destroy()
                finish()
                return true
            }
        }

        setContentView(webView)
        webView.loadUrl(
            "https://appassets.androidplatform.net/assets/www/index.html"
        )
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("QXNative")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun blockedResponse(
        status: Int,
        reason: String
    ): WebResourceResponse {
        return WebResourceResponse(
            "text/plain",
            "utf-8",
            status,
            reason,
            mapOf("Cache-Control" to "no-store"),
            ByteArrayInputStream(ByteArray(0))
        )
    }
}

class QXBridge {
    private val allowedEvents = setOf("ready", "interaction", "error")

    @JavascriptInterface
    fun getHostInfo(): String {
        return JSONObject()
            .put("schema", "QX_ANDROID_BRIDGE_V1")
            .put("platform", "android")
            .put("bridgeVersion", 1)
            .toString()
    }

    @JavascriptInterface
    fun emitEvent(name: String, payload: String): String {
        if (!allowedEvents.contains(name) || payload.length > 4096) {
            return JSONObject()
                .put("accepted", false)
                .put("code", "QX_BRIDGE_INPUT_REJECTED")
                .toString()
        }

        return try {
            JSONObject(payload)
            JSONObject()
                .put("accepted", true)
                .put("event", name)
                .toString()
        } catch (_: Exception) {
            JSONObject()
                .put("accepted", false)
                .put("code", "QX_BRIDGE_PAYLOAD_INVALID")
                .toString()
        }
    }
}
`;
}

export function generateAndroidProject({
  project,
  projectDigest,
  webProject
} = {}) {
  if (!project || typeof project !== "object" ||
      typeof project.projectId !== "string" ||
      typeof projectDigest !== "string" ||
      project.digest !== projectDigest) {
    fail("QX_ANDROID_PROJECT_INVALID", "Approved project identity is required");
  }

  if (!webProject || webProject.format !== "QX_WEB_PROJECT_V1" ||
      !webProject.files || typeof webProject.files !== "object") {
    fail("QX_ANDROID_WEB_ASSETS_INVALID", "A valid QX Web project is required");
  }

  for (const name of WEB_ASSETS) {
    if (typeof webProject.files[name] !== "string") {
      fail("QX_ANDROID_WEB_ASSET_MISSING", "Missing Web asset: " + name);
    }
  }

  const title = safeTitle(project.title);
  const { namespace } = packageIdentity(project.projectId);
  const packagePath = namespace.replace(/\./g, "/");

  const files = {
    "settings.gradle.kts": `
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "ALI-QX-Android"
include(":app")
`.trimStart(),

    "build.gradle.kts": "",

    "gradle.properties": `
org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
`.trimStart(),

    "app/build.gradle.kts": `
plugins {
    id("com.android.application") version "9.5.1"
}

android {
    namespace = "${namespace}"
    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }

    defaultConfig {
        applicationId = "${namespace}"
        minSdk = 24
        targetSdk = 37
        versionCode = 1
        versionName = "1.0.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}
`.trimStart(),

    "app/src/main/AndroidManifest.xml": `
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:label="${title}"
        android:theme="@android:style/Theme.Material.Light.NoActionBar"
        android:usesCleartextTraffic="false"
        android:allowBackup="false"
        android:supportsRtl="true">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`.trimStart(),

    [`app/src/main/java/${packagePath}/MainActivity.kt`]:
      kotlinSource(namespace),

    "app/src/main/assets/www/index.html": webProject.files["index.html"],
    "app/src/main/assets/www/styles.css": webProject.files["styles.css"],
    "app/src/main/assets/www/app.js": webProject.files["app.js"]
  };

  return Object.freeze({
    format: "QX_ANDROID_PROJECT_V1",
    namespace,
    projectDigest,
    files: Object.freeze(files),
    metadata: Object.freeze({
      compileSdk: 37,
      compileSdkMinor: 1,
      targetSdk: 37,
      minSdk: 24,
      gradleVersion: "9.9.2",
      androidGradlePlugin: "9.5.1",
      webkitVersion: "1.18.0",
      bridge: "QX_ANDROID_BRIDGE_V1",
      networkAccess: false
    })
  });
}
