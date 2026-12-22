package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.ClipData
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.text.Spannable
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import android.util.TypedValue
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class MainActivity : Activity() {
    private val pageBackground = Color.rgb(248, 246, 242)
    private val white = Color.WHITE
    private val ink = Color.rgb(11, 19, 41)
    private val muted = Color.rgb(117, 131, 154)
    private val line = Color.rgb(226, 232, 240)
    private val green = Color.rgb(37, 185, 154)
    private val blue = Color.rgb(61, 155, 233)
    private val amber = Color.rgb(227, 154, 77)
    private val red = Color.rgb(226, 138, 138)
    private val violet = Color.rgb(124, 108, 255)

    private lateinit var store: ProjectStore
    private lateinit var assistantConversationStore: AssistantConversationStore
    private lateinit var assistantExecutionController: AssistantExecutionController
    private var assistantMessages: List<AssistantMessage> = emptyList()
    private var assistantStorageError: String? = null
    private var assistantRequestInProgress = false
    private var assistantRuntimeStatus: String? = null
    private var groqTrialInProgress = false
    private var groqTrialCancellation: ProviderRequestCancellation? = null
    private lateinit var engineView: WebView
    private lateinit var body: LinearLayout
    private var activeProject: LocalProject? = null
    private var activeFileName = "main.qx"
    private var activeDirectoryPath = ""
    private val expandedProjectDirectories = mutableSetOf<String>()
    private var loadedEditorContent = ""
    private var activePage = "home"
    private var engineReady = false
    private var lastAnalysis: JSONObject? = null
    private var lastQir: JSONObject? = null
    private var lastAnalyzedSource: String? = null
    private var sourceEditor: EditText? = null
    private var outputView: TextView? = null
    private var analysisState: TextView? = null
    private var editorStatus: TextView? = null
    private var completionPanel: LinearLayout? = null
    private var completionSuggestions: LinearLayout? = null
    private val highlightHandler = Handler(Looper.getMainLooper())
    private var highlightTask: Runnable? = null
    private val termuxMcpClient by lazy(LazyThreadSafetyMode.NONE) {
        TermuxMcpClient(applicationContext) { request -> requestNativeRepairApproval(request) }
    }
    private var mcpConnectionInProgress = false
    private var mcpConnectionStatus = "لم يتم اختبار الاتصال بعد"
    private var mcpServerLabel = "غير مكتشف"
    private var mcpDiscoveredTools: List<McpToolDescriptor> = emptyList()
    private var mcpToolCallInProgress = false
    private var mwmblSearchInProgress = false
    private var mwmblSearchError: String? = null
    private var mwmblSearchQuery = ""
    private var mwmblSearchResults: List<JSONObject> = emptyList()
    private var mcpToolResult: String? = null
    private var mcpToolResultToolName: String? = null
    private var mcpToolResultProjectId: String? = null
    private var mcpProjectTestReport: JSONObject? = null
    private var mcpWorkspaceProjects = JSONArray()
    private var mcpWorkspaceEntries = JSONArray()
    private var mcpWorkspaceProjectId: String? = null
    private var mcpRepairProposal: JSONObject? = null
    private var mcpRepairChanges: JSONArray? = null
    private var mcpRepairCreatePaths: Set<String> = emptySet()
    private var mcpRepairPreview: JSONObject? = null
    private var mcpRepairProjectId: String? = null
    private var pendingPackageExportProjectId: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = ProjectStore(this)
        assistantConversationStore = AssistantConversationStore(this)
        assistantExecutionController = AssistantExecutionController()
        runCatching {
            assistantConversationStore.invalidateActivePendingRequest()
            assistantConversationStore.load()
        }.onSuccess { assistantMessages = it }
            .onFailure { assistantStorageError = it.message ?: "تعذر تحميل سجل المحادثة المحلي" }
        window.statusBarColor = pageBackground
        window.navigationBarColor = white
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

        engineView = createRuntimeView()
        val frame = FrameLayout(this)
        frame.addView(buildAppShell(), FrameLayout.LayoutParams(-1, -1))
        engineView.alpha = 0f
        engineView.isClickable = false
        engineView.isFocusable = false
        engineView.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        frame.addView(engineView, FrameLayout.LayoutParams(dp(1), dp(1), Gravity.BOTTOM or Gravity.END))
        setContentView(frame)
        engineView.loadUrl(RUNTIME_URL)
    }

    @Deprecated("Deprecated in Android API; retained for compatibility with the Activity SAF flow")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data?.data == null) {
            if (requestCode == REQUEST_EXPORT_PROJECT_PACKAGE) pendingPackageExportProjectId = null
            return
        }
        val uri = data.data ?: return
        when (requestCode) {
            REQUEST_EXPORT_PROJECT_PACKAGE -> {
                val projectId = pendingPackageExportProjectId
                pendingPackageExportProjectId = null
                if (projectId == null) {
                    toast("لم يتم تحديد المشروع للتصدير")
                    return
                }
                Thread({
                    val result = runCatching {
                        val output = contentResolver.openOutputStream(uri)
                            ?: error("تعذر فتح ملف التصدير")
                        output.use { ProjectPackageTransfer(store).exportProject(projectId, it) }
                    }
                    runOnUiThread {
                        result.onSuccess { summary ->
                            toast("تم تصدير ${summary.fileCount} ملفاً و${summary.revisionCount} نسخة محفوظة")
                            if (!isFinishing) render("delivery")
                        }.onFailure { error ->
                            toast(error.message?.take(250) ?: "فشل تصدير المشروع")
                        }
                    }
                }, "qx-project-export").start()
            }
            REQUEST_IMPORT_PROJECT_PACKAGE -> {
                Thread({
                    val result = runCatching {
                        val input = contentResolver.openInputStream(uri)
                            ?: error("تعذر فتح ملف الحزمة")
                        input.use { ProjectPackageTransfer(store).importProject(it) }
                    }
                    runOnUiThread {
                        result.onSuccess { summary ->
                            toast("تم استيراد ${summary.title} كمشروع جديد · ${summary.fileCount} ملفات")
                            if (!isFinishing) render("delivery")
                        }.onFailure { error ->
                            toast(error.message?.take(250) ?: "فشل استيراد الحزمة")
                        }
                    }
                }, "qx-project-import").start()
            }
        }
    }

    private fun createRuntimeView(): WebView = WebView(this).apply {
        setBackgroundColor(Color.TRANSPARENT)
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
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                !isLocalAsset(request.url)

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val uri = request.url
                if (request.method != "GET" || !isLocalAsset(uri)) return blockedResponse()
                val encodedPath = uri.encodedPath ?: return notFoundResponse()
                val relativePath = encodedPath.removePrefix("/assets/")
                if (relativePath.isBlank() || relativePath.contains('\\') ||
                    relativePath.split('/').any { it == "." || it == ".." }) return notFoundResponse()
                return try {
                    WebResourceResponse(
                        mimeType(relativePath), "UTF-8", 200, "OK",
                        mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"),
                        assets.open(relativePath)
                    )
                } catch (_: Exception) {
                    notFoundResponse()
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                view.evaluateJavascript("window.QXEngineReady === true") { result ->
                    engineReady = result == "true"
                    if (!engineReady) toast("تعذر تهيئة محرك QX المضمّن")
                    else sourceEditor?.let {
                        scheduleSyntaxHighlighting(it, it.text.toString())
                        refreshCompletionSuggestions(it)
                    }
                }
            }
        }
    }

    private fun buildAppShell(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(pageBackground)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setOnApplyWindowInsetsListener { view, insets ->
                val top: Int
                val bottom: Int
                if (Build.VERSION.SDK_INT >= 30) {
                    val bars = insets.getInsets(WindowInsets.Type.systemBars())
                    top = bars.top
                    bottom = bars.bottom
                } else {
                    @Suppress("DEPRECATION")
                    top = insets.systemWindowInsetTop
                    @Suppress("DEPRECATION")
                    bottom = insets.systemWindowInsetBottom
                }
                view.setPadding(0, top, 0, bottom)
                insets
            }
        }
        root.addView(buildToolbar(), LinearLayout.LayoutParams(-1, dp(70)))
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            setPadding(dp(15), dp(12), dp(15), dp(18))
        }
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        scroll.addView(body)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(buildBottomBar(), LinearLayout.LayoutParams(-1, dp(64)))
        render("home")
        return root
    }

    private fun buildToolbar(): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(15), dp(7), dp(15), dp(7))
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setBackgroundColor(white)
        }
        val mark = TextView(this).apply {
            text = "QX"
            textSize = 16f
            setTextColor(white)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = rounded(green, 13)
        }
        bar.addView(mark, LinearLayout.LayoutParams(dp(43), dp(43)))
        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), 0, 0, 0)
        }
        brand.addView(label("ALI-QX", 17f, ink, true))
        brand.addView(label("بيئة العمل الهندسية", 10f, muted))
        bar.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
        bar.addView(button("الأقسام", false) { openSections() }, LinearLayout.LayoutParams(-2, dp(39)))
        return bar
    }

    private fun buildBottomBar(): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setBackgroundColor(white)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(7), dp(5), dp(7), dp(5))
        }
        val items = listOf(
            Triple("الرئيسية", "home", "⌂"),
            Triple("المشاريع", "projects", "▤"),
            Triple("المساعد", "assistant", "✦"),
            Triple("المحرر", "editor", "</>"),
            Triple("البناء", "build", "⚒")
        )
        items.forEach { item ->
            val cell = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(dp(3), dp(2), dp(3), dp(2))
                setOnClickListener { render(item.second) }
            }
            val selected = activePage == item.second
            cell.addView(label(item.third, 16f, if (selected) green else muted, true))
            cell.addView(label(item.first, 9f, if (selected) ink else muted, selected))
            bar.addView(cell, LinearLayout.LayoutParams(0, -1, 1f))
        }
        return bar
    }

    private fun render(page: String) {
        activePage = page
        body.removeAllViews()
        sourceEditor = null
        outputView = null
        analysisState = null
        completionPanel = null
        completionSuggestions = null
        when (page) {
            "home" -> showHome()
            "assistant" -> showAssistant()
            "projects" -> showProjects()
            "editor" -> showEditor()
            "language" -> showLanguageLab()
            "qir" -> showQir()
            "build" -> showBuildCenter()
            "quality" -> showQuality()
            "diagnostics" -> showDiagnostics()
            "repair" -> showRepair()
            "delivery" -> showDelivery()
            "integrations" -> showIntegrations()
            "security" -> showSecurity()
            "settings" -> showSettings()
            else -> showHome()
        }
    }

    private fun showAssistant() {
        heading("مساعد QX", "مساحة محادثة محلية ضمن ALI-QX.")
        statusCard(
            "حالة المساعد",
            if (assistantRequestInProgress) "جارٍ التحقق عبر المنسّق المحلي..." else "المسار المحلي جاهز",
            assistantRuntimeStatus ?: "تُحفظ الرسائل محلياً ويجري التحقق عبر المنسّق المحلي. لا يوجد مزوّد مفعّل، ولن تُرسل الرسائل إلى الإنترنت.",
            if (assistantRequestInProgress) blue else amber
        )
        statusCard(
            "المزوّد الخارجي",
            "Groq — اختبار اصطناعي منفصل فقط",
            "المحادثة العادية تبقى محلية. يمكن إرسال النص الاصطناعي الثابت وحده إلى Groq بعد مراجعة الطلب وموافقة ثانية؛ لا تُرسل المحادثات السابقة أو الملفات.",
            amber
        )
        body.addView(button("إدارة إعدادات المزوّدين", false) {
            AndroidProviderSettingsDialog.show(this)
        })
        if (groqTrialInProgress) {
            body.addView(button("جارٍ اختبار Groq...", true) {}.apply { isEnabled = false })
            body.addView(button("إلغاء اختبار Groq", false) {
                groqTrialCancellation?.cancel()
            })
        } else {
            body.addView(button("اختبار Groq برسالة اصطناعية واحدة", true) {
                startGroqSyntheticTrial()
            })
        }
        body.addView(button("تفاصيل حالة المزوّد وبوابة التفعيل", false) {
            showProviderActivationStatus()
        })
        statusCard(
            "اتصال QX المحلي",
            if (mcpConnectionInProgress) "جارٍ الاتصال..." else mcpConnectionStatus,
            "الخادم: $mcpServerLabel · أدوات القراءة المكتشفة: " +
                mcpDiscoveredTools.count { it.name in listOf(
                    "qx_environment_list", "qx_android_toolchain_probe", "qx_project_list",
                    "qx_project_select", "qx_project_manifest_validate", "qx_project_diagnose",
                    "qx_workspace_project_list", "qx_workspace_entries", "qx_workspace_read",
                    "qx_workspace_analyze"
                ) },
            if (mcpDiscoveredTools.isNotEmpty()) green else amber
        )
        body.addView(button(
            if (mcpDiscoveredTools.isEmpty()) "اختبار اتصال Termux MCP" else "إعادة فحص اتصال Termux MCP",
            false
        ) { startMcpDiscovery("assistant") })
        if (mcpDiscoveredTools.any { it.name == "qx_android_toolchain_probe" }) {
            gap(body, 5)
            body.addView(button("فحص بيئة Termux المحلية", false) {
                runAssistantReadOnlyTool(
                    "qx_android_toolchain_probe",
                    JSONObject().put("providerId", "termux-local")
                )
            })
        }

        gap(body, 8)
        val searchPanel = card()
        searchPanel.addView(label("بحث الويب المجاني", 13f, ink, true))
        gap(searchPanel, 4)
        searchPanel.addView(label(
            "يرسل النص الذي تكتبه فقط إلى بحث Mwmbl عبر Termux MCP. لا يعمل تلقائياً ولا يحتاج إلى مزوّد ذكاء اصطناعي.",
            10f, muted
        ))
        gap(searchPanel, 8)
        val searchInput = EditText(this).apply {
            hint = "اكتب عبارة البحث..."
            setText(mwmblSearchQuery)
            minLines = 1
            maxLines = 3
            gravity = Gravity.TOP or Gravity.END
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            textDirection = View.TEXT_DIRECTION_FIRST_STRONG
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            filters = arrayOf(android.text.InputFilter.LengthFilter(500))
            setTextColor(ink)
            setHintTextColor(muted)
            setPadding(dp(11), dp(10), dp(11), dp(10))
            background = rounded(pageBackground, 10, line)
            isEnabled = !mwmblSearchInProgress
        }
        searchPanel.addView(searchInput, LinearLayout.LayoutParams(-1, -2))
        gap(searchPanel, 6)
        val searchEditControls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val selectAllButton = button("تحديد الكل", false) {
            searchInput.requestFocus()
            searchInput.selectAll()
        }
        val clearSearchButton = button("مسح", false) {
            searchInput.text.clear()
            mwmblSearchQuery = ""
            mwmblSearchResults = emptyList()
            mwmblSearchError = null
            searchInput.requestFocus()
        }
        searchEditControls.addView(
            selectAllButton,
            LinearLayout.LayoutParams(0, dp(38), 1f).apply { marginEnd = dp(4) }
        )
        searchEditControls.addView(
            clearSearchButton,
            LinearLayout.LayoutParams(0, dp(38), 1f).apply { marginStart = dp(4) }
        )
        searchPanel.addView(searchEditControls, LinearLayout.LayoutParams(-1, dp(38)))
        gap(searchPanel, 7)
        val searchButton = button(
            if (mwmblSearchInProgress) "جارٍ البحث..." else "بحث",
            true
        ) { searchMwmbl(searchInput.text.toString()) }
        searchButton.isEnabled = !mwmblSearchInProgress
        searchButton.alpha = if (mwmblSearchInProgress) 0.6f else 1f
        searchPanel.addView(searchButton, LinearLayout.LayoutParams(-1, dp(42)))
        if (mwmblSearchInProgress) {
            gap(searchPanel, 6)
            searchPanel.addView(label("بانتظار نتيجة Termux MCP...", 10f, blue))
        }
        mwmblSearchError?.let { error ->
            gap(searchPanel, 6)
            searchPanel.addView(label(error, 10f, red))
        }
        if (mwmblSearchQuery.isNotBlank() && !mwmblSearchInProgress &&
            mwmblSearchError == null) {
            gap(searchPanel, 6)
            searchPanel.addView(label(
                if (mwmblSearchResults.isEmpty()) "لا توجد نتائج مطابقة." else
                    "نتائج البحث (${mwmblSearchResults.size}) · المصدر: Mwmbl",
                11f, green, true
            ))
            mwmblSearchResults.forEachIndexed { index, item ->
                gap(searchPanel, 7)
                val resultPanel = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    layoutDirection = View.LAYOUT_DIRECTION_RTL
                    setPadding(dp(10), dp(9), dp(10), dp(9))
                    background = rounded(pageBackground, 9)
                }
                resultPanel.addView(label(item.optString("title"), 12f, ink, true))
                val snippet = item.optString("snippet")
                if (snippet.isNotBlank()) {
                    gap(resultPanel, 4)
                    resultPanel.addView(label(snippet, 10f, muted))
                }
                gap(resultPanel, 5)
                val open = button("فتح النتيجة ${index + 1}", false) {
                    openMwmblResult(item.optString("url"))
                }
                resultPanel.addView(open, LinearLayout.LayoutParams(-1, dp(38)))
                searchPanel.addView(resultPanel)
            }
        }
        body.addView(searchPanel)
        mcpToolResult?.let { result ->
            gap(body, 7)
            body.addView(infoCard("ملخص آخر فحص", summarizeMcpToolResult(result)))
            gap(body, 4)
            body.addView(button("عرض التفاصيل التقنية", false) { showMcpToolDetails(result) })
        }
        assistantStorageError?.let { error ->
            body.addView(infoCard("تعذر تحميل سجل المحادثة", error))
            gap(body, 8)
        }
        if (assistantMessages.isEmpty() && assistantStorageError == null) {
            body.addView(infoCard(
                "ابدأ محادثتك",
                "اكتب رسالتك أدناه. ستُحفظ محلياً ويُتحقق من طلبها عبر المسار المحلي. لا يوجد مزوّد مفعّل، لذلك لن تظهر إجابة نموذجية قبل اعتماد الاتصال الخارجي."
            ))
            gap(body, 8)
        } else {
            assistantMessages.forEach { message ->
                val panel = card()
                panel.addView(label(
                    if (message.role == "user") "أنت" else "مساعد QX",
                    11f,
                    if (message.role == "user") blue else green,
                    true
                ))
                gap(panel, 5)
                val messageText = label(message.content, 13f, ink)
                messageText.setTextIsSelectable(true)
                panel.addView(messageText)
                body.addView(panel)
                gap(body, 7)
            }
        }

        val composer = card()
        val messageInput = EditText(this).apply {
            hint = "اكتب رسالتك..."
            minLines = 2
            maxLines = 5
            gravity = Gravity.TOP or Gravity.END
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            textDirection = View.TEXT_DIRECTION_RTL
            inputType = InputType.TYPE_CLASS_TEXT or
                InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            setTextColor(ink)
            setHintTextColor(muted)
            setPadding(dp(11), dp(9), dp(11), dp(9))
            background = rounded(pageBackground, 10, line)
            isEnabled = assistantStorageError == null && !assistantRequestInProgress
        }
        composer.addView(messageInput, LinearLayout.LayoutParams(-1, -2))
        gap(composer, 9)
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val sendButton = button(
            if (assistantRequestInProgress) "جارٍ الاتصال..." else "إرسال",
            true
        ) {
            sendAssistantMessage(messageInput.text.toString())
        }
        sendButton.isEnabled = !assistantRequestInProgress
        actions.addView(sendButton, LinearLayout.LayoutParams(0, dp(42), 1f))
        if (assistantMessages.isNotEmpty() && assistantStorageError == null) {
            actions.addView(button("مسح المحادثة", false) {
                confirmClearAssistantConversation()
            }, LinearLayout.LayoutParams(0, dp(42), 1f).apply {
                marginStart = dp(8)
            })
        }
        composer.addView(actions)
        body.addView(composer)
    }

    private fun searchMwmbl(rawQuery: String) {
        val query = rawQuery.trim()
        if (query.isBlank() || query.length > 500) {
            toast("اكتب عبارة بحث من 1 إلى 500 حرف")
            return
        }
        if (mwmblSearchInProgress || mcpToolCallInProgress) {
            toast("انتظر انتهاء طلب MCP الحالي")
            return
        }
        if (mcpDiscoveredTools.none { it.name == "qx_web_search" }) {
            mwmblSearchError = "أعد فحص اتصال Termux MCP أولاً؛ أداة البحث غير موجودة في القائمة المعتمدة."
            mwmblSearchQuery = query
            render("assistant")
            return
        }

        mwmblSearchQuery = query
        mcpToolCallInProgress = true
        mwmblSearchInProgress = true
        mwmblSearchError = null
        mwmblSearchResults = emptyList()
        render("assistant")
        termuxMcpClient.callAssistantTool(
            "qx_web_search",
            JSONObject().put("query", query)
        ) { result ->
            runOnUiThread {
                mcpToolCallInProgress = false
                mwmblSearchInProgress = false
                val parsed: Result<List<JSONObject>> = result.fold(
                    onSuccess = { response ->
                        runCatching {
                            val payload = extractMcpStructuredContent(response)
                                ?: throw IllegalStateException("لم تُرجع أداة البحث بيانات منظمة صالحة")
                            check(payload.optString("provider") == "mwmbl") {
                                "مصدر نتائج البحث غير مطابق للمصدر المعتمد"
                            }
                            val items = payload.optJSONArray("results")
                                ?: throw IllegalStateException("قائمة نتائج البحث غير موجودة")
                            val seen = mutableSetOf<String>()
                            val safeResults = mutableListOf<JSONObject>()
                            for (index in 0 until minOf(items.length(), 3)) {
                                val item = items.optJSONObject(index) ?: continue
                                val title = item.optString("title").trim().take(120)
                                val rawUrl = item.optString("url").trim()
                                val snippet = item.optString("snippet").trim().take(180)
                                val uri = runCatching { Uri.parse(rawUrl) }.getOrNull()
                                if (title.isBlank() || uri == null ||
                                    !uri.scheme.equals("https", ignoreCase = true) ||
                                    uri.host.isNullOrBlank() || uri.encodedUserInfo != null ||
                                    rawUrl.length > 384 || !seen.add(rawUrl)) continue
                                safeResults.add(JSONObject()
                                    .put("title", title)
                                    .put("url", rawUrl)
                                    .put("snippet", snippet))
                            }
                            safeResults
                        }
                    },
                    onFailure = { error -> Result.failure(error) }
                )
                parsed.onSuccess { safeResults ->
                    mwmblSearchResults = safeResults
                    mwmblSearchError = null
                }.onFailure { error ->
                    mwmblSearchResults = emptyList()
                    mwmblSearchError = error.message?.take(350)
                        ?: "تعذر تنفيذ البحث عبر Termux MCP"
                }
                if (!isFinishing) render("assistant")
            }
        }
    }

    private fun openMwmblResult(rawUrl: String) {
        val uri = runCatching { Uri.parse(rawUrl) }.getOrNull()
        if (uri == null || !uri.scheme.equals("https", ignoreCase = true) ||
            uri.host.isNullOrBlank() || uri.encodedUserInfo != null) {
            toast("رابط النتيجة غير صالح؛ تم منع فتحه")
            return
        }
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: android.content.ActivityNotFoundException) {
            toast("لا يوجد تطبيق متاح لفتح الرابط")
        } catch (error: Exception) {
            toast(error.message?.take(200) ?: "تعذر فتح الرابط")
        }
    }

    private fun startGroqSyntheticTrial() {
        if (runCatching {
                AndroidSyntheticProviderTrialUseStore(applicationContext).isUsed()
            }.getOrElse {
                toast(it.message?.take(160) ?: "تعذر التحقق من حالة محاولة Groq")
                return
            }) {
            toast("تم استخدام المحاولة الاصطناعية الوحيدة؛ لا توجد إعادة محاولة تلقائية أو يدوية.")
            return
        }
        if (groqTrialInProgress) {
            toast("يوجد اختبار Groq واحد قيد التنفيذ")
            return
        }
        val configuration = runCatching {
            AndroidProviderSettingsStore(applicationContext).list()
                .singleOrNull { it.providerId == AndroidSyntheticProviderTrialGate.PROVIDER_ID }
        }.getOrElse {
            toast(it.message?.take(180) ?: "تعذر قراءة إعداد Groq المحلي")
            return
        }
        if (configuration == null) {
            AlertDialog.Builder(this)
                .setTitle("إعداد Groq أولاً")
                .setMessage("أضف Groq واختر openai/gpt-oss-120b من إدارة المزوّدين، ثم احفظ مفتاح API داخل التخزين المشفّر.")
                .setNegativeButton("لاحقاً", null)
                .setPositiveButton("إدارة الإعدادات") { _, _ ->
                    AndroidProviderSettingsDialog.show(this)
                }
                .show()
            return
        }
        if (configuration.modelId != AndroidSyntheticProviderTrialGate.MODEL_ID) {
            toast("اختبار الطلب الاصطناعي يتطلب نموذج openai/gpt-oss-120b")
            AndroidProviderSettingsDialog.show(this)
            return
        }
        val credentialAvailable = runCatching {
            AndroidProviderCredentialStore(applicationContext).hasCredential(configuration.providerId)
        }.getOrElse {
            toast(it.message?.take(180) ?: "تعذر التحقق من المفتاح المشفّر")
            return
        }
        if (!credentialAvailable) {
            AlertDialog.Builder(this)
                .setTitle("مفتاح Groq غير موجود")
                .setMessage("احفظ مفتاح API داخل إدارة إعدادات المزوّدين. لن يُرسل المفتاح إلى المحادثة أو Termux.")
                .setNegativeButton("إلغاء", null)
                .setPositiveButton("إدارة المفتاح") { _, _ ->
                    AndroidProviderSettingsDialog.show(this)
                }
                .show()
            return
        }

        val trial = AndroidGroqSyntheticTrial(this)
        val preview = runCatching { trial.prepare() }.getOrElse {
            toast(it.message?.take(180) ?: "تعذر تجهيز الاختبار الاصطناعي")
            return
        }
        val previewText = buildString {
            append("سيُجهّز التطبيق طلباً اصطناعياً واحداً فقط إلى Groq عبر HTTPS.\n\n")
            append("النموذج: ").append(preview.modelId).append('\n')
            append("الوجهة: ").append(preview.endpointIdentity).append('\n')
            append("النص الحرفي المرسل:\n").append(preview.prompt).append("\n\n")
            append("الحدود: مهلة 30 ثانية، رد أقصى 16 KiB، و256 رمز إجابة. لا إعادة محاولة.\n\n")
            append("الحساب حسب مراجعة 2026-12-22: Free بسعر \$0؛ 10 طلبات/دقيقة، 100/يوم، 8K رمز/دقيقة، 200K/يوم.\n")
            append("Global ZDR وInference APIs ZDR ظاهران كمفعّلين. حالة وسيلة الدفع غير ظاهرة؛ لن تتم ترقية أو عملية شراء.\n\n")
            append("لن تُرسل أي محادثة أو ملف أو نتيجة أداة أو بيانات شخصية. النتيجة لن تُحفظ في سجل المحادثة. ")
            append("المحادثة العادية ستبقى محلية وغير مفعّلة.")
        }
        AlertDialog.Builder(this)
            .setTitle("مراجعة اختبار Groq الاصطناعي")
            .setMessage(previewText)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("متابعة إلى موافقة الإرسال") { _, _ ->
                val cancellation = ProviderRequestCancellation()
                groqTrialCancellation = cancellation
                groqTrialInProgress = true
                if (activePage == "assistant") render("assistant")
                Thread({
                    val result = runCatching { trial.execute(preview, cancellation) }
                    runOnUiThread {
                        groqTrialInProgress = false
                        groqTrialCancellation = null
                        if (isFinishing || isDestroyed) return@runOnUiThread
                        assistantRuntimeStatus = result.fold(
                            onSuccess = { "نجح الاختبار الاصطناعي المنفصل لـ Groq؛ لم تُحفظ الإجابة في المحادثة." },
                            onFailure = { error ->
                                when (error) {
                                    is java.util.concurrent.TimeoutException ->
                                        "انتهت مهلة اختبار Groq؛ لم تتم إعادة المحاولة."
                                    is java.util.concurrent.CancellationException ->
                                        "أُلغي اختبار Groq؛ لم تتم إعادة المحاولة."
                                    else -> "تعذر اختبار Groq: " +
                                        (error.message?.take(140) ?: "خطأ غير محدد")
                                }
                            }
                        )
                        if (activePage == "assistant") render("assistant")
                        val resultMessage = result.fold(
                            onSuccess = { response ->
                                "نجح الطلب الاصطناعي الواحد. لم تُحفظ الإجابة في سجل المحادثة.\n\n" +
                                    response.text.take(4000)
                            },
                            onFailure = { error ->
                                when (error) {
                                    is java.util.concurrent.TimeoutException ->
                                        "انتهت مهلة 30 ثانية. لم تتم إعادة المحاولة."
                                    is java.util.concurrent.CancellationException ->
                                        "تم إلغاء الطلب. لم تتم إعادة المحاولة."
                                    else -> error.message?.take(220) ?: "فشل الطلب الاصطناعي."
                                }
                            }
                        )
                        AlertDialog.Builder(this)
                            .setTitle(if (result.isSuccess) "نتيجة اختبار Groq" else "تعذر اختبار Groq")
                            .setMessage(resultMessage)
                            .setPositiveButton("حسناً", null)
                            .show()
                    }
                }, "qx-groq-synthetic-trial").start()
            }
            .show()
    }

    private fun showProviderActivationStatus() {
        val readiness = runCatching {
            AssistantRuntimeComposition.production(applicationContext).readiness()
        }
        val localState = readiness.fold(
            onSuccess = { state ->
                val label = when (state.state) {
                    AssistantProviderReadinessState.NO_PROVIDER_CONFIGURED ->
                        "لا يوجد مزوّد مضاف محلياً."
                    AssistantProviderReadinessState.CANDIDATE_CONFIGURED_NO_CREDENTIAL ->
                        "يوجد مرشح محلي، لكن لا يوجد مفتاح محفوظ له."
                    AssistantProviderReadinessState.CANDIDATE_CONFIGURED_CREDENTIAL_PRESENT ->
                        "يوجد مرشح محلي ومفتاح محفوظ مشفّراً؛ لم يتم تفعيل المزوّد."
                }
                label + "\nعدد المرشحين: " + state.configuredProviderCount +
                    " · مفاتيح محفوظة: " + state.credentialPresentProviderCount
            },
            onFailure = { "تعذرت قراءة الحالة المحلية؛ لم يتم تغيير أي بيانات." }
        )
        AlertDialog.Builder(this)
            .setTitle("حالة المزوّد الخارجي")
            .setMessage(
                "QX يعمل في الوضع المحلي دائماً، ولا يوجد مزوّد نشط.\n" +
                    localState + "\n\n" +
                    "وفق مراجعة حساب Groq بتاريخ 2026-12-22: الخطة الظاهرة Free بسعر \$0، والحدود المعروضة للنموذج 10 RPM / 100 RPD / 8K TPM / 200K TPD.\n" +
                    "Global ZDR وInference APIs ZDR ظاهران كمفعّلين؛ حالة وسيلة الدفع لم تظهر.\n\n" +
                    "يمكن إجراء اختبار اصطناعي منفصل واحد بعد موافقتين واضحتين. المحادثة العادية تبقى محلية ولا تستخدم Groq."
            )
            .setPositiveButton("حسناً", null)
            .show()
    }
    private fun sendAssistantMessage(rawMessage: String) {
        if (assistantStorageError != null) {
            toast("سجل المحادثة غير متاح؛ لم يتم تغيير أي بيانات")
            return
        }
        if (assistantRequestInProgress) {
            toast("انتظر انتهاء طلب المحادثة الحالي")
            return
        }

        val savedMessages = runCatching { assistantConversationStore.appendUserMessage(rawMessage) }
            .getOrElse { error ->
                toast(error.message?.take(220) ?: "تعذر حفظ الرسالة محلياً")
                return
            }
        assistantMessages = savedMessages
        val requestMessages = savedMessages.takeLast(6).map { message ->
            ProviderBrokerMessage(message.role, message.content)
        }

        assistantRequestInProgress = true
        assistantRuntimeStatus =
            "تم حفظ الرسالة محلياً؛ يجري الآن التحقق من طلب V2 عبر مضيف النص المعزول، دون مزوّد أو إرسال خارجي."
        render("assistant")

        val submitted = assistantExecutionController.submit(
            operation = { cancellation ->
                val composition = AssistantRuntimeComposition.production(applicationContext)
                val coordinator = composition.createLocalOnlyCoordinator(
                    store = assistantConversationStore,
                    textBridge = TermuxAssistantTextBridge(termuxMcpClient),
                    processMarker = AssistantProcessIdentity.marker,
                    bootMarker = AssistantProcessIdentity.bootMarker(applicationContext)
                )
                coordinator.prepareLocalOnly(requestMessages, cancellation)
            },
            completion = { result ->
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    assistantRequestInProgress = false
                    runCatching { assistantConversationStore.load() }
                        .onSuccess { assistantMessages = it }
                        .onFailure { error ->
                            assistantStorageError = error.message ?: "تعذر تحديث سجل المحادثة المحلي"
                        }
                    assistantRuntimeStatus = result.fold(
                        onSuccess = {
                            "نجح التحقق المحلي عبر المنسّق الموحد وحُفظت حالة الطلب. لا يوجد مزوّد مفعّل، ولم تُنشأ إجابة ولم تُرسل أي رسالة إلى الخارج."
                        },
                        onFailure = { error ->
                            "تعذر إكمال التحقق المحلي: " +
                                (error.message?.take(160) ?: "خطأ غير محدد")
                        }
                    )
                    if (activePage == "assistant") render("assistant")
                }
            }
        )
        if (!submitted) {
            assistantRequestInProgress = false
            assistantRuntimeStatus = "تعذر بدء المهمة المحلية؛ يوجد طلب آخر قيد التنفيذ أو أن الشاشة أُغلقت."
            render("assistant")
        }
    }

    private fun confirmClearAssistantConversation() {
        if (assistantMessages.isEmpty() || assistantStorageError != null) return
        AlertDialog.Builder(this)
            .setTitle("مسح المحادثة المحلية")
            .setMessage("سيُحذف سجل محادثة مساعد QX من مساحة التطبيق الخاصة. لا يمكن التراجع عن ذلك.")
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("مسح المحادثة") { _, _ ->
                runCatching { assistantConversationStore.clear() }
                    .onSuccess {
                        assistantMessages = emptyList()
                        render("assistant")
                    }
                    .onFailure { error ->
                        toast(error.message?.take(220) ?: "تعذر مسح المحادثة")
                    }
            }
            .show()
    }

    private fun showHome() {
        heading("مساحة العمل الهندسية", "بيئة متكاملة لكتابة QX وتحليلها وتشغيل ما يدعمه المحرك.")
        val hero = card()
        hero.addView(label("مرحباً بك في ALI-QX", 20f, ink, true))
        gap(hero, 6)
        hero.addView(label("واجهة هندسية احترافية تعمل محلياً على هاتفك، وليست واجهة محادثة.", 12f, muted))
        gap(hero, 13)
        hero.addView(button("＋  إنشاء مشروع جديد", true) { createProjectDialog() })
        body.addView(hero)
        gap(body, 12)

        val stats = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; layoutDirection = View.LAYOUT_DIRECTION_RTL }
        stats.addView(statCard("المشاريع", store.listProjects().size.toString(), green), LinearLayout.LayoutParams(0, -2, 1f))
        stats.addView(statCard("محرك QX", if (engineReady) "متصل" else "يتهيأ", if (engineReady) green else amber),
            LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(8) })
        body.addView(stats)
        gap(body, 12)
        sectionLabel("مسارات العمل")
        quickCard("المشاريع ومساحة الملفات", "إنشاء مشروع وحفظ مصدر QX محلياً", blue) { render("projects") }
        quickCard("محرر QX ومختبر اللغة", "تحليل حقيقي من Lexer إلى Semantic Analyzer", green) { render("editor") }
        quickCard("QIR وبيئة التشغيل", "التحقق من QIR وتنفيذ VM ضمن حدود المحرك", violet) { render("qir") }
        quickCard("مركز البناء والجودة", "مضيف البناء والاختبارات المتقدمة قيد الربط", amber) { render("build") }
        gap(body, 5)
        sectionLabel("حالة المكونات")
        statusCard("QX Core", if (engineReady) "متصل داخل التطبيق" else "جارٍ تهيئة المحرك",
            "Lexer وParser والتحليل الدلالي وQIR وVM من المصدر الموجود على main.", if (engineReady) green else amber)
        statusCard("التخزين المحلي", "فعّال داخل مساحة التطبيق",
            "إنشاء المشاريع وحفظ main.qx مع سجل نسخ محلي.", green)
        statusCard("Build Host وMCP", "يحتاجان إلى موفّر محلي موثوق",
            "لن نعرض البناء أو التكاملات كوظائف فعالة قبل توصيل المضيف والتحقق منه.", amber)
    }

    private fun showProjects() {
        heading("المشاريع", "مساحة مشاريع محلية خاصة بالتطبيق.")
        body.addView(button("＋  مشروع جديد", true) { createProjectDialog() })
        gap(body, 12)
        val projects = store.listProjects()
        if (projects.isEmpty()) body.addView(infoCard("لا توجد مشاريع بعد", "أنشئ مشروعك الأول وسيُنشأ ملف main.qx تلقائياً."))
        else projects.forEach { projectCard(it) }
    }

    private fun projectCard(project: LocalProject) {
        val panel = card()
        panel.addView(label(project.title, 15f, ink, true))
        gap(panel, 4)
        val modelStatus = runCatching {
            store.readProjectModel(project.id)?.let { JSONObject(it).optString("status") }
        }.getOrNull()
        val statusLabel = when (modelStatus) {
            "draft" -> "مسودة"
            "needs_clarification" -> "تحتاج استكمالاً"
            "ready_for_review" -> "جاهز للمراجعة"
            "approved" -> "معتمد"
            "rejected" -> "مرفوض"
            else -> "نموذج QX غير متاح"
        }
        panel.addView(label("main.qx  ·  آخر تحديث: " + formatDate(project.updatedAt), 10f, muted))
        gap(panel, 3)
        panel.addView(label("نموذج المشروع: " + statusLabel, 10f,
            if (modelStatus == "approved") green else amber))
        gap(panel, 10)
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        actions.addView(button("فتح المشروع", false) {
            activeProject = project
            activeFileName = "main.qx"
            activeDirectoryPath = ""
            expandedProjectDirectories.clear()
            render("editor")
        })
        actions.addView(button("مواصفات المشروع", false) {
            showProjectModelDialog(project)
        }, LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(7) })
        actions.addView(button("إعادة تسمية", false) {
            renameProjectDialog(project)
        }, LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(7) })
        panel.addView(actions)
        panel.addView(button("فحص الاعتماد", false) {
            activeProject = project
            render("repair")
        })
        body.addView(panel)
        gap(body, 9)
    }

    private fun showEditor() {
        val project = activeProject ?: store.listProjects().firstOrNull()
        if (project == null) {
            heading("محرر QX", "أنشئ مشروعاً أولاً لفتح مساحة التحرير.")
            body.addView(button("إنشاء مشروع", true) { createProjectDialog() })
            return
        }
        activeProject = project
        val files = runCatching { store.listProjectFiles(project.id) }
            .getOrElse { toast(it.message ?: "تعذر قراءة ملفات المشروع"); emptyList() }
        val entries = runCatching { store.listProjectEntries(project.id) }
            .getOrElse { toast(it.message ?: "تعذر قراءة شجرة المشروع"); emptyList() }
        if (files.none { it.name == activeFileName }) activeFileName = "main.qx"
        val source = runCatching { readProjectFileForEditor(project, activeFileName) }
            .getOrElse {
                activeFileName = "main.qx"
                runCatching { store.readSource(project.id) }.getOrDefault("")
            }

        heading("محرر QX", project.title + "  /  " + activeFileName)
        val fileBar = card()
        val fileHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        fileHeader.addView(label("ملفات المشروع", 12f, ink, true), LinearLayout.LayoutParams(0, -2, 1f))
        fileHeader.addView(button("＋ ملف", false) { createProjectFileDialog(project) })
        fileHeader.addView(button("＋ مجلد", false) { createProjectDirectoryDialog(project) },
            LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(6) })
        fileBar.addView(fileHeader)
        gap(fileBar, 8)

        val folderRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val folderLabel = if (activeDirectoryPath.isBlank()) "المجلد الحالي: الجذر"
            else "المجلد الحالي: " + activeDirectoryPath
        folderRow.addView(label(folderLabel, 10f, muted), LinearLayout.LayoutParams(0, -2, 1f))
        folderRow.addView(button("الجذر", false) {
            activeDirectoryPath = ""
            render("editor")
        })
        folderRow.addView(button("سلة المحذوفات", false) {
            confirmEditorChangeForFileOperation { showProjectTrashDialog(project) }
        }, LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(6) })
        fileBar.addView(folderRow)
        gap(fileBar, 8)

        val treePanel = card()
        treePanel.addView(label("شجرة الملفات والمجلدات", 12f, ink, true))
        gap(treePanel, 7)
        val treeContent = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val treeNodes = ProjectTreeBuilder.build(entries)
        if (treeNodes.isEmpty()) {
            treeContent.addView(label("المشروع فارغ — أنشئ ملفاً أو مجلداً للبدء.", 10f, muted))
        } else {
            treeNodes.forEach { node -> addProjectTreeNode(treeContent, node, project, 0) }
        }
        treePanel.addView(treeContent)
        fileBar.addView(treePanel)
        gap(fileBar, 8)

        val fileActions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        fileActions.addView(label("ملف محلي · " + files.size + " ملف", 10f, muted),
            LinearLayout.LayoutParams(0, -2, 1f))
        fileActions.addView(button("سجل النسخ", false) { confirmEditorChange { showRevisionHistory(project, activeFileName) } })
        fileBar.addView(fileActions)
        body.addView(fileBar)
        gap(body, 9)

        val editor = object : EditText(this) {
            override fun onSelectionChanged(selStart: Int, selEnd: Int) {
                super.onSelectionChanged(selStart, selEnd)
                if (sourceEditor === this) refreshCompletionSuggestions(this)
            }
        }.apply {
            setText(source)
            setTextColor(ink)
            setHintTextColor(muted)
            textSize = 13f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.TOP or Gravity.START
            textDirection = View.TEXT_DIRECTION_LTR
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            minLines = 12
            setPadding(dp(13), dp(13), dp(13), dp(13))
            background = rounded(white, 13, line)
        }
        loadedEditorContent = source
        sourceEditor = editor
        body.addView(editor, LinearLayout.LayoutParams(-1, dp(280)))
        editorStatus = label("", 10f, muted)
        updateEditorStatus(editor)
        body.addView(editorStatus)
        val completionCard = card().apply { visibility = View.GONE }
        completionCard.addView(label("اقتراحات QX المحلية", 11f, ink, true))
        gap(completionCard, 6)
        val completionScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            isFillViewport = false
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val completionRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        completionScroll.addView(completionRow)
        completionCard.addView(completionScroll, LinearLayout.LayoutParams(-1, dp(40)))
        completionPanel = completionCard
        completionSuggestions = completionRow
        body.addView(completionCard)
        editor.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(s: Editable?) {
                updateEditorStatus(editor)
                if (source != s?.toString()) {
                    analysisState?.text = "المصدر تغيّر — أعد التحليل"
                    analysisState?.setTextColor(amber)
                }
                scheduleSyntaxHighlighting(editor, s?.toString().orEmpty())
                refreshCompletionSuggestions(editor)
            }
        })
        // Highlight the initial file contents when the editor opens after the runtime is ready.
        scheduleSyntaxHighlighting(editor, source)
        refreshCompletionSuggestions(editor)
        gap(body, 9)
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        actions.addView(button("حفظ الملف", false) { saveSource() })
        actions.addView(button("تحليل", false) { analyzeSource() }, LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(6) })
        actions.addView(button("▶ تشغيل", true) { runSource() }, LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(6) })
        actions.addView(button("التشخيص", false) { render("diagnostics") }, LinearLayout.LayoutParams(-2, dp(40)).apply { marginStart = dp(6) })
        body.addView(actions)
        gap(body, 10)
        val resultPanel = card()
        val resultHeader = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        resultHeader.addView(label("نتائج التحليل والتنفيذ", 12f, ink, true), LinearLayout.LayoutParams(0, -2, 1f))
        analysisState = label("بانتظار التحليل", 10f, muted, true)
        resultHeader.addView(analysisState)
        resultPanel.addView(resultHeader)
        gap(resultPanel, 8)
        outputView = label("نتائج المحرك الحقيقي ستظهر هنا بعد التحليل أو التشغيل.", 10f, muted)
        outputView?.typeface = Typeface.MONOSPACE
        outputView?.textDirection = View.TEXT_DIRECTION_LTR
        outputView?.setTextIsSelectable(true)
        resultPanel.addView(outputView)
        body.addView(resultPanel)
        editor.setOnFocusChangeListener { _, hasFocus ->
            updateEditorStatus(editor)
            if (hasFocus) refreshCompletionSuggestions(editor)
        }
    }

    private fun addProjectTreeNode(
        parent: LinearLayout,
        node: ProjectTreeNode,
        project: LocalProject,
        depth: Int
    ) {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(depth * 13), dp(2), 0, dp(2))
        }
        if (node.isDirectory) {
            val expanded = node.path in expandedProjectDirectories
            val selected = node.path == activeDirectoryPath
            val folderButton = button(
                (if (expanded) "▾  " else "▸  ") + "📁 " + node.name,
                selected
            ) {
                activeDirectoryPath = node.path
                if (!expandedProjectDirectories.add(node.path)) {
                    expandedProjectDirectories.remove(node.path)
                }
                render("editor")
            }
            row.addView(folderButton, LinearLayout.LayoutParams(0, dp(38), 1f))
            row.addView(button("⋯", false) { showProjectEntryActions(project, node) },
                LinearLayout.LayoutParams(dp(42), dp(38)).apply { marginStart = dp(5) })
        } else {
            val selected = node.path == activeFileName
            val fileButton = button(
                (if (selected) "●  " else "◇  ") + node.name,
                selected
            ) {
                requestOpenProjectFile(project, node.path)
            }
            row.addView(fileButton, LinearLayout.LayoutParams(0, dp(38), 1f))
            row.addView(button("⋯", false) { showProjectEntryActions(project, node) },
                LinearLayout.LayoutParams(dp(42), dp(38)).apply { marginStart = dp(5) })
        }
        parent.addView(row)
        if (node.isDirectory && node.path in expandedProjectDirectories) {
            node.children.forEach { child -> addProjectTreeNode(parent, child, project, depth + 1) }
        }
    }


    private fun showProjectEntryActions(project: LocalProject, node: ProjectTreeNode) {
        val actions = arrayOf("إعادة تسمية", "نقل إلى مجلد آخر", "نقل إلى سلة المحذوفات")
        AlertDialog.Builder(this)
            .setTitle(if (node.isDirectory) "إدارة المجلد: " + node.path else "إدارة الملف: " + node.path)
            .setItems(actions) { _, index ->
                when (index) {
                    0 -> renameProjectEntryDialog(project, node)
                    1 -> moveProjectEntryDialog(project, node)
                    2 -> confirmTrashProjectEntry(project, node)
                }
            }
            .setNegativeButton("إغلاق", null)
            .show()
    }

    private fun renameProjectEntryDialog(project: LocalProject, node: ProjectTreeNode) {
        val input = EditText(this).apply {
            setText(node.name)
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_LTR
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setPadding(dp(12), dp(9), dp(12), dp(9))
        }
        AlertDialog.Builder(this)
            .setTitle("إعادة تسمية")
            .setMessage("سيبقى العنصر وسجل نسخه داخل المشروع.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("إعادة تسمية") { _, _ ->
                confirmEditorChangeForFileOperation {
                    val typed = input.text.toString().trim()
                    val newName = if (!node.isDirectory && !typed.endsWith(".qx")) "$typed.qx" else typed
                    val parent = node.path.substringBeforeLast('/', "")
                    val target = if (parent.isBlank()) newName else "$parent/$newName"
                    runCatching { store.moveProjectEntry(project.id, node.path, target, node.isDirectory) }
                        .onSuccess {
                            updateActivePathAfterMove(node.path, target, node.isDirectory)
                            render("editor")
                            toast("تمت إعادة التسمية مع الحفاظ على سجل النسخ")
                        }
                        .onFailure { toast(it.message ?: "تعذرت إعادة التسمية") }
                }
            }
            .show()
    }

    private fun moveProjectEntryDialog(project: LocalProject, node: ProjectTreeNode) {
        val input = EditText(this).apply {
            hint = if (node.isDirectory) "مثال: archive/modules" else "مثال: archive/module.qx"
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_LTR
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setPadding(dp(12), dp(9), dp(12), dp(9))
        }
        AlertDialog.Builder(this)
            .setTitle("نقل داخل المشروع")
            .setMessage("اكتب المسار النسبي الكامل. يجب أن يكون المجلد الوجهة موجوداً، ولن يتم استبدال أي عنصر.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("نقل") { _, _ ->
                confirmEditorChangeForFileOperation {
                    val target = input.text.toString().trim()
                    runCatching { store.moveProjectEntry(project.id, node.path, target, node.isDirectory) }
                        .onSuccess {
                            updateActivePathAfterMove(node.path, target, node.isDirectory)
                            render("editor")
                            toast("تم نقل العنصر وسجل نسخه")
                        }
                        .onFailure { toast(it.message ?: "تعذر نقل العنصر") }
                }
            }
            .show()
    }

    private fun confirmTrashProjectEntry(project: LocalProject, node: ProjectTreeNode) {
        AlertDialog.Builder(this)
            .setTitle("نقل إلى سلة المحذوفات")
            .setMessage("سيُنقل المحتوى وسجل النسخ إلى سلة خاصة قابلة للاستعادة. لن يحدث حذف نهائي. هل تريد المتابعة؟")
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("نقل إلى السلة") { _, _ ->
                confirmEditorChangeForFileOperation {
                    runCatching { store.moveProjectEntryToTrash(project.id, node.path, node.isDirectory) }
                        .onSuccess {
                            if (activeFileName == node.path ||
                                (node.isDirectory && activeFileName.startsWith(node.path + "/"))) {
                                activeFileName = "main.qx"
                                lastAnalyzedSource = null
                            }
                            if (activeDirectoryPath == node.path ||
                                (node.isDirectory && activeDirectoryPath.startsWith(node.path + "/"))) {
                                activeDirectoryPath = ""
                            }
                            expandedProjectDirectories.clear()
                            render("editor")
                            toast("نُقل العنصر إلى سلة المحذوفات ويمكن استعادته")
                        }
                        .onFailure { toast(it.message ?: "تعذر نقل العنصر إلى السلة") }
                }
            }
            .show()
    }

    private fun showProjectTrashDialog(project: LocalProject) {
        val entries = runCatching { store.listProjectTrash(project.id) }
            .getOrElse { toast(it.message ?: "تعذرت قراءة سلة المحذوفات"); return }
        if (entries.isEmpty()) {
            AlertDialog.Builder(this)
                .setTitle("سلة المحذوفات")
                .setMessage("لا توجد عناصر محذوفة قابلة للاستعادة.")
                .setPositiveButton("إغلاق", null)
                .show()
            return
        }
        val labels = entries.map {
            (if (it.isDirectory) "📁 " else "◇ ") + it.originalPath + "  ·  " + formatDate(it.deletedAt)
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("سلة المحذوفات — اختر للاستعادة")
            .setItems(labels) { _, index ->
                val selected = entries[index]
                AlertDialog.Builder(this)
                    .setTitle("استعادة العنصر")
                    .setMessage("سيعود إلى مساره الأصلي: " + selected.originalPath + ". لن يتم استبدال أي محتوى موجود.")
                    .setNegativeButton("إلغاء", null)
                    .setPositiveButton("استعادة") { _, _ ->
                        runCatching { store.restoreProjectTrash(project.id, selected.id) }
                            .onSuccess {
                                activeFileName = if (selected.isDirectory) "main.qx" else selected.originalPath
                                activeDirectoryPath = activeFileName.substringBeforeLast('/', "")
                                expandedProjectDirectories.clear()
                                lastAnalyzedSource = null
                                render("editor")
                                toast("تمت استعادة العنصر وسجل نسخه")
                            }
                            .onFailure { toast(it.message ?: "تعذرت استعادة العنصر") }
                    }
                    .show()
            }
            .setNegativeButton("إغلاق", null)
            .show()
    }

    private fun updateActivePathAfterMove(source: String, target: String, isDirectory: Boolean) {
        if (activeFileName == source || (isDirectory && activeFileName.startsWith(source + "/"))) {
            activeFileName = target + activeFileName.removePrefix(source)
        }
        if (activeDirectoryPath == source || (isDirectory && activeDirectoryPath.startsWith(source + "/"))) {
            activeDirectoryPath = target + activeDirectoryPath.removePrefix(source)
        }
        expandedProjectDirectories.clear()
        if (activeDirectoryPath.isNotBlank()) {
            var path = ""
            activeDirectoryPath.split('/').forEach { segment ->
                path = if (path.isEmpty()) segment else "$path/$segment"
                expandedProjectDirectories.add(path)
            }
        }
        lastAnalyzedSource = null
    }

    /** File operations never offer a discard path: save successfully or cancel. */
    private fun confirmEditorChangeForFileOperation(proceed: () -> Unit) {
        val current = sourceEditor?.text?.toString()
        if (current == null || current == loadedEditorContent) {
            proceed()
            return
        }
        AlertDialog.Builder(this)
            .setTitle("تعديلات غير محفوظة")
            .setMessage("يجب حفظ التعديلات قبل تغيير الملفات أو المجلدات. لن يتم تجاهل أي تعديل.")
            .setPositiveButton("حفظ والمتابعة") { _, _ ->
                val project = activeProject ?: return@setPositiveButton
                val fileName = activeFileName
                runCatching { saveEditorProjectFile(project, fileName, current) }
                    .onSuccess { updated ->
                        activeProject = updated
                        loadedEditorContent = current
                        updateEditorStatus(sourceEditor)
                        proceed()
                    }
                    .onFailure { toast(it.message ?: "فشل الحفظ؛ أُلغيت العملية") }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun requestOpenProjectFile(project: LocalProject, fileName: String) {
        if (fileName == activeFileName) return
        confirmEditorChange {
            activeFileName = fileName
            activeDirectoryPath = fileName.substringBeforeLast('/', "")
            if (activeDirectoryPath.isNotBlank()) {
                var parentPath = ""
                activeDirectoryPath.split('/').forEach { segment ->
                    parentPath = if (parentPath.isEmpty()) segment else parentPath + "/" + segment
                    expandedProjectDirectories.add(parentPath)
                }
            }
            lastAnalyzedSource = null
            render("editor")
        }
    }

    private fun confirmEditorChange(proceed: () -> Unit) {
        val current = sourceEditor?.text?.toString()
        if (current == null || current == loadedEditorContent) {
            proceed()
            return
        }
        AlertDialog.Builder(this)
            .setTitle("تعديلات غير محفوظة")
            .setMessage("هل تريد حفظ التعديلات قبل الانتقال؟")
            .setPositiveButton("حفظ والمتابعة") { _, _ ->
                val project = activeProject ?: return@setPositiveButton
                runCatching { saveEditorProjectFile(project, activeFileName, current) }
                    .onSuccess { updated ->
                        activeProject = updated
                        loadedEditorContent = current
                        updateEditorStatus(sourceEditor)
                        proceed()
                    }
                    .onFailure { toast(it.message ?: "تعذر حفظ التعديلات") }
            }
            .setNeutralButton("تجاهل التعديلات") { _, _ -> proceed() }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun createProjectFileDialog(project: LocalProject) {
        val input = EditText(this).apply {
            hint = "مثال: helpers.qx"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_LTR
            setPadding(dp(12), dp(9), dp(12), dp(9))
        }
        val targetFolder = activeDirectoryPath
        val folderDescription = if (targetFolder.isBlank()) "الجذر" else targetFolder
        AlertDialog.Builder(this)
            .setTitle("إضافة ملف QX")
            .setMessage("سيُنشأ الملف داخل: " + folderDescription + "\nلن يتم استبدال أي ملف موجود.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("إنشاء") { _, _ ->
                confirmEditorChange {
                    val typed = input.text.toString().trim()
                    val fileName = if (typed.endsWith(".qx")) typed else "$typed.qx"
                    val relativePath = if (targetFolder.isBlank()) fileName else targetFolder + "/" + fileName
                    runCatching { store.createProjectFile(project.id, relativePath) }
                        .onSuccess {
                            activeFileName = relativePath
                            lastAnalyzedSource = null
                            render("editor")
                            toast("تم إنشاء الملف داخل المجلد المحدد")
                        }
                        .onFailure { toast(it.message ?: "تعذر إنشاء الملف") }
                }
            }
            .show()
    }

    private fun createProjectDirectoryDialog(project: LocalProject) {
        val input = EditText(this).apply {
            hint = "اسم المجلد"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_LTR
            setPadding(dp(12), dp(9), dp(12), dp(9))
        }
        val parentFolder = activeDirectoryPath
        val parentDescription = if (parentFolder.isBlank()) "الجذر" else parentFolder
        AlertDialog.Builder(this)
            .setTitle("إنشاء مجلد")
            .setMessage("سيُنشأ المجلد داخل: " + parentDescription + "\nلن يتم استبدال أي مجلد موجود.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("إنشاء") { _, _ ->
                confirmEditorChange {
                    val name = input.text.toString().trim()
                    val relativePath = if (parentFolder.isBlank()) name else parentFolder + "/" + name
                    runCatching { store.createProjectDirectory(project.id, relativePath) }
                        .onSuccess {
                            activeDirectoryPath = relativePath
                            var expandedPath = ""
                            relativePath.split('/').forEach { segment ->
                                expandedPath = if (expandedPath.isEmpty()) segment else expandedPath + "/" + segment
                                expandedProjectDirectories.add(expandedPath)
                            }
                            render("editor")
                            toast("تم إنشاء المجلد")
                        }
                        .onFailure { toast(it.message ?: "تعذر إنشاء المجلد") }
                }
            }
            .show()
    }

    private fun showRevisionHistory(project: LocalProject, fileName: String) {
        val revisions = runCatching { store.listRevisions(project.id, fileName) }
            .getOrElse { toast(it.message ?: "تعذر قراءة سجل النسخ"); return }
        if (revisions.isEmpty()) {
            AlertDialog.Builder(this)
                .setTitle("سجل النسخ")
                .setMessage("لا توجد نسخ سابقة بعد. تُحفظ نسخة من المصدر السابق عند حفظ تعديل جديد.")
                .setPositiveButton("إغلاق", null)
                .show()
            return
        }
        val labels = revisions.map { revision ->
            formatDate(revision.updatedAt) + "  ·  " + revision.sizeBytes + " بايت"
        }.toTypedArray()
        val builder = AlertDialog.Builder(this)
            .setTitle("النسخ السابقة — " + fileName)
            .setItems(labels) { _, index ->
                val revision = revisions[index]
                val source = runCatching { store.readRevision(project.id, fileName, revision.fileName) }
                    .getOrElse { toast(it.message ?: "تعذرت قراءة النسخة"); return@setItems }
                val preview = if (source.length > 20000) {
                    source.take(20000) + "\n\n… تم اختصار المعاينة بعد 20,000 حرف."
                } else source
                AlertDialog.Builder(this)
                    .setTitle("معاينة نسخة سابقة")
                    .setMessage(preview.ifEmpty { "(ملف فارغ)" })
                    .setNeutralButton("استعادة هذه النسخة") { _, _ ->
                        confirmEditorChange {
                            AlertDialog.Builder(this)
                                .setTitle("تأكيد استعادة النسخة")
                                .setMessage("سيُحفظ محتوى الملف الحالي كنسخة جديدة قبل الاستعادة. لن تُحذف النسخ السابقة. هل تريد المتابعة؟")
                                .setNegativeButton("إلغاء", null)
                                .setPositiveButton("استعادة") { _, _ ->
                                    runCatching {
                                        store.restoreProjectFile(project.id, fileName, revision.fileName)
                                    }.onSuccess { updated ->
                                        activeProject = updated
                                        lastAnalyzedSource = null
                                        render("editor")
                                        toast("تمت استعادة النسخة مع حفظ المحتوى السابق في السجل")
                                    }.onFailure {
                                        toast(it.message ?: "تعذرت استعادة النسخة")
                                    }
                                }
                                .show()
                        }
                    }
                    .setPositiveButton("إغلاق", null)
                    .show()
            }
            .setNegativeButton("إغلاق", null)
        if (revisions.size >= 2) {
            builder.setNeutralButton("مقارنة نسختين") { _, _ ->
                confirmEditorChange { showRevisionComparison(project, fileName) }
            }
        }
        builder.show()
    }

    private fun showRevisionComparison(project: LocalProject, fileName: String) {
        val revisions = runCatching { store.listRevisions(project.id, fileName) }
            .getOrElse { toast(it.message ?: "تعذر قراءة سجل النسخ"); return }
        if (revisions.size < 2) {
            toast("تحتاج المقارنة إلى نسختين محفوظتين على الأقل")
            return
        }
        val labels = revisions.map { revision ->
            "${formatDate(revision.updatedAt)} · ${revision.sizeBytes} بايت · ${revision.fileName}"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("اختر النسخة الأولى")
            .setItems(labels) { _, firstIndex ->
                val first = revisions[firstIndex]
                val remaining = revisions.filterIndexed { index, _ -> index != firstIndex }
                val secondLabels = remaining.map { revision ->
                    "${formatDate(revision.updatedAt)} · ${revision.sizeBytes} بايت · ${revision.fileName}"
                }.toTypedArray()
                AlertDialog.Builder(this)
                    .setTitle("اختر النسخة الثانية")
                    .setItems(secondLabels) secondSelection@{ _, secondIndex ->
                        val second = remaining[secondIndex]
                        val comparison = runCatching {
                            store.compareRevisions(project.id, fileName, first.fileName, second.fileName)
                        }.getOrElse {
                            toast(it.message ?: "تعذرت مقارنة النسختين")
                            return@secondSelection
                        }
                        val diff = runCatching {
                            RevisionDiff.compare(comparison.firstContent, comparison.secondContent)
                        }.getOrElse {
                            toast(it.message ?: "تعذرت المقارنة ضمن الحدود الآمنة")
                            return@secondSelection
                        }
                        val details = buildString {
                            append("الملف: ").append(fileName).append("\n")
                            append("الأولى: ").append(formatDate(comparison.firstRevision.updatedAt))
                                .append(" · ").append(comparison.firstRevision.sizeBytes).append(" بايت\n")
                            append("الثانية: ").append(formatDate(comparison.secondRevision.updatedAt))
                                .append(" · ").append(comparison.secondRevision.sizeBytes).append(" بايت\n\n")
                            append("الإضافات: ").append(diff.addedLines)
                                .append(" · الحذوفات: ").append(diff.removedLines).append("\n\n")
                            append(if (diff.diffText.isEmpty()) "لا توجد فروقات بين النسختين." else diff.diffText)
                            if (diff.truncated) append("\n\nتم اختصار عرض الفروقات بسبب حد حجم نافذة المعاينة.")
                        }
                        val content = TextView(this).apply {
                            text = details
                            textSize = 12f
                            typeface = Typeface.MONOSPACE
                            setTextColor(ink)
                            setPadding(dp(14), dp(12), dp(14), dp(12))
                            textDirection = View.TEXT_DIRECTION_LTR
                            setTextIsSelectable(true)
                        }
                        val scroll = ScrollView(this).apply { addView(content) }
                        AlertDialog.Builder(this)
                            .setTitle("مقارنة النسخ — $fileName")
                            .setView(scroll)
                            .setPositiveButton("إغلاق", null)
                            .show()
                    }
                    .setNegativeButton("إلغاء", null)
                    .show()
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun updateEditorStatus(editor: EditText?) {
        val text = editor?.text?.toString() ?: return
        val cursor = editor.selectionStart.coerceAtLeast(0).coerceAtMost(text.length)
        val lineNumber = text.take(cursor).count { it == '\n' } + 1
        val lineStart = text.lastIndexOf('\n', (cursor - 1).coerceAtLeast(0)).let { it + 1 }
        val columnNumber = cursor - lineStart + 1
        val lineCount = text.count { it == '\n' } + 1
        val changed = text != loadedEditorContent
        editorStatus?.text = (if (changed) "● غير محفوظ" else "✓ محفوظ") +
            "   ·   السطر $lineNumber، العمود $columnNumber" +
            "   ·   $lineCount أسطر" +
            "   ·   ${text.length} حرف"
        editorStatus?.setTextColor(if (changed) amber else muted)
    }

    private fun refreshCompletionSuggestions(editor: EditText) {
        val panel = completionPanel ?: return
        val row = completionSuggestions ?: return
        if (!engineReady || sourceEditor !== editor) {
            panel.visibility = View.GONE
            return
        }
        val source = editor.text.toString()
        val cursor = editor.selectionStart.coerceAtLeast(0)
        val script = "window.QXEngine.complete(" + JSONObject.quote(source) + "," + cursor + ")"
        engineView.evaluateJavascript(script) { raw ->
            val result = parseRuntimeResult(raw) ?: return@evaluateJavascript
            if (sourceEditor !== editor || editor.text.toString() != source ||
                editor.selectionStart.coerceAtLeast(0) != cursor) return@evaluateJavascript
            row.removeAllViews()
            val suggestions = result.optJSONArray("suggestions")
            if (result.optString("status") != "ok" || suggestions == null || suggestions.length() == 0) {
                panel.visibility = View.GONE
                return@evaluateJavascript
            }
            panel.visibility = View.VISIBLE
            for (index in 0 until suggestions.length()) {
                val suggestion = suggestions.optJSONObject(index) ?: continue
                val title = suggestion.optString("label")
                val detail = suggestion.optString("detail")
                val chip = button(if (detail.isBlank()) title else "$title  ·  $detail", false) {
                    applyCompletion(editor, suggestion)
                }
                chip.textSize = 10f
                row.addView(chip, LinearLayout.LayoutParams(-2, dp(36)).apply {
                    marginStart = dp(6)
                })
            }
            if (row.childCount == 0) panel.visibility = View.GONE
        }
    }

    private fun applyCompletion(editor: EditText, suggestion: JSONObject) {
        if (sourceEditor !== editor) return
        val start = suggestion.optInt("replaceStart", -1)
        val end = suggestion.optInt("replaceEnd", -1)
        val insertion = suggestion.optString("insertText")
        if (start < 0 || end < start || end > editor.text.length || insertion.isEmpty()) return
        val cursorOffset = suggestion.optInt("cursorOffset", insertion.length)
            .coerceIn(0, insertion.length)
        editor.text.replace(start, end, insertion)
        val selection = (start + cursorOffset).coerceIn(0, editor.text.length)
        editor.requestFocus()
        editor.setSelection(selection)
    }

    private fun scheduleSyntaxHighlighting(editor: EditText, source: String) {
        val task = Runnable {
            if (!engineReady || sourceEditor !== editor || editor.text.toString() != source) return@Runnable
            val script = "window.QXEngine.tokenize(" + JSONObject.quote(source) + ")"
            engineView.evaluateJavascript(script) { raw ->
                val result = parseRuntimeResult(raw) ?: return@evaluateJavascript
                if (result.optString("status") != "ok" ||
                    sourceEditor !== editor || editor.text.toString() != source) return@evaluateJavascript
                val tokens = result.optJSONArray("tokens") ?: return@evaluateJavascript
                val editable = editor.text
                editable.getSpans(0, editable.length, ForegroundColorSpan::class.java)
                    .forEach { editable.removeSpan(it) }
                for (index in 0 until tokens.length()) {
                    val token = tokens.optJSONObject(index) ?: continue
                    val start = token.optInt("offset", -1)
                    val end = token.optInt("endOffset", -1)
                    if (start < 0 || end <= start || end > editable.length) continue
                    val color = when (token.optString("type")) {
                        "GEOMETRIC_SYMBOL", "IF", "ELSE", "END", "WHILE", "FUNCTION",
                        "RETURN", "TRUE", "FALSE", "NULL", "AND", "OR", "NOT" -> violet
                        "NUMBER" -> amber
                        "STRING" -> green
                        "IDENTIFIER" -> blue
                        else -> null
                    } ?: continue
                    editable.setSpan(
                        ForegroundColorSpan(color),
                        start,
                        end,
                        Spannable.SPAN_EXCLUSIVE_EXCLUSIVE
                    )
                }
            }
        }
        highlightTask?.let(highlightHandler::removeCallbacks)
        highlightTask = task
        highlightHandler.postDelayed(task, 140L)
    }

    private val workspaceAdapter by lazy { AndroidProjectWorkspaceAdapter(store) }

    private fun readProjectFileForEditor(project: LocalProject, relativePath: String): String {
        val model = store.readProjectModel(project.id)?.let { JSONObject(it) }
        return if (model != null && model.optString("status") == "approved") {
            workspaceAdapter.readFile(
                project.id, model.optString("digest"), relativePath
            ).content
        } else {
            store.readProjectFile(project.id, relativePath)
        }
    }

    /** Manual editor save is explicit owner intent; approved projects pass through the adapter. */
    private fun saveEditorProjectFile(
        project: LocalProject,
        relativePath: String,
        content: String
    ): LocalProject {
        val model = store.readProjectModel(project.id)?.let { JSONObject(it) }
        if (model == null || model.optString("status") != "approved") {
            return store.saveProjectFile(project.id, relativePath, content)
        }
        val projectDigest = model.optString("digest")
        val current = workspaceAdapter.readFile(project.id, projectDigest, relativePath)
        workspaceAdapter.writeFile(
            project.id, projectDigest, relativePath, content,
            current.contentDigest, ownerConfirmed = true
        )
        return store.listProjects().firstOrNull { it.id == project.id }
            ?: error("تعذر تحديث بيانات المشروع بعد الحفظ")
    }

    private fun saveSource() {
        val project = activeProject ?: return toast("افتح مشروعاً أولاً")
        val source = sourceEditor?.text?.toString() ?: return
        runCatching { saveEditorProjectFile(project, activeFileName, source) }
            .onSuccess {
                activeProject = it
                loadedEditorContent = source
                updateEditorStatus(sourceEditor)
                toast("تم حفظ " + activeFileName + " وإنشاء نسخة سابقة")
            }
            .onFailure { toast(it.message ?: "تعذر الحفظ") }
    }

    private fun analyzeSource() {
        if (!engineReady) return toast("محرك QX لم يجهز بعد")
        val source = sourceEditor?.text?.toString() ?: return toast("افتح مشروعاً أولاً")
        val script = "window.QXEngine.analyze(" + JSONObject.quote(source) + ")"
        engineView.evaluateJavascript(script) { raw ->
            val result = parseRuntimeResult(raw)
            if (result == null) return@evaluateJavascript toast("تعذر قراءة نتيجة المحرك")
            lastAnalysis = result
            lastAnalyzedSource = source
            lastQir = result.optJSONObject("qir")
            outputView?.text = result.toString(2)
            val valid = result.optString("status") == "ok"
            analysisState?.text = if (valid) "نجح التحليل والتحقق" else "يوجد تشخيص"
            analysisState?.setTextColor(if (valid) green else amber)
            toast(if (valid) "نجح تحليل QX والتحقق من QIR" else "اكتمل التحليل مع ملاحظات")
        }
    }

    private fun runSource() {
        if (!engineReady) return toast("محرك QX لم يجهز بعد")
        val source = sourceEditor?.text?.toString() ?: return toast("افتح مشروعاً أولاً")
        if (lastAnalyzedSource != source) {
            val compiled = "window.QXEngine.analyze(" + JSONObject.quote(source) + ")"
            engineView.evaluateJavascript(compiled) { raw ->
                val result = parseRuntimeResult(raw)
                if (result == null || result.optString("status") != "ok") {
                    lastAnalysis = result
                    outputView?.text = result?.toString(2) ?: "تعذر تحليل المصدر"
                    analysisState?.text = "فشل التحليل"
                    return@evaluateJavascript
                }
                lastAnalysis = result
                lastQir = result.optJSONObject("qir")
                lastAnalyzedSource = source
                executeSource(source)
            }
        } else executeSource(source)
    }

    private fun executeSource(source: String) {
        val script = "window.QXEngine.run(" + JSONObject.quote(source) + ")"
        engineView.evaluateJavascript(script) { raw ->
            val result = parseRuntimeResult(raw)
            if (result == null) return@evaluateJavascript toast("تعذر قراءة نتيجة التنفيذ")
            outputView?.text = result.toString(2)
            val completed = result.optString("status") == "execution-completed"
            analysisState?.text = if (completed) "اكتمل التنفيذ" else "فشل التنفيذ"
            analysisState?.setTextColor(if (completed) green else red)
            toast(if (completed) "اكتمل تنفيذ QX محلياً" else "تعذر تنفيذ المصدر")
        }
    }

    private fun parseRuntimeResult(raw: String?): JSONObject? = runCatching {
        val value = raw ?: return null
        JSONObject(value)
    }.getOrNull()

    private fun showLanguageLab() {
        heading("مختبر لغة QX", "حالة التحليل الفعلية ونتائج مراحل اللغة من آخر مصدر فُحص.")
        val result = lastAnalysis
        val status = result?.optString("status", "unknown") ?: "لم يُشغّل بعد"
        val summary = result?.optJSONObject("summary")
        val semantic = result?.optJSONArray("semanticDiagnostics")?.length() ?: 0
        val qir = result?.optJSONArray("qirDiagnostics")?.length() ?: 0
        val tokens = result?.optInt("tokenCount", 0) ?: 0
        val ready = status == "ok" || status == "execution-completed"
        statusCard("Lexer", if (result == null) "بانتظار التحليل" else "اكتمل", if (result == null) "لم تُحلّل أي عينة بعد." else "عدد الرموز الناتجة: $tokens", if (result == null) amber else green)
        statusCard("Parser", if (result == null) "بانتظار التحليل" else if (status == "error") "راجع التشخيص" else "اكتمل", "يُنفّذ ضمن مسار التحليل نفسه في QX Core.", if (result == null) amber else if (status == "error") red else green)
        statusCard("Semantic Analyzer", if (result == null) "بانتظار التحليل" else if (semantic == 0) "لا توجد أخطاء" else "$semantic تشخيص", "نتائج التحليل الدلالي الفعلية للمصدر الأخير.", if (result == null) amber else if (semantic == 0) green else amber)
        statusCard("Unicode 18", "ضمن QX Core", "بيانات Unicode المضمّنة في المحرك.", green)
        gap(body, 8)
        if (result == null) {
            body.addView(infoCard("لا يوجد تقرير بعد", "افتح ملفاً في المحرر واضغط «تحليل» لتشغيل Lexer وParser والتحليل الدلالي."))
        } else {
            body.addView(infoCard("نتيجة آخر تحليل", "الحالة: $status · الرموز: $tokens · التشخيصات الدلالية: $semantic · تشخيصات QIR: $qir"))
            if (summary != null) {
                gap(body, 7)
                body.addView(infoCard("ملخص البنية", "إصدار QIR: " + summary.optString("version", "—") + " · الدوال: " + summary.optInt("functions", 0) + " · المتغيرات العامة: " + summary.optInt("globals", 0)))
            }
        }
        gap(body, 8)
        body.addView(button("عرض التشخيصات", true) { render("diagnostics") })
        gap(body, 6)
        body.addView(button("فتح المحرر وإعادة التحليل", false) { render("editor") })
    }

    private fun showQir() {
        heading("QIR وبيئة التشغيل", "ملخص الوحدة الوسيطة وحالة التحقق والتنفيذ المحلي.")
        val result = lastAnalysis
        val unit = lastQir
        val summary = result?.optJSONObject("summary")
        val status = result?.optString("status", "unknown") ?: "لم يُحلّل بعد"
        val qirDiagnostics = result?.optJSONArray("qirDiagnostics")?.length() ?: 0
        val valid = status == "ok" || status == "execution-completed"
        statusCard("QIR Lowering", if (unit != null) "تم إنشاء الوحدة" else "بانتظار تحليل صالح", "تُنشأ الوحدة بعد نجاح التحليل الدلالي.", if (unit != null) green else amber)
        statusCard("QIR Validator", if (unit == null) "لم يُنفّذ بعد" else if (qirDiagnostics == 0) "اجتاز التحقق" else "$qirDiagnostics تشخيص", "نتيجة التحقق المرتبطة بآخر مصدر محلّل.", if (unit == null) amber else if (qirDiagnostics == 0) green else red)
        statusCard("QX Virtual Machine", if (status == "execution-completed") "اكتمل التنفيذ" else "لم يُنفّذ", "التنفيذ المحلي يتم عبر QX VM المضمّنة.", if (status == "execution-completed") green else amber)
        gap(body, 8)
        if (unit == null) {
            body.addView(infoCard("لا توجد وحدة QIR", "حلّل مصدراً صالحاً من المحرر أولاً. لن نعرض وحدة غير موجودة."))
        } else {
            body.addView(infoCard("ملخص الوحدة", "الحالة: $status · الإصدار: " + (summary?.optString("version") ?: "—") + " · الدوال: " + (summary?.optInt("functions") ?: 0) + " · المتغيرات العامة: " + (summary?.optInt("globals") ?: 0)))
            gap(body, 7)
            body.addView(infoCard("تمثيل QIR", unit.toString(2)))
        }
        gap(body, 8)
        body.addView(button("عرض التشخيصات", true) { render("diagnostics") })
        gap(body, 6)
        body.addView(button("فتح المحرر", false) { render("editor") })
    }

    private fun showBuildCenter() {
        heading("مركز البناء", "تجهيز المشاريع الناتجة ومتابعة عمليات البناء.")
        statusCard("Android Backend", "مصدره موجود", "يولّد مشروع Android من مواصفات QX المعتمدة.", green)
        val buildToolAvailable = mcpDiscoveredTools.any { it.name == "qx_android_build_debug_start" }
        statusCard(
            "Android Build Host",
            if (buildToolAvailable) "أداة بدء البناء مكتشفة عبر Termux MCP"
            else if (mcpDiscoveredTools.isEmpty()) "بانتظار فحص اتصال Termux MCP"
            else "اتصال MCP موجود؛ أداة بدء البناء غير متاحة",
            "لن يبدأ أي بناء من هذه الشاشة. يلزم اختيار مشروع Android معتمد، ومراجعة بصمته، ثم موافقتك الصريحة على بدء Debug APK.",
            if (buildToolAvailable) green else amber
        )
        statusCard("Web Build Host", "غير موصول بالتطبيق", "خدمة Node المحلية مؤجلة عن نسخة الهاتف الحالية.", amber)
        val artifactCount = runCatching { AndroidBuildArtifactStore(this, store).listVerifiedArtifacts().size }.getOrDefault(0)
        statusCard(
            "APK artifacts",
            if (artifactCount > 0) "ملفات محلية مفحوصة: $artifactCount" else "لا توجد ملفات مستلمة",
            "تُعاد مطابقة SHA-256 وفحوص ZIP قبل العرض والفتح. فتح المثبّت يحتاج موافقتك داخل التطبيق ثم تأكيد Android النهائي؛ لا تثبيت تلقائي ولا صلاحية تثبيت جديدة.",
            if (artifactCount > 0) green else amber
        )
        gap(body, 5)
        body.addView(button(
            if (buildToolAvailable) "فتح مشاريع البناء المعتمدة"
            else if (mcpDiscoveredTools.isEmpty()) "الاتصال بمضيف البناء عبر Termux"
            else "إعادة فحص أدوات البناء عبر Termux",
            true
        ) {
            if (buildToolAvailable) render("integrations")
            else startMcpDiscovery("integrations")
        })
        gap(body, 6)
        body.addView(button("عرض ملفات APK المستلمة", false) { render("delivery") })
    }

    private fun showQuality() {
        heading("الاختبارات والجودة", "تشغيل حزمة اختبارات المشروع المعتمدة وعرض تقريرها المحلي.")
        statusCard("W1–W6", "مؤجلة حسب توجيهك", "لا نعيد هذه الفحوص قبل تنزيل النسخة المقبولة.", amber)
        statusCard(
            "Project Test Suite",
            "محرك الاختبارات موصول عبر MCP",
            "يستخدم Smart Test Runner محرك QX Core نفسه لإنشاء تقرير موثّق بالبصمة. الملف الحالي يوفّر أربعة مستويات محلية فقط؛ لا ندّعي اختبار تدفقات المستخدم أو جهاز Android.",
            green
        )

        if (mcpDiscoveredTools.none { it.name == "qx_smart_test" }) {
            statusCard("قناة الاختبارات", "غير مكتشفة", "افتح التكاملات وافحص اتصال Termux لاكتشاف أداة الاختبار.", amber)
            body.addView(button("فتح التكاملات وفحص الاتصال", true) {
                render("integrations")
                startMcpDiscovery()
            })
            return
        }

        if (mcpWorkspaceProjects.length() == 0) {
            body.addView(infoCard(
                "لا توجد مشاريع معتمدة محمّلة",
                "افتح التكاملات، ثم اعرض مشاريع التطبيق المحلية المعتمدة. ستظهر هنا المشاريع التي يسمح موفّر Termux بفحصها."
            ))
            body.addView(button("فتح المشاريع المعتمدة في التكاملات", true) {
                render("integrations")
            })
        } else {
            sectionLabel("المشاريع المعتمدة")
            for (index in 0 until mcpWorkspaceProjects.length()) {
                val project = mcpWorkspaceProjects.optJSONObject(index) ?: continue
                val projectId = project.optString("id")
                val projectName = project.optString("name", projectId)
                if (projectId.isBlank()) continue
                val panel = card()
                panel.addView(label(projectName, 14f, ink, true))
                gap(panel, 4)
                panel.addView(label("معرّف المشروع: $projectId", 10f, muted))
                gap(panel, 8)
                panel.addView(button("تشغيل Project Test Suite", false) {
                    mcpProjectTestReport = null
                    runMcpAssistantTool(
                        "qx_smart_test",
                        JSONObject()
                            .put("providerId", "termux-local")
                            .put("projectId", projectId),
                        "quality"
                    ) { value ->
                        mcpProjectTestReport = extractMcpStructuredContent(value)
                            ?.optJSONObject("smartTestReport")
                        val report = mcpProjectTestReport
                        val summary = report?.optJSONObject("summary")
                        toast(
                            "نتيجة الاختبارات: ${report?.optString("status") ?: "غير متاحة"} · " +
                                "${summary?.optInt("passed", 0) ?: 0} من ${summary?.optInt("total", 0) ?: 0}"
                        )
                    }
                })
                body.addView(panel)
                gap(body, 7)
            }
        }

        mcpProjectTestReport?.let { report ->
            gap(body, 8)
            sectionLabel("تقرير آخر تشغيل")
            val summary = report.optJSONObject("summary")
            val status = report.optString("status", "unknown")
            val passed = summary?.optInt("passed", 0) ?: 0
            val failed = summary?.optInt("failed", 0) ?: 0
            val skipped = summary?.optInt("skipped", 0) ?: 0
            val total = summary?.optInt("total", 0) ?: 0
            statusCard(
                "الحالة: ${report.optString("projectId")}",
                when (status) {
                    "passed" -> "اجتازت الاختبارات المحددة"
                    "failed" -> "فشل اختبار واحد أو أكثر"
                    "incomplete" -> "التقرير غير مكتمل"
                    "cancelled" -> "أُلغي التشغيل"
                    else -> status
                },
                "نجح: $passed · فشل: $failed · تخطّي: $skipped · الإجمالي: $total",
                if (status == "passed") green else amber
            )
            val results = report.optJSONArray("results") ?: JSONArray()
            for (index in 0 until results.length()) {
                val item = results.optJSONObject(index) ?: continue
                val resultStatus = item.optString("status", "unknown")
                val resultLabel = when (resultStatus) {
                    "passed" -> "نجح"
                    "failed" -> "فشل"
                    "skipped" -> "تخطّي"
                    "not_run" -> "لم يُشغّل"
                    else -> resultStatus
                }
                statusCard(
                    item.optString("testId", "اختبار"),
                    resultLabel,
                    item.optString("summary", ""),
                    when (resultStatus) {
                        "passed" -> green
                        "failed" -> red
                        else -> amber
                    }
                )
            }
            body.addView(infoCard(
                "حدود التغطية الحالية",
                "هذه نتيجة أربعة اختبارات محلية محددة مرتبطة ببصمة المشروع. لا تشمل تدفق واجهة المستخدم في المتصفح أو التفاعل على جهاز Android؛ لم تُنفّذ هذه الاختبارات ولم تُحسب ضمن النجاح."
            ))
        }
    }

    private fun showDiagnostics() {
        heading("التشخيص", "نتائج حقيقية من تحليل QX والتحقق من QIR والتنفيذ المحلي.")
        val result = lastAnalysis
        if (result == null) {
            body.addView(infoCard("لا توجد نتائج بعد", "افتح ملفاً في المحرر واضغط «تحليل» أو «تشغيل» لعرض التشخيصات هنا."))
            body.addView(button("فتح المحرر", true) { render("editor") })
            return
        }

        val status = result.optString("status", "unknown")
        val isValid = status == "ok" || status == "execution-completed"
        val error = result.optJSONObject("error")
        val semantic = result.optJSONArray("semanticDiagnostics")
        val qir = result.optJSONArray("qirDiagnostics")
        val semanticCount = semantic?.length() ?: 0
        val qirCount = qir?.length() ?: 0
        val total = semanticCount + qirCount + if (error != null) 1 else 0
        statusCard(
            "حالة المصدر",
            when (status) {
                "ok" -> "صالح — اجتاز التحليل والتحقق"
                "execution-completed" -> "اكتمل التنفيذ المحلي"
                "semantic-error" -> "أخطاء دلالية"
                "qir-error" -> "فشل التحقق من QIR"
                "error" -> "خطأ في التحليل أو المحرك"
                else -> status
            },
            "عدد الرموز: " + result.optInt("tokenCount", 0) + " · التشخيصات: " + total,
            if (isValid) green else if (total > 0) amber else red
        )

        if (error != null) {
            val location = error.optJSONObject("location")
            val where = if (location != null) {
                "السطر " + location.optInt("line", 1) + "، العمود " + location.optInt("column", 1)
            } else "الموضع غير محدد"
            body.addView(infoCard(
                error.optString("code", "QX_RUNTIME_ERROR") + " · " + where,
                error.optString("message", "حدث خطأ غير موصوف")
            ))
            gap(body, 7)
        }
        addDiagnosticGroup("التشخيصات الدلالية", semantic)
        addDiagnosticGroup("تشخيصات QIR", qir)

        if (total == 0) {
            body.addView(infoCard("لا توجد أخطاء", "لم يُرجع المحرك أي تشخيصات دلالية أو تشخيصات QIR لهذا المصدر."))
        }
        val summary = result.optJSONObject("summary")
        if (summary != null) {
            gap(body, 7)
            body.addView(infoCard(
                "ملخص التحليل",
                "إصدار QIR: " + summary.optString("version", "—") +
                    " · الدوال: " + summary.optInt("functions", 0) +
                    " · المتغيرات العامة: " + summary.optInt("globals", 0)
            ))
        }
        gap(body, 7)
        body.addView(button("العودة إلى المحرر", false) { render("editor") })
    }

    private fun addDiagnosticGroup(title: String, items: JSONArray?) {
        if (items == null || items.length() == 0) return
        sectionLabel(title + " (" + items.length() + ")")
        for (index in 0 until items.length()) {
            val item = items.optJSONObject(index) ?: continue
            val location = item.optJSONObject("location")
            val where = if (location != null) {
                "السطر " + location.optInt("line", 1) + "، العمود " + location.optInt("column", 1)
            } else "الموضع غير محدد"
            val code = item.optString("code", "QX_DIAGNOSTIC")
            val message = item.optString("message", item.toString())
            body.addView(infoCard(code + " · " + where, message))
            gap(body, 6)
        }
    }

    private fun showRepair() {
        heading("الإصلاح الموجّه", "اقتراح ومراجعة التغيير، ثم موافقة أصلية قبل أي كتابة.")
        val project = activeProject
        if (project == null) {
            body.addView(infoCard("اختر مشروعاً أولاً", "يعمل الإصلاح على مشروع محدد ومعتمد فقط."))
            body.addView(button("فتح المشاريع", true) { render("projects") })
            return
        }
        if (mcpRepairProjectId != project.id) {
            mcpRepairProposal = null
            mcpRepairChanges = null
            mcpRepairCreatePaths = emptySet()
            mcpRepairPreview = null
            mcpRepairProjectId = null
        }
        val approved = store.readApprovedProjectModel(project.id)
        if (approved == null) {
            val approvalDiagnostic = runCatching {
                val raw = store.readProjectModel(project.id)
                    ?: return@runCatching "لا يوجد ملف مواصفات محفوظ لهذا المشروع."
                val model = JSONObject(raw)
                val status = model.optString("status")
                val digest = model.optString("digest")
                val approvalDigest = model.optJSONObject("approval")?.optString("digest").orEmpty()
                when {
                    status != "approved" -> "حالة النموذج الحالية: " + status.ifBlank { "غير محددة" } +
                        ". لا يمكن استخدام المشروع للبناء قبل اعتماد النسخة الحالية."
                    digest.isBlank() -> "بصمة نموذج المشروع غير موجودة."
                    approvalDigest != digest -> "بصمة الاعتماد لا تطابق بصمة المواصفات الحالية. يلزم فحص الموافقة قبل أي تغيير."
                    model.optString("title").isBlank() -> "عنوان المشروع غير موجود في نموذج المواصفات."
                    else -> "تعذر اجتياز التحقق الإضافي من اعتماد المشروع."
                }
            }.getOrElse { error ->
                error.message?.take(300) ?: "تعذر قراءة نموذج المشروع أو التحقق من بصمته."
            }
            body.addView(infoCard("تعذر التحقق من اعتماد المشروع", approvalDiagnostic))
            body.addView(infoCard("لم يتم إجراء أي تعديل", "هذا فحص للقراءة فقط. لم تُغيّر المواصفات أو البصمة أو حالة الاعتماد."))
            body.addView(button("العودة إلى المشاريع", true) { render("projects") })
            return
        }
        statusCard("المشروع المحدد", project.title, "البصمة: " + approved.digest.take(24), green)
        if (mcpDiscoveredTools.isEmpty()) {
            body.addView(infoCard("قناة MCP غير مكتشفة", "افتح التكاملات وافحص اتصال Termux قبل استخدام أدوات الإصلاح."))
            body.addView(button("فتح التكاملات وفحص الاتصال", true) { render("integrations"); startMcpDiscovery() })
            return
        }
        val hasProposalTool = mcpDiscoveredTools.any { it.name == "qx_repair_propose" }
        val hasPreviewTool = mcpDiscoveredTools.any { it.name == "qx_repair_preview" }
        val hasExecuteTool = mcpDiscoveredTools.any { it.name == "qx_repair_execute" }
        statusCard(
            "قدرة الإصلاح",
            if (hasExecuteTool) "الموافقة والتطبيق متاحان" else "الاقتراح والمعاينة فقط",
            if (hasExecuteTool) "التطبيق يتطلب نافذة موافقة أصلية وتوقيعاً مرتبطاً بالمحتوى." else "لم يتوفر مفتاح توقيع Ed25519 على هذا الجهاز؛ لن تظهر أداة التطبيق.",
            if (hasExecuteTool) green else amber
        )
        if (!hasProposalTool || !hasPreviewTool) {
            body.addView(infoCard("أدوات الإصلاح غير مكتملة", "أعد فحص قائمة أدوات MCP من صفحة التكاملات."))
            body.addView(button("إعادة فحص MCP", false) { startMcpDiscovery() })
            return
        }
        body.addView(button("＋  إعداد مقترح إصلاح", true) { showRepairProposalDialog() })
        val proposal = mcpRepairProposal
        if (proposal != null && mcpRepairProjectId == project.id) {
            gap(body, 8)
            body.addView(infoCard(
                "مقترح جاهز للمراجعة",
                "المعرّف: " + proposal.optString("id") +
                    "\nالمخاطر: " + proposal.optString("risk") +
                    "\nالملفات: " + (proposal.optJSONArray("changes")?.length() ?: 0) +
                    "\nالحالة: " + proposal.optString("status")
            ))
            body.addView(button("معاينة المحتوى الدقيق قبل التطبيق", false) { showRepairPreviewDialog() })
        }
        val preview = mcpRepairPreview
        if (preview != null && mcpRepairChanges != null) {
            gap(body, 8)
            body.addView(infoCard(
                "المعاينة مكتملة — لم تُكتب ملفات",
                "بصمة مجموعة التغييرات: " + preview.optString("changesDigest") +
                    "\nعدد الملفات: " + (preview.optJSONArray("changes")?.length() ?: mcpRepairChanges!!.length()) +
                    "\nالموافقة لم تُطلب بعد."
            ))
            if (hasExecuteTool) {
                body.addView(button(
                    if (mcpToolCallInProgress) "جارٍ تنفيذ طلب الإصلاح..." else "طلب الموافقة الأصلية وتطبيق الإصلاح",
                    true
                ) { executeApprovedRepair() })
            } else {
                body.addView(infoCard("التطبيق محجوب", "تتوفر المعاينة فقط حالياً؛ لا يوجد توقيع جهاز موثوق متاح."))
            }
        }
        val repairResultTool = mcpToolResultToolName.orEmpty()
        val isCurrentProjectRepairResult = mcpToolResult != null &&
            mcpToolResultProjectId == project.id &&
            repairResultTool in setOf("qx_repair_propose", "qx_repair_preview", "qx_repair_execute")
        if (isCurrentProjectRepairResult) {
            gap(body, 8)
            body.addView(infoCard("نتيجة عملية الإصلاح لهذا المشروع", mcpToolResult!!.take(10000)))
        }
    }

    private fun showRepairProposalDialog() {
        val project = activeProject ?: return toast("افتح مشروعاً أولاً")
        val previousError = lastAnalysis?.optJSONObject("error")
        val message = EditText(this).apply {
            hint = "وصف المشكلة أو التشخيص"
            setText(previousError?.optString("message")?.takeIf { it.isNotBlank() } ?: "")
            minLines = 3
            maxLines = 5
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val basis = EditText(this).apply {
            hint = "ما الدليل أو الأساس الذي يستند إليه الإصلاح؟"
            minLines = 2
            maxLines = 4
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val filePath = EditText(this).apply {
            hint = "مسارات ملفات QX الحالية — مسار واحد بكل سطر"
            setText(if (activeDirectoryPath.isBlank()) activeFileName else "$activeDirectoryPath/$activeFileName")
            minLines = 2
            maxLines = 6
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val newFilePaths = EditText(this).apply {
            hint = "مسارات ملفات QX جديدة — اتركه فارغاً إن لم تحتج إنشاء ملفات"
            minLines = 1
            maxLines = 4
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val scope = EditText(this).apply {
            hint = "نطاق التغيير المقترح"
            setText("إصلاح الجزء المرتبط بالتشخيص")
        }
        val rationale = EditText(this).apply {
            hint = "سبب التغيير"
            setText("معالجة المشكلة المحددة مع الحفاظ على بقية المشروع")
            minLines = 2
            maxLines = 3
        }
        val testName = EditText(this).apply {
            hint = "اسم الاختبار المطلوب"
            setText("تحليل والتحقق من الملف بعد الإصلاح")
        }
        val testPurpose = EditText(this).apply {
            hint = "ما الذي يجب أن يثبته الاختبار؟"
            setText("التأكد من خلو الملف من أخطاء التحليل والتحقق")
            minLines = 2
            maxLines = 3
        }
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(8), dp(14), dp(8))
        }
        listOf(
            "التشخيص" to message,
            "أساس الإصلاح" to basis,
            "مسارات الملفات الحالية" to filePath,
            "ملفات جديدة (اختياري)" to newFilePaths,
            "نطاق التغيير" to scope,
            "المبرر" to rationale,
            "الاختبار" to testName,
            "هدف الاختبار" to testPurpose
        ).forEach { (caption, input) ->
            form.addView(label(caption, 11f, muted, true))
            gap(form, 4)
            form.addView(input)
            gap(form, 8)
        }
        val scroll = ScrollView(this).apply { addView(form) }
        AlertDialog.Builder(this)
            .setTitle("إعداد مقترح إصلاح — مستوى المخاطر متوسط")
            .setView(scroll)
            .setPositiveButton("إنشاء المقترح", null)
            .setNegativeButton("إلغاء", null)
            .create()
            .also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val diagnosticMessage = message.text.toString().trim()
                        val repairBasis = basis.text.toString().trim()
                        val existingPaths = filePath.text.toString().lineSequence()
                            .map { it.trim() }
                            .filter { it.isNotEmpty() }
                            .toList()
                        val createPaths = newFilePaths.text.toString().lineSequence()
                            .map { it.trim() }
                            .filter { it.isNotEmpty() }
                            .toList()
                        val paths = existingPaths + createPaths
                        if (diagnosticMessage.isBlank() || repairBasis.isBlank() ||
                            paths.isEmpty() || scope.text.toString().isBlank() ||
                            rationale.text.toString().isBlank() || testName.text.toString().isBlank() ||
                            testPurpose.text.toString().isBlank()) {
                            toast("أكمل حقول التشخيص والمقترح والاختبار أولاً")
                            return@setOnClickListener
                        }
                        if (paths.size > 20 || paths.distinct().size != paths.size) {
                            toast("يسمح بحد أقصى 20 مساراً فريداً بين الملفات الحالية والجديدة")
                            return@setOnClickListener
                        }
                        val pathReadError = existingPaths.firstNotNullOfOrNull { pathValue ->
                            runCatching { store.readProjectFile(project.id, pathValue) }
                                .exceptionOrNull()?.let { pathValue to it }
                        }
                        if (pathReadError != null) {
                            toast("تعذر قراءة الملف ${pathReadError.first}: " +
                                (pathReadError.second.message ?: "مسار غير صالح"))
                            return@setOnClickListener
                        }
                        val entries = store.listProjectEntries(project.id)
                        val createPathError = createPaths.firstNotNullOfOrNull { pathValue ->
                            val validationError = runCatching { store.validatePackageFilePath(pathValue) }
                                .exceptionOrNull()
                            val parentPath = pathValue.substringBeforeLast('/', "")
                            val parentExists = parentPath.isBlank() ||
                                entries.any { it.isDirectory && it.name == parentPath }
                            when {
                                validationError != null -> pathValue to validationError
                                entries.any { it.name == pathValue } ->
                                    pathValue to IllegalArgumentException("المسار موجود مسبقاً")
                                !parentExists ->
                                    pathValue to IllegalArgumentException("المجلد الأب غير موجود")
                                else -> null
                            }
                        }
                        if (createPathError != null) {
                            toast("تعذر إنشاء الملف ${createPathError.first}: " +
                                (createPathError.second.message ?: "مسار غير صالح"))
                            return@setOnClickListener
                        }
                        dialog.dismiss()
                        val diagnosticArgs = JSONObject()
                            .put("message", diagnosticMessage.take(4000))
                            .put("phase", "unknown")
                            .put("source", "ali-qx-android")
                            .put("certainty", "potential")
                            .put("severity", "warning")
                            .put("code", previousError?.optString("code")?.takeIf { it.isNotBlank() } ?: "QX_MANUAL_REVIEW")
                            .put("errorName", previousError?.optString("name")?.takeIf { it.isNotBlank() } ?: "ManualReview")
                            .put("filePath", paths.first())
                        runMcpAssistantTool("qx_project_diagnose", diagnosticArgs) { diagnosticResult ->
                            val diagnostic = extractMcpStructuredContent(diagnosticResult)
                            if (diagnostic == null || diagnostic.optString("id").isBlank()) {
                                toast("لم يُرجع QX تشخيصاً صالحاً لإنشاء المقترح")
                                return@runMcpAssistantTool
                            }
                            val changes = JSONArray()
                            paths.forEach { pathValue ->
                                changes.put(JSONObject()
                                    .put("filePath", pathValue)
                                    .put("scope", scope.text.toString().trim())
                                    .put("rationale", rationale.text.toString().trim()))
                            }
                            val tests = JSONArray().put(JSONObject()
                                .put("name", testName.text.toString().trim())
                                .put("purpose", testPurpose.text.toString().trim()))
                            val proposalArgs = JSONObject()
                                .put("providerId", "termux-local")
                                .put("projectId", project.id)
                                .put("diagnostic", diagnostic)
                                .put("basis", repairBasis)
                                .put("risk", "medium")
                                .put("changes", changes)
                                .put("tests", tests)
                            runMcpAssistantTool("qx_repair_propose", proposalArgs) { proposalResult ->
                                val proposal = extractMcpStructuredContent(proposalResult)
                                if (proposal == null || proposal.optString("id").isBlank()) {
                                    toast("لم يُرجع QX مقترح إصلاح صالحاً")
                                } else {
                                    mcpRepairProposal = proposal
                                    mcpRepairChanges = null
                                    mcpRepairCreatePaths = createPaths.toSet()
                                    mcpRepairPreview = null
                                    mcpRepairProjectId = project.id
                                    toast("أُنشئ مقترح مراجعة فقط؛ لم يتغير أي ملف")
                                }
                            }
                        }
                    }
                }
                dialog.show()
            }
    }

    private fun showRepairPreviewDialog() {
        val project = activeProject ?: return toast("افتح مشروعاً أولاً")
        val proposal = mcpRepairProposal ?: return toast("أنشئ مقترح الإصلاح أولاً")
        val proposalChanges = proposal.optJSONArray("changes")
            ?: return toast("قائمة ملفات المقترح غير موجودة")
        if (proposalChanges.length() !in 1..20) {
            return toast("عدد ملفات المقترح خارج الحد المسموح")
        }
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(8), dp(12), dp(8))
        }
        val fileEditors = mutableListOf<Triple<String, String, EditText>>()
        val seenPaths = mutableSetOf<String>()
        var originalTotalBytes = 0
        for (index in 0 until proposalChanges.length()) {
            val item = proposalChanges.optJSONObject(index)
                ?: return toast("بيانات أحد ملفات المقترح غير صالحة")
            val path = item.optString("filePath").trim()
            if (path.isBlank() || !seenPaths.add(path)) {
                return toast("مسارات المقترح فارغة أو مكررة")
            }
            val isCreate = path in mcpRepairCreatePaths
            val current = if (isCreate) "" else runCatching { store.readProjectFile(project.id, path) }
                .getOrElse { error ->
                    return toast("تعذر قراءة الملف $path: " + (error.message ?: "خطأ"))
                }
            originalTotalBytes += current.toByteArray(Charsets.UTF_8).size
            if (originalTotalBytes > 60 * 1024) {
                return toast("مجموع الملفات يتجاوز حد النقل الآمن الحالي البالغ 60 كيلوبايت")
            }
            form.addView(label(path + if (isCreate) " · ملف جديد" else "", 12f, ink, true))
            gap(form, 5)
            val editor = EditText(this).apply {
                setText(current)
                minLines = 7
                maxLines = 14
                gravity = Gravity.TOP or Gravity.START
                typeface = Typeface.MONOSPACE
                textSize = 12f
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            }
            form.addView(editor)
            gap(form, 12)
            fileEditors.add(Triple(path, current, editor))
        }
        val content = ScrollView(this).apply {
            setPadding(dp(8), dp(6), dp(8), dp(6))
            addView(form)
        }
        AlertDialog.Builder(this)
            .setTitle("مراجعة ${fileEditors.size} ملفاً قبل المعاينة")
            .setMessage("حرّر كل ملف مقترح. يجب أن يطابق ترتيب المسارات المقترح، ولن تُكتب أي ملفات في هذه الخطوة.")
            .setView(content)
            .setPositiveButton("تحقق واعرض المعاينة", null)
            .setNegativeButton("إلغاء", null)
            .create()
            .also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val changes = JSONArray()
                        var totalBytes = 0
                        for ((path, current, editor) in fileEditors) {
                            val newContent = editor.text.toString()
                            val isCreate = path in mcpRepairCreatePaths
                            if (!isCreate && newContent == current) {
                                toast("لم يتغير الملف $path؛ عدّل كل الملفات المقترحة أو أعد إنشاء المقترح")
                                return@setOnClickListener
                            }
                            if (isCreate && newContent.isBlank()) {
                                toast("اكتب محتوى الملف الجديد $path قبل المعاينة")
                                return@setOnClickListener
                            }
                            val bytes = newContent.toByteArray(Charsets.UTF_8).size
                            totalBytes += bytes
                            if (bytes > 60 * 1024 || originalTotalBytes + totalBytes > 60 * 1024) {
                                toast("مجموع المحتوى الأصلي والجديد يتجاوز حد المراجعة الآمن البالغ 60 كيلوبايت")
                                return@setOnClickListener
                            }
                            changes.put(JSONObject()
                                .put("relativePath", path)
                                .put("mode", if (isCreate) "create" else "replace")
                                .put("content", newContent)
                                .put("expectedContentDigest", if (isCreate) JSONObject.NULL else sha256Digest(current)))
                        }
                        val previewArgs = JSONObject()
                            .put("providerId", "termux-local")
                            .put("projectId", project.id)
                            .put("proposal", proposal)
                            .put("changes", changes)
                        dialog.dismiss()
                        runMcpAssistantTool("qx_repair_preview", previewArgs) { previewResult ->
                            val preview = extractMcpStructuredContent(previewResult)
                            if (preview == null || preview.optString("changesDigest").isBlank()) {
                                toast("تعذر إعداد معاينة موثوقة للتغييرات")
                            } else {
                                mcpRepairChanges = changes
                                mcpRepairPreview = preview
                                toast("اكتملت معاينة ${changes.length()} ملفات؛ لم تُكتب ملفات ولم تُطلب موافقة")
                            }
                        }
                    }
                }
                dialog.show()
            }
    }

    private fun executeApprovedRepair() {
        val project = activeProject ?: return toast("افتح مشروعاً أولاً")
        val proposal = mcpRepairProposal ?: return toast("مقترح الإصلاح غير موجود")
        val changes = mcpRepairChanges ?: return toast("اعرض معاينة التغييرات أولاً")
        if (mcpDiscoveredTools.none { it.name == "qx_repair_execute" }) {
            toast("أداة التطبيق غير متاحة؛ لا يوجد توقيع جهاز موثوق")
            return
        }
        val args = JSONObject()
            .put("providerId", "termux-local")
            .put("projectId", project.id)
            .put("proposal", proposal)
            .put("changes", changes)
        runMcpAssistantTool("qx_repair_execute", args) { result ->
            val report = extractMcpStructuredContent(result)
            val status = report?.optString("status") ?: ""
            if (status == "applied" || status == "partial") {
                mcpRepairProposal = null
                mcpRepairChanges = null
                mcpRepairCreatePaths = emptySet()
                mcpRepairPreview = null
                mcpRepairProjectId = null
                toast(if (status == "applied") "اكتمل الإصلاح مع حفظ النسخة السابقة" else "اكتمل جزء من الإصلاح؛ راجع تقرير النتائج قبل المتابعة")
            } else if (status == "approval_declined_or_unavailable") {
                toast("لم تتم الموافقة؛ لم يبدأ التطبيق")
            } else {
                toast("انتهى طلب الإصلاح؛ راجع تقرير النتيجة قبل أي محاولة أخرى")
            }
        }
    }

    /**
     * Starts a local Debug APK job only after an explicit owner confirmation.
     * The approved project is re-opened through MCP immediately before the
     * request so the build is bound to its current immutable digest.
     */
    private fun confirmAndStartAndroidBuild(projectId: String, projectName: String) {
        val selectionArgs = JSONObject()
            .put("providerId", "termux-local")
            .put("projectId", projectId)
        runMcpAssistantTool("qx_project_select", selectionArgs, "integrations") { selected ->
            val project = extractMcpStructuredContent(selected)
            val digest = project?.optString("projectDigest").orEmpty()
            val target = project?.optString("target").orEmpty()
            if (digest.isBlank() || target != "android") {
                toast("تعذر تأكيد مشروع Android المعتمد وبصمته الحالية؛ لم يبدأ البناء")
                return@runMcpAssistantTool
            }
            AlertDialog.Builder(this)
                .setTitle("تأكيد بناء Android")
                .setMessage(
                    "المشروع: $projectName\n" +
                        "المعرّف: $projectId\n" +
                        "البصمة: $digest\n\n" +
                        "سيبدأ بناء Debug APK محلياً داخل Termux. لن يتم تثبيته على الهاتف. " +
                        "لن يُرسل المشروع إلى خدمة خارجية."
                )
                .setNegativeButton("إلغاء", null)
                .setPositiveButton("بدء البناء") { _, _ ->
                    val startArgs = JSONObject()
                        .put("providerId", "termux-local")
                        .put("projectId", projectId)
                        .put("expectedProjectDigest", digest)
                    runMcpAssistantTool("qx_android_build_debug_start", startArgs, "integrations") { receipt ->
                        val job = extractMcpStructuredContent(receipt)
                        if (job?.optString("status") == "queued" &&
                            job.optString("projectDigest") == digest) {
                            toast("تم تسجيل مهمة البناء؛ راجع حالة المهمة قبل استلام الملف")
                        } else {
                            toast("لم تصل إفادة بدء بناء مطابقة؛ راجع نتيجة MCP")
                        }
                    }
                }
                .show()
        }
    }

    /**
     * Transfers only the exact verified APK from the latest successful job.
     * The native confirmation is shown after revalidating the currently
     * approved project digest; the receiver never installs the package.
     */
    private fun confirmAndTransferAndroidBuildArtifact(projectId: String, projectName: String) {
        val selectArgs = JSONObject()
            .put("providerId", "termux-local")
            .put("projectId", projectId)
        runMcpAssistantTool("qx_project_select", selectArgs, "integrations") { selected ->
            val selectedProject = extractMcpStructuredContent(selected)
            val currentDigest = selectedProject?.optString("projectDigest").orEmpty()
            if (currentDigest.isBlank() || selectedProject?.optString("target") != "android") {
                toast("تعذر التحقق من بصمة مشروع Android الحالية؛ لم يبدأ نقل أي ملف")
                return@runMcpAssistantTool
            }
            val latestArgs = JSONObject()
                .put("providerId", "termux-local")
                .put("projectId", projectId)
            runMcpAssistantTool("qx_android_build_debug_latest", latestArgs, "integrations") { latest ->
                val job = extractMcpStructuredContent(latest)?.optJSONObject("job")
                val artifact = job?.optJSONObject("artifact")
                val jobId = job?.optString("jobId").orEmpty()
                val projectDigest = job?.optString("projectDigest").orEmpty()
                val sizeBytes = artifact?.optLong("size", -1L) ?: -1L
                val sha256 = artifact?.optString("sha256").orEmpty()
                val signatureVerified = artifact?.optBoolean("signatureVerified", false) == true
                val zipalignVerified = artifact?.optBoolean("zipalignVerified", false) == true
                if (job == null || job.optString("status") != "succeeded" ||
                    job.optString("projectId") != projectId ||
                    projectDigest != currentDigest ||
                    !Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$").matches(jobId) ||
                    sizeBytes !in 1..AndroidBuildArtifactStore.MAX_APK_BYTES ||
                    !Regex("^[0-9a-f]{64}$").matches(sha256) ||
                    !signatureVerified || !zipalignVerified) {
                    toast("لا توجد مهمة ناجحة بملف APK موثّق ومطابق للمشروع الحالي")
                    return@runMcpAssistantTool
                }
                val sizeMb = String.format(java.util.Locale.US, "%.2f", sizeBytes / (1024.0 * 1024.0))
                AlertDialog.Builder(this)
                    .setTitle("تأكيد استلام APK")
                    .setMessage(
                        "المشروع: $projectName\n" +
                            "المهمة: $jobId\n" +
                            "الحجم: $sizeMb MB\n" +
                            "SHA-256: $sha256\n\n" +
                            "توقيع البناء ومحاذاة APK موثّقان من مضيف Termux. " +
                            "سيُعاد فحص الحجم والبصمة أثناء النقل، وسيُحفظ الملف في مساحة ALI-QX الخاصة دون استبدال ملف سابق. " +
                            "لن يتم تثبيت APK."
                    )
                    .setNegativeButton("إلغاء", null)
                    .setPositiveButton("استلام الملف") { _, _ ->
                        val transferArgs = JSONObject()
                            .put("providerId", "termux-local")
                            .put("projectId", projectId)
                            .put("jobId", jobId)
                            .put("expectedProjectDigest", currentDigest)
                            .put("expectedArtifactSha256", sha256)
                            .put("expectedArtifactSize", sizeBytes)
                        runMcpAssistantTool(
                            "qx_android_build_debug_artifact_transfer",
                            transferArgs,
                            "delivery"
                        ) { transferred ->
                            val receipt = extractMcpStructuredContent(transferred)
                            val localArtifact = runCatching {
                                AndroidBuildArtifactStore(this, store).inspect(jobId)
                            }.getOrNull()
                            if (receipt != null && receipt.optString("jobId") == jobId &&
                                receipt.optString("projectId") == projectId &&
                                receipt.optString("projectDigest") == currentDigest &&
                                receipt.optString("sha256") == sha256 &&
                                receipt.optLong("sizeBytes", -1L) == sizeBytes &&
                                receipt.optString("fileName") == "$jobId.apk" &&
                                receipt.optBoolean("signatureVerified") &&
                                receipt.optBoolean("zipalignVerified") &&
                                localArtifact != null &&
                                localArtifact.sha256 == sha256 &&
                                localArtifact.sizeBytes == sizeBytes) {
                                toast("تم استلام APK وإعادة فحص SHA-256 وبنية ZIP محلياً. لم يتم فتحه أو تثبيته.")
                            } else {
                                toast("لم تتطابق إفادة النقل مع الملف المحلي بعد إعادة فحصه؛ لا تفتح هذا الملف")
                            }
                        }
                    }
                    .show()
            }
        }
    }

    private fun extractMcpStructuredContent(value: JSONObject): JSONObject? {
        value.optJSONObject("structuredContent")?.let { return it }
        val firstText = value.optJSONArray("content")?.optJSONObject(0)?.optString("text")
        return if (firstText.isNullOrBlank()) null else runCatching { JSONObject(firstText) }.getOrNull()
    }

    private fun sha256Digest(value: String): String {
        val bytes = java.security.MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
        return "sha256:" + bytes.joinToString("") {
            (it.toInt() and 0xff).toString(16).padStart(2, '0')
        }
    }

    private fun runMcpAssistantTool(
        name: String,
        arguments: JSONObject,
        destination: String = "repair",
        onSuccess: (JSONObject) -> Unit
    ) {
        if (mcpToolCallInProgress) return
        if (mcpDiscoveredTools.none { it.name == name }) {
            toast("الأداة غير موجودة ضمن قائمة MCP التي تم التحقق منها: $name")
            return
        }
        mcpToolCallInProgress = true
        mcpToolResult = null
        mcpToolResultToolName = name
        mcpToolResultProjectId = activeProject?.id
        val resultProjectId = mcpToolResultProjectId
        mcpConnectionStatus = "جارٍ تنفيذ أداة QX: $name"
        render(destination)
        termuxMcpClient.callAssistantTool(name, arguments) { result ->
            runOnUiThread {
                mcpToolCallInProgress = false
                result.onSuccess { value ->
                    mcpToolResult = value.toString(2)
                    mcpConnectionStatus = "نجح استدعاء $name عبر MCP"
                    onSuccess(value)
                }.onFailure { error ->
                    mcpToolResult = JSONObject()
                        .put("tool", name)
                        .put("error", error.message ?: "تعذر تنفيذ الأداة")
                        .toString(2)
                    mcpConnectionStatus = error.message?.take(500) ?: "فشل استدعاء أداة MCP"
                    toast(mcpConnectionStatus)
                }
                if (!isFinishing && !mcpToolCallInProgress) render(destination)
            }
        }
    }

    private fun openVerifiedBuildArtifact(info: AndroidBuildArtifactInfo) {
        val current = runCatching {
            AndroidBuildArtifactStore(this, store).inspect(info.jobId)
        }.getOrElse {
            toast(it.message?.take(220) ?: "تعذر إعادة التحقق من APK")
            return
        }
        if (current.sha256 != info.sha256 || current.sizeBytes != info.sizeBytes) {
            toast("تغير ملف APK منذ عرضه؛ أُوقف الفتح")
            return
        }
        withTrustedApkSigner(current) {
            confirmOpenVerifiedBuildArtifact(current)
        }
    }

    private fun confirmOpenVerifiedBuildArtifact(current: AndroidBuildArtifactInfo) {
        AlertDialog.Builder(this)
            .setTitle("فتح APK عبر Android")
            .setMessage(
                "المهمة: ${current.jobId}\n" +
                    "الحجم: ${current.sizeBytes} بايت\n" +
                    "SHA-256: ${current.sha256}\n\n" +
                    "سيُعاد فحص الملف عند فتحه. سيعرض Android شاشة النظام؛ لن يثبت التطبيق دون تأكيدك هناك. " +
                    "لم نضف صلاحية تثبيت تطبيقات جديدة."
            )
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("متابعة إلى Android") { _, _ ->
                val uri = Uri.Builder()
                    .scheme("content")
                    .authority(packageName + ".build-artifacts")
                    .appendPath("artifact")
                    .appendPath(current.jobId)
                    .build()
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, AndroidBuildArtifactProvider.APK_MIME_TYPE)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                try {
                    startActivity(intent)
                } catch (_: SecurityException) {
                    toast("منع Android فتح المثبّت. لم نغيّر الأذونات؛ قد يتطلب ذلك موافقة مستقلة على السماح بالتثبيت من هذا التطبيق.")
                } catch (_: android.content.ActivityNotFoundException) {
                    toast("لا يوجد تطبيق نظام يفتح APK حالياً")
                } catch (error: Exception) {
                    toast(error.message?.take(220) ?: "تعذر فتح APK عبر Android")
                }
            }
            .show()
    }

    private fun shareVerifiedBuildArtifact(info: AndroidBuildArtifactInfo) {
        val current = runCatching {
            AndroidBuildArtifactStore(this, store).inspect(info.jobId)
        }.getOrElse {
            toast(it.message?.take(220) ?: "تعذر إعادة التحقق من APK")
            return
        }
        if (current.sha256 != info.sha256 || current.sizeBytes != info.sizeBytes) {
            toast("تغير ملف APK منذ عرضه؛ أُوقفت المشاركة")
            return
        }
        withTrustedApkSigner(current) {
            shareVerifiedBuildArtifactAfterTrust(current)
        }
    }

    private fun shareVerifiedBuildArtifactAfterTrust(current: AndroidBuildArtifactInfo) {
        val uri = Uri.Builder()
            .scheme("content")
            .authority(packageName + ".build-artifacts")
            .appendPath("artifact")
            .appendPath(current.jobId)
            .build()
        val send = Intent(Intent.ACTION_SEND).apply {
            type = AndroidBuildArtifactProvider.APK_MIME_TYPE
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newUri(contentResolver, current.fileName, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivity(Intent.createChooser(send, "مشاركة ملف APK بعد التحقق"))
        } catch (error: Exception) {
            toast(error.message?.take(220) ?: "تعذرت مشاركة APK")
        }
    }

    private fun withTrustedApkSigner(artifact: AndroidBuildArtifactInfo, onTrusted: () -> Unit) {
        val signerTrust = AndroidApkSignerTrust(this)
        val signer = runCatching {
            signerTrust.inspect(File(filesDir, "android-build-artifacts/${artifact.fileName}"))
        }.getOrElse {
            toast(it.message?.take(220) ?: "تعذر فحص شهادة توقيع APK")
            return
        }
        when (signerTrust.status(signer.sha256)) {
            AndroidApkSignerTrustPolicy.Status.Trusted -> onTrusted()
            AndroidApkSignerTrustPolicy.Status.Changed -> AlertDialog.Builder(this)
                .setTitle("شهادة توقيع مختلفة")
                .setMessage("بصمة شهادة APK الحالية لا تطابق الشهادة المعتمدة سابقاً. أُوقف الفتح والمشاركة.\n\nالبصمة الحالية:\n${signer.sha256}")
                .setPositiveButton("حسناً", null).show()
            AndroidApkSignerTrustPolicy.Status.Unpinned -> AlertDialog.Builder(this)
                .setTitle("اعتماد شهادة توقيع APK")
                .setMessage("لم تعتمد شهادة لهذا التطبيق بعد. راجع بصمة SHA-256 قبل الوثوق بها:\n\n${signer.sha256}\n\nهذه موافقة محلية على شهادة الملف، وليست إثباتاً مستقلاً لهوية الناشر.")
                .setNegativeButton("إلغاء", null)
                .setPositiveButton("أثق بهذه الشهادة") { _, _ ->
                    runCatching { signerTrust.trust(signer.sha256) }
                        .onSuccess { onTrusted() }
                        .onFailure { toast(it.message?.take(220) ?: "تعذر حفظ الشهادة المعتمدة") }
                }.show()
        }
    }

    private fun showVerifiedBuildArtifacts() {
        sectionLabel("ملفات APK المستلمة")
        val artifacts = runCatching {
            AndroidBuildArtifactStore(this, store).listVerifiedArtifacts()
        }.getOrElse { error ->
            body.addView(infoCard("تعذر فحص ملفات APK", error.message?.take(220) ?: "خطأ غير معروف"))
            return
        }
        if (artifacts.isEmpty()) {
            body.addView(infoCard(
                "لا توجد ملفات APK مستلمة",
                "بعد نجاح مهمة بناء واستلامها من صفحة التكاملات ستظهر هنا الملفات الموجودة في مساحة التطبيق الخاصة."
            ))
            return
        }
        artifacts.forEach { artifact ->
            val panel = card()
            panel.addView(label(artifact.fileName, 13f, ink, true))
            gap(panel, 4)
            val sizeMb = String.format(Locale.US, "%.2f", artifact.sizeBytes / (1024.0 * 1024.0))
            panel.addView(label("الحجم: $sizeMb MB · فحص SHA-256 وبنية ZIP ناجح", 10f, muted))
            gap(panel, 3)
            panel.addView(label("SHA-256: " + artifact.sha256, 9f, muted))
            gap(panel, 8)
            val actions = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutDirection = View.LAYOUT_DIRECTION_RTL
            }
            actions.addView(button("فتح عبر Android", false) { openVerifiedBuildArtifact(artifact) })
            actions.addView(button("مشاركة الملف", false) { shareVerifiedBuildArtifact(artifact) })
            panel.addView(actions)
            body.addView(panel)
            gap(body, 7)
        }
    }

    private fun showDelivery() {
        heading("التسليم والاستيراد", "تصدير المشروع كحزمة ZIP موثقة البصمات أو استيراد نسخة جديدة بأمان.")
        body.addView(infoCard(
            "حماية الاستيراد",
            "كل ملف يُفحص حجمه وبصمة SHA-256 قبل إنشاء المشروع. الاستيراد ينشئ UUID جديداً ولا يستبدل مشروعاً موجوداً، ويحوّل نموذج المواصفات إلى مسودة ويلغي الاعتماد السابق."
        ))
        gap(body, 8)
        body.addView(button("＋  استيراد حزمة مشروع ZIP", true) {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "application/zip"
            }
            runCatching { startActivityForResult(intent, REQUEST_IMPORT_PROJECT_PACKAGE) }
                .onFailure { toast("منتقي الملفات غير متاح على هذا الجهاز") }
        })
        gap(body, 10)
        showVerifiedBuildArtifacts()
        gap(body, 8)
        sectionLabel("مشاريعك المحلية")
        val projects = store.listProjects()
        if (projects.isEmpty()) {
            body.addView(infoCard("لا توجد مشاريع", "أنشئ مشروعاً أولاً ثم يمكنك تصديره كحزمة مستقلة."))
        } else {
            projects.forEach { project ->
                val panel = card()
                panel.addView(label(project.title, 14f, ink, true))
                gap(panel, 4)
                panel.addView(label("ملفات QX: " + store.listProjectFiles(project.id).size, 10f, muted))
                gap(panel, 8)
                panel.addView(button("تصدير حزمة ZIP", false) {
                    AlertDialog.Builder(this)
                        .setTitle("تنبيه قبل اختيار مكان الحفظ")
                        .setMessage("قد يعرض مزوّد الملفات خيار استبدال ملف موجود. لحماية ملفاتك، اختر اسماً جديداً أو ألغِ العملية؛ لا توافق على الاستبدال إذا كنت تريد الاحتفاظ بالملف السابق.")
                        .setNegativeButton("إلغاء", null)
                        .setPositiveButton("متابعة") { _, _ ->
                            pendingPackageExportProjectId = project.id
                            val safeName = project.title.replace(Regex("[^A-Za-z0-9._-]"), "_").take(48)
                            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "application/zip"
                                putExtra(Intent.EXTRA_TITLE, (safeName.ifBlank { "ALI-QX-project" }) + ".qxproject.zip")
                            }
                            runCatching { startActivityForResult(intent, REQUEST_EXPORT_PROJECT_PACKAGE) }
                                .onFailure {
                                    pendingPackageExportProjectId = null
                                    toast("منتقي الحفظ غير متاح على هذا الجهاز")
                                }
                        }
                        .show()
                })
                body.addView(panel)
                gap(body, 7)
            }
        }
        body.addView(infoCard(
            "حدود الحزمة",
            "حتى 50 ميغابايت إجمالاً، 100 ملف QX، 2 ميغابايت لكل ملف، مع المجلدات وسجل النسخ. لا تُنقل موافقات المالك إلى المشروع المستورد."
        ))
    }

    private fun showIntegrations() {
        heading("التكاملات وMCP", "قناة محلية اختيارية عبر Termux، دون اتصال شبكي.")
        statusCard(
            "MCP Server",
            if (mcpDiscoveredTools.isNotEmpty()) "تم اكتشاف: " + mcpServerLabel else "المصدر موجود — بانتظار الفحص",
            mcpConnectionStatus,
            if (mcpDiscoveredTools.isNotEmpty()) green else amber
        )
        statusCard(
            "Termux Provider",
            if (mcpDiscoveredTools.isNotEmpty()) "استجاب لطلبات MCP" else "غير متحقق ميدانياً",
            "التشغيل محصور في Node وملف mobile-stdio.js المحدد؛ لا يوجد shell عام.",
            if (mcpDiscoveredTools.isNotEmpty()) green else red
        )
        if (checkSelfPermission("com.termux.permission.RUN_COMMAND") !=
            android.content.pm.PackageManager.PERMISSION_GRANTED) {
            body.addView(infoCard(
                "صلاحية Termux مطلوبة",
                "إعداد allow-external-apps في Termux سبق ضبطه. بقي منح صلاحية تشغيل الأوامر لهذا التطبيق من إعدادات Android: معلومات تطبيق ALI-QX ← الأذونات ← الأذونات الإضافية ← تشغيل الأوامر في بيئة Termux. لا يمكن منحها تلقائياً من داخل التطبيق."
            ))
            gap(body, 6)
            body.addView(button("فتح إعدادات صلاحيات ALI-QX", false) {
                val settingsIntent = Intent(
                    android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", packageName, null)
                )
                runCatching { startActivity(settingsIntent) }
                    .onFailure { toast("تعذر فتح إعدادات التطبيق؛ افتح معلومات ALI-QX يدوياً من إعدادات Android") }
            })
            gap(body, 8)
        }
        if (mcpDiscoveredTools.isNotEmpty()) {
            val toolNames = mcpDiscoveredTools.joinToString("\n") { "• " + it.name }
            body.addView(infoCard("الأدوات التي أعلنها الخادم (" + mcpDiscoveredTools.size + ")", toolNames))
            gap(body, 8)
            sectionLabel("عمليات القراءة والفحص")
            if (mcpDiscoveredTools.any { it.name == "qx_environment_list" }) {
                body.addView(button("عرض بيئات التنفيذ", false) {
                    runMcpReadOnlyTool("qx_environment_list", JSONObject())
                })
                gap(body, 6)
            }
            if (mcpDiscoveredTools.any { it.name == "qx_android_toolchain_probe" }) {
                body.addView(button("فحص أدوات Android في Termux", false) {
                    runMcpReadOnlyTool(
                        "qx_android_toolchain_probe",
                        JSONObject().put("providerId", "termux-local").put("requireNdk", false)
                    )
                })
                gap(body, 6)
            }
            if (mcpDiscoveredTools.any { it.name == "qx_project_list" }) {
                body.addView(button("عرض المشاريع المعتمدة في Termux", false) {
                    runMcpReadOnlyTool(
                        "qx_project_list",
                        JSONObject().put("providerId", "termux-local")
                    )
                })
                gap(body, 6)
            }
            if (mcpDiscoveredTools.any { it.name == "qx_workspace_project_list" }) {
                body.addView(button("عرض مشاريع التطبيق المحلية المعتمدة", false) {
                    runMcpReadOnlyTool("qx_workspace_project_list", JSONObject())
                })
                gap(body, 6)
                for (index in 0 until mcpWorkspaceProjects.length()) {
                    val project = mcpWorkspaceProjects.optJSONObject(index) ?: continue
                    val projectId = project.optString("id")
                    val projectName = project.optString("name", projectId)
                    if (projectId.isBlank()) continue
                    body.addView(infoCard(projectName, "معرّف المشروع: $projectId"))
                    body.addView(button("التحقق من المشروع عبر Termux", false) {
                        runMcpReadOnlyTool(
                            "qx_project_select",
                            JSONObject().put("providerId", "termux-local").put("projectId", projectId)
                        )
                    })
                    gap(body, 4)
                    if (mcpDiscoveredTools.any { it.name == "qx_android_build_debug_latest" }) {
                        body.addView(button("عرض آخر حالة بناء Android", false) {
                            runMcpAssistantTool(
                                "qx_android_build_debug_latest",
                                JSONObject().put("providerId", "termux-local").put("projectId", projectId),
                                "integrations"
                            ) { latest ->
                                val latestJob = extractMcpStructuredContent(latest)?.optJSONObject("job")
                                val jobId = latestJob?.optString("jobId").orEmpty()
                                if (latestJob?.optString("projectId") != projectId ||
                                    !Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$").matches(jobId)) {
                                    toast("لا توجد مهمة بناء محفوظة وصالحة لهذا المشروع")
                                } else if (mcpDiscoveredTools.none { it.name == "qx_android_build_debug_status" }) {
                                    toast("آخر مهمة بناء: " + (latestJob?.optString("status") ?: "الحالة غير متاحة"))
                                } else {
                                    runMcpAssistantTool(
                                        "qx_android_build_debug_status",
                                        JSONObject()
                                            .put("providerId", "termux-local")
                                            .put("projectId", projectId)
                                            .put("jobId", jobId),
                                        "integrations"
                                    ) { statusResult ->
                                        val statusJob = extractMcpStructuredContent(statusResult)
                                        val expectedDigest = latestJob?.optString("projectDigest").orEmpty()
                                        val digestMatches =
                                            Regex("^sha256:[0-9a-f]{64}$").matches(expectedDigest) &&
                                                statusJob?.optString("projectDigest") == expectedDigest
                                        if (statusJob == null ||
                                            statusJob.optString("jobId") != jobId ||
                                            statusJob.optString("projectId") != projectId ||
                                            !digestMatches) {
                                            toast("تعذر التحقق من تطابق حالة مهمة البناء مع المشروع")
                                        } else {
                                            val rawStatus = statusJob.optString("status", "unknown")
                                            val statusLabel = when (rawStatus) {
                                                "queued" -> "في قائمة الانتظار"
                                                "preparing" -> "تجهيز بيئة البناء"
                                                "building" -> "قيد البناء"
                                                "verifying" -> "التحقق من ملف APK"
                                                "succeeded" -> "نجاح"
                                                "failed" -> "فشل"
                                                else -> rawStatus
                                            }
                                            val phases = statusJob.optJSONArray("completedPhases")
                                            val phaseText = if (phases == null || phases.length() == 0) {
                                                "لم تكتمل مراحل بعد"
                                            } else {
                                                (0 until phases.length()).joinToString("، ") { phases.optString(it) }
                                            }
                                            val artifact = statusJob.optJSONObject("artifact")
                                            val artifactText = if (artifact != null) {
                                                "\nحجم APK: " + artifact.optLong("size", 0L) +
                                                    " بايت\nSHA-256: " + artifact.optString("sha256").take(16) + "…"
                                            } else ""
                                            val failureText = if (rawStatus == "failed") {
                                                "\nرمز الخطأ: " + statusJob.optString("errorCode", "غير متاح") +
                                                    "\nالتفاصيل: " + statusJob.optString("message", "لا توجد تفاصيل").take(400)
                                            } else {
                                                "\n" + statusJob.optString("message", "")
                                            }
                                            AlertDialog.Builder(this)
                                                .setTitle("حالة مهمة بناء Android")
                                                .setMessage(
                                                    "المشروع: $projectName\n" +
                                                        "المهمة: $jobId\n" +
                                                        "الحالة: $statusLabel\n" +
                                                        "المراحل المكتملة: $phaseText" +
                                                        artifactText + failureText
                                                )
                                                .setPositiveButton("حسناً", null)
                                                .show()
                                        }
                                    }
                                }
                            }
                        })
                        gap(body, 4)
                    }
                    if (mcpDiscoveredTools.any { it.name == "qx_android_build_debug_start" }) {
                        body.addView(button("بدء بناء Android Debug APK", false) {
                            confirmAndStartAndroidBuild(projectId, projectName)
                        })
                        gap(body, 4)
                    }
                    if (mcpDiscoveredTools.any { it.name == "qx_android_build_debug_artifact_transfer" }) {
                        body.addView(button("استلام APK موثّق إلى التطبيق", false) {
                            confirmAndTransferAndroidBuildArtifact(projectId, projectName)
                        })
                        gap(body, 4)
                    }
                    if (mcpDiscoveredTools.any { it.name == "qx_smart_test" }) {
                        body.addView(button("تشغيل اختبارات QX الذكية", false) {
                            runMcpAssistantTool(
                                "qx_smart_test",
                                JSONObject().put("providerId", "termux-local").put("projectId", projectId),
                                "integrations"
                            ) { value ->
                                val report = extractMcpStructuredContent(value)
                                    ?.optJSONObject("smartTestReport")
                                val status = report?.optString("status") ?: "غير متاح"
                                val summary = report?.optJSONObject("summary")
                                val passed = summary?.optInt("passed", 0) ?: 0
                                val total = summary?.optInt("total", 0) ?: 0
                                toast("نتيجة اختبارات QX: $status · $passed من $total")
                            }
                        })
                        gap(body, 4)
                    }
                    body.addView(button("فحص نموذج QX المعتمد", false) {
                        mcpWorkspaceProjectId = projectId
                        runMcpReadOnlyTool(
                            "qx_workspace_read",
                            JSONObject().put("projectId", projectId).put("path", ".qx-project.json")
                        )
                    })
                    gap(body, 4)
                    body.addView(button("عرض الملفات", false) {
                        mcpWorkspaceProjectId = projectId
                        mcpWorkspaceEntries = JSONArray()
                        runMcpReadOnlyTool(
                            "qx_workspace_entries",
                            JSONObject().put("projectId", projectId)
                        )
                    })
                    gap(body, 4)
                    body.addView(button("تحليل مساحة المشروع", false) {
                        mcpWorkspaceProjectId = projectId
                        mcpWorkspaceEntries = JSONArray()
                        runMcpReadOnlyTool(
                            "qx_workspace_analyze",
                            JSONObject().put("projectId", projectId)
                        )
                    })
                    gap(body, 8)
                }
            }
            if (mcpDiscoveredTools.any { it.name == "qx_project_diagnose" }) {
                body.addView(button("تشخيص رسالة خطأ", false) {
                    showMcpDiagnosticDialog()
                })
                gap(body, 6)
            }
            if (mcpWorkspaceEntries.length() > 0 && !mcpWorkspaceProjectId.isNullOrBlank()) {
                sectionLabel("ملفات المشروع المحدد")
                for (index in 0 until mcpWorkspaceEntries.length()) {
                    val entry = mcpWorkspaceEntries.optJSONObject(index) ?: continue
                    if (entry.optBoolean("directory")) continue
                    val filePath = entry.optString("path")
                    if (filePath.isBlank()) continue
                    body.addView(button("قراءة الملف: $filePath", false) {
                        runMcpReadOnlyTool(
                            "qx_workspace_read",
                            JSONObject()
                                .put("projectId", mcpWorkspaceProjectId)
                                .put("path", filePath)
                        )
                    })
                    gap(body, 4)
                }
            }
            mcpToolResult?.let { details ->
                body.addView(infoCard("ملخص آخر فحص", summarizeMcpToolResult(details)))
                gap(body, 6)
                body.addView(button("عرض التفاصيل التقنية", false) {
                    showMcpToolDetails(details)
                })
                gap(body, 6)
            }
        }
        body.addView(button(
            if (mcpConnectionInProgress) "جارٍ فحص قناة الاتصال..." else "فحص الاتصال واكتشاف الأدوات",
            false
        ) {
            startMcpDiscovery()
        })
        gap(body, 8)
        statusCard(
            "تنفيذ الأدوات",
            if (mcpToolCallInProgress) "جارٍ تنفيذ أداة QX" else if (mcpToolResult != null) "اكتمل آخر استدعاء" else "جاهز بعد نجاح الاتصال",
            "قائمة أدوات ثابتة للمشروع وWorkspace؛ الإصلاح بموافقة أصلية، وبدء البناء بتأكيد مستقل. لا shell عام ولا حذف.",
            if (mcpToolResult != null) green else amber
        )
        statusCard("الخدمات الخارجية", "غير مفعّلة",
            "لا حسابات ولا خدمات مدفوعة ولا مستمعات عامة ولا صلاحية إنترنت.",
            green)
    }

    private fun summarizeMcpToolResult(raw: String): String {
        val response = runCatching { JSONObject(raw) }.getOrNull()
            ?: return mcpConnectionStatus
        if (response.optBoolean("isError")) {
            return "لم ينجح تنفيذ الأداة عبر MCP.\n" + mcpConnectionStatus
        }
        val report = response.optJSONObject("structuredContent")
        if (report?.optString("schemaVersion") == "QX_ANDROID_TOOLCHAIN_V1") {
            val checks = report.optJSONArray("checks") ?: JSONArray()
            val required = (0 until checks.length()).mapNotNull { checks.optJSONObject(it) }
                .filter { it.optBoolean("required") }
            val available = required.count { it.optString("status") == "available" }
            val missing = required.filter { it.optString("status") != "available" }
                .joinToString("، ") { it.optString("name") }
            val ndk = (0 until checks.length()).mapNotNull { checks.optJSONObject(it) }
                .firstOrNull { it.optString("name") == "android-ndk" }
            return buildString {
                append(if (report.optBoolean("ready")) "بيئة Termux جاهزة." else "بيئة Termux غير مكتملة.")
                append("\nالمتطلبات الأساسية المتاحة: ").append(available).append(" من ").append(required.size).append('.')
                if (missing.isNotBlank()) append("\nالمتطلبات غير المتاحة: ").append(missing).append('.')
                if (ndk != null && ndk.optString("status") != "available" && !ndk.optBoolean("required")) {
                    append("\nAndroid NDK غير مثبت، وهو اختياري لهذا الفحص.")
                }
            }
        }
        return "اكتمل تنفيذ الأداة عبر Termux وMCP.\n" + mcpConnectionStatus
    }

    private fun showMcpToolDetails(details: String) {
        val content = TextView(this).apply {
            text = details
            textSize = 12f
            typeface = Typeface.MONOSPACE
            setTextColor(ink)
            setPadding(dp(16), dp(12), dp(16), dp(12))
            setTextIsSelectable(true)
        }
        val scroll = ScrollView(this).apply {
            addView(content)
            isFillViewport = true
        }
        AlertDialog.Builder(this)
            .setTitle("التفاصيل التقنية لآخر فحص")
            .setView(scroll)
            .setPositiveButton("إغلاق", null)
            .show()
    }

    private fun startMcpDiscovery(destination: String = "integrations") {
        if (mcpConnectionInProgress) return
        mcpConnectionInProgress = true
        mcpConnectionStatus = "جارٍ التحقق من واجهة Termux وإجراء MCP discovery..."
        render(destination)
        termuxMcpClient.discoverTools { result ->
            runOnUiThread {
                mcpConnectionInProgress = false
                result.onSuccess { snapshot ->
                    mcpServerLabel = snapshot.serverName + " · " + snapshot.serverVersion
                    mcpDiscoveredTools = snapshot.tools
                    mcpConnectionStatus = "نجحت المصافحة واكتشاف الأدوات؛ لم يُنفّذ أي استدعاء أداة."
                    toast("نجح اكتشاف " + snapshot.tools.size + " أداة MCP")
                }.onFailure { error ->
                    mcpConnectionStatus = error.message?.take(500) ?: "تعذر إتمام فحص MCP"
                    toast(mcpConnectionStatus)
                }
                if (!isFinishing) render(destination)
            }
        }
    }

    /** Assistant surface is deliberately restricted to the native read-only MCP allowlist. */
    private fun runAssistantReadOnlyTool(name: String, arguments: JSONObject) {
        if (name != "qx_android_toolchain_probe") {
            toast("هذه الأداة غير متاحة من واجهة المساعد")
            return
        }
        if (mcpToolCallInProgress) return
        if (mcpDiscoveredTools.none { it.name == name }) {
            toast("أعد اكتشاف أدوات MCP قبل تنفيذ الفحص")
            return
        }
        mcpToolCallInProgress = true
        mcpToolResult = null
        mcpConnectionStatus = "جارٍ تنفيذ فحص قراءة فقط: $name"
        render("assistant")
        termuxMcpClient.callReadOnlyTool(name, arguments) { result ->
            runOnUiThread {
                mcpToolCallInProgress = false
                result.onSuccess { value ->
                    mcpToolResult = value.toString(2)
                    mcpConnectionStatus = "نجح استدعاء $name عبر Termux MCP"
                    toast("اكتمل فحص بيئة Termux المحلية")
                }.onFailure { error ->
                    mcpToolResult = JSONObject()
                        .put("tool", name)
                        .put("error", error.message ?: "تعذر تنفيذ الأداة")
                        .toString(2)
                    mcpConnectionStatus = error.message?.take(500) ?: "فشل استدعاء أداة MCP"
                    toast(mcpConnectionStatus)
                }
                if (!isFinishing) render("assistant")
            }
        }
    }

    private fun runMcpReadOnlyTool(name: String, arguments: JSONObject) {
        if (mcpToolCallInProgress) return
        if (mcpDiscoveredTools.none { it.name == name }) {
            toast("الأداة غير موجودة ضمن قائمة MCP التي تم التحقق منها")
            return
        }
        mcpToolCallInProgress = true
        mcpToolResult = null
        mcpToolResultToolName = name
        mcpToolResultProjectId = activeProject?.id
        mcpConnectionStatus = "جارٍ تنفيذ أداة قراءة فقط: $name"
        render("integrations")
        termuxMcpClient.callReadOnlyTool(name, arguments) { result ->
            runOnUiThread {
                mcpToolCallInProgress = false
                result.onSuccess { value ->
                    when (name) {
                        "qx_workspace_project_list" -> {
                            mcpWorkspaceProjects = value.optJSONObject("structuredContent")
                                ?.optJSONArray("projects") ?: JSONArray()
                            mcpWorkspaceEntries = JSONArray()
                            mcpWorkspaceProjectId = null
                        }
                        "qx_workspace_entries" -> {
                            mcpWorkspaceProjectId = arguments.optString("projectId")
                            mcpWorkspaceEntries = value.optJSONObject("structuredContent")
                                ?.optJSONArray("entries") ?: JSONArray()
                        }
                    }
                    if (name == "qx_workspace_read" &&
                        arguments.optString("path") == ".qx-project.json") {
                        val manifestText = value.optJSONArray("content")
                            ?.optJSONObject(0)?.optString("text")
                        val manifest = runCatching {
                            if (manifestText.isNullOrBlank()) null else JSONObject(manifestText)
                        }.getOrNull()
                        if (manifest != null) {
                            mcpToolResult = "تم استلام نموذج المشروع؛ جارٍ التحقق من بصمته وحالته عبر QX Core."
                            mcpConnectionStatus = "جارٍ التحقق من نموذج المشروع"
                            runMcpReadOnlyTool(
                                "qx_project_manifest_validate",
                                JSONObject().put("project", manifest)
                            )
                            return@onSuccess
                        }
                    }
                    mcpToolResult = value.toString(2)
                    mcpConnectionStatus = if (name == "qx_project_list") {
                        TermuxMcpProjectListSummary.summarize(value)
                    } else {
                        "نجح استدعاء $name عبر MCP"
                    }
                    toast("اكتمل فحص MCP: $name")
                }.onFailure { error ->
                    mcpToolResult = JSONObject()
                        .put("tool", name)
                        .put("error", error.message ?: "تعذر تنفيذ الأداة")
                        .toString(2)
                    mcpConnectionStatus = error.message?.take(500) ?: "فشل استدعاء أداة MCP"
                    toast(mcpConnectionStatus)
                }
                if (!isFinishing) render("integrations")
            }
        }
    }

    /**
     * Displays every approved-project and exact file-change detail before the
     * per-session Android Keystore signer is allowed to sign the challenge.
     */
    private fun requestNativeRepairApproval(request: AndroidWorkspaceRepairApprovalRequest): Boolean {
        val latch = CountDownLatch(1)
        val accepted = java.util.concurrent.atomic.AtomicBoolean(false)
        var dialog: AlertDialog? = null
        val details = buildString {
            append("المشروع: ").append(request.projectTitle).append('\n')
            append("المعرّف: ").append(request.projectId).append('\n')
            append("بصمة المشروع: ").append(request.projectDigest).append('\n')
            append("المقترح: ").append(request.proposal["id"] ?: "—").append('\n')
            append("مستوى المخاطر: ").append(request.proposal["risk"] ?: "غير محدد").append('\n')
            append("الأساس: ").append(request.proposal["basis"] ?: "—").append("\n")
            append("الاختبارات المقترحة:\n")
            (request.proposal["tests"] as? List<*>)?.forEach { rawTest ->
                val test = rawTest as? Map<*, *>
                append("• ").append(test?.get("name") ?: "اختبار").append(": ")
                    .append(test?.get("purpose") ?: "—").append('\n')
            }
            append("\nالتغييرات الدقيقة (").append(request.changes.size).append("):\n")
            request.changes.forEachIndexed { index, change ->
                append("\n--- ").append(index + 1).append(" ---\n")
                append("الملف: ").append(change.relativePath).append('\n')
                append("العملية: ").append(change.mode).append('\n')
                val proposalChange = (request.proposal["changes"] as? List<*>)?.getOrNull(index) as? Map<*, *>
                append("النطاق: ").append(proposalChange?.get("scope") ?: "—").append('\n')
                append("المبرر: ").append(proposalChange?.get("rationale") ?: "—").append('\n')
                append("البصمة المتوقعة: ").append(change.expectedContentDigest ?: "ملف غير موجود").append('\n')
                append("المحتوى السابق الكامل:\n")
                append(change.originalContent ?: "— (ملف جديد)").append('\n')
                append("المحتوى الجديد الكامل:\n")
                append(change.content).append('\n')
            }
            append("\nتوقيع هذه الموافقة يسمح بتطبيق هذه الملفات والمحتويات فقط، مرة واحدة.")
        }
        runOnUiThread {
            if (isFinishing || isDestroyed) {
                latch.countDown()
                return@runOnUiThread
            }
            val content = TextView(this).apply {
                text = details
                textSize = 12f
                typeface = Typeface.MONOSPACE
                setTextColor(ink)
                setPadding(dp(16), dp(12), dp(16), dp(12))
                setTextIsSelectable(true)
            }
            val scroll = ScrollView(this).apply {
                addView(content)
                isFillViewport = true
            }
            dialog = AlertDialog.Builder(this)
                .setTitle("موافقة صريحة على تطبيق الإصلاح")
                .setView(scroll)
                .setPositiveButton("أوافق على التغييرات المعروضة") { _, _ ->
                    accepted.set(true)
                    latch.countDown()
                }
                .setNegativeButton("رفض الإصلاح") { _, _ ->
                    accepted.set(false)
                    latch.countDown()
                }
                .setOnCancelListener {
                    accepted.set(false)
                    latch.countDown()
                }
                .create()
            dialog?.show()
        }
        val completed = runCatching { latch.await(110, TimeUnit.SECONDS) }.getOrDefault(false)
        if (!completed) {
            runOnUiThread { dialog?.dismiss() }
            return false
        }
        return accepted.get()
    }

    private fun showMcpDiagnosticDialog() {
        val input = EditText(this).apply {
            hint = "اكتب رسالة الخطأ التي تريد تشخيصها"
            minLines = 3
            maxLines = 6
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        AlertDialog.Builder(this)
            .setTitle("تشخيص رسالة خطأ عبر QX")
            .setView(input)
            .setPositiveButton("تشخيص") { _, _ ->
                val message = input.text?.toString()?.trim().orEmpty()
                if (message.isBlank()) {
                    toast("اكتب رسالة الخطأ أولاً")
                } else {
                    runMcpReadOnlyTool(
                        "qx_project_diagnose",
                        JSONObject()
                            .put("message", message.take(4000))
                            .put("phase", "unknown")
                            .put("source", "ali-qx-android")
                            .put("certainty", "insufficient_information")
                    )
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun showSecurity() {
        heading("الأمان والخصوصية", "نسخة شخصية محلية دون تسجيل دخول.")
        statusCard("صلاحيات Android", "محدودة", "لا إذن إنترنت ولا وصول عام للملفات.", green)
        statusCard("تخزين المشاريع", "داخل مساحة التطبيق", "الملفات لا تُعرض على تطبيقات أخرى افتراضياً.", green)
        statusCard("QX VM", "محدودة الصلاحيات", "لا وصول إلى الشبكة أو نظام الملفات من VM.", green)
        statusCard("المضيف المحلي", "غير موصول", "لا يتم تشغيل أوامر نظام أو MCP دون موفّر موثوق وموافقة.", amber)
        body.addView(button("فحص الحماية العتادية", false) { runHardwareKeyDiagnostic() })
    }

    private fun runHardwareKeyDiagnostic() {
        val progress = AlertDialog.Builder(this)
            .setTitle("فحص Keystore")
            .setMessage("جارٍ إنشاء مفاتيح اختبار مؤقتة وقراءة مستوى حمايتها...")
            .setCancelable(false)
            .create()
        progress.show()

        Thread {
            val result = HardwareKeyDiagnostics.run()
            runOnUiThread {
                progress.dismiss()
                if (!isFinishing) {
                    AlertDialog.Builder(this)
                        .setTitle("نتيجة فحص الحماية")
                        .setMessage(result)
                        .setPositiveButton("حسناً", null)
                        .show()
                }
            }
        }.start()
    }

    private fun showSettings() {
        heading("الإعدادات", "إعدادات النسخة الشخصية.")
        statusCard("اللغة", "العربية — RTL", "تبقى الشيفرة والمسارات باتجاه LTR.", green)
        statusCard("المظهر", "فاتح", "خلفية #F8F6F2 وأسطح بيضاء وألوان ALI-QX الوظيفية.", green)
        statusCard("المحرك", if (engineReady) "QX Core جاهز" else "جارٍ التهيئة", "محرك اللغة يعمل من ملفات main المضمّنة.", if (engineReady) green else amber)
        statusCard("الإصدار", "نسخة تطوير", "لا يوجد APK تسليم أو تثبيت ميداني حتى الآن.", blue)
    }

    private fun heading(title: String, subtitle: String) {
        body.addView(label(title, 22f, ink, true))
        gap(body, 5)
        body.addView(label(subtitle, 11f, muted))
        gap(body, 14)
    }

    private fun sectionLabel(value: String) {
        body.addView(label(value, 14f, ink, true))
        gap(body, 8)
    }

    private fun quickCard(title: String, detail: String, accent: Int, action: () -> Unit) {
        val panel = card()
        panel.addView(label(title, 14f, ink, true))
        gap(panel, 4)
        panel.addView(label(detail, 10f, muted))
        gap(panel, 9)
        panel.addView(button("فتح القسم  ←", false, action))
        body.addView(panel)
        gap(body, 8)
    }

    private fun statusCard(title: String, state: String, detail: String, color: Int) {
        val panel = card()
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val dot = TextView(this).apply { text = " "; background = rounded(color, 20) }
        row.addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)))
        val titleView = label(title, 12f, ink, true)
        titleView.setPadding(dp(8), 0, 0, 0)
        row.addView(titleView, LinearLayout.LayoutParams(0, -2, 1f))
        panel.addView(row)
        gap(panel, 6)
        panel.addView(label(state, 11f, color, true))
        gap(panel, 4)
        panel.addView(label(detail, 10f, muted))
        body.addView(panel)
        gap(body, 8)
    }

    private fun statCard(title: String, value: String, accent: Int): View {
        val panel = card()
        panel.addView(label(title, 10f, muted))
        gap(panel, 5)
        panel.addView(label(value, 18f, accent, true))
        return panel
    }

    private fun infoCard(title: String, detail: String): View {
        val panel = card()
        panel.addView(label(title, 13f, ink, true))
        gap(panel, 6)
        val value = label(detail, 10f, muted)
        value.typeface = Typeface.MONOSPACE
        value.textDirection = View.TEXT_DIRECTION_LTR
        value.setTextIsSelectable(true)
        panel.addView(value)
        return panel
    }

    private fun card(): LinearLayout =
        LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(14), dp(13), dp(14), dp(13))
            background = rounded(white, 15, line)
            elevation = dp(1).toFloat()
        }

    private fun label(value: String, size: Float, color: Int, bold: Boolean = false): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            gravity = Gravity.START
            textDirection = View.TEXT_DIRECTION_RTL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }

    private fun button(value: String, primary: Boolean, action: () -> Unit): TextView =
        TextView(this).apply {
            text = value
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(if (primary) white else ink)
            setPadding(dp(13), dp(10), dp(13), dp(10))
            background = if (primary) rounded(green, 11) else rounded(white, 11, line)
            isClickable = true
            isFocusable = true
            setOnClickListener { action() }
        }

    private fun rounded(color: Int, radius: Int, stroke: Int? = null): GradientDrawable =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
            if (stroke != null) setStroke(dp(1), stroke)
        }

    private fun gap(parent: LinearLayout, height: Int) {
        parent.addView(View(this), LinearLayout.LayoutParams(1, dp(height)))
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

    private fun showProjectModelDialog(project: LocalProject) {
        val raw = runCatching { store.readProjectModel(project.id) }.getOrNull()
        if (raw == null) {
            toast("نموذج QX غير موجود لهذا المشروع")
            return
        }
        val model = runCatching { JSONObject(raw) }.getOrElse {
            toast("بيانات نموذج المشروع غير صالحة")
            return
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(12), dp(8), dp(12), dp(4))
        }
        val description = EditText(this).apply {
            hint = "وصف المشروع"
            setText(model.optString("description"))
            minLines = 2
            maxLines = 4
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val requirements = EditText(this).apply {
            hint = "المتطلبات — كل متطلب في سطر مستقل"
            setText(jsonArrayLines(model.optJSONArray("requirements"), ""))
            minLines = 3
            maxLines = 6
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val pages = EditText(this).apply {
            hint = "الصفحات المطلوبة — عنوان كل صفحة في سطر مستقل"
            setText(jsonPageTitles(model.optJSONArray("pages")))
            minLines = 2
            maxLines = 5
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        fields.addView(label("وصف المشروع", 11f, ink, true))
        fields.addView(description)
        gap(fields, 7)
        fields.addView(label("المتطلبات", 11f, ink, true))
        fields.addView(requirements)
        gap(fields, 7)
        fields.addView(label("الصفحات", 11f, ink, true))
        fields.addView(pages)
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = true
            addView(fields)
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("مواصفات مشروع QX")
            .setMessage("الهدف: Android · تُحفظ المواصفات كبصمة مستقلة مرتبطة بهذا المشروع.")
            .setView(scroll)
            .setNegativeButton("إغلاق", null)
            .setNeutralButton("حفظ المسودة", null)
            .setPositiveButton("إرسال للمراجعة", null)
            .create()
        dialog.setOnShowListener {
            // Keep the dialog actions visible; only the specification fields scroll.
            scroll.post {
                val params = scroll.layoutParams
                if (params != null) {
                    params.height = minOf(dp(420),
                        (resources.displayMetrics.heightPixels - dp(240)).coerceAtLeast(dp(120)))
                    scroll.layoutParams = params
                }
            }
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                persistProjectModelChanges(project, raw, description.text.toString(),
                    requirements.text.toString(), pages.text.toString(), false)
                dialog.dismiss()
            }
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                persistProjectModelChanges(project, raw, description.text.toString(),
                    requirements.text.toString(), pages.text.toString(), true)
                dialog.dismiss()
            }
        }
        dialog.show()
    }

    private fun jsonArrayLines(values: JSONArray?, fallback: String): String {
        if (values == null) return fallback
        return (0 until values.length()).mapNotNull { index ->
            values.optString(index).takeIf { it.isNotBlank() }
        }.joinToString("\n")
    }

    private fun jsonPageTitles(values: JSONArray?): String {
        if (values == null) return ""
        return (0 until values.length()).mapNotNull { index ->
            values.optJSONObject(index)?.optString("title")?.takeIf { it.isNotBlank() }
        }.joinToString("\n")
    }

    private fun persistProjectModelChanges(
        project: LocalProject,
        previousModelJson: String,
        description: String,
        requirementsText: String,
        pagesText: String,
        submitForReview: Boolean
    ) {
        val requirements = JSONArray()
        requirementsText.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.forEach(requirements::put)
        val pages = JSONArray()
        pagesText.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.forEachIndexed { index, title ->
            pages.put(JSONObject().put("id", "page_" + (index + 1)).put("title", title))
        }
        val changes = JSONObject()
            .put("target", "android")
            .put("description", description.trim())
            .put("requirements", requirements)
            .put("pages", pages)
            .toString()
        val previousDigest = JSONObject(previousModelJson).optString("digest")
        val script = "(function(){const current=JSON.parse(" + JSONObject.quote(previousModelJson) +
            ");const changes=JSON.parse(" + JSONObject.quote(changes) +
            ");const revised=window.QXProjectModel.revise(current,changes);" +
            "const result=" + (if (submitForReview) "window.QXProjectModel.submitForReview(revised)" else
                "({project:revised,diagnostics:[]})") +
            ";return JSON.stringify({project:result.project,diagnostics:result.diagnostics||[]});})()"
        engineView.evaluateJavascript(script) { encoded ->
            runOnUiThread {
                runCatching {
                    val resultJson = JSONArray("[" + encoded + "]").getString(0)
                    val result = JSONObject(resultJson)
                    val nextModel = result.getJSONObject("project").toString()
                    val digest = store.saveProjectModel(project.id, nextModel, previousDigest)
                    val diagnostics = result.optJSONArray("diagnostics") ?: JSONArray()
                    if (submitForReview && diagnostics.length() == 0) {
                        confirmProjectModelApproval(project, nextModel, digest)
                    } else {
                        val state = JSONObject(nextModel).optString("status")
                        val message = if (state == "needs_clarification") {
                            "حُفظت المسودة، لكنها تحتاج إلى استكمال المتطلبات والصفحات."
                        } else "حُفظت مواصفات المشروع. البصمة: " + digest.take(19)
                        AlertDialog.Builder(this)
                            .setTitle("نموذج المشروع")
                            .setMessage(message)
                            .setPositiveButton("حسناً", null)
                            .show()
                        render("projects")
                    }
                }.onFailure { error ->
                    toast("تعذر تحديث نموذج المشروع: " + (error.message ?: "خطأ غير معروف"))
                }
            }
        }
    }

    private fun confirmProjectModelApproval(project: LocalProject, readyModelJson: String, digest: String) {
        AlertDialog.Builder(this)
            .setTitle("مراجعة واعتماد المشروع")
            .setMessage("اكتملت المراجعة دون ملاحظات. هل توافق على اعتماد هذه النسخة تحديداً؟\n\nالبصمة: " + digest)
            .setNegativeButton("ليس الآن", null)
            .setPositiveButton("اعتماد النسخة") { _, _ ->
                val script = "JSON.stringify(window.QXProjectModel.approve(JSON.parse(" +
                    JSONObject.quote(readyModelJson) + ")," + JSONObject.quote(digest) + "))"
                engineView.evaluateJavascript(script) { encoded ->
                    runOnUiThread {
                        runCatching {
                            val approvedJson = JSONArray("[" + encoded + "]").getString(0)
                            store.saveProjectModel(project.id, approvedJson, digest)
                            toast("تم اعتماد نسخة المواصفات ذات البصمة المحددة")
                            render("projects")
                        }.onFailure { error ->
                            toast("تعذر اعتماد المشروع: " + (error.message ?: "خطأ غير معروف"))
                        }
                    }
                }
            }
            .show()
    }

    private fun renameProjectDialog(project: LocalProject) {
        val input = EditText(this).apply {
            setText(project.title)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_RTL
            setPadding(dp(12), dp(9), dp(12), dp(9))
        }
        AlertDialog.Builder(this)
            .setTitle("إعادة تسمية المشروع")
            .setMessage("لن تتغير ملفات المشروع أو سجل نسخه.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("حفظ الاسم") { _, _ ->
                runCatching { store.renameProject(project.id, input.text.toString()) }
                    .onSuccess { updated ->
                        if (activeProject?.id == updated.id) activeProject = updated
                        render("projects")
                        toast("تم تحديث اسم المشروع")
                    }
                    .onFailure { toast(it.message ?: "تعذرت إعادة التسمية") }
            }
            .show()
    }

    private fun createProjectDialog() {
        val input = EditText(this).apply {
            hint = "اسم المشروع"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_RTL
            setPadding(dp(12), dp(9), dp(12), dp(9))
        }
        AlertDialog.Builder(this)
            .setTitle("إنشاء مشروع")
            .setMessage("سيُحفظ المشروع داخل مساحة التطبيق الخاصة.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("إنشاء") { _, _ ->
                if (!engineReady) {
                    toast("انتظر حتى يكتمل تحميل محرك QX قبل إنشاء المشروع")
                } else {
                    runCatching { store.createProject(input.text.toString()) }
                        .onSuccess { project ->
                            val draftInput = JSONObject()
                                .put("projectId", project.id)
                                .put("target", "android")
                                .put("title", project.title)
                                .put("description", "مسودة مشروع Android محلي بانتظار استكمال المتطلبات.")
                                .put("requirements", JSONArray())
                                .put("pages", JSONArray())
                                .toString()
                            val script = "JSON.stringify(window.QXProjectModel.createDraft(JSON.parse(" +
                                JSONObject.quote(draftInput) + ")))"
                            engineView.evaluateJavascript(script) { encoded ->
                                runOnUiThread {
                                    runCatching {
                                        val modelJson = JSONArray("[" + encoded + "]").getString(0)
                                        store.saveProjectModel(project.id, modelJson, null)
                                        activeProject = project
                                        render("editor")
                                        toast("أُنشئ المشروع ومسودة نموذج QX وحُفظا محلياً")
                                    }.onFailure { error ->
                                        toast("أُنشئ المشروع، لكن تعذر حفظ نموذج QX: " +
                                            (error.message ?: "خطأ غير معروف"))
                                        activeProject = project
                                        render("projects")
                                    }
                                }
                            }
                        }
                        .onFailure { toast(it.message ?: "تعذر إنشاء المشروع") }
                }
            }
            .show()
    }

    private fun openSections() {
        val titles = arrayOf(
            "الرئيسية", "المشاريع", "محرر QX", "مختبر لغة QX",
            "QIR وبيئة التشغيل", "مركز البناء", "الاختبارات والجودة",
            "التشخيص", "الإصلاح الموجّه", "التسليم والتصدير",
            "التكاملات وMCP", "الأمان والخصوصية", "الإعدادات"
        )
        val routes = arrayOf(
            "home", "projects", "editor", "language", "qir", "build",
            "quality", "diagnostics", "repair", "delivery",
            "integrations", "security", "settings"
        )
        AlertDialog.Builder(this)
            .setTitle("أقسام ALI-QX")
            .setItems(titles) { _, index -> render(routes[index]) }
            .show()
    }

    private fun isLocalAsset(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host == ASSET_HOST &&
            (uri.encodedPath ?: "").startsWith("/assets/")

    private fun blockedResponse(): WebResourceResponse =
        WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), null)

    private fun notFoundResponse(): WebResourceResponse =
        WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)

    private fun mimeType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
        "html" -> "text/html"
        "js", "mjs" -> "application/javascript"
        "json" -> "application/json"
        else -> "application/octet-stream"
    }

    private fun formatDate(timestamp: Long): String =
        SimpleDateFormat("yyyy/MM/dd HH:mm", Locale.getDefault()).format(Date(timestamp))

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    override fun onStop() {
        groqTrialCancellation?.cancel()
        super.onStop()
    }

    override fun onDestroy() {
        groqTrialCancellation?.cancel()
        groqTrialCancellation = null
        if (::assistantExecutionController.isInitialized) assistantExecutionController.close()
        highlightTask?.let(highlightHandler::removeCallbacks)
        highlightTask = null
        if (::engineView.isInitialized) {
            engineView.stopLoading()
            engineView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val REQUEST_EXPORT_PROJECT_PACKAGE = 7301
        private const val REQUEST_IMPORT_PROJECT_PACKAGE = 7302
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val RUNTIME_URL = "https://appassets.androidplatform.net/assets/runtime.html"
    }
}
