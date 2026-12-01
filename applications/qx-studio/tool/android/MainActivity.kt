package com.qxstudio.qx_studio

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : FlutterActivity() {
    private val channelName = "com.qxstudio/termux_mcp"
    private val termuxPackage = "com.termux"
    private val runCommandAction = "com.termux.RUN_COMMAND"
    private val resultAction = "com.qxstudio.qx_studio.TERMUX_MCP_RESULT"
    private val handler = Handler(Looper.getMainLooper())
    private val requestIds = AtomicInteger(1000)

    private var pendingResult: MethodChannel.Result? = null
    private var resultReceiver: BroadcastReceiver? = null
    private var timeoutTask: Runnable? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "termuxStatus" -> result.success(readTermuxStatus())
                    "sendMcpRequest" -> sendMcpRequest(call.argument<String>("requestJson"),
                        call.argument<String>("serverScriptPath"),
                        call.argument<String>("workingDirectory"), result)
                    else -> result.notImplemented()
                }
            }
    }

    private fun readTermuxStatus(): Map<String, Any?> {
        var version: String? = null
        val installed = try {
            val info = if (Build.VERSION.SDK_INT >= 33) {
                packageManager.getPackageInfo(termuxPackage, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(termuxPackage, 0)
            }
            version = info.versionName
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        } catch (_: Exception) {
            false
        }

        val granted = ContextCompat.checkSelfPermission(
            this, "com.termux.permission.RUN_COMMAND"
        ) == PackageManager.PERMISSION_GRANTED

        val message = when {
            !installed -> "Termux غير مثبت"
            !granted -> "يجب منح صلاحية تشغيل أوامر Termux لتطبيق QX Studio من إعدادات أندرويد"
            else -> "Termux جاهز لاستقبال أوامر الجسر"
        }
        return mapOf(
            "installed" to installed,
            "version" to version,
            "permissionGranted" to granted,
            "message" to message
        )
    }

    private fun sendMcpRequest(
        requestJson: String?,
        serverScriptPath: String?,
        workingDirectory: String?,
        result: MethodChannel.Result
    ) {
        if (pendingResult != null) {
            result.error("BUSY", "يوجد طلب MCP قيد التنفيذ", null)
            return
        }
        val status = readTermuxStatus()
        if (status["installed"] != true) {
            result.error("TERMUX_MISSING", status["message"] as String, null)
            return
        }
        if (status["permissionGranted"] != true) {
            result.error("TERMUX_PERMISSION", status["message"] as String, null)
            return
        }
        if (requestJson.isNullOrBlank() || requestJson.toByteArray(Charsets.UTF_8).size > 128 * 1024) {
            result.error("INVALID_REQUEST", "طلب MCP فارغ أو يتجاوز حد الحجم", null)
            return
        }
        if (serverScriptPath.isNullOrBlank() || !serverScriptPath.startsWith("/") ||
            !serverScriptPath.endsWith("/integrations/mcp-server/src/mobile-stdio.js")) {
            result.error("INVALID_SERVER_PATH", "حدد المسار المطلق لملف mobile-stdio.js داخل مجلد MCP", null)
            return
        }
        if (workingDirectory.isNullOrBlank() || !workingDirectory.startsWith("/") ||
            workingDirectory.split("/").contains("..")) {
            result.error("INVALID_WORKDIR", "حدد مجلد MCP بمسار مطلق وصحيح", null)
            return
        }

        val requestId = requestIds.incrementAndGet()
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                val bundle = intent?.getBundleExtra("result")
                if (bundle == null) {
                    finishWithError("EMPTY_RESULT", "لم يُرجع Termux حزمة نتائج")
                    return
                }
                val stdout = bundle.getString("stdout").orEmpty()
                val stderr = bundle.getString("stderr").orEmpty()
                val originalOut = bundle.getString("stdout_original_length")?.toLongOrNull()
                val originalErr = bundle.getString("stderr_original_length")?.toLongOrNull()
                val truncated = (originalOut != null && originalOut > stdout.length) ||
                    (originalErr != null && originalErr > stderr.length)
                val response = mapOf(
                    "stdout" to stdout,
                    "stderr" to stderr,
                    "exitCode" to bundle.getInt("exitCode", -1),
                    "errorCode" to bundle.getInt("err", -1),
                    "errorMessage" to bundle.getString("errmsg").orEmpty(),
                    "truncated" to truncated
                )
                finishWithResult(response)
            }
        }

        try {
            val filter = IntentFilter(resultAction)
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(receiver, filter)
            }
            resultReceiver = receiver
            pendingResult = result

            val callbackIntent = Intent(resultAction).setPackage(packageName)
            val flags = PendingIntentFlags.mutableOneShot()
            val callback = android.app.PendingIntent.getBroadcast(
                this, requestId, callbackIntent, flags
            )

            val command = Intent().apply {
                setClassName(termuxPackage, "com.termux.app.RunCommandService")
                action = runCommandAction
                putExtra("com.termux.RUN_COMMAND_PATH", "$PREFIX/bin/node")
                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf(serverScriptPath))
                putExtra("com.termux.RUN_COMMAND_WORKDIR", workingDirectory)
                putExtra("com.termux.RUN_COMMAND_STDIN", requestJson + "\n")
                putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
                putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", callback)
                putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "ALI-QX MCP request")
                putExtra("com.termux.RUN_COMMAND_COMMAND_DESCRIPTION", "يشغّل طلب MCP محلياً من QX Studio")
            }

            timeoutTask = Runnable {
                finishWithError("TIMEOUT", "انتهت مهلة انتظار استجابة خادم MCP")
            }.also { handler.postDelayed(it, 120_000L) }

            startService(command)
        } catch (error: Exception) {
            finishWithError("TERMUX_START_FAILED", error.message ?: "تعذّر تشغيل خدمة Termux")
        }
    }

    private fun finishWithResult(value: Map<String, Any?>) {
        clearPending()
        pendingResult?.success(value)
        pendingResult = null
    }

    private fun finishWithError(code: String, message: String) {
        clearPending()
        pendingResult?.error(code, message, null)
        pendingResult = null
    }

    private fun clearPending() {
        timeoutTask?.let(handler::removeCallbacks)
        timeoutTask = null
        resultReceiver?.let {
            try { unregisterReceiver(it) } catch (_: IllegalArgumentException) { }
        }
        resultReceiver = null
    }

    override fun onDestroy() {
        clearPending()
        pendingResult = null
        super.onDestroy()
    }

    private object PendingIntentFlags {
        fun mutableOneShot(): Int =
            android.app.PendingIntent.FLAG_ONE_SHOT or
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    android.app.PendingIntent.FLAG_MUTABLE
                } else 0
    }
}
