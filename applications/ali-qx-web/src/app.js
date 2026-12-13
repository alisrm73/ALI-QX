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

function notify(message) {
  toastRegion.replaceChildren();
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 2800);
}


function makeNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderWorkspace() {
  pageContent.replaceChildren();
  const heading = makeNode("div", "workspace-heading");
  heading.append(
    makeNode("div", "eyebrow", "QX SOURCE WORKSPACE"),
    makeNode("h1", "workspace-title", "محرر QX"),
    makeNode("p", "muted", "اكتب مصدر QX ثم اطلب بناء أصول Web عبر محرك QX الحالي.")
  );

  const workspace = makeNode("div", "workspace-layout");
  const editorPanel = makeNode("section", "panel workspace-editor-panel");
  const editorTop = makeNode("div", "editor-toolbar");
  const fileLabel = makeNode("span", "editor-file-label", "main.qx");
  const languageLabel = makeNode("span", "editor-language-label", "QX V1");
  editorTop.append(fileLabel, languageLabel);

  const editor = makeNode("textarea", "qx-source-editor");
  editor.id = "qxSource";
  editor.dir = "ltr";
  editor.spellcheck = false;
  editor.setAttribute("aria-label", "QX source editor");
  editor.value = 'DATA.CREATE(total, 4 + 5)';

  const actions = makeNode("div", "editor-actions");
  const buildButton = makeNode("button", "button button-primary", "بناء مشروع Web");
  buildButton.type = "button";
  buildButton.id = "qxBuildButton";
  const hint = makeNode("span", "editor-hint", "الحد الأقصى للمصدر 100,000 محرف");
  actions.append(hint, buildButton);
  editorPanel.append(editorTop, editor, actions);

  const resultPanel = makeNode("section", "panel build-result-panel");
  const resultHeading = makeNode("div", "panel-heading");
  resultHeading.append(
    makeNode("div", "", ""),
    makeNode("span", "live-label", "نتيجة البناء")
  );
  resultHeading.firstChild.append(
    makeNode("h2", "", "مخرجات QX"),
    makeNode("p", "", "التحليل والترجمة والتحقق من QIR وتوليد أصول Web")
  );
  const status = makeNode("div", "build-status", "بانتظار تشغيل عملية البناء.");
  status.id = "qxBuildStatus";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const diagnostics = makeNode("div", "build-diagnostics");
  diagnostics.id = "qxBuildDiagnostics";
  const artifacts = makeNode("div", "build-artifacts");
  artifacts.id = "qxBuildArtifacts";
  resultPanel.append(resultHeading, status, diagnostics, artifacts);

  workspace.append(editorPanel, resultPanel);
  pageContent.append(heading, workspace);

  buildButton.addEventListener("click", async () => {
    buildButton.disabled = true;
    buildButton.textContent = "جارٍ البناء…";
    status.className = "build-status pending";
    status.textContent = "يتم إرسال المصدر إلى QX Core والتحقق منه.";
    diagnostics.replaceChildren();
    artifacts.replaceChildren();

    try {
      const response = await fetch("/api/qx/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: editor.value, title: "ALI-QX Web Project" })
      });
      const result = await response.json();
      if (!response.ok) {
        status.className = "build-status error";
        status.textContent = result.message || result.error || "فشل البناء.";
        if (Array.isArray(result.diagnostics)) {
          for (const diagnostic of result.diagnostics) {
            const item = makeNode("div", "diagnostic-item");
            item.append(
              makeNode("b", "", diagnostic.code || "QX_DIAGNOSTIC"),
              makeNode("span", "", diagnostic.message || "تفاصيل التشخيص غير متاحة")
            );
            diagnostics.append(item);
          }
        }
        return;
      }

      status.className = "build-status success";
      status.textContent = "نجح بناء أصول Web والتحقق من QIR.";
      artifacts.append(makeNode("p", "artifact-summary", "تم توليد 3 ملفات مستقلة. نزّلها إلى مجلد واحد للحفاظ على روابط الملفات."));
      for (const [filename, content] of Object.entries(result.files || {})) {
        const row = makeNode("div", "artifact-row");
        const name = makeNode("span", "artifact-name", filename);
        const download = makeNode("button", "button button-secondary artifact-download", "تنزيل");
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
      status.className = "build-status error";
      status.textContent = "تعذّر الوصول إلى خادم ALI-QX المحلي. شغّل server.mjs ثم أعد المحاولة.";
    } finally {
      buildButton.disabled = false;
      buildButton.textContent = "بناء مشروع Web";
    }
  });

  fetch("/api/health").then((response) => {
    if (!response.ok) throw new Error("API unavailable");
    return response.json();
  }).then((health) => {
    if (health.qxCore !== "available") throw new Error("QX Core unavailable");
    hint.textContent = "QX Core متصل · لا توجد تبعيات خارجية";
  }).catch(() => {
    hint.textContent = "خادم API غير متصل · شغّل server.mjs";
  });
}

function showView(view) {
  const title = pageNames[view] || pageNames.dashboard;
  breadcrumb.textContent = title;
  document.querySelectorAll("[data-view]").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  sidebar.classList.remove("open");

  if (view === "dashboard") {
    window.location.hash = "dashboard";
    window.location.reload();
    return;
  }
  if (view === "workspace") {
    renderWorkspace();
    window.location.hash = view;
    return;
  }

  pageContent.replaceChildren();
  const section = document.createElement("section");
  section.className = "panel placeholder-page";

  const heading = document.createElement("h1");
  heading.textContent = title;
  heading.className = "placeholder-title";
  const message = document.createElement("p");
  message.textContent = "هذه الوحدة ضمن خريطة المنتج المعتمدة، ولم يتم ربط وظائفها بعد. لن نعرض عناصر شكلية على أنها وظائف مكتملة.";
  message.className = "placeholder-copy";
  const state = document.createElement("span");
  state.textContent = "قيد التنفيذ — غير متصلة";
  state.className = "placeholder-state";
  section.append(heading, message, state);
  pageContent.append(section);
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
document.querySelector("#newProject")?.addEventListener("click", () => notify("إنشاء المشروع سيتاح بعد تنفيذ نموذج المشروع والتخزين."));
document.querySelector("#emptyCreateProject")?.addEventListener("click", () => notify("إنشاء المشروع سيتاح بعد تنفيذ نموذج المشروع والتخزين."));
document.querySelector("#profileButton")?.addEventListener("click", () => notify("إدارة الحساب غير مفعّلة بعد؛ لم يتم إنشاء نظام تسجيل دخول وهمي."));
window.addEventListener("hashchange", () => {
  const view = window.location.hash.slice(1);
  if (view === "dashboard") {
    window.location.reload();
  } else if (pageNames[view]) {
    showView(view);
  }
});

const initialView = window.location.hash.slice(1);
if (pageNames[initialView] && initialView !== "dashboard") showView(initialView);
