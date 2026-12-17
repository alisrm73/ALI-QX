import { tokenize } from "./qx-core/lexer.js";
import { parse } from "./qx-core/parser.js";
import { analyze } from "./qx-core/semantic-analyzer.js";
import { lowerToQIR, validateQIR } from "./qx-core/qir.js";
import { runQIR } from "./qx-core/vm.js";
import { ENGINE_MANIFEST } from "./qx-core/engine-manifest.js";

const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const labels = {
  dashboard:"لوحة التحكم",projects:"المشاريع",workspace:"المحرر",language:"مختبر لغة QX",
  qir:"QIR وبيئة التشغيل",build:"مركز البناء",quality:"الاختبارات والجودة",
  diagnostics:"التشخيص",repair:"الإصلاح الموجّه",delivery:"التسليم والتصدير",
  integrations:"التكاملات وMCP",security:"الأمان والخصوصية",settings:"الإعدادات"
};
let projects = [];
let activeProject = null;
let lastCompiled = null;
let lastReport = null;

function toast(message) {
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  $("#toastRegion").append(node);
  window.setTimeout(() => node.remove(), 2600);
}
function parseBridge(value) {
  const result = JSON.parse(value);
  if (!result || result.ok !== true) throw new Error(result?.error || "تعذرت العملية المحلية");
  return result;
}
function showPage(name) {
  const page = labels[name] ? name : "dashboard";
  $$(".page-content").forEach(node => node.classList.toggle("active", node.dataset.page === page));
  $$(".nav-link").forEach(node => node.classList.toggle("active", node.dataset.pageLink === page));
  $("#breadcrumb").textContent = labels[page];
  $("#sidebar").classList.remove("open");
  $("#sidebarScrim").classList.remove("visible");
  if (page === "projects") renderProjects();
  if (page === "workspace") refreshEditorState();
}
function openProjectModal() {
  $("#projectModal").hidden = false;
  $("#projectName").value = "";
  $("#projectName").focus();
}
function closeProjectModal() { $("#projectModal").hidden = true; }
function loadProjects() {
  projects = JSON.parse(AndroidHost.listProjects());
  $("#projectCount").textContent = String(projects.length);
  renderProjects();
}
function renderProjects() {
  const root = $("#projectList");
  if (!root) return;
  root.replaceChildren();
  if (!projects.length) {
    const empty = document.createElement("div");
    empty.className = "tool-card";
    empty.innerHTML = "<h3>لا توجد مشاريع بعد</h3><p>أنشئ مشروعاً جديداً ليتم حفظه داخل مساحة التطبيق.</p>";
    const button = document.createElement("button");
    button.className = "button primary";
    button.textContent = "＋ مشروع جديد";
    button.addEventListener("click", openProjectModal);
    empty.append(button);
    root.append(empty);
    return;
  }
  for (const project of projects) {
    const card = document.createElement("article");
    card.className = "project-card";
    const icon = document.createElement("span");
    icon.className = "project-icon";
    icon.textContent = "▤";
    const info = document.createElement("span");
    info.className = "project-info";
    const name = document.createElement("b");
    name.textContent = project.title;
    const meta = document.createElement("small");
    meta.textContent = "main.qx · آخر تحديث " + new Date(project.updatedAt).toLocaleString("ar");
    info.append(name, meta);
    const open = document.createElement("button");
    open.className = "button secondary";
    open.textContent = "فتح المشروع";
    open.addEventListener("click", () => openProject(project.id));
    card.append(icon, info, open);
    root.append(card);
  }
}
function createProject(title) {
  const result = parseBridge(AndroidHost.createProject(title));
  activeProject = result.project;
  loadProjects();
  openProject(activeProject.id);
  toast("تم إنشاء المشروع وحفظه محلياً");
}
function openProject(id) {
  const project = projects.find(item => item.id === id);
  if (!project) throw new Error("المشروع غير موجود");
  const result = parseBridge(AndroidHost.readSource(id));
  activeProject = project;
  $("#sourceEditor").value = result.source;
  $("#sourceEditor").disabled = false;
  $("#saveSource").disabled = false;
  $("#analyzeSource").disabled = false;
  $("#runSource").disabled = false;
  $("#activeProjectLabel").textContent = project.title + " / main.qx";
  $("#saveState").textContent = "تم تحميل الملف";
  $("#fileTree").replaceChildren();
  const file = document.createElement("button");
  file.className = "file-entry";
  file.textContent = "◈  main.qx";
  $("#fileTree").append(file);
  lastCompiled = null;
  showPage("workspace");
}
function refreshEditorState() {
  const enabled = Boolean(activeProject);
  $("#sourceEditor").disabled = !enabled;
  $("#saveSource").disabled = !enabled;
  $("#analyzeSource").disabled = !enabled;
  $("#runSource").disabled = !enabled;
}
function saveSource() {
  if (!activeProject) throw new Error("افتح مشروعاً أولاً");
  const result = parseBridge(AndroidHost.saveSource(activeProject.id, $("#sourceEditor").value));
  activeProject = result.project;
  $("#saveState").textContent = "تم الحفظ";
  loadProjects();
  toast("تم حفظ main.qx وإنشاء نسخة سابقة");
}
function reportText(report) {
  return JSON.stringify(report, null, 2);
}
function analyzeSource() {
  if (!activeProject) throw new Error("افتح مشروعاً أولاً");
  const source = $("#sourceEditor").value;
  const tokens = tokenize(source);
  const ast = parse(source);
  const semantic = analyze(ast);
  const report = {
    status: semantic.valid ? "semantic-valid" : "semantic-invalid",
    tokenCount: Array.isArray(tokens) ? tokens.length : null,
    semanticDiagnostics: semantic.diagnostics || [],
    astType: ast?.type || ast?.kind || "Program"
  };
  if (!semantic.valid) {
    lastCompiled = null;
    lastReport = report;
    showAnalysis(report, "فشل التحليل الدلالي", "error");
    return;
  }
  const qir = lowerToQIR(ast, semantic);
  const qirDiagnostics = validateQIR(qir);
  report.qirVersion = qir.version;
  report.qirDiagnostics = qirDiagnostics;
  report.qirFunctionCount = 1 + (qir.functions || []).length;
  report.globalCount = (qir.globals || []).length;
  report.qirValid = qirDiagnostics.length === 0;
  lastCompiled = report.qirValid ? { source, qir } : null;
  lastReport = report;
  showAnalysis(report, report.qirValid ? "نجح التحليل والتحقق من QIR" : "فشل التحقق من QIR", report.qirValid ? "ready" : "error");
  $("#qirVersion").textContent = "QIR " + qir.version;
  $("#qirOutput").textContent = JSON.stringify(qir, null, 2);
  $("#diagnosticsOutput").textContent = reportText({
    semantic: report.semanticDiagnostics,
    qir: report.qirDiagnostics
  });
}
function showAnalysis(report, message, state) {
  $("#analysisState").textContent = message;
  $("#analysisState").className = "state-chip " + (state === "ready" ? "ready" : "");
  const text = reportText(report);
  $("#output").textContent = text;
  $("#languageOutput").textContent = text;
  if (state !== "ready") $("#diagnosticsOutput").textContent = text;
}
function runSource() {
  if (!activeProject) throw new Error("افتح مشروعاً أولاً");
  if (!lastCompiled || lastCompiled.source !== $("#sourceEditor").value) analyzeSource();
  if (!lastCompiled) return;
  const result = runQIR(lastCompiled.qir);
  $("#analysisState").textContent = "اكتمل التنفيذ";
  $("#analysisState").className = "state-chip ready";
  $("#output").textContent = reportText({
    status: "execution-completed",
    globals: result.globals,
    outputs: result.outputs,
    instructionsExecuted: result.instructionsExecuted
  });
  toast("اكتمل تنفيذ QX محلياً");
}
function handleError(error) {
  const detail = {
    name: error?.name || "Error",
    code: error?.code || "QX_APP_ERROR",
    message: error?.message || String(error),
    location: error?.location || null
  };
  $("#analysisState").textContent = "حدث خطأ";
  $("#analysisState").className = "state-chip";
  $("#output").textContent = reportText(detail);
  $("#diagnosticsOutput").textContent = reportText(detail);
  $("#languageOutput").textContent = reportText(detail);
  lastCompiled = null;
  toast(detail.message);
}

$$("[data-page-link]").forEach(button => button.addEventListener("click", () => showPage(button.dataset.pageLink)));
$$("[data-action='new-project']").forEach(button => button.addEventListener("click", openProjectModal));
$("#openSidebar").addEventListener("click", () => { $("#sidebar").classList.add("open"); $("#sidebarScrim").classList.add("visible"); });
$("#closeSidebar").addEventListener("click", () => { $("#sidebar").classList.remove("open"); $("#sidebarScrim").classList.remove("visible"); });
$("#sidebarScrim").addEventListener("click", () => { $("#sidebar").classList.remove("open"); $("#sidebarScrim").classList.remove("visible"); });
$("#closeProjectModal").addEventListener("click", closeProjectModal);
$("#cancelProject").addEventListener("click", closeProjectModal);
$("#projectForm").addEventListener("submit", event => {
  event.preventDefault();
  try { createProject($("#projectName").value); closeProjectModal(); }
  catch (error) { handleError(error); }
});
$("#saveSource").addEventListener("click", () => { try { saveSource(); } catch (error) { handleError(error); } });
$("#analyzeSource").addEventListener("click", () => { try { analyzeSource(); } catch (error) { handleError(error); } });
$("#runSource").addEventListener("click", () => { try { runSource(); } catch (error) { handleError(error); } });
$("#sourceEditor").addEventListener("input", () => {
  $("#saveState").textContent = "تعديلات غير محفوظة";
  lastCompiled = null;
});
$("#sourceEditor").addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    try { saveSource(); } catch (error) { handleError(error); }
  }
});
$("#sourceEditor").addEventListener("keydown", event => {
  if (event.key === "Tab") {
    event.preventDefault();
    const field = event.currentTarget;
    const start = field.selectionStart, end = field.selectionEnd;
    field.setRangeText("  ", start, end, "end");
  }
});

try {
  $("#engineCommit").textContent = "Core " + ENGINE_MANIFEST.engineVersion + " · " + String(ENGINE_MANIFEST.sourceCommit).slice(0, 7);
  $("#engineSource").textContent = "main · " + String(ENGINE_MANIFEST.sourceCommit).slice(0, 12);
  loadProjects();
} catch (error) {
  handleError(error);
  $("#engineCommit").textContent = "تعذر تحميل المحرك";
}
