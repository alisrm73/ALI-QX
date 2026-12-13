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
