import { createSandboxedPreviewDocument } from "./preview.js";
import { persistenceClient } from "./persistence/client.js";

const translations = {
  "حالة المحرر":"Editor status","غير محفوظ":"Unsaved","تم الحفظ":"Saved","السطر":"Line","العمود":"Column","محرف":"Characters","محرر مصدر QX":"QX source editor","جاهز للتحليل والبناء":"Ready to analyze and build","فتح المحلل":"Open analyzer","فتح أدوات التشخيص":"Open diagnostics","مكونات النواة متصلة بالمحلل والتحليل الدلالي والتحقق من QIR":"Core parser, semantic analyzer and QIR validation are connected",
  "المحلل والتحليل الدلالي":"Parser and semantic analysis","QIR وبيئة التنفيذ":"QIR validation and runtime","الرموز وUnicode":"Geometric symbols and Unicode",
  "تحليل المصدر":"Source analysis","التحليل الدلالي":"Semantic analysis","التحقق من QIR":"QIR validation","أنواع العبارات":"Statement types","عدد الوحدات":"Modules","عدد المكونات":"Components","عدد الأحداث":"Events","عدد المشغلات":"Triggers","إصدار QIR":"QIR version","دوال QIR":"QIR functions",

  "تحليل QX":"Analyze QX","جارٍ التحليل…":"Analyzing…","يتم تحليل البنية والدلالات والتحقق من QIR.":"Parsing source, analyzing semantics and validating QIR.",
  "نجح تحليل QX والتحقق من QIR.":"QX analysis and QIR validation passed.","فشل التحليل":"Analysis failed","عدد التعليمات":"Instructions",
  "عدد الرموز":"Symbols","عدد الدوال":"Functions","عدد المتغيرات العامة":"Global variables","عدد العبارات":"Top-level statements",
  "مرحلة التحليل":"Analysis phase","موقع الخطأ":"Error location","تحليل المحلل":"Parser analysis","التحليل الدلالي":"Semantic analysis","التحقق من QIR":"QIR validation",

  "ملفات المحرك موجودة؛ ربط الواجهة قيد التنفيذ":"Engine modules exist; UI connection is in progress",
  "متصل محلياً":"Connected locally","موجود في المحرك · غير موصول بالواجهة":"Present in engine · not connected to UI",
  "غير موصول بالمضيف المحلي":"Not connected to the local host","مؤجل لمرحلة النشر العام":"Deferred to public-release phase",
  "متاح في النسخة الشخصية":"Available in the personal edition","اللغة والمظهر":"Language and appearance",
  "تبديل العربية والإنجليزية":"Arabic and English switching","المظهر الفاتح المعتمد":"Approved light appearance",
  "مجلد البيانات المحلي":"Local data directory","مضبوط من إعداد تشغيل الخادم":"Configured by the local server launch environment",
  "نواة اللغة":"Language core","المحلل والتحليل الدلالي":"Lexer, parser and semantic analysis",
  "QIR وبيئة التنفيذ":"QIR and virtual machine","الرموز وUnicode":"Symbols and Unicode",
  "مركز البناء":"Build Center","بناء Web":"Web build","توليد الأصول والمعاينة المعزولة":"Asset generation and isolated preview",
  "منسق البناء":"Build orchestrator","تنسيق مراحل البناء ومخرجاتها":"Coordinates build stages and outputs",
  "هدف Android":"Android target","بناء APK يحتاج مضيف Android محلياً":"APK builds require a local Android host",
  "الاختبارات":"Tests","مشغل الاختبارات الذكي":"Smart test runner","التشخيص":"Diagnostics","الإصلاح المعتمد":"Approved repair",
  "المشاريع والملفات":"Projects and files","التخزين المحلي":"Local persistence","تصدير المشروع":"Project export",
  "قوالب المشروع":"Project templates","مولد مصادر المشروع":"Project source generator",
  "تكاملات محلية":"Local integrations","خادم MCP":"MCP server","موفّرات الأدوات":"Tool providers",
  "أمان التشغيل المحلي":"Local runtime security","ربط loopback فقط":"Loopback-only binding","فحص المصدر":"Origin checks","سياسة المتصفح":"Browser security policy",
  "الحسابات وتسجيل الدخول غير مطلوبين في المرحلة الشخصية":"Accounts and login are not required in the personal phase",
  "افتح المحرر":"Open editor","إدارة المشاريع":"Manage projects","القسم الهندسي":"Engineering area","نواة اللغة":"Language core","مركز البناء":"Build Center","الاختبارات":"Quality tools","المشاريع والملفات":"Projects and files","تكاملات محلية":"Local integrations","أمان التشغيل المحلي":"Local runtime security","اللغة والمظهر":"Language and appearance",
  "كل بطاقة تعرض حالة حقيقية: متصل، موجود بالمحرك وغير موصول، أو مؤجل.":"Each card reports a real state: connected, present in the engine but not wired, or deferred.",
  "الربط بالواجهة قيد التنفيذ":"UI integration in progress","موجود في المحرك":"Present in engine",
  "غير موصول بعد":"Not connected yet","جاهز":"Ready","تأجيل متعمد":"Intentionally deferred",

  "＋ ملف جديد":"＋ New file","مسار الملف":"File path","إنشاء ملف":"Create file","اسم ملف غير صالح":"Invalid file name","الملف موجود مسبقاً":"File already exists","تمت إضافة الملف؛ احفظ المشروع لتثبيته":"File added; save the project to persist it","ملفات المشروع":"Project files","لا يمكن إنشاء ملف قبل فتح مشروع":"Open a project before creating a file",
  "تطبيق شخصي":"Personal app","على هذا الجهاز":"On this device","تشغيل محلي":"Local runtime","نسخة الهاتف الشخصية":"Personal phone edition",
  "نسخة شخصية قيد التجهيز":"Personal edition in preparation","تعمل هذه النسخة على جهازك دون حسابات أو نشر عام. تحفظ المشاريع في التخزين المحلي لهذا الجهاز؛ استخدم التصدير للاحتفاظ بنسخة احتياطية.":"This edition runs on your device without accounts or public deployment. Projects are stored locally on this device; use export to keep a backup.",
  "مشاريع محفوظة على الجهاز":"Projects saved on this device",
  "إعادة تسمية":"Rename","حفظ الاسم":"Save name","إلغاء":"Cancel","تم تحديث اسم المشروع":"Project name updated","أرشفة المشروع":"Archive project","استعادة المشروع":"Restore project","نشط":"Active","مؤرشف":"Archived","تم تحديث حالة المشروع":"Project status updated","تخزين محلي على الجهاز":"Local storage on this device","جارٍ الفحص":"Checking","التحقق من خادم QX المحلي":"Checking the local QX server","التحقق من الاتصال":"Checking connection","متاح":"Available","غير متاح":"Unavailable","التخزين المحلي نشط":"Local storage active","التخزين غير متاح":"Local storage unavailable","مضيف بناء Android":"Android build host","لم يتم ربط مضيف الهاتف بعد":"The phone build host is not connected yet","غير موصول":"Not connected","لا توجد جلسة محلية نشطة":"No active local session","مشاريع هذا الجهاز":"Projects on this device","المشاريع المحفوظة على هذا الجهاز":"Projects saved on this device","افتح المشروع":"Open project","لا توجد مشاريع محلية بعد":"No local projects yet","تعذر قراءة المشاريع المحلية":"Could not read local projects",
  "لوحة التحكم":"Dashboard","المشاريع":"Projects","المحرر":"Editor","نواة QX":"QX Core","مركز البناء":"Build Center","الأدوات":"Tools","المكتبة":"Library","التكاملات":"Integrations","الأمان والصلاحيات":"Security & Permissions","الإعدادات":"Settings","أدوات التطوير":"Development tools","النظام":"System",
  "ALI-QX الرئيسية":"ALI-QX home","التنقل الرئيسي":"Main navigation","الإشعارات":"Notifications","الوضع الحالي":"Current status","المشاريع الأخيرة":"Recent projects","حالة المنظومة":"System status","مساحة العمل العامة":"Personal workspace","بيئة ويب مشتركة":"On this device","مساحة العمل":"Workspace","واجهة أولية · الخدمات غير موصولة":"Personal local application","فتح القائمة":"Open menu","بيئة تطوير":"Development environment",
  "نظرة عامة على بيئة تطوير ALI-QX وحالة مكوناتها.":"Overview of the ALI-QX development environment and its components.","فتح المحرر":"Open editor","＋ مشروع جديد":"＋ New project","نسخة تأسيسية قيد التطوير":"Personal edition in preparation",
  "واجهة ALI-QX قيد التطوير. مساحة المشاريع الحالية مشتركة وليست خاصة؛ لا تحفظ أسراراً أو بيانات شخصية. الحفظ الدائم يحتاج إعداد قاعدة البيانات.":"This edition runs locally on your device without accounts or public deployment. Projects are stored in local device storage; export backups regularly.",
  "التخزين ينتظر إعداد قاعدة البيانات":"Local device storage","بانتظار الإعداد":"Awaiting configuration","حالة محرك QX":"QX Core status","غير متصل":"Disconnected","لم يتم تحميل Runtime":"Runtime not loaded","آخر عملية بناء":"Last build","لا توجد عمليات مسجلة بعد":"No operations recorded yet","0 متصل":"0 connected","تحتاج إلى موفّرات موثوقة":"Trusted providers required",
  "المشاريع المتاحة في مساحة العمل":"Projects on this device","المشاريع المحفوظة في مساحة العمل":"Projects saved in this workspace","عرض الكل ←":"View all →","لا توجد مشاريع معروضة":"No projects to display","يمكنك عرض المشاريع المحفوظة وإدارتها من صفحة المشاريع.":"You can view and manage saved projects from the Projects page.","إنشاء مشروع":"Create project","إنشاء المشروع":"Create the project","عرض المشاريع":"View projects",
  "حالة الاتصال الفعلية للمكونات":"Live component connection status","مباشر محلياً":"Live locally","لم يتم الربط":"Not connected","تخزين المشاريع":"Project storage","طبقة التخزين غير منفذة":"Storage layer not implemented","قيد التطوير":"In development","مساعد الذكاء الاصطناعي":"AI assistant","لا يوجد مزود مضبوط":"No provider configured","موفّر MCP":"MCP provider","لا توجد جلسة نشطة":"No active session",
  "مسارات التطوير":"Development workflow","المراحل الأساسية في دورة عمل ALI-QX":"Core stages in the ALI-QX workflow","تحليل الفكرة":"Idea analysis","مخطط المشروع":"Project blueprint","الموافقة والبنية":"Approval and structure","التحرير":"Editing","مصدر QX":"QX source","التحقق والبناء":"Validation and build","اختبارات ومخرجات":"Tests and artifacts","التسليم":"Delivery","تصدير موثّق":"Verified export",
  "واجهة تأسيسية · الخدمات الخارجية غير مهيأة":"Foundational interface · external services are not configured","الإصدار الأولي 0.1.0":"Initial release 0.1.0",
  "محرر QX":"QX Editor","اكتب مصدر QX ثم اطلب بناء أصول Web عبر محرك QX الحالي.":"Write QX source and build Web assets through the existing QX engine.","QX SOURCE WORKSPACE":"QX SOURCE WORKSPACE","ENGINEERING OVERVIEW":"ENGINEERING OVERVIEW","QX V1":"QX V1","بناء مشروع Web":"Build Web project","الحد الأقصى للمصدر 100,000 محرف":"Maximum source length: 100,000 characters","جارٍ البناء…":"Building…","بانتظار تشغيل عملية البناء.":"Waiting for build to start.","يتم إرسال المصدر إلى QX Core والتحقق منه.":"Sending source to QX Core for validation.","فشل البناء.":"Build failed.","تفاصيل التشخيص غير متاحة":"Diagnostic details unavailable","نجح بناء أصول Web والتحقق من QIR.":"Web assets built and QIR validation passed.","بصمة المصدر SHA-256":"Source SHA-256 digest",
  "معاينة المشروع":"Project preview","معاينة مشروع QX الناتج":"Preview of generated QX project","المعاينة داخل إطار معزول؛ موارد الشبكة الخارجية وطلبات الاتصال محظورة.":"The preview runs in an isolated frame; external network resources and connection requests are blocked.","تعذر إنشاء المعاينة الآمنة.":"Unable to create the secure preview.","تم توليد 3 ملفات مستقلة. نزّلها إلى مجلد واحد للحفاظ على روابط الملفات.":"Three separate files were generated. Download them into one folder to preserve file references.","تنزيل":"Download","تعذّر الوصول إلى خادم ALI-QX المحلي. شغّل server.mjs ثم أعد المحاولة.":"Cannot reach the local ALI-QX server. Start server.mjs and try again.","QX Core متصل · لا توجد تبعيات خارجية":"QX Core connected · no external dependencies","خادم API غير متصل · شغّل server.mjs":"API server disconnected · start server.mjs",
  "هذه الوحدة ضمن خريطة المنتج المعتمدة، ولم يتم ربط وظائفها بعد. لن نعرض عناصر شكلية على أنها وظائف مكتملة.":"This module is part of the approved product map, but its functions are not connected yet. Placeholder elements will not be presented as completed features.","قيد التنفيذ — غير متصلة":"In progress — not connected",
  "إنشاء المشروع سيتاح بعد تنفيذ نموذج المشروع والتخزين.":"Project creation will be available after the project model and storage are implemented.",
  "المشاريع المتاحة في مساحة العمل":"Projects available in this workspace","اسم المشروع":"Project name","وصف المشروع (اختياري)":"Project description (optional)","إنشاء مشروع جديد":"Create new project","فتح المشروع":"Open project","تصدير المشروع":"Export project","حذف المشروع":"Delete project","لا توجد مشاريع محفوظة بعد":"No saved projects yet","جارٍ تحميل المشاريع…":"Loading projects…","تعذر تحميل المشاريع":"Could not load projects","تم إنشاء المشروع":"Project created","تم حذف المشروع":"Project deleted","تأكيد حذف المشروع؟ لا يمكن التراجع عن هذا الإجراء.":"Delete this project? This action cannot be undone.","هل تريد استعادة هذا الإصدار؟ سيبقى الإصدار الحالي محفوظاً في السجل.":"Restore this revision? The current revision will remain in history.","حفظ المشروع":"Save project","استعادة إصدار":"Restore revision","الإصدارات السابقة":"Previous revisions","اختر إصداراً":"Choose a revision","تم حفظ المشروع":"Project saved","تمت استعادة الإصدار":"Revision restored","تعارض في الإصدار؛ أعد تحميل المشروع قبل الحفظ.":"Revision conflict; reload the project before saving.","التخزين غير مهيأ بعد":"Persistence is not configured yet","تعذر الاتصال بالتخزين":"Could not connect to project storage","تعذر التصدير":"Could not export project","المشروع غير موجود":"Project not found","الإصدار المطلوب غير موجود":"Requested revision was not found","اسم المشروع مطلوب":"Project name is required","المشروع":"Project","الإصدار الحالي":"Current revision","تحميل الملفات…":"Loading files…","لا توجد ملفات محفوظة في هذا المشروع":"No files saved in this project",
  "استيراد نسخة احتياطية":"Import backup","ملف النسخة الاحتياطية":"Backup file",
  "حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح.":"Backup file exceeds the allowed size.",
  "سيُنشأ مشروع جديد دون استبدال أي مشروع موجود. سيتم استيراد الملفات الحالية فقط، وليس تاريخ الإصدارات القديم. متابعة؟":"A new project will be created without replacing existing projects. Only current files will be imported, not historical revision contents. Continue?",
  "تم استيراد المشروع كنسخة جديدة":"Project imported as a new copy",
  "ملف النسخة الاحتياطية ليس JSON صالحاً.":"Backup file is not valid JSON.",
  "يوجد مشروع بالاسم نفسه؛ غيّر اسم النسخة أو المشروع الحالي ثم أعد المحاولة.":"A project with the same name already exists; rename the backup or existing project and try again.",
  "ملف النسخة الاحتياطية غير صالح أو يحتوي بيانات غير آمنة.":"Backup file is invalid or contains unsafe data."
};
const currentLanguage = () => document.documentElement.lang === "en" ? "en" : "ar";
const tr = (value) => currentLanguage() === "en" ? (translations[value] || value) : value;
function applyLanguage(language) {
  const selected = language === "en" ? "en" : "ar";
  document.documentElement.lang = selected;
  document.documentElement.dir = selected === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    node.textContent = selected === "en" ? (translations[node.dataset.i18n] || node.dataset.i18n) : node.dataset.i18n;
  });
  document.querySelectorAll("[data-i18n-aria-label]").forEach((node) => {
    const key = node.dataset.i18nAriaLabel;
    node.setAttribute("aria-label", selected === "en" ? (translations[key] || key) : key);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((node) => {
    const key = node.dataset.i18nTitle;
    node.setAttribute("title", selected === "en" ? (translations[key] || key) : key);
  });
  document.title = selected === "en" ? "ALI-QX | Workspace" : "ALI-QX | مساحة العمل";
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content = selected === "en" ? "ALI-QX — Engineering workspace for the QX language" : "ALI-QX — بيئة العمل الهندسية للغة QX";
  const toggle = document.querySelector("#languageToggle");
  if (toggle) { toggle.textContent = selected === "en" ? "العربية" : "English"; toggle.setAttribute("aria-label", selected === "en" ? "Switch language to Arabic" : "تغيير اللغة إلى الإنجليزية"); }
  try { localStorage.setItem("ali-qx-language", selected); } catch {}
}

const pageNames = {
  dashboard: "لوحة التحكم", projects: "المشاريع", workspace: "المحرر",
  core: "نواة QX", build: "مركز البناء", tools: "الأدوات",
  library: "المكتبة", integrations: "التكاملات", security: "الأمان والصلاحيات",
  settings: "الإعدادات"
};

const pageContent = document.querySelector("#pageContent");
const breadcrumb = document.querySelector("#breadcrumbCurrent");
const sidebar = document.querySelector("#sidebar");
const toastRegion = document.querySelector("#toastRegion");
let activeProjectId = null;
let activeProject = null;
let activeProjectFiles = [];
let activeFilePath = "main.qx";
let skipNextHashChange = false;

function notify(message) {
  toastRegion.replaceChildren();
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 2800);
}


function setRouteHash(route) {
  if (window.location.hash.slice(1) === route) return;
  skipNextHashChange = true;
  window.location.hash = route;
}

function makeNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function persistenceMessage(error) {
  if (error?.code === "PERSISTENCE_NOT_CONFIGURED") return tr("التخزين غير مهيأ بعد");
  if (error?.code === "REVISION_CONFLICT") return tr("تعارض في الإصدار؛ أعد تحميل المشروع قبل الحفظ.");
  if (error?.code === "PROJECT_NOT_FOUND") return tr("المشروع غير موجود أو لا تملك صلاحية الوصول إليه");
  if (error?.code === "PROJECT_NAME_CONFLICT") return tr("يوجد مشروع بالاسم نفسه؛ غيّر اسم النسخة أو المشروع الحالي ثم أعد المحاولة.");
  if (error?.code === "INVALID_PROJECT_EXPORT") return tr("ملف النسخة الاحتياطية غير صالح أو يحتوي بيانات غير آمنة.");
  if (error?.code === "REVISION_NOT_FOUND") return tr("الإصدار المطلوب غير موجود");
  return tr("تعذر الاتصال بالتخزين");
}

async function initializeDashboard() {
  const count = document.querySelector("#dashboardProjectCount");
  const coreStatus = document.querySelector("#dashboardCoreStatus");
  const coreDetail = document.querySelector("#dashboardCoreDetail");
  const backendState = document.querySelector("#dashboardBackendState");
  const backendDetail = document.querySelector("#dashboardBackendDetail");
  const storageState = document.querySelector("#dashboardStorageState");
  const storageDetail = document.querySelector("#dashboardStorageDetail");
  const recentPanel = document.querySelector(".project-panel .empty-state");

  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    if (!response.ok) throw new Error("LOCAL_SERVER_UNAVAILABLE");
    const health = await response.json();
    const available = health.qxCore === "available";
    if (coreStatus) coreStatus.textContent = tr(available ? "متاح" : "غير متاح");
    if (coreDetail) coreDetail.textContent = tr(available ? "خادم QX المحلي متصل" : "خادم QX المحلي غير متاح");
    if (backendState) {
      backendState.textContent = tr(available ? "متاح" : "غير متاح");
      backendState.className = "state " + (available ? "state-ready" : "state-off");
    }
    if (backendDetail) backendDetail.textContent = tr(available ? "خدمة البناء المحلية جاهزة" : "تعذر الاتصال بخدمة البناء");
    const localStorageReady = health.persistence === "local" && health.workspace === "owner-device";
    if (storageState) {
      storageState.textContent = tr(localStorageReady ? "متاح" : "غير متاح");
      storageState.className = "state " + (localStorageReady ? "state-ready" : "state-off");
    }
    if (storageDetail) storageDetail.textContent = tr(localStorageReady ? "التخزين المحلي نشط" : "التخزين غير متاح");
  } catch {
    if (coreStatus) coreStatus.textContent = tr("غير متاح");
    if (coreDetail) coreDetail.textContent = tr("تعذر الاتصال بالخادم المحلي");
    if (backendState) {
      backendState.textContent = tr("غير متاح");
      backendState.className = "state state-off";
    }
    if (backendDetail) backendDetail.textContent = tr("تعذر الاتصال بالخادم المحلي");
    if (storageState) {
      storageState.textContent = tr("غير متاح");
      storageState.className = "state state-off";
    }
    if (storageDetail) storageDetail.textContent = tr("التخزين غير متاح");
    if (count) count.textContent = "—";
    if (recentPanel) recentPanel.querySelector("p")?.replaceChildren(document.createTextNode(tr("تعذر قراءة المشاريع المحلية")));
    return;
  }

  try {
    const projects = await persistenceClient.listProjects();
    if (count) count.textContent = String(projects.length);
    if (!recentPanel || !projects.length) {
      if (recentPanel && !projects.length) {
        const title = recentPanel.querySelector("b");
        const description = recentPanel.querySelector("p");
        if (title) title.textContent = tr("لا توجد مشاريع محلية بعد");
        if (description) description.textContent = tr("يمكنك إنشاء مشروع جديد للبدء.");
      }
      return;
    }
    const list = makeNode("div", "dashboard-recent-projects");
    for (const project of projects.slice(0, 4)) {
      const row = makeNode("div", "dashboard-recent-project");
      const info = makeNode("div", "dashboard-recent-info");
      info.append(
        makeNode("b", "", project.name),
        makeNode("small", "", tr("الإصدار الحالي") + ": " + project.revision)
      );
      const open = makeNode("button", "button button-secondary", tr("افتح المشروع"));
      open.type = "button";
      open.addEventListener("click", () => showView("workspace", project.id));
      row.append(info, open);
      list.append(row);
    }
    recentPanel.replaceWith(list);
  } catch {
    if (count) count.textContent = "—";
    if (recentPanel) recentPanel.querySelector("p")?.replaceChildren(document.createTextNode(tr("تعذر قراءة المشاريع المحلية")));
  }
}

function renderProjects() {
  pageContent.replaceChildren();
  const heading = makeNode("div", "workspace-heading");
  heading.append(
    makeNode("div", "eyebrow", "ALI-QX / PROJECTS"),
    makeNode("h1", "workspace-title", tr("المشاريع المتاحة في مساحة العمل")),
    makeNode("p", "muted", tr("المشاريع المتاحة في مساحة العمل"))
  );

  const createPanel = makeNode("section", "panel persistence-create-panel");
  createPanel.append(makeNode("h2", "", tr("إنشاء مشروع جديد")));
  const importInput = makeNode("input", "persistence-import-input");
  importInput.type = "file";
  importInput.accept = ".aliqx.json,application/json,.json";
  importInput.hidden = true;
  importInput.setAttribute("aria-label", tr("ملف النسخة الاحتياطية"));
  const importButton = makeNode("button", "button button-secondary", tr("استيراد نسخة احتياطية"));
  importButton.type = "button";
  importButton.addEventListener("click", () => importInput.click());
  importInput.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    if (file.size > 64 * 1024 * 1024) {
      notify(tr("حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح."));
      importInput.value = "";
      return;
    }
    if (!window.confirm(tr("سيُنشأ مشروع جديد دون استبدال أي مشروع موجود. سيتم استيراد الملفات الحالية فقط، وليس تاريخ الإصدارات القديم. متابعة؟"))) {
      importInput.value = "";
      return;
    }
    importButton.disabled = true;
    try {
      const exported = JSON.parse(await file.text());
      const result = await persistenceClient.importProject(exported);
      notify(tr("تم استيراد المشروع كنسخة جديدة") + " · " + result.project.name);
      await loadProjects();
    } catch (error) {
      if (error instanceof SyntaxError) notify(tr("ملف النسخة الاحتياطية ليس JSON صالحاً."));
      else notify(persistenceMessage(error));
    } finally {
      importButton.disabled = false;
      importInput.value = "";
    }
  });
  createPanel.append(importButton, importInput);
  const form = makeNode("form", "persistence-create-form");
  const name = makeNode("input", "persistence-input");
  name.type = "text";
  name.maxLength = 120;
  name.required = true;
  name.placeholder = tr("اسم المشروع");
  name.setAttribute("aria-label", tr("اسم المشروع"));
  const description = makeNode("textarea", "persistence-input");
  description.maxLength = 2000;
  description.rows = 2;
  description.placeholder = tr("وصف المشروع (اختياري)");
  description.setAttribute("aria-label", tr("وصف المشروع (اختياري)"));
  const submit = makeNode("button", "button button-primary", tr("إنشاء مشروع جديد"));
  submit.type = "submit";
  form.append(name, description, submit);
  createPanel.append(form);

  const listPanel = makeNode("section", "panel persistence-list-panel");
  const listHeading = makeNode("div", "panel-heading");
  listHeading.append(makeNode("h2", "", tr("المشاريع")), makeNode("span", "live-label", tr("مشاريعك المحفوظة")));
  const list = makeNode("div", "persistence-project-list", tr("جارٍ تحميل المشاريع…"));
  list.setAttribute("aria-live", "polite");
  listPanel.append(listHeading, list);
  pageContent.append(heading, createPanel, listPanel);

  async function loadProjects() {
    list.replaceChildren(makeNode("p", "muted", tr("جارٍ تحميل المشاريع…")));
    try {
      const projects = await persistenceClient.listProjects();
      list.replaceChildren();
      if (!projects.length) {
        list.append(makeNode("div", "empty-state", tr("لا توجد مشاريع محفوظة بعد")));
        return;
      }
      for (const project of projects) {
        const card = makeNode("article", "persistence-project-card");
        const details = makeNode("div", "persistence-project-details");
        details.append(
          makeNode("h3", "", project.name),
          makeNode("p", "muted", project.description || ""),
          makeNode("small", "", tr("الإصدار الحالي") + ": " + project.revision),
          makeNode("small", "project-status-label", tr(project.status === "archived" ? "مؤرشف" : "نشط"))
        );
        const actions = makeNode("div", "persistence-project-actions");
        const open = makeNode("button", "button button-primary", tr("فتح المشروع"));
        open.type = "button";
        open.addEventListener("click", () => showView("workspace", project.id));
        const renameButton = makeNode("button", "button button-secondary", tr("إعادة تسمية"));
        renameButton.type = "button";
        const renameForm = makeNode("form", "persistence-rename-form");
        renameForm.hidden = true;
        const renameInput = makeNode("input", "persistence-input");
        renameInput.type = "text";
        renameInput.maxLength = 120;
        renameInput.required = true;
        renameInput.value = project.name;
        renameInput.setAttribute("aria-label", tr("اسم المشروع"));
        const renameSave = makeNode("button", "button button-primary", tr("حفظ الاسم"));
        renameSave.type = "submit";
        const renameCancel = makeNode("button", "button button-secondary", tr("إلغاء"));
        renameCancel.type = "button";
        renameCancel.addEventListener("click", () => {
          renameForm.hidden = true;
          renameButton.hidden = false;
          renameInput.value = project.name;
        });
        renameForm.append(renameInput, renameSave, renameCancel);
        renameButton.addEventListener("click", () => {
          renameInput.value = project.name;
          renameForm.hidden = false;
          renameButton.hidden = true;
          renameInput.focus();
          renameInput.select();
        });
        renameForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          const nextName = renameInput.value.trim();
          if (!nextName) {
            notify(tr("اسم المشروع مطلوب"));
            renameInput.focus();
            return;
          }
          if (nextName === project.name) {
            renameForm.hidden = true;
            renameButton.hidden = false;
            return;
          }
          renameSave.disabled = true;
          try {
            await persistenceClient.updateProject(project.id, {
              name: nextName,
              expectedRevision: project.revision
            });
            notify(tr("تم تحديث اسم المشروع"));
            await loadProjects();
          } catch (error) {
            notify(persistenceMessage(error));
            renameSave.disabled = false;
          }
        });
        details.append(renameForm);
        const archiveButton = makeNode("button", "button button-secondary",
          tr(project.status === "archived" ? "استعادة المشروع" : "أرشفة المشروع"));
        archiveButton.type = "button";
        archiveButton.addEventListener("click", async () => {
          archiveButton.disabled = true;
          try {
            await persistenceClient.updateProject(project.id, {
              status: project.status === "archived" ? "active" : "archived",
              expectedRevision: project.revision
            });
            notify(tr("تم تحديث حالة المشروع"));
            await loadProjects();
          } catch (error) {
            notify(persistenceMessage(error));
            archiveButton.disabled = false;
          }
        });
        const exportButton = makeNode("button", "button button-secondary", tr("تصدير المشروع"));
        exportButton.type = "button";
        exportButton.addEventListener("click", async () => {
          exportButton.disabled = true;
          try {
            const data = await persistenceClient.exportProject(project.id);
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = (project.name || "ali-qx-project").replace(/[^a-z0-9_-]+/gi, "-") + ".aliqx.json";
            anchor.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch {
            notify(tr("تعذر التصدير"));
          } finally {
            exportButton.disabled = false;
          }
        });
        const remove = makeNode("button", "button button-secondary", tr("حذف المشروع"));
        remove.type = "button";
        remove.addEventListener("click", async () => {
          if (!window.confirm(tr("تأكيد حذف المشروع؟ لا يمكن التراجع عن هذا الإجراء."))) return;
          remove.disabled = true;
          try {
            await persistenceClient.deleteProject(project.id, project.revision);
            notify(tr("تم حذف المشروع"));
            await loadProjects();
          } catch (error) {
            notify(persistenceMessage(error));
            remove.disabled = false;
          }
        });
        actions.append(open, renameButton, archiveButton, exportButton, remove);
        card.append(details, actions);
        list.append(card);
      }
    } catch (error) {
      list.replaceChildren(makeNode("p", "persistence-error", persistenceMessage(error)));
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!name.value.trim()) {
      notify(tr("اسم المشروع مطلوب"));
      name.focus();
      return;
    }
    submit.disabled = true;
    try {
      const project = await persistenceClient.createProject({
        name: name.value.trim(),
        description: description.value
      });
      notify(tr("تم إنشاء المشروع"));
      showView("workspace", project.id);
    } catch (error) {
      notify(persistenceMessage(error));
      submit.disabled = false;
    }
  });

  loadProjects();
}

function renderWorkspace(projectId = null) {
  activeProjectId = projectId;
  activeProject = null;
  activeProjectFiles = [];
  activeFilePath = "main.qx";
  pageContent.replaceChildren();
  const heading = makeNode("div", "workspace-heading");
  const workspaceTitle = makeNode("h1", "workspace-title", tr("محرر QX"));
  heading.append(
    makeNode("div", "eyebrow", "QX SOURCE WORKSPACE"),
    workspaceTitle,
    makeNode("p", "muted", tr("اكتب مصدر QX ثم اطلب بناء أصول Web عبر محرك QX الحالي."))
  );

  const workspace = makeNode("div", "workspace-layout");
  const filesPanel = makeNode("section", "panel workspace-files-panel");
  const filesHeading = makeNode("div", "workspace-panel-heading");
  const filesHeadingTitle = makeNode("b", "", tr("مستكشف الملفات"));
  const fileCount = makeNode("span", "workspace-panel-count", "QX");
  const fileCreateButton = makeNode("button", "text-button workspace-add-file", tr("＋ ملف جديد"));
  fileCreateButton.type = "button";
  fileCreateButton.disabled = !projectId;
  filesHeading.append(filesHeadingTitle, fileCount, fileCreateButton);
  const fileCreateForm = makeNode("form", "workspace-new-file-form");
  fileCreateForm.hidden = true;
  const fileCreateInput = makeNode("input", "persistence-input");
  fileCreateInput.type = "text";
  fileCreateInput.maxLength = 1024;
  fileCreateInput.placeholder = tr("مسار الملف");
  fileCreateInput.setAttribute("aria-label", tr("مسار الملف"));
  const fileCreateSubmit = makeNode("button", "button button-primary", tr("إنشاء ملف"));
  fileCreateSubmit.type = "submit";
  fileCreateForm.append(fileCreateInput, fileCreateSubmit);
  const fileTree = makeNode("div", "workspace-file-tree");
  const fileTreeHint = makeNode("p", "workspace-file-hint", projectId ? tr("تحميل الملفات…") : tr("احفظ مشروعاً لعرض ملفاته وإدارتها."));
  filesPanel.append(filesHeading, fileCreateForm, fileTree, fileTreeHint);
  const editorPanel = makeNode("section", "panel workspace-editor-panel");
  const editorTop = makeNode("div", "editor-toolbar");
  const fileLabel = makeNode("span", "editor-file-label", "main.qx");
  const languageLabel = makeNode("span", "editor-language-label", tr("QX V1"));
  editorTop.append(fileLabel, languageLabel);
  const editorTabs = makeNode("div", "editor-tabs");

  const editorSurface = makeNode("div", "editor-surface");
  const editorGutter = makeNode("div", "editor-gutter");
  editorGutter.setAttribute("aria-hidden", "true");
  const editor = makeNode("textarea", "qx-source-editor");
  editor.id = "qxSource";
  editor.dir = "ltr";
  editor.spellcheck = false;
  editor.setAttribute("aria-label", currentLanguage() === "en" ? "QX source editor" : "محرر مصدر QX");
  editor.value = 'DATA.CREATE(total, 4 + 5)';
  editorSurface.append(editorGutter, editor);
  const editorStatusBar = makeNode("div", "editor-statusbar");
  const editorPosition = makeNode("span", "editor-position", tr("السطر") + " 1, " + tr("العمود") + " 1");
  const editorCharacterCount = makeNode("span", "editor-character-count", tr("محرف") + ": " + editor.value.length);
  const editorSaveState = makeNode("span", "editor-save-state", tr("جاهز للتحليل والبناء"));
  editorStatusBar.append(editorPosition, editorCharacterCount, editorSaveState);

  const actions = makeNode("div", "editor-actions");
  const buildButton = makeNode("button", "button button-primary", tr("بناء مشروع Web"));
  buildButton.type = "button";
  buildButton.id = "qxBuildButton";
  const analyzeButton = makeNode("button", "button button-secondary", tr("تحليل QX"));
  analyzeButton.type = "button";
  analyzeButton.id = "qxAnalyzeButton";
  const saveButton = makeNode("button", "button button-secondary", tr("حفظ المشروع"));
  saveButton.type = "button";
  saveButton.disabled = !projectId;
  const revisionsSelect = makeNode("select", "persistence-revision-select");
  revisionsSelect.disabled = true;
  const revisionPlaceholder = makeNode("option", "", tr("اختر إصداراً"));
  revisionPlaceholder.value = "";
  revisionsSelect.append(revisionPlaceholder);
  const restoreButton = makeNode("button", "button button-secondary", tr("استعادة إصدار"));
  restoreButton.type = "button";
  restoreButton.disabled = true;
  const hint = makeNode("span", "editor-hint", tr("الحد الأقصى للمصدر 100,000 محرف"));
  actions.append(saveButton, revisionsSelect, restoreButton, hint, analyzeButton, buildButton);
  editorPanel.append(editorTop, editorTabs, editorSurface, editorStatusBar, actions);

  const resultPanel = makeNode("section", "panel build-result-panel");
  const resultHeading = makeNode("div", "panel-heading");
  resultHeading.append(
    makeNode("div", "", ""),
    makeNode("span", "live-label", currentLanguage() === "en" ? "Build result" : "نتيجة البناء")
  );
  resultHeading.firstChild.append(
    makeNode("h2", "", currentLanguage() === "en" ? "QX output" : "مخرجات QX"),
    makeNode("p", "", currentLanguage() === "en" ? "Analysis, compilation, QIR validation, and Web asset generation" : "التحليل والترجمة والتحقق من QIR وتوليد أصول Web")
  );
  const status = makeNode("div", "build-status", tr("بانتظار تشغيل عملية البناء."));
  status.id = "qxBuildStatus";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const diagnostics = makeNode("div", "build-diagnostics");
  diagnostics.id = "qxBuildDiagnostics";
  const artifacts = makeNode("div", "build-artifacts");
  artifacts.id = "qxBuildArtifacts";
  resultPanel.append(resultHeading, status, diagnostics, artifacts);

  const previewPanel = makeNode("section", "panel preview-panel");
  previewPanel.id = "qxPreviewPanel";
  previewPanel.hidden = true;
  const previewHeading = makeNode("div", "panel-heading");
  const previewHeadingText = makeNode("div", "");
  previewHeadingText.append(
    makeNode("h2", "", tr("معاينة المشروع")),
    makeNode("p", "preview-note", tr("المعاينة معزولة ولا يمكنها الوصول إلى الشبكة أو المنصة."))
  );
  previewHeading.append(previewHeadingText, makeNode("span", "live-label", tr("معاينة المشروع")));
  const previewFrame = makeNode("iframe", "qx-preview-frame");
  previewFrame.id = "qxPreviewFrame";
  previewFrame.setAttribute("sandbox", "allow-scripts");
  previewFrame.setAttribute("title", tr("معاينة مشروع QX الناتج"));
  previewFrame.setAttribute("referrerpolicy", "no-referrer");
  previewPanel.append(previewHeading, previewFrame);

  workspace.append(filesPanel, editorPanel, resultPanel);
  pageContent.append(heading, workspace, previewPanel);

  function updateEditorChrome() {
    const line = editor.value.slice(0, editor.selectionStart).split("\n");
    const lineNumber = line.length;
    const columnNumber = line[line.length - 1].length + 1;
    editorPosition.textContent = tr("السطر") + " " + lineNumber + ", " + tr("العمود") + " " + columnNumber;
    editorCharacterCount.textContent = tr("محرف") + ": " + editor.value.length;
    const dirty = activeProjectFiles.some((file) => file.dirty);
    editorSaveState.textContent = dirty ? tr("غير محفوظ") : tr("تم الحفظ");
    editorSaveState.classList.toggle("is-dirty", dirty);
    const lineCount = Math.max(1, editor.value.split("\n").length);
    editorGutter.replaceChildren();
    for (let number = 1; number <= lineCount; number += 1) {
      editorGutter.append(makeNode("span", "editor-line-number", String(number)));
    }
    editorGutter.scrollTop = editor.scrollTop;
  }

  function renderFileTree() {
    fileTree.replaceChildren();
    fileCount.textContent = String(activeProjectFiles.length);
    const paths = activeProjectFiles.map((file) => file.path).sort((left, right) => left.localeCompare(right));
    if (!paths.length) {
      fileTree.append(makeNode("p", "workspace-file-empty", projectId ? tr("لا توجد ملفات محفوظة في هذا المشروع") : tr("main.qx · ملف عمل مؤقت")));
      return;
    }
    for (const path of paths) {
      const button = makeNode("button", "workspace-file-item" + (path === activeFilePath ? " active" : ""));
      button.type = "button";
      const icon = makeNode("span", "workspace-file-icon", path.endsWith(".qx") ? "QX" : path.includes(".") ? "F" : "▰");
      const label = makeNode("span", "workspace-file-name", path);
      button.append(icon, label);
      if (activeProjectFiles.find((file) => file.path === path)?.dirty) button.classList.add("modified");
      button.addEventListener("click", () => selectFile(path));
      fileTree.append(button);
    }
  }

  function renderTabs() {
    editorTabs.replaceChildren();
    for (const file of activeProjectFiles) {
      const tab = makeNode("button", "editor-tab" + (file.path === activeFilePath ? " active" : ""), file.path);
      tab.type = "button";
      tab.dir = "ltr";
      tab.addEventListener("click", () => selectFile(file.path));
      editorTabs.append(tab);
    }
  }

  function selectFile(path) {
    const selected = activeProjectFiles.find((file) => file.path === path);
    if (!selected) return;
    activeFilePath = selected.path;
    editor.value = selected.content || "";
    fileLabel.textContent = selected.path;
    renderFileTree();
    renderTabs();
    updateEditorChrome();
  }

  fileCreateButton.addEventListener("click", () => {
    if (!projectId) {
      notify(tr("لا يمكن إنشاء ملف قبل فتح مشروع"));
      return;
    }
    fileCreateForm.hidden = !fileCreateForm.hidden;
    if (!fileCreateForm.hidden) fileCreateInput.focus();
  });

  fileCreateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const path = fileCreateInput.value.trim();
    const segments = path.split("/");
    const valid = path.length > 0 && path.length <= 1024 &&
      /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(path) &&
      segments.every((segment) => segment !== "." && segment !== "..");
    if (!valid) {
      notify(tr("اسم ملف غير صالح"));
      fileCreateInput.focus();
      return;
    }
    if (activeProjectFiles.some((file) => file.path === path)) {
      notify(tr("الملف موجود مسبقاً"));
      fileCreateInput.focus();
      return;
    }
    activeProjectFiles.push({ path, content: "", dirty: true });
    selectFile(path);
    fileCreateInput.value = "";
    fileCreateForm.hidden = true;
    saveButton.disabled = !activeProject;
    updateEditorChrome();
    notify(tr("تمت إضافة الملف؛ احفظ المشروع لتثبيته"));
  });

  renderFileTree();
  renderTabs();
  updateEditorChrome();

  async function refreshRevisionOptions() {
    if (!activeProject) return;
    try {
      const revisions = await persistenceClient.getRevisions(activeProject.id);
      revisionsSelect.replaceChildren();
      const placeholder = makeNode("option", "", tr("اختر إصداراً"));
      placeholder.value = "";
      revisionsSelect.append(placeholder);
      for (const item of revisions) {
        const option = makeNode("option", "", tr("الإصدار الحالي") + " " + item.revision);
        option.value = String(item.revision);
        revisionsSelect.append(option);
      }
      revisionsSelect.disabled = false;
      restoreButton.disabled = true;
    } catch (error) {
      hint.textContent = persistenceMessage(error);
    }
  }

  async function loadProject() {
    if (!projectId) return;
    hint.textContent = tr("تحميل الملفات…");
    saveButton.disabled = true;
    try {
      activeProject = await persistenceClient.getProject(projectId);
      activeProjectFiles = (await persistenceClient.getFiles(projectId)).map((file) => ({ ...file, dirty: false }));
      if (!activeProject) throw Object.assign(new Error("PROJECT_NOT_FOUND"), { code: "PROJECT_NOT_FOUND" });
      const mainFile = activeProjectFiles.find((file) => file.path === "main.qx") ||
        activeProjectFiles.find((file) => file.path.endsWith(".qx"));
      activeFilePath = mainFile?.path || "main.qx";
      editor.value = mainFile?.content || "";
      fileLabel.textContent = activeFilePath;
      fileTreeHint.textContent = activeProjectFiles.length + " " + (currentLanguage() === "en" ? "files" : "ملفات");
      renderFileTree();
      renderTabs();
      updateEditorChrome();
      workspaceTitle.textContent = activeProject.name;
      hint.textContent = tr("الإصدار الحالي") + ": " + activeProject.revision;
      saveButton.disabled = false;
      await refreshRevisionOptions();
    } catch (error) {
      hint.textContent = persistenceMessage(error);
      editor.disabled = true;
      saveButton.disabled = true;
    }
  }

  editor.addEventListener("input", () => {
    const selected = activeProjectFiles.find((file) => file.path === activeFilePath);
    if (selected) {
      selected.content = editor.value;
      selected.dirty = true;
    }
    saveButton.disabled = !activeProject;
    renderFileTree();
    updateEditorChrome();
  });
  for (const eventName of ["click", "keyup", "select"]) {
    editor.addEventListener(eventName, updateEditorChrome);
  }
  editor.addEventListener("scroll", () => {
    editorGutter.scrollTop = editor.scrollTop;
  });

  editor.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (!saveButton.disabled) saveButton.click();
    }
  });

  saveButton.addEventListener("click", async () => {
    if (!activeProject) return;
    saveButton.disabled = true;
    try {
      const files = activeProjectFiles.filter((file) => file.path !== activeFilePath);
      files.push({ path: activeFilePath, content: editor.value });
      const result = await persistenceClient.saveFiles(activeProject.id, {
        expectedRevision: activeProject.revision,
        files
      });
      activeProject = result.project;
      activeProjectFiles = result.files.map((file) => ({ ...file, dirty: false }));
      renderFileTree();
      renderTabs();
      updateEditorChrome();
      hint.textContent = tr("الإصدار الحالي") + ": " + activeProject.revision;
      await refreshRevisionOptions();
      notify(tr("تم حفظ المشروع"));
    } catch (error) {
      notify(persistenceMessage(error));
    } finally {
      saveButton.disabled = false;
    }
  });

  revisionsSelect.addEventListener("change", () => {
    restoreButton.disabled = !revisionsSelect.value || !activeProject;
  });

  restoreButton.addEventListener("click", async () => {
    if (!activeProject || !revisionsSelect.value) return;
    if (!window.confirm(tr("هل تريد استعادة هذا الإصدار؟ سيبقى الإصدار الحالي محفوظاً في السجل."))) return;
    restoreButton.disabled = true;
    try {
      activeProject = await persistenceClient.restoreRevision(
        activeProject.id,
        Number(revisionsSelect.value),
        activeProject.revision
      );
      activeProjectFiles = (await persistenceClient.getFiles(activeProject.id)).map((file) => ({ ...file, dirty: false }));
      const mainFile = activeProjectFiles.find((file) => file.path === activeFilePath) ||
        activeProjectFiles.find((file) => file.path.endsWith(".qx"));
      activeFilePath = mainFile?.path || "main.qx";
      fileLabel.textContent = activeFilePath;
      editor.value = mainFile?.content || "";
      renderFileTree();
      renderTabs();
      updateEditorChrome();
      hint.textContent = tr("الإصدار الحالي") + ": " + activeProject.revision;
      await refreshRevisionOptions();
      notify(tr("تمت استعادة الإصدار"));
    } catch (error) {
      notify(persistenceMessage(error));
    } finally {
      restoreButton.disabled = !revisionsSelect.value || !activeProject;
    }
  });

  loadProject();

  analyzeButton.addEventListener("click", async () => {
    analyzeButton.disabled = true;
    analyzeButton.textContent = tr("جارٍ التحليل…");
    status.className = "build-status pending";
    status.textContent = tr("يتم تحليل البنية والدلالات والتحقق من QIR.");
    diagnostics.replaceChildren();
    artifacts.replaceChildren();
    previewPanel.hidden = true;
    previewFrame.removeAttribute("srcdoc");
    try {
      const response = await fetch("/api/qx/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: editor.value })
      });
      const result = await response.json();
      if (!response.ok) {
        status.className = "build-status error";
        status.textContent = tr("فشل التحليل") + (result.phase ? " · " + tr(result.phase === "parse" ? "تحليل المحلل" : result.phase === "semantic" ? "التحليل الدلالي" : "التحقق من QIR") : "");
        for (const diagnostic of result.diagnostics || []) {
          const item = makeNode("div", "diagnostic-item");
          const location = diagnostic.location
            ? " · " + tr("موقع الخطأ") + ": " + diagnostic.location.line + ":" + diagnostic.location.column
            : "";
          item.append(
            makeNode("b", "", diagnostic.code || "QX_DIAGNOSTIC"),
            makeNode("span", "", (diagnostic.message || tr("تفاصيل التشخيص غير متاحة")) + location)
          );
          diagnostics.append(item);
        }
        return;
      }
      status.className = "build-status success";
      status.textContent = tr("نجح تحليل QX والتحقق من QIR.");
      const metrics = [
        [tr("عدد العبارات"), result.syntax?.topLevelStatements ?? 0],
        [tr("أنواع العبارات"), (result.syntax?.statementTypes || []).join(", ") || "—"],
        [tr("عدد الرموز"), result.semantic?.symbols?.length ?? 0],
        [tr("عدد الدوال"), result.semantic?.functions?.length ?? 0],
        [tr("عدد الوحدات"), result.semantic?.moduleCount ?? 0],
        [tr("عدد المكونات"), result.semantic?.componentCount ?? 0],
        [tr("عدد الأحداث"), result.semantic?.eventCount ?? 0],
        [tr("عدد المشغلات"), result.semantic?.triggerCount ?? 0],
        [tr("إصدار QIR"), result.qir?.version || "—"],
        [tr("دوال QIR"), result.qir?.functionCount ?? 0],
        [tr("عدد المتغيرات العامة"), result.qir?.globalCount ?? 0],
        [tr("عدد التعليمات"), result.qir?.instructionCount ?? 0]
      ];
      for (const [label, value] of metrics) {
        const row = makeNode("div", "artifact-row");
        row.append(makeNode("span", "artifact-name", label), makeNode("strong", "analysis-metric", String(value)));
        artifacts.append(row);
      }
    } catch {
      status.className = "build-status error";
      status.textContent = tr("تعذّر الوصول إلى خادم ALI-QX المحلي. شغّل server.mjs ثم أعد المحاولة.");
    } finally {
      analyzeButton.disabled = false;
      analyzeButton.textContent = tr("تحليل QX");
    }
  });

  buildButton.addEventListener("click", async () => {
    buildButton.disabled = true;
    buildButton.textContent = tr("جارٍ البناء…");
    status.className = "build-status pending";
    status.textContent = tr("يتم إرسال المصدر إلى QX Core والتحقق منه.");
    diagnostics.replaceChildren();
    artifacts.replaceChildren();
    previewPanel.hidden = true;
    previewFrame.removeAttribute("srcdoc");

    try {
      const response = await fetch("/api/qx/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: editor.value, title: "ALI-QX Web Project" })
      });
      const result = await response.json();
      if (!response.ok) {
        previewPanel.hidden = true;
        previewFrame.removeAttribute("srcdoc");
        status.className = "build-status error";
        status.textContent = result.message || result.error || tr("فشل البناء.");
        if (Array.isArray(result.diagnostics)) {
          for (const diagnostic of result.diagnostics) {
            const item = makeNode("div", "diagnostic-item");
            item.append(
              makeNode("b", "", diagnostic.code || "QX_DIAGNOSTIC"),
              makeNode("span", "", diagnostic.message || tr("تفاصيل التشخيص غير متاحة"))
            );
            diagnostics.append(item);
          }
        }
        return;
      }

      status.className = "build-status success";
      status.textContent = tr("نجح بناء أصول Web والتحقق من QIR.");
      try {
        previewFrame.srcdoc = createSandboxedPreviewDocument(result.files?.["index.html"], result.files?.["styles.css"], result.files?.["app.js"]);
        previewPanel.hidden = false;
      } catch {
        previewFrame.removeAttribute("srcdoc");
        status.className = "build-status error";
        status.textContent = tr("تعذر إنشاء المعاينة الآمنة.");
        return;
      }
      artifacts.append(makeNode("p", "artifact-summary", tr("تم توليد 3 ملفات مستقلة. نزّلها إلى مجلد واحد للحفاظ على روابط الملفات.")));
      artifacts.append(makeNode("p", "artifact-summary", tr("بصمة المصدر SHA-256") + ": " + (result.metadata?.sourceDigest || "—")));
      for (const [filename, content] of Object.entries(result.files || {})) {
        const row = makeNode("div", "artifact-row");
        const name = makeNode("span", "artifact-name", filename);
        const download = makeNode("button", "button button-secondary artifact-download", tr("تنزيل"));
        download.type = "button";
        download.addEventListener("click", () => {
          const blob = new Blob([content], { type: filename.endsWith(".html") ? "text/html" : filename.endsWith(".css") ? "text/css" : "text/javascript" });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = filename;
          anchor.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        row.append(name, download);
        artifacts.append(row);
      }
    } catch {
      previewPanel.hidden = true;
      previewFrame.removeAttribute("srcdoc");
      status.className = "build-status error";
      status.textContent = tr("تعذّر الوصول إلى خادم ALI-QX المحلي. شغّل server.mjs ثم أعد المحاولة.");
    } finally {
      buildButton.disabled = false;
      buildButton.textContent = tr("بناء مشروع Web");
    }
  });

  fetch("/api/health").then((response) => {
    if (!response.ok) throw new Error("API unavailable");
    return response.json();
  }).then((health) => {
    if (health.qxCore !== "available") throw new Error("QX Core unavailable");
    if (!activeProject) hint.textContent = tr("QX Core متصل · لا توجد تبعيات خارجية");
  }).catch(() => {
    if (!activeProject) hint.textContent = tr("خادم API غير متصل · شغّل server.mjs");
  });
}

const moduleCatalog = {
  core: {
    eyebrow: "QX CORE / LANGUAGE ENGINE",
    summary: "نواة اللغة",
    cards: [
      ["المحلل والتحليل الدلالي", "متصل محلياً", "ready", "تحليل مصدر QX وعرض أخطاء الصياغة والتحليل"],
      ["QIR وبيئة التنفيذ", "متصل محلياً", "ready", "توليد QIR والتحقق من سلامته قبل البناء"],
      ["الرموز وUnicode", "متصل محلياً", "ready", "تحليل الرموز الهندسية ودعم Unicode ضمن النواة"]
    ],
    action: "workspace",
    actionLabel: "فتح المحلل"
  },
  build: {
    eyebrow: "BUILD / TARGETS / ARTIFACTS",
    summary: "مركز البناء",
    cards: [
      ["بناء Web", "متصل محلياً", "ready", "توليد الأصول والمعاينة المعزولة", "qx.web-build"],
      ["منسق البناء", "موجود في المحرك · غير موصول بالواجهة", "partial", "تنسيق مراحل البناء ومخرجاتها", "qx.build-orchestrator"],
      ["هدف Android", "غير موصول بالمضيف المحلي", "off", "بناء APK يحتاج مضيف Android محلياً", "qx.android-build"]
    ],
    action: "workspace"
  },
  tools: {
    eyebrow: "QUALITY / DIAGNOSTICS / REPAIR",
    summary: "الاختبارات",
    cards: [
      ["تحليل المصدر", "متصل محلياً", "ready", "فحص الصياغة والتحليل الدلالي والتحقق من QIR", "qx.analysis"],
      ["التشخيص", "متصل محلياً", "ready", "عرض أخطاء QX مع رمز الخطأ وموقعه", "qx.diagnostics"],
      ["مشغل الاختبارات الذكي", "موجود في المحرك · غير موصول بالواجهة", "partial", "محرك الاختبارات موجود لكن لا يوجد مضيف اختبارات متصل بالواجهة", "qx.smart-tests"],
      ["الإصلاح المعتمد", "موجود في المحرك · غير موصول بالواجهة", "partial", "مسار الإصلاح يحتاج موافقة المالك وربط دورة التنفيذ والتحقق", "qx.approved-repair"]
    ],
    action: "workspace",
    actionLabel: "فتح أدوات التشخيص"
  },
  library: {
    eyebrow: "PROJECTS / FILES / DELIVERY",
    summary: "المشاريع والملفات",
    cards: [
      ["التخزين المحلي", "متصل محلياً", "ready"],
      ["تصدير المشروع", "متصل محلياً", "ready"],
      ["قوالب المشروع", "موجود في المحرك · غير موصول بالواجهة", "partial", "مولد مصادر المشروع"]
    ],
    action: "projects"
  },
  integrations: {
    eyebrow: "MCP / LOCAL PROVIDERS",
    summary: "تكاملات محلية",
    cards: [
      ["خادم MCP", "موجود في المحرك · غير موصول بالواجهة", "partial"],
      ["موفّرات الأدوات", "غير موصول بالمضيف المحلي", "off"]
    ]
  },
  security: {
    eyebrow: "LOCAL SECURITY / BOUNDARIES",
    summary: "أمان التشغيل المحلي",
    cards: [
      ["ربط loopback فقط", "متصل محلياً", "ready"],
      ["فحص المصدر", "متصل محلياً", "ready"],
      ["سياسة المتصفح", "متصل محلياً", "ready"],
      ["الحسابات وتسجيل الدخول غير مطلوبين في المرحلة الشخصية", "مؤجل لمرحلة النشر العام", "deferred"]
    ]
  },
  settings: {
    eyebrow: "PREFERENCES / LOCAL CONFIGURATION",
    summary: "اللغة والمظهر",
    cards: [
      ["تبديل العربية والإنجليزية", "متاح في النسخة الشخصية", "ready"],
      ["المظهر الفاتح المعتمد", "متاح في النسخة الشخصية", "ready"],
      ["مجلد البيانات المحلي", "مضبوط من إعداد تشغيل الخادم", "partial"]
    ]
  }
};

function renderModulePage(view) {
  const definition = moduleCatalog[view];
  if (!definition) return;
  pageContent.replaceChildren();
  const heading = makeNode("div", "workspace-heading");
  heading.append(
    makeNode("div", "eyebrow", definition.eyebrow),
    makeNode("h1", "workspace-title", tr(pageNames[view])),
    makeNode("p", "muted", tr("كل بطاقة تعرض حالة حقيقية: متصل، موجود بالمحرك وغير موصول، أو مؤجل."))
  );
  const summary = makeNode("div", "module-summary panel");
  summary.append(
    makeNode("span", "module-summary-mark", "QX"),
    makeNode("div", "", tr(definition.summary))
  );
  const grid = makeNode("div", "capability-grid");
  for (const [name, status, kind, detail, capabilityId] of definition.cards) {
    const card = makeNode("article", "panel capability-card");
    if (capabilityId) card.dataset.capabilityId = capabilityId;
    const top = makeNode("div", "capability-card-top");
    const statusClass = kind === "ready" ? "state-ready" : kind === "off" ? "state-off" : kind === "deferred" ? "state-deferred" : "state-pending";
    top.append(makeNode("span", "capability-mark", "QX"), makeNode("span", "state " + statusClass, tr(status)));
    card.append(top, makeNode("h2", "", tr(name)));
    if (detail) card.append(makeNode("p", "muted", tr(detail)));
    card.append(makeNode("small", "capability-owner", tr(kind === "ready" ? "جاهز" : kind === "off" ? "غير موصول بعد" : kind === "deferred" ? "تأجيل متعمد" : "ملفات المحرك موجودة؛ ربط الواجهة قيد التنفيذ")));
    grid.append(card);
  }
  pageContent.append(heading, summary, grid);
  const liveCards = [...grid.querySelectorAll("[data-capability-id]")];
  if (liveCards.length) {
    fetch("/api/capabilities", { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error("CAPABILITY_REGISTRY_UNAVAILABLE");
      return response.json();
    }).then((registry) => {
      const byId = new Map((registry.capabilities || []).map((item) => [item.id, item]));
      const states = {
        available: ["متصل محلياً", "ready", "جاهز"],
        engine_only: ["موجود في المحرك · غير موصول بالواجهة", "pending", "ملفات المحرك موجودة؛ ربط الواجهة قيد التنفيذ"],
        host_unavailable: ["غير موصول بالمضيف المحلي", "off", "غير موصول بعد"],
        deferred: ["مؤجل لمرحلة النشر العام", "deferred", "تأجيل متعمد"]
      };
      for (const card of liveCards) {
        if (!card.isConnected) continue;
        const capability = byId.get(card.dataset.capabilityId);
        const state = capability && states[capability.state];
        if (!state) continue;
        const badge = card.querySelector(".state");
        const owner = card.querySelector(".capability-owner");
        if (badge) {
          badge.textContent = tr(state[0]);
          badge.className = "state " + (state[1] === "ready" ? "state-ready" :
            state[1] === "off" ? "state-off" : state[1] === "deferred" ? "state-deferred" : "state-pending");
        }
        if (owner) owner.textContent = tr(state[2]);
      }
    }).catch(() => {
      for (const card of liveCards) {
        const badge = card.querySelector(".state");
        const owner = card.querySelector(".capability-owner");
        if (badge) {
          badge.textContent = tr("غير متاح");
          badge.className = "state state-off";
        }
        if (owner) owner.textContent = tr("تعذر قراءة سجل القدرات المحلي");
      }
    });
  }
  if (definition.action) {
    const actions = makeNode("div", "module-actions");
    const button = makeNode("button", "button button-primary", tr(definition.actionLabel || (definition.action === "workspace" ? "افتح المحرر" : "إدارة المشاريع")));
    button.type = "button";
    button.addEventListener("click", () => showView(definition.action));
    actions.append(button);
    pageContent.append(actions);
  }
}

function showView(view, projectId = null) {
  const title = tr(pageNames[view] || pageNames.dashboard);
  breadcrumb.textContent = title;
  document.querySelectorAll("[data-view]").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  sidebar.classList.remove("open");

  if (view === "dashboard") {
    setRouteHash("dashboard");
    window.location.reload();
    return;
  }
  if (view === "workspace") {
    renderWorkspace(projectId || activeProjectId);
    const route = activeProjectId ? "workspace/" + encodeURIComponent(activeProjectId) : "workspace";
    setRouteHash(route);
    return;
  }
  if (view === "projects") {
    renderProjects();
    setRouteHash(view);
    return;
  }

  renderModulePage(view);
  window.location.hash = view;
}

document.querySelectorAll("[data-view]").forEach((item) => {
  item.addEventListener("click", (event) => {
    event.preventDefault();
    showView(item.dataset.view);
  });
});

document.querySelector("#menuToggle")?.addEventListener("click", () => {
  sidebar.classList.toggle("open");
});

document.querySelector("#openWorkspace")?.addEventListener("click", () => showView("workspace"));
document.querySelector("#newProject")?.addEventListener("click", () => showView("projects"));
document.querySelector("#emptyCreateProject")?.addEventListener("click", () => showView("projects"));
function readRoute() {
  const [view, projectPart] = window.location.hash.slice(1).split("/");
  let projectId = null;
  try { projectId = projectPart ? decodeURIComponent(projectPart) : null; } catch {}
  return { view, projectId };
}

window.addEventListener("hashchange", () => {
  if (skipNextHashChange) {
    skipNextHashChange = false;
    return;
  }
  const { view, projectId } = readRoute();
  if (view === "dashboard") {
    window.location.reload();
  } else if (pageNames[view]) {
    showView(view, projectId || (view === "workspace" ? activeProjectId : null));
  }
});

const { view: initialView, projectId: initialProjectId } = readRoute();
if (pageNames[initialView] && initialView !== "dashboard") showView(initialView, initialProjectId);

document.querySelector("#languageToggle")?.addEventListener("click", () => {
  const next = currentLanguage() === "ar" ? "en" : "ar";
  applyLanguage(next);
  const { view, projectId } = readRoute();
  if (view === "workspace") renderWorkspace(projectId || activeProjectId);
  else if (view && view !== "dashboard" && pageNames[view]) showView(view, projectId);
});
let savedLanguage = "ar";
try { savedLanguage = localStorage.getItem("ali-qx-language") || "ar"; } catch {}
applyLanguage(savedLanguage);
if (!initialView || initialView === "dashboard") initializeDashboard();
if (savedLanguage === "en") {
  const { view: activeView, projectId } = readRoute();
  if (activeView && activeView !== "dashboard" && pageNames[activeView]) showView(activeView, projectId);
}
