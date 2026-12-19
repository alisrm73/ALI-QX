package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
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
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import android.util.TypedValue
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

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
        TermuxMcpClient(applicationContext, ::requestRepairApproval)
    }
    private var mcpConnectionInProgress = false
    private var mcpConnectionStatus = "لم يتم اختبار الاتصال بعد"
    private var mcpServerLabel = "غير مكتشف"
    private var mcpDiscoveredTools: List<McpToolDescriptor> = emptyList()
    private var mcpToolCallInProgress = false
    private var mcpToolResult: String? = null
    private var mcpWorkspaceProjects = JSONArray()
    private var mcpWorkspaceEntries = JSONArray()
    private var mcpWorkspaceProjectId: String? = null
    private var mcpAssistantTools: List<McpToolDescriptor> = emptyList()
    private var mcpAssistantStatus = "لم يتم فحص قناة الإصلاح المحمية بعد"
    private var mcpAssistantResult: String? = null
    private var mcpRepairPreviewArguments: JSONObject? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = ProjectStore(this)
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
        statusCard("Android Build Host", "غير موصول بالتطبيق", "يتطلب Java وGradle وAndroid SDK وأدوات تحقق داخل مضيف محلي موثوق.", amber)
        statusCard("Web Build Host", "غير موصول بالتطبيق", "خدمة Node المحلية مؤجلة عن نسخة الهاتف الحالية.", amber)
        statusCard("APK artifacts", "غير متاح من داخل التطبيق حالياً", "لن تظهر ملفات أو بصمات قبل تنفيذ بناء حقيقي والتحقق منه.", red)
    }

    private fun showQuality() {
        heading("الاختبارات والجودة", "تمييز واضح بين تشغيل المحرك واختبار المشروع.")
        statusCard("W1–W6", "مؤجلة حسب توجيهك", "لا نعيد هذه الفحوص قبل تنزيل النسخة المقبولة.", amber)
        statusCard("Project Test Suite", "موجودة في المصدر — غير موصولة", "تعتمد على Project Model وخدمات Node ومشغّل موثوق.", amber)
        statusCard("Smart Test Runner", "غير موصول بالتطبيق", "لا نعرض نجاح اختبارات غير منفذة.", red)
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
        heading("الإصلاح الموجّه", "مراجعة التغيير والموافقة قبل التنفيذ.")
        body.addView(infoCard("غير مفعّل بعد", "وحدات الاقتراح والتفويض والتنفيذ والتحقق موجودة في QX Core، لكنها تحتاج إلى ربط Project Workspace ومضيف موثوق. لن يُعدّل أي ملف دون موافقتك."))
    }

    private fun showDelivery() {
        heading("التسليم والتصدير", "حزم المشروع وبيان الملفات والبصمات.")
        body.addView(infoCard("قيد الربط", "الحفظ المحلي لملف main.qx يعمل. حزم التسليم والاستيراد والتصدير الكامل تحتاج إلى ربط Workspace وDelivery Host."))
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
                    body.addView(button("فحص نموذج QX المعتمد", false) {
                        selectMcpWorkspaceProject(projectId)
                        runMcpReadOnlyTool(
                            "qx_workspace_read",
                            JSONObject().put("projectId", projectId).put("path", ".qx-project.json")
                        )
                    })
                    gap(body, 4)
                    body.addView(button("عرض الملفات", false) {
                        selectMcpWorkspaceProject(projectId)
                        mcpWorkspaceEntries = JSONArray()
                        runMcpReadOnlyTool(
                            "qx_workspace_entries",
                            JSONObject().put("projectId", projectId)
                        )
                    })
                    gap(body, 4)
                    body.addView(button("تحليل مساحة المشروع", false) {
                        selectMcpWorkspaceProject(projectId)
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
            mcpToolResult?.let {
                body.addView(infoCard("نتيجة آخر أداة MCP", it.take(12000)))
                gap(body, 6)
            }
        }
        sectionLabel("الإصلاحات والمراجعات المحمية")
        body.addView(button(
            if (mcpConnectionInProgress) "جارٍ فحص أدوات الإصلاح..." else "فحص أدوات الإصلاح والتوقيع المحلي",
            false
        ) {
            discoverAssistantTools()
        })
        gap(body, 5)
        body.addView(infoCard("حالة قناة الإصلاح", mcpAssistantStatus))
        if (mcpAssistantTools.any { it.name == "qx_repair_propose" } &&
            mcpAssistantTools.any { it.name == "qx_repair_preview" }) {
            body.addView(button("إعداد مقترح إصلاح لملف", false) {
                showRepairDraftDialog()
            })
            gap(body, 5)
        }
        if (mcpRepairPreviewArguments != null &&
            mcpAssistantTools.any { it.name == "qx_repair_execute" }) {
            body.addView(button("تنفيذ المعاينة بعد موافقتك الصريحة", true) {
                executeRepairPreview()
            })
            gap(body, 5)
        }
        if (mcpAssistantTools.isNotEmpty()) {
            val canExecuteRepair = mcpAssistantTools.any { it.name == "qx_repair_execute" }
            body.addView(infoCard(
                "ملف أدوات المساعد",
                "${mcpAssistantTools.size} أداة. " +
                    if (canExecuteRepair) "التوقيع متاح؛ كل تنفيذ سيعرض التغييرات وينتظر موافقتك."
                    else "القراءة والاقتراح متاحان؛ تنفيذ الإصلاح غير متاح دون مفتاح توقيع صالح."
            ))
            body.addView(infoCard("الأدوات المتاحة", mcpAssistantTools.joinToString("\n") { it.name }))
        }
        mcpAssistantResult?.let {
            body.addView(infoCard("نتيجة آخر فحص مساعد", it.take(12000)))
        }
        gap(body, 8)

        body.addView(button(
            if (mcpConnectionInProgress) "جارٍ فحص قناة الاتصال..." else "فحص الاتصال واكتشاف الأدوات",
            false
        ) {
            startMcpDiscovery()
        })
        gap(body, 8)
        statusCard(
            "تنفيذ الأدوات",
            if (mcpToolCallInProgress) "جارٍ تنفيذ فحص قراءة فقط" else if (mcpToolResult != null) "اكتمل آخر استدعاء" else "جاهز بعد نجاح الاتصال",
            "قناة القراءة الأساسية منفصلة. الإصلاحات متاحة عبر قناة المساعد فقط، مع عرض كامل للتغييرات وموافقة صريحة داخل التطبيق.",
            if (mcpToolResult != null) green else amber
        )
        statusCard("الخدمات الخارجية", "غير مفعّلة",
            "لا حسابات ولا خدمات مدفوعة ولا مستمعات عامة ولا صلاحية إنترنت.",
            green)
    }

    private fun startMcpDiscovery() {
        if (mcpConnectionInProgress) return
        mcpConnectionInProgress = true
        mcpConnectionStatus = "جارٍ التحقق من واجهة Termux وإجراء MCP discovery..."
        render("integrations")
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
                if (!isFinishing) render("integrations")
            }
        }
    }

    private fun runMcpAssistantTool(
        name: String,
        arguments: JSONObject,
        onSuccess: ((JSONObject) -> Unit)? = null
    ) {
        if (mcpToolCallInProgress) return
        if (mcpAssistantTools.none { it.name == name }) {
            toast("الأداة غير متاحة في ملف المساعد الذي تم التحقق منه")
            return
        }
        mcpToolCallInProgress = true
        mcpAssistantResult = null
        mcpAssistantStatus = "جارٍ تنفيذ: $name"
        render("integrations")
        termuxMcpClient.callAssistantTool(name, arguments) { result ->
            runOnUiThread {
                mcpToolCallInProgress = false
                result.onSuccess { value ->
                    val toolError = mcpToolErrorMessage(value)
                    if (toolError != null) {
                        mcpAssistantResult = value.toString(2)
                        mcpAssistantStatus = "رفض الخادم العملية: $toolError"
                    } else {
                        mcpAssistantResult = value.toString(2)
                        mcpAssistantStatus = "نجح استدعاء $name"
                        if (name == "qx_repair_preview") {
                            mcpRepairPreviewArguments = JSONObject(arguments.toString())
                            mcpAssistantStatus = "المعاينة جاهزة؛ لم تُعدّل أي ملفات."
                        }
                        onSuccess?.invoke(value)
                    }
                }.onFailure { error ->
                    mcpAssistantResult = JSONObject()
                        .put("tool", name)
                        .put("error", error.message ?: "تعذر تنفيذ الأداة")
                        .toString(2)
                    mcpAssistantStatus = error.message?.take(500) ?: "فشل استدعاء أداة المساعد"
                }
                if (!isFinishing) render("integrations")
            }
        }
    }

    private fun mcpToolErrorMessage(value: JSONObject): String? {
        if (!value.optBoolean("isError")) return null
        return value.optJSONArray("content")
            ?.optJSONObject(0)
            ?.optString("text")
            ?.takeIf { it.isNotBlank() }
            ?: "أبلغ خادم MCP عن خطأ في الأداة"
    }

    private fun showRepairDraftDialog() {
        val projectId = mcpWorkspaceProjectId?.takeIf { it.isNotBlank() }
        if (projectId == null) {
            toast("اختر مشروعاً من قائمة مشاريع التطبيق المحلية وافتح ملفاته أولاً")
            return
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        fun edit(hintText: String, lines: Int = 1): EditText =
            EditText(this).apply {
                hint = hintText
                minLines = lines
                maxLines = if (lines == 1) 2 else lines + 3
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                gravity = android.view.Gravity.TOP or android.view.Gravity.RIGHT
            }
        fun addField(title: String, input: EditText) {
            fields.addView(label(title, 11f, ink, true))
            fields.addView(input)
            gap(fields, 6)
        }

        val diagnostic = edit("اشرح المشكلة أو الخطأ", 2)
        val path = edit("مثال: src/main.qx")
        val rationale = edit("لماذا نحتاج هذا التغيير؟", 2)
        val basis = edit("ما الدليل أو السبب الذي يستند إليه الإصلاح؟", 2)
        val content = edit("اكتب المحتوى الجديد الكامل للملف", 7)
        val testName = edit("مثال: تحقق من صحة الملف")
        val testPurpose = edit("ما الذي يجب التحقق منه بعد التغيير؟", 2)
        addField("وصف المشكلة", diagnostic)
        addField("مسار الملف النسبي داخل المشروع", path)
        addField("مبرر التغيير", rationale)
        addField("أساس الإصلاح", basis)
        addField("المحتوى الجديد", content)
        addField("اسم الاختبار المقترح", testName)
        addField("هدف الاختبار المقترح", testPurpose)

        val modeGroup = RadioGroup(this).apply { orientation = RadioGroup.HORIZONTAL }
        val replaceId = View.generateViewId()
        val createId = View.generateViewId()
        modeGroup.addView(RadioButton(this).apply {
            id = replaceId
            text = "استبدال ملف موجود"
            isChecked = true
        })
        modeGroup.addView(RadioButton(this).apply {
            id = createId
            text = "إنشاء ملف جديد"
        })
        fields.addView(label("نوع التغيير", 11f, ink, true))
        fields.addView(modeGroup)
        gap(fields, 6)

        val riskGroup = RadioGroup(this).apply { orientation = RadioGroup.HORIZONTAL }
        val lowId = View.generateViewId()
        val mediumId = View.generateViewId()
        val highId = View.generateViewId()
        riskGroup.addView(RadioButton(this).apply { id = lowId; text = "منخفض" })
        riskGroup.addView(RadioButton(this).apply { id = mediumId; text = "متوسط"; isChecked = true })
        riskGroup.addView(RadioButton(this).apply { id = highId; text = "مرتفع" })
        fields.addView(label("مستوى المخاطر", 11f, ink, true))
        fields.addView(riskGroup)

        val scroll = ScrollView(this).apply {
            addView(fields)
            layoutParams = android.view.ViewGroup.LayoutParams(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                dp(520)
            )
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("إعداد مقترح إصلاح يدوي")
            .setMessage("هذه الواجهة لا تولّد الشيفرة بالذكاء الاصطناعي؛ أدخل المحتوى المقترح. لن يُكتب شيء قبل المعاينة وموافقتك داخل التطبيق.")
            .setView(scroll)
            .setPositiveButton("إنشاء المعاينة", null)
            .setNegativeButton("إلغاء", null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val message = diagnostic.text?.toString()?.trim().orEmpty()
                val relativePath = path.text?.toString()?.trim().orEmpty()
                val reason = rationale.text?.toString()?.trim().orEmpty()
                val repairBasis = basis.text?.toString()?.trim().orEmpty()
                val newContent = content.text?.toString()?.orEmpty() ?: ""
                val selectedTestName = testName.text?.toString()?.trim().orEmpty()
                val selectedTestPurpose = testPurpose.text?.toString()?.trim().orEmpty()
                if (message.isBlank() || relativePath.isBlank() || relativePath.length > 255 ||
                    reason.isBlank() || repairBasis.isBlank() || newContent.isBlank() ||
                    selectedTestName.isBlank() || selectedTestPurpose.isBlank()) {
                    toast("أكمل الحقول وتأكد من صحة مسار الملف")
                    return@setOnClickListener
                }
                if (newContent.toByteArray(Charsets.UTF_8).size > 16 * 1024) {
                    toast("حد المحتوى الجديد 16 كيلوبايت للملف الواحد")
                    return@setOnClickListener
                }
                val mode = if (modeGroup.checkedRadioButtonId == createId) "create" else "replace"
                if (mode == "replace" && mcpAssistantTools.none { it.name == "qx_workspace_read" }) {
                    toast("قراءة الملف الحالي غير متاحة؛ أعد فحص قناة المساعد مع Workspace")
                    return@setOnClickListener
                }
                val risk = when (riskGroup.checkedRadioButtonId) {
                    lowId -> "low"
                    highId -> "high"
                    else -> "medium"
                }
                dialog.dismiss()
                mcpRepairPreviewArguments = null
                val diagnosticArgs = JSONObject()
                    .put("message", message.take(4000))
                    .put("phase", "unknown")
                    .put("source", "ali-qx-android")
                    .put("certainty", "potential")
                runMcpAssistantTool("qx_project_diagnose", diagnosticArgs) { diagnosticResult ->
                    val diagnosticModel = diagnosticResult.optJSONObject("structuredContent")
                    if (diagnosticModel == null) {
                        mcpAssistantStatus = "لم يُرجع التشخيص نموذجاً صالحاً"
                        render("integrations")
                        return@runMcpAssistantTool
                    }
                    val proposalChanges = JSONArray().put(
                        JSONObject()
                            .put("filePath", relativePath)
                            .put("scope", if (mode == "create") "إنشاء ملف واحد" else "استبدال ملف واحد")
                            .put("rationale", reason.take(1000))
                    )
                    val tests = JSONArray().put(
                        JSONObject()
                            .put("name", selectedTestName.take(160))
                            .put("purpose", selectedTestPurpose.take(1000))
                    )
                    val proposalArgs = JSONObject()
                        .put("providerId", "termux-local")
                        .put("projectId", projectId)
                        .put("diagnostic", diagnosticModel)
                        .put("basis", repairBasis.take(1500))
                        .put("risk", risk)
                        .put("changes", proposalChanges)
                        .put("tests", tests)
                    runMcpAssistantTool("qx_repair_propose", proposalArgs) { proposalResult ->
                        val proposal = proposalResult.optJSONObject("structuredContent")
                        if (proposal == null) {
                            mcpAssistantStatus = "لم يُرجع الخادم مقترح إصلاح صالحاً"
                            render("integrations")
                            return@runMcpAssistantTool
                        }
                        if (mode == "create") {
                            buildRepairPreview(projectId, proposal, relativePath, mode, newContent, null)
                        } else {
                            runMcpAssistantTool(
                                "qx_workspace_read",
                                JSONObject().put("projectId", projectId).put("path", relativePath)
                            ) { fileResult ->
                                val currentDigest = fileResult.optJSONObject("structuredContent")
                                    ?.optString("contentDigest")
                                    ?.takeIf { it.startsWith("sha256:") }
                                if (currentDigest == null) {
                                    mcpAssistantStatus = "تعذر الحصول على بصمة الملف الحالي"
                                    render("integrations")
                                    return@runMcpAssistantTool
                                }
                                buildRepairPreview(
                                    projectId, proposal, relativePath, mode, newContent, currentDigest
                                )
                            }
                        }
                    }
                }
            }
        }
        dialog.show()
    }

    private fun buildRepairPreview(
        projectId: String,
        proposal: JSONObject,
        relativePath: String,
        mode: String,
        content: String,
        expectedContentDigest: String?
    ) {
        val change = JSONObject()
            .put("relativePath", relativePath)
            .put("mode", mode)
            .put("content", content)
            .put("expectedContentDigest", expectedContentDigest ?: JSONObject.NULL)
        val arguments = JSONObject()
            .put("providerId", "termux-local")
            .put("projectId", projectId)
            .put("proposal", proposal)
            .put("changes", JSONArray().put(change))
        runMcpAssistantTool("qx_repair_preview", arguments)
    }

    private fun executeRepairPreview() {
        if (mcpToolCallInProgress) return
        val arguments = mcpRepairPreviewArguments ?: return
        if (mcpAssistantTools.none { it.name == "qx_repair_execute" }) {
            toast("التوقيع أو جسر Workspace غير متاح؛ لم يتم تنفيذ الإصلاح")
            return
        }
        mcpToolCallInProgress = true
        mcpAssistantStatus = "جارٍ إرسال المعاينة إلى بوابة الموافقة المحلية"
        render("integrations")
        termuxMcpClient.executeApprovedRepair(arguments) { result ->
            runOnUiThread {
                mcpToolCallInProgress = false
                result.onSuccess { value ->
                    val toolError = mcpToolErrorMessage(value)
                    if (toolError != null) {
                        mcpAssistantResult = value.toString(2)
                        mcpAssistantStatus = "لم يُنفّذ الإصلاح: $toolError"
                    } else {
                        mcpAssistantResult = value.toString(2)
                        mcpAssistantStatus = "اكتمل الإصلاح بعد الموافقة. أعد فحص المشروع والملفات والاختبارات."
                        mcpRepairPreviewArguments = null
                        mcpWorkspaceEntries = JSONArray()
                    }
                }.onFailure { error ->
                    mcpAssistantResult = JSONObject()
                        .put("error", error.message ?: "تعذر تنفيذ الإصلاح")
                        .toString(2)
                    mcpAssistantStatus = error.message?.take(500) ?: "فشل تنفيذ الإصلاح"
                }
                if (!isFinishing) render("integrations")
            }
        }
    }

    private fun discoverAssistantTools() {
        if (mcpConnectionInProgress) return
        mcpRepairPreviewArguments = null
        mcpConnectionInProgress = true
        mcpAssistantStatus = "جارٍ فحص أدوات المساعد وتجهيز مفتاح الموافقة المحلي عند توفر الدعم"
        mcpAssistantResult = null
        render("integrations")
        termuxMcpClient.discoverAssistantTools { result ->
            runOnUiThread {
                mcpConnectionInProgress = false
                result.onSuccess { snapshot ->
                    mcpAssistantTools = snapshot.tools
                    val canExecute = snapshot.tools.any { it.name == "qx_repair_execute" }
                    mcpAssistantStatus = if (canExecute) {
                        "نجحت المصافحة. مفتاح Ed25519 متاح، والتنفيذ سيطلب موافقتك الصريحة داخل التطبيق."
                    } else {
                        "نجحت المصافحة وأدوات القراءة والمراجعة متاحة، لكن توقيع الإصلاح غير متاح على هذه البيئة."
                    }
                    mcpAssistantResult = snapshot.tools.joinToString("\n") { it.name }
                }.onFailure { error ->
                    mcpAssistantTools = emptyList()
                    mcpAssistantStatus = "تعذر تجهيز أدوات الإصلاح: ${error.message ?: "خطأ غير معروف"}"
                }
                if (!isFinishing) render("integrations")
            }
        }
    }

    private fun selectMcpWorkspaceProject(projectId: String?) {
        if (mcpWorkspaceProjectId != projectId) {
            mcpRepairPreviewArguments = null
        }
        mcpWorkspaceProjectId = projectId
    }

    private fun runMcpReadOnlyTool(name: String, arguments: JSONObject) {
        if (mcpToolCallInProgress) return
        if (mcpDiscoveredTools.none { it.name == name }) {
            toast("الأداة غير موجودة ضمن قائمة MCP التي تم التحقق منها")
            return
        }
        mcpToolCallInProgress = true
        mcpToolResult = null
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
                            selectMcpWorkspaceProject(null)
                        }
                        "qx_workspace_entries" -> {
                            selectMcpWorkspaceProject(arguments.optString("projectId"))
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
                    mcpConnectionStatus = "نجح استدعاء $name عبر MCP"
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

    private fun requestRepairApproval(prompt: RepairApprovalPrompt): Boolean {
        val latch = CountDownLatch(1)
        val approved = AtomicBoolean(false)
        val dialogRef = AtomicReference<AlertDialog?>(null)
        runOnUiThread {
            if (isFinishing || isDestroyed) {
                latch.countDown()
                return@runOnUiThread
            }
            val review = buildString {
                appendLine("المشروع: ${prompt.projectTitle}")
                appendLine("المعرّف: ${prompt.projectId}")
                appendLine("بصمة المشروع: ${prompt.projectDigest}")
                appendLine("رقم المقترح: ${prompt.proposalId}")
                appendLine()
                appendLine("أساس الإصلاح:")
                appendLine(prompt.basis)
                appendLine()
                appendLine("تقييم المخاطر:")
                appendLine(prompt.risk)
                appendLine()
                appendLine("الاختبارات المقترحة:")
                prompt.tests.forEachIndexed { index, test ->
                    appendLine("${index + 1}. ${test.name}")
                    appendLine(test.purpose)
                }
                prompt.changes.forEachIndexed { index, change ->
                    appendLine()
                    appendLine("التغيير ${index + 1}: ${change.relativePath}")
                    appendLine("العملية: ${change.mode}")
                    appendLine("السبب: ${change.rationale}")
                    appendLine("بصمة المحتوى المتوقع حالياً: ${change.expectedContentDigest ?: "غير موجود (إنشاء ملف)"}")
                    appendLine("بصمة المحتوى الجديد: ${change.proposedContentDigest}")
                    if (change.currentContent != null) {
                        appendLine("----- المحتوى الحالي -----")
                        appendLine(change.currentContent)
                    }
                    appendLine("----- المحتوى المقترح كاملاً -----")
                    appendLine(change.proposedContent)
                    appendLine("----- نهاية التغيير -----")
                }
                appendLine()
                appendLine("لن تُكتب الملفات إلا بعد موافقتك. راجع كل المحتوى أعلاه قبل الموافقة.")
            }
            val textView = TextView(this).apply {
                text = review
                textSize = 13f
                setTextIsSelectable(true)
                setPadding(dp(18), dp(12), dp(18), dp(12))
            }
            val scroll = android.widget.ScrollView(this).apply {
                addView(textView)
                layoutParams = android.view.ViewGroup.LayoutParams(
                    android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                    dp(480)
                )
            }
            val dialog = AlertDialog.Builder(this)
                .setTitle("موافقة صريحة على إصلاح الملفات")
                .setView(scroll)
                .setPositiveButton("أوافق على هذه التغييرات") { _, _ ->
                    approved.set(true)
                    latch.countDown()
                }
                .setNegativeButton("رفض الإصلاح") { _, _ ->
                    approved.set(false)
                    latch.countDown()
                }
                .setOnCancelListener {
                    approved.set(false)
                    latch.countDown()
                }
                .create()
            dialogRef.set(dialog)
            dialog.show()
        }
        val completed = try {
            latch.await(110, TimeUnit.SECONDS)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        }
        if (!completed) {
            runOnUiThread { dialogRef.get()?.dismiss() }
        }
        return completed && approved.get()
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
        val scroll = ScrollView(this).apply { addView(fields) }
        val dialog = AlertDialog.Builder(this)
            .setTitle("مواصفات مشروع QX")
            .setMessage("الهدف: Android · تُحفظ المواصفات كبصمة مستقلة مرتبطة بهذا المشروع.")
            .setView(scroll)
            .setNegativeButton("إغلاق", null)
            .setNeutralButton("حفظ المسودة", null)
            .setPositiveButton("إرسال للمراجعة", null)
            .create()
        dialog.setOnShowListener {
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

    override fun onDestroy() {
        termuxMcpClient.close()
        highlightTask?.let(highlightHandler::removeCallbacks)
        highlightTask = null
        if (::engineView.isInitialized) {
            engineView.stopLoading()
            engineView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val RUNTIME_URL = "https://appassets.androidplatform.net/assets/runtime.html"
    }
}
