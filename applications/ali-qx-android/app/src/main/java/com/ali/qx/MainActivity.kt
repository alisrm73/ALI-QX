package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputType
import android.util.TypedValue

class MainActivity : Activity() {
    private val pageBackground = Color.rgb(248, 246, 242)
    private val white = Color.WHITE
    private val ink = Color.rgb(11, 19, 41)
    private val muted = Color.rgb(105, 116, 135)
    private val green = Color.rgb(37, 185, 154)
    private val blue = Color.rgb(61, 155, 233)
    private val amber = Color.rgb(227, 154, 77)
    private val red = Color.rgb(226, 138, 138)

    private lateinit var store: ProjectStore
    private lateinit var body: LinearLayout
    private var activeProject: LocalProject? = null
    private var activePage = "home"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = ProjectStore(this)
        window.statusBarColor = pageBackground
        window.navigationBarColor = white
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        render("home")
    }

    private fun render(page: String) {
        activePage = page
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
        root.addView(buildToolbar(), LinearLayout.LayoutParams(-1, dp(76)))
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            setPadding(dp(18), dp(10), dp(18), dp(20))
        }
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        scroll.addView(body)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(buildBottomBar(), LinearLayout.LayoutParams(-1, dp(68)))
        setContentView(root)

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

    private fun buildToolbar(): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(18), dp(8), dp(18), dp(8))
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val mark = TextView(this).apply {
            text = "QX"
            textSize = 17f
            setTextColor(white)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = rounded(green, 15)
        }
        bar.addView(mark, LinearLayout.LayoutParams(dp(46), dp(46)))
        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(11), 0, 0, 0)
        }
        brand.addView(label("ALI-QX", 18f, ink, true))
        brand.addView(label("استوديو الهندسة البرمجية", 11f, muted))
        bar.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
        bar.addView(button("الأقسام", false) { openSections() },
            LinearLayout.LayoutParams(-2, dp(42)))
        return bar
    }

    private fun buildBottomBar(): View {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setBackgroundColor(white)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(8), dp(6), dp(8), dp(6))
        }
        val items = listOf(
            Triple("الرئيسية", "home", "⌂"),
            Triple("المشاريع", "projects", "▦"),
            Triple("المحرر", "editor", "</>"),
            Triple("البناء", "build", "↗")
        )
        items.forEach { item ->
            val selected = activePage == item.second
            val cell = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(dp(4), dp(3), dp(4), dp(3))
                setOnClickListener { render(item.second) }
            }
            cell.addView(label(item.third, 17f, if (selected) green else muted, true))
            cell.addView(label(item.first, 10f, if (selected) ink else muted, selected))
            bar.addView(cell, LinearLayout.LayoutParams(0, -1, 1f))
        }
        return bar
    }

    private fun showHome() {
        heading("مساحة العمل", "كل أدوات ALI-QX في مكان واحد، بواجهة مخصصة للهاتف.")
        val hero = card()
        hero.addView(label("مرحباً بك في ALI-QX", 21f, ink, true))
        gap(hero, 7)
        hero.addView(label("استوديو هندسي لإنشاء المشاريع وكتابة QX وتحليلها وتجهيز البناء والتحقق من المخرجات.", 13f, muted))
        gap(hero, 15)
        hero.addView(button("إنشاء مشروع جديد", true) { createProjectDialog() })
        body.addView(hero)
        gap(body, 12)

        val projects = store.listProjects()
        val stats = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        stats.addView(statCard("المشاريع المحلية", projects.size.toString(), green),
            LinearLayout.LayoutParams(0, -2, 1f))
        stats.addView(statCard("التطبيق", "Android", blue),
            LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(9) })
        body.addView(stats)
        gap(body, 12)

        sectionLabel("حالة المنظومة")
        statusCard("التخزين المحلي", "فعّال داخل مساحة التطبيق", "إنشاء المشاريع وحفظ ملف QX وسجل نسخ محلي.", green)
        statusCard("نواة QX وQIR", "موجودة في المستودع — الربط قيد التنفيذ", "لن نعرض التحليل أو التشغيل كميزة فعالة قبل توصيل المحرك.", amber)
        statusCard("مركز بناء Android", "محرك البناء موجود — ربط التطبيق قيد التنفيذ", "لا يوجد ادعاء ببناء APK من هذه الشاشة قبل نجاح سير البناء.", amber)
        statusCard("MCP والأدوات المحلية", "غير موصولة بالتطبيق بعد", "ستظهر القدرات المتاحة فقط بعد إنشاء اتصال محلي موثوق.", red)

        gap(body, 8)
        sectionLabel("آخر المشاريع")
        if (projects.isEmpty()) body.addView(infoCard("لا توجد مشاريع بعد", "أنشئ مشروعك الأول لتبدأ العمل محلياً على الهاتف."))
        else projects.take(3).forEach { projectCard(it) }
    }

    private fun showProjects() {
        heading("المشاريع", "مشاريعك محفوظة محلياً داخل مساحة ALI-QX الخاصة.")
        body.addView(button("＋  مشروع جديد", true) { createProjectDialog() })
        gap(body, 12)
        val projects = store.listProjects()
        if (projects.isEmpty()) body.addView(infoCard("مساحة المشاريع فارغة", "ابدأ بمشروع جديد. سيُنشأ ملف main.qx تلقائياً."))
        else projects.forEach { projectCard(it) }
    }

    private fun projectCard(project: LocalProject) {
        val panel = card()
        panel.addView(label(project.title, 16f, ink, true))
        gap(panel, 4)
        panel.addView(label("main.qx  •  آخر حفظ: " + formatDate(project.updatedAt), 11f, muted))
        gap(panel, 10)
        panel.addView(button("فتح المشروع", false) {
            activeProject = project
            render("editor")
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
        heading("محرر QX", project.title + "  /  main.qx")
        val fileBar = card()
        fileBar.addView(label("ملف المشروع", 12f, muted))
        fileBar.addView(label("main.qx", 16f, ink, true))
        body.addView(fileBar)
        gap(body, 10)

        val editor = EditText(this).apply {
            setText(store.readSource(project.id))
            setTextColor(ink)
            setHintTextColor(muted)
            textSize = 14f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.TOP or Gravity.START
            textDirection = View.TEXT_DIRECTION_LTR
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or
                InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            minLines = 14
            setPadding(dp(14), dp(14), dp(14), dp(14))
            background = rounded(white, 16)
        }
        body.addView(editor, LinearLayout.LayoutParams(-1, dp(330)))
        gap(body, 10)
        body.addView(button("حفظ الملف وإنشاء نسخة سابقة", true) {
            runCatching { store.saveSource(project.id, editor.text.toString()) }
                .onSuccess {
                    activeProject = it
                    toast("تم الحفظ محلياً وإنشاء نسخة سابقة")
                }
                .onFailure { toast(it.message ?: "تعذر حفظ الملف") }
        })
        gap(body, 8)
        body.addView(infoCard("حالة المحرر", "الحفظ المحلي وسجل النسخ يعملان. تلوين QX والإكمال والتحليل ستُفعّل بعد ربط محرك اللغة."))
    }

    private fun showLanguageLab() {
        heading("مختبر لغة QX", "تحليل المصدر وبنية اللغة والرموز.")
        statusCard("Lexer وParser", "محرك موجود — واجهة الربط لم تكتمل", "سيعرض الرموز وبنية الشجرة بعد توصيل واجهة المحرك.", amber)
        statusCard("التحليل الدلالي وUnicode", "مصادر موجودة — غير مفعّلة في التطبيق", "لن تظهر نتيجة تحليل وهمية.", amber)
        statusCard("تلوين الشيفرة والإكمال", "قيد التجهيز", "سيُفعّلان بعد تحديد محلل اللغة ومصدر الإكمال الفعلي.", red)
    }

    private fun showQir() {
        heading("QIR وبيئة التشغيل", "عرض التمثيل الوسيط وتشغيله ضمن حدود آمنة.")
        statusCard("QIR Compiler", "موجود في نواة QX — الربط قيد التنفيذ", "عرض الوحدات والتحقق من التوافق يحتاجان إلى واجهة تطبيق.", amber)
        statusCard("QX Virtual Machine", "موجود في المستودع — غير موصول هنا بعد", "لن نعرض تنفيذ تعليمات قبل استدعاء المحرك الحقيقي.", amber)
    }

    private fun showBuildCenter() {
        heading("مركز البناء", "تجهيز المشاريع ومتابعة مهام بناء Android.")
        statusCard("Android Backend", "موجود", "يولّد مشروع Android من مواصفات QX المعتمدة.", green)
        statusCard("Build Host وToolchain", "موجودان — ليسا مضيف التطبيق نفسه", "هما مسار بناء المشاريع الناتجة، ويحتاج التطبيق إلى ربط محلي آمن.", amber)
        statusCard("تنزيل APK والتحقق منه", "غير متاح من داخل التطبيق حالياً", "سيظهر الملف والحجم وSHA-256 بعد اكتمال البناء والتحقق الفعلي.", red)
    }

    private fun showQuality() {
        heading("الاختبارات والجودة", "نتائج حقيقية مرتبطة بالمشروع وإصداره.")
        statusCard("اختبارات W1–W6", "مؤجلة حسب توجيهك", "لن نعيدها الآن. نعود إليها بعد نجاح بناء التطبيق وتنزيله على الهاتف.", amber)
        statusCard("اختبارات المشروع", "لم تُوصل بعد", "تحتاج إلى مشغّل موثوق وحالات اختبار فعلية من خطة المشروع.", red)
    }

    private fun showDiagnostics() {
        heading("التشخيص", "عرض الأخطاء ومصدرها وتأثيرها.")
        body.addView(infoCard("بانتظار ربط المحرك", "ستظهر هنا أخطاء التحليل والبناء والاختبارات مع الملف والسطر والسبب. لا توجد نتائج تجريبية أو وهمية."))
    }

    private fun showRepair() {
        heading("الإصلاح الموجّه", "اقتراح واضح ومراجعة قبل أي تعديل.")
        body.addView(infoCard("غير مفعّل حالياً", "سيُعرض فرق التعديل وسببه ونطاقه، ولن يُنفّذ أي إصلاح دون موافقتك الصريحة."))
    }

    private fun showDelivery() {
        heading("التسليم والتصدير", "حزم المشروع والتحقق من سلامة الملفات.")
        body.addView(infoCard("الربط قيد التنفيذ", "سيُضاف التصدير والاستيراد وبيان الملفات والبصمات بعد ربط موفر الملفات المحلي."))
    }

    private fun showIntegrations() {
        heading("التكاملات وMCP", "الأدوات المحلية ومقدمو الخدمات وحالة الاتصال.")
        statusCard("MCP Server", "المصدر موجود — اتصال التطبيق غير مكتمل", "STDIO لا يتصل مباشرة بواجهة Android؛ يحتاج إلى جسر محلي موثوق.", amber)
        statusCard("Termux Provider", "قدرات محدودة ومحددة", "فحص الأدوات وبدء مهام Android لا يعني أن المضيف مدمج داخل التطبيق.", amber)
        statusCard("الخدمات الخارجية", "غير مفعّلة", "لا حسابات ولا خدمات مدفوعة ولا مستمعات عامة.", green)
    }

    private fun showSecurity() {
        heading("الأمان والخصوصية", "نسخة شخصية محلية دون تسجيل دخول.")
        statusCard("الحسابات وتسجيل الدخول", "مؤجلان", "لا حساب شخصي أو نشر عام في هذه المرحلة.", green)
        statusCard("ملفات المشاريع", "داخل مساحة التطبيق الخاصة", "لا تُطلب صلاحيات ملفات عامة ولا اتصال إنترنت في النسخة الحالية.", green)
        statusCard("الإصلاحات والتغييرات", "تتطلب موافقتك", "أي تعديل على المشروع يجب أن يعرض عليك قبل تنفيذه.", green)
    }

    private fun showSettings() {
        heading("الإعدادات", "خيارات النسخة الشخصية.")
        statusCard("اللغة", "العربية — RTL", "تبقى الشيفرة والمسارات باتجاه LTR.", green)
        statusCard("المظهر", "فاتح", "ألوان ALI-QX المعتمدة في التصميم.", green)
        statusCard("النسخة", "Android 1.0.0 — أول هيكل تطبيقي", "هذه نسخة تأسيسية، والربط الهندسي سيأتي على مراحل.", blue)
    }

    private fun heading(title: String, subtitle: String) {
        body.addView(label(title, 23f, ink, true))
        gap(body, 5)
        body.addView(label(subtitle, 13f, muted))
        gap(body, 15)
    }

    private fun sectionLabel(value: String) {
        body.addView(label(value, 15f, ink, true))
        gap(body, 8)
    }

    private fun statusCard(title: String, state: String, detail: String, color: Int) {
        val panel = card()
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        val dot = TextView(this).apply {
            text = " "
            background = rounded(color, 20)
        }
        row.addView(dot, LinearLayout.LayoutParams(dp(9), dp(9)))
        val titleView = label(title, 14f, ink, true)
        titleView.setPadding(dp(8), 0, 0, 0)
        row.addView(titleView, LinearLayout.LayoutParams(0, -2, 1f))
        panel.addView(row)
        gap(panel, 6)
        panel.addView(label(state, 12f, color, true))
        gap(panel, 4)
        panel.addView(label(detail, 11f, muted))
        body.addView(panel)
        gap(body, 8)
    }

    private fun statCard(title: String, value: String, accent: Int): View {
        val panel = card()
        panel.addView(label(title, 11f, muted))
        gap(panel, 5)
        panel.addView(label(value, 19f, accent, true))
        return panel
    }

    private fun infoCard(title: String, detail: String): View {
        val panel = card()
        panel.addView(label(title, 15f, ink, true))
        gap(panel, 6)
        panel.addView(label(detail, 12f, muted))
        return panel
    }

    private fun card(): LinearLayout =
        LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutDirection = View.LAYOUT_DIRECTION_RTL
            setPadding(dp(15), dp(14), dp(15), dp(14))
            background = rounded(white, 17)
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
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(if (primary) white else ink)
            setPadding(dp(15), dp(11), dp(15), dp(11))
            background = rounded(if (primary) green else pageBackground, 13)
            isClickable = true
            isFocusable = true
            setOnClickListener { action() }
        }

    private fun rounded(color: Int, radius: Int): GradientDrawable =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
        }

    private fun gap(parent: LinearLayout, height: Int) {
        parent.addView(View(this), LinearLayout.LayoutParams(1, dp(height)))
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics
        ).toInt()

    private fun createProjectDialog() {
        val input = EditText(this).apply {
            hint = "اسم المشروع"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            setSingleLine(true)
            textDirection = View.TEXT_DIRECTION_RTL
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        AlertDialog.Builder(this)
            .setTitle("إنشاء مشروع")
            .setMessage("سيُحفظ المشروع داخل مساحة التطبيق الخاصة.")
            .setView(input)
            .setNegativeButton("إلغاء", null)
            .setPositiveButton("إنشاء") { _, _ ->
                runCatching { store.createProject(input.text.toString()) }
                    .onSuccess {
                        activeProject = it
                        render("editor")
                        toast("تم إنشاء المشروع محلياً")
                    }
                    .onFailure { toast(it.message ?: "تعذر إنشاء المشروع") }
            }
            .show()
    }

    private fun openSections() {
        val titles = arrayOf(
            "الرئيسية", "المشاريع", "محرر QX", "مختبر اللغة",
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

    private fun formatDate(timestamp: Long): String {
        val formatter = java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.getDefault())
        return formatter.format(java.util.Date(timestamp))
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }
}
