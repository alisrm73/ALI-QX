package com.qxstudio.qx_studio

import android.app.AlertDialog
import android.graphics.Typeface
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.ViewGroup
import android.widget.ScrollView
import android.widget.TextView
import java.nio.charset.StandardCharsets
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.SecureRandom
import java.security.spec.NamedParameterSpec
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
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
    private val approvalKeyAlias = "qx_project_repair_approval_ed25519_v1"
    private val approvalExecutor = Executors.newSingleThreadExecutor()

    private var pendingResult: MethodChannel.Result? = null
    private var resultReceiver: BroadcastReceiver? = null
    private var timeoutTask: Runnable? = null
    private var activeProcessToken: String? = null
    private var activeCancelScriptPath: String? = null
    private var activeWorkingDirectory: String? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "termuxStatus" -> result.success(readTermuxStatus())
                    "sendMcpRequest" -> sendMcpRequest(call.argument<String>("requestJson"),
                        call.argument<String>("serverScriptPath"),
                        call.argument<String>("workingDirectory"), result)
                    "repairApprovalPublicKey" -> loadApprovalPublicKey(result)
                    "requestRepairApproval" -> requestRepairApproval(call.arguments as? Map<*, *>, result)
                    else -> result.notImplemented()
                }
            }
    }

    private fun loadApprovalPublicKey(result: MethodChannel.Result) {
        approvalExecutor.execute {
            try {
                val pem = approvalPublicKeyPem()
                runOnUiThread { result.success(pem) }
            } catch (_: Exception) {
                runOnUiThread {
                    result.error(
                        "ED25519_UNAVAILABLE",
                        "هذا الجهاز لا يوفّر توقيع Ed25519 داخل Android Keystore؛ لم يتم استخدام بديل أضعف.",
                        null
                    )
                }
            }
        }
    }

    private fun requestRepairApproval(packet: Map<*, *>?, result: MethodChannel.Result) {
        val reviewText = try {
            buildRepairApprovalReview(packet ?: throw IllegalArgumentException("Approval packet is missing"))
        } catch (error: Exception) {
            result.error("INVALID_APPROVAL_PACKET", error.message ?: "بيانات طلب الموافقة غير صالحة", null)
            return
        }

        approvalExecutor.execute {
            try {
                approvalPublicKeyPem()
                runOnUiThread { showRepairApprovalDialog(packet!!, reviewText, result) }
            } catch (_: Exception) {
                runOnUiThread {
                    result.error(
                        "ED25519_UNAVAILABLE",
                        "تعذّر تهيئة مفتاح Ed25519 داخل Android Keystore؛ تم إيقاف الموافقة.",
                        null
                    )
                }
            }
        }
    }

    private fun buildRepairApprovalReview(packet: Map<*, *>): String {
        val serializedChallenge = packet["serializedChallenge"] as? String
            ?: throw IllegalArgumentException("نص تحدي الموافقة مفقود")
        if (serializedChallenge.isBlank() || serializedChallenge.toByteArray(StandardCharsets.UTF_8).size > 16 * 1024) {
            throw IllegalArgumentException("نص تحدي الموافقة فارغ أو أكبر من الحد المسموح")
        }
        val project = packet["project"] as? Map<*, *>
            ?: throw IllegalArgumentException("بيانات المشروع مفقودة")
        val proposal = packet["proposal"] as? Map<*, *>
            ?: throw IllegalArgumentException("اقتراح الإصلاح مفقود")
        val changes = packet["changes"] as? List<*>
            ?: throw IllegalArgumentException("قائمة التغييرات مفقودة")
        if (changes.isEmpty() || changes.size > 20) {
            throw IllegalArgumentException("عدد التغييرات يجب أن يكون بين 1 و20")
        }

        val projectId = project["projectId"] as? String
            ?: throw IllegalArgumentException("معرّف المشروع غير صالح")
        val projectTitle = project["title"] as? String ?: projectId
        val projectDigest = project["digest"] as? String
            ?: throw IllegalArgumentException("بصمة المشروع مفقودة")
        val proposalId = proposal["id"] as? String
            ?: throw IllegalArgumentException("معرّف اقتراح الإصلاح مفقود")

        val text = StringBuilder()
        text.append("المشروع: ").append(projectTitle).append("\n")
            .append("المعرّف: ").append(projectId).append("\n")
            .append("بصمة المشروع: ").append(projectDigest).append("\n")
            .append("اقتراح الإصلاح: ").append(proposalId).append("\n")
            .append("مستوى المخاطر: ").append(proposal["risk"] ?: "غير محدد").append("\n")
            .append("\nالتغييرات الدقيقة التي ستُطبّق:\n")

        var totalBytes = 0
        changes.forEachIndexed { index, item ->
            val change = item as? Map<*, *>
                ?: throw IllegalArgumentException("أحد عناصر التغيير غير صالح")
            val path = change["relativePath"] as? String
                ?: throw IllegalArgumentException("مسار أحد الملفات مفقود")
            val mode = change["mode"] as? String
                ?: throw IllegalArgumentException("نوع أحد التغييرات مفقود")
            val fileContent = change["content"] as? String
                ?: throw IllegalArgumentException("محتوى أحد الملفات مفقود")
            val pathSegments = path.split("/")
            if (path.isBlank() || path.length > 1024 || path.startsWith("/") ||
                path.contains("\\") || path.contains("\u0000") ||
                pathSegments.firstOrNull() == ".qx-workspace" ||
                pathSegments.any { it == "." || it == ".." ||
                    !Regex("^[A-Za-z0-9_@+.-]+$").matches(it) }) {
                throw IllegalArgumentException("مسار ملف غير آمن")
            }
            if (mode != "create" && mode != "replace") {
                throw IllegalArgumentException("نوع التغيير يجب أن يكون create أو replace")
            }
            val contentBytes = fileContent.toByteArray(StandardCharsets.UTF_8).size
            if (contentBytes > 10 * 1024 * 1024) {
                throw IllegalArgumentException("محتوى الملف يتجاوز 10 MiB")
            }
            totalBytes += contentBytes
            if (totalBytes > 20 * 1024 * 1024) {
                throw IllegalArgumentException("مجموع محتوى التغييرات يتجاوز 20 MiB")
            }
            text.append("\n------------------------------\n")
                .append("الملف ").append(index + 1).append(": ").append(path).append("\n")
                .append("العملية: ").append(if (mode == "create") "إنشاء ملف جديد" else "استبدال ملف موجود").append("\n")
            val expectedDigest = change["expectedContentDigest"]
            if (expectedDigest != null) text.append("البصمة الحالية المتوقعة: ").append(expectedDigest).append("\n")
            text.append("\nالمحتوى الكامل الجديد:\n")
                .append(fileContent)
                .append("\n")
        }
        if (changes.size > 1) {
            text.append("\n------------------------------\n")
                .append("تحذير مهم — التغييرات المتعددة ليست عملية ذرّية. إذا فشلت كتابة ملف لاحق، فقد تبقى الملفات التي كُتبت قبله معدّلة. لن يتم التراجع عنها تلقائياً؛ راجع النسخ الاحتياطية وسجل التغييرات عند حدوث فشل.\n")
        }
        text.append("\n------------------------------\n")
            .append("تحدي التوقيع الذي سيُوقّع حرفياً:\n")
            .append(serializedChallenge)
        return text.toString()
    }

    private fun showRepairApprovalDialog(
        packet: Map<*, *>,
        reviewText: String,
        result: MethodChannel.Result
    ) {
        val completed = AtomicBoolean(false)
        fun finish(value: Map<String, Any?>) {
            if (completed.compareAndSet(false, true)) result.success(value)
        }

        val content = TextView(this).apply {
            text = reviewText
            textSize = 13f
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            setPadding(24, 16, 24, 16)
        }
        val scroll = ScrollView(this).apply {
            addView(content, ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ))
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("مراجعة إصلاح QX — موافقة صريحة")
            .setView(scroll)
            .setNegativeButton("رفض — لا تكتب شيئاً") { _, _ ->
                finish(mapOf("approved" to false))
            }
            .setPositiveButton("موافقة وتوقيع التغييرات المعروضة", null)
            .create()

        dialog.setOnCancelListener { finish(mapOf("approved" to false)) }
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { button ->
                button.isEnabled = false
                val challenge = packet["serializedChallenge"] as String
                approvalExecutor.execute {
                    try {
                        val signature = signApprovalChallenge(challenge)
                        runOnUiThread {
                            finish(mapOf("approved" to true, "signature" to signature))
                            dialog.dismiss()
                        }
                    } catch (_: Exception) {
                        runOnUiThread {
                            if (!completed.get()) {
                                button.isEnabled = true
                                result.error(
                                    "ED25519_SIGN_FAILED",
                                    "فشل توقيع تحدي الموافقة؛ لم تُمنح صلاحية الكتابة.",
                                    null
                                )
                                completed.set(true)
                                dialog.dismiss()
                            }
                        }
                    }
                }
            }
        }
        dialog.show()
    }

    private fun approvalKeyStore(): KeyStore =
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    private fun ensureApprovalKeyPair(): KeyStore {
        if (Build.VERSION.SDK_INT < 33) {
            throw UnsupportedOperationException("Ed25519 Android Keystore requires API 33 or newer")
        }
        var keyStore = approvalKeyStore()
        if (!keyStore.containsAlias(approvalKeyAlias)) {
            val generator = KeyPairGenerator.getInstance("Ed25519", "AndroidKeyStore")
            generator.initialize(
                KeyGenParameterSpec.Builder(
                    approvalKeyAlias,
                    KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
                )
                    .setAlgorithmParameterSpec(NamedParameterSpec("Ed25519"))
                    .setDigests(KeyProperties.DIGEST_NONE)
                    .build()
            )
            generator.generateKeyPair()
            keyStore = approvalKeyStore()
        }
        val publicKey = keyStore.getCertificate(approvalKeyAlias)?.publicKey
            ?: throw IllegalStateException("Android Keystore did not return the approval public key")
        if (!publicKey.algorithm.equals("Ed25519", ignoreCase = true) &&
            !publicKey.algorithm.equals("EdDSA", ignoreCase = true)) {
            throw IllegalStateException("Android Keystore returned a non-Ed25519 key")
        }
        return keyStore
    }

    private fun approvalPublicKeyPem(): String {
        val keyStore = ensureApprovalKeyPair()
        val publicKey = keyStore.getCertificate(approvalKeyAlias)?.publicKey
            ?: throw IllegalStateException("Approval public key is missing")
        val encoded = Base64.encodeToString(publicKey.encoded, Base64.NO_WRAP)
        val lines = encoded.chunked(64).joinToString("\n")
        return "-----BEGIN PUBLIC KEY-----\n$lines\n-----END PUBLIC KEY-----"
    }

    private fun signApprovalChallenge(serializedChallenge: String): String {
        val keyStore = ensureApprovalKeyPair()
        val privateKey = keyStore.getKey(approvalKeyAlias, null) as? PrivateKey
            ?: throw IllegalStateException("Approval private key is unavailable")
        val signer = Signature.getInstance("Ed25519")
        signer.initSign(privateKey)
        signer.update(serializedChallenge.toByteArray(StandardCharsets.UTF_8))
        return Base64.encodeToString(
            signer.sign(),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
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

        val granted = checkSelfPermission("com.termux.permission.RUN_COMMAND") == PackageManager.PERMISSION_GRANTED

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
        val tokenBytes = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val processToken = tokenBytes.joinToString("") { "%02x".format(it.toInt() and 0xff) }
        val packageRoot = serverScriptPath.removeSuffix("/src/mobile-stdio.js")
        val runnerScriptPath = "$packageRoot/scripts/mobile-process-runner.sh"
        val cancelScriptPath = "$packageRoot/scripts/mobile-process-cancel.sh"
        val uniqueResultAction = "$resultAction.$requestId"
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
            val filter = IntentFilter(uniqueResultAction)
            // Termux receives the app-created PendingIntent; no other app
            // should be able to spoof this one-shot MCP result broadcast.
            ContextCompat.registerReceiver(
                this,
                receiver,
                filter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
            resultReceiver = receiver
            pendingResult = result
            activeProcessToken = processToken
            activeCancelScriptPath = cancelScriptPath
            activeWorkingDirectory = workingDirectory

            val callbackIntent = Intent(uniqueResultAction).setPackage(packageName)
            val flags = PendingIntentFlags.mutableOneShot()
            val callback = android.app.PendingIntent.getBroadcast(
                this, requestId, callbackIntent, flags
            )

            val command = Intent().apply {
                setClassName(termuxPackage, "com.termux.app.RunCommandService")
                action = runCommandAction
                putExtra("com.termux.RUN_COMMAND_PATH", "\$PREFIX/bin/bash")
                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf(runnerScriptPath, processToken, serverScriptPath))
                putExtra("com.termux.RUN_COMMAND_WORKDIR", workingDirectory)
                putExtra("com.termux.RUN_COMMAND_STDIN", requestJson + "\n")
                putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
                putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", callback)
                putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "ALI-QX MCP request")
                putExtra("com.termux.RUN_COMMAND_COMMAND_DESCRIPTION", "يشغّل طلب MCP محلياً من QX Studio")
            }

            timeoutTask = Runnable {
                val cancellationSent = requestTermuxCancellation()
                val message = if (cancellationSent) {
                    "انتهت مهلة طلب MCP؛ أُرسل طلب إيقاف العملية إلى Termux."
                } else {
                    "انتهت مهلة طلب MCP؛ تعذّر تأكيد إرسال طلب الإيقاف إلى Termux."
                }
                finishWithError("TIMEOUT", message)
            }.also { handler.postDelayed(it, 120_000L) }

            startService(command)
        } catch (error: Exception) {
            clearActiveProcess()
            finishWithError("TERMUX_START_FAILED", error.message ?: "تعذّر تشغيل خدمة Termux")
        }
    }

    private fun requestTermuxCancellation(): Boolean {
        val token = activeProcessToken ?: return false
        val scriptPath = activeCancelScriptPath ?: return false
        val workingDirectory = activeWorkingDirectory ?: return false
        return try {
            val command = Intent().apply {
                setClassName(termuxPackage, "com.termux.app.RunCommandService")
                action = runCommandAction
                putExtra("com.termux.RUN_COMMAND_PATH", "\$PREFIX/bin/bash")
                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf(scriptPath, token))
                putExtra("com.termux.RUN_COMMAND_WORKDIR", workingDirectory)
                putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
                putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "ALI-QX MCP cancellation")
                putExtra("com.termux.RUN_COMMAND_COMMAND_DESCRIPTION", "يطلب إيقاف عملية MCP المحددة فقط")
            }
            startService(command)
            true
        } catch (_: Exception) {
            false
        } finally {
            clearActiveProcess()
        }
    }

    private fun clearActiveProcess() {
        activeProcessToken = null
        activeCancelScriptPath = null
        activeWorkingDirectory = null
    }

    private fun finishWithResult(value: Map<String, Any?>) {
        clearPending()
        clearActiveProcess()
        pendingResult?.success(value)
        pendingResult = null
    }

    private fun finishWithError(code: String, message: String) {
        clearPending()
        clearActiveProcess()
        pendingResult?.error(code, message, null)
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
        requestTermuxCancellation()
        clearPending()
        pendingResult = null
        super.onDestroy()
    }

    private object PendingIntentFlags {
        fun mutableOneShot(): Int =
            android.app.PendingIntent.FLAG_ONE_SHOT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    android.app.PendingIntent.FLAG_MUTABLE
                } else 0)
    }
}
