import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const read = (path) => readFile(resolve(root, path), "utf8");

test("entry document declares Arabic RTL and local application assets", async () => {
  const html = await read("index.html");
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/src\/app\.js"/);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/i);
});

test("styles provide responsive layouts without remote font imports", async () => {
  const css = await read("styles.css");
  assert.match(css, /@media\(max-width:700px\)/);
  assert.match(css, /@media\(max-width:1050px\)/);
  assert.doesNotMatch(css, /@import\s+url\(["']https?:/i);
});

test("navigation only advertises known product areas", async () => {
  const html = await read("index.html");
  const js = await read("src/app.js");
  for (const key of ["dashboard", "projects", "workspace", "core", "build", "tools", "library", "integrations", "security", "settings"]) {
    assert.ok(html.includes(`data-view="${key}"`), `missing navigation item: ${key}`);
    assert.ok(js.includes(`${key}:`), `missing view mapping: ${key}`);
  }
});

test("navigation uses a consistent accessible inline SVG icon set", async () => {
  const html = await read("index.html");
  const icons = html.match(/class="nav-icon"/g) || [];
  assert.equal(icons.length, 10);
  assert.equal((html.match(/aria-hidden="true" focusable="false"/g) || []).length, 10);
  assert.doesNotMatch(html, /<a class="nav-link"[^>]*><span>[▦▣⌘⬡⚒⌁▤⤳⚙]<\/span>/);
});

test("unimplemented services are not represented as connected", async () => {
  const html = await read("index.html");
  const js = await read("src/app.js");
  assert.match(html, /نسخة شخصية قيد التجهيز/);
  assert.match(html, /دون حسابات أو نشر عام/);
  assert.match(html, /تخزين محلي على الجهاز/);
  assert.doesNotMatch(html, /مساحة المشاريع الحالية مشتركة/);
  assert.match(html, /0 متصل/);
  assert.match(js, /لم يتم ربط وظائفها بعد/);
  assert.match(js, /initializeDashboard/);
  assert.match(js, /editor-gutter/);
  assert.match(js, /editor-statusbar/);
  assert.match(js, /updateEditorChrome/);
  assert.match(js, /\["المحلل والتحليل الدلالي", "متصل محلياً", "ready"/);
  assert.match(js, /\["تحليل المصدر", "متصل محلياً", "ready"/);
  assert.doesNotMatch(js, /initializeAccountUI|auth-provider|login\.html/);
});

test("workspace connects to the same-origin QX build API and renders returned data as text", async () => {
  const js = await read("src/app.js");
  assert.match(js, /fetch\("\/api\/qx\/build"/);
  assert.match(js, /diagnostic\.message \|\| tr\("تفاصيل التشخيص غير متاحة"\)/);
  assert.match(js, /anchor\.download = filename/);
  assert.doesNotMatch(js, /innerHTML\s*=/);
});

test("web application has no remote runtime scripts or Cloudflare integration", async () => {
  const html = await read("index.html");
  const css = await read("styles.css");
  const js = await read("src/app.js");
  const packageJson = await readFile(resolve(root, "../../package.json"), "utf8");
  assert.doesNotMatch(packageJson, /@netlify\/identity/);
  assert.match(packageJson, /"esbuild": "0\.28\.2"/);
  assert.match(packageJson, /"@neondatabase\/serverless": "1\.2\.2"/);
  assert.doesNotMatch(html + css + js + packageJson, /cloudflare|wrangler|workers\.dev|cdnjs|unpkg\.com/i);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/i);
  assert.doesNotMatch(css, /@import\s+url\(["']https?:/i);
});


test("application opens directly without account or password flows", async () => {
  const html = await read("index.html");
  const js = await read("src/app.js");
  const config = await readFile(resolve(root, "../..", "netlify.toml"), "utf8");
  assert.doesNotMatch(html + js + config, /profileButton|login\.html|Identity|member role|password recovery/i);
  assert.doesNotMatch(config, /\[\[redirects\]\]/);
});

test("project UI uses the persistence API for create, load, save, revision restore, and delete", async () => {
  const js = await read("src/app.js");
  const client = await read("src/persistence/client.js");
  assert.match(js, /persistenceClient\.createProject/);
  assert.match(js, /persistenceClient\.listProjects/);
  assert.match(js, /persistenceClient\.getProject/);
  assert.match(js, /persistenceClient\.saveFiles/);
  assert.match(js, /expectedRevision: activeProject\.revision/);
  assert.match(js, /persistenceClient\.restoreRevision/);
  assert.match(js, /persistenceClient\.deleteProject/);
  assert.match(js, /persistenceClient\.exportProject/);
  assert.match(js, /workspace\/.*encodeURIComponent\(activeProjectId\)/);
  assert.match(client, /credentials: "same-origin"/);
  assert.doesNotMatch(js + client, /ownerId\s*:/);
});
test("workspace analyzer calls the local QX Core API and renders diagnostics without HTML injection", async () => {
  const js = await read("src/app.js");
  assert.match(js, /analyzeButton\.addEventListener\("click"/);
  assert.match(js, /fetch\("\/api\/qx\/analyze"/);
  assert.match(js, /JSON\.stringify\(\{ source: editor\.value \}\)/);
  assert.match(js, /diagnostics\.replaceChildren\(\)/);
  assert.match(js, /diagnostic\.location\.line/);
  assert.match(js, /makeNode\("b", "", diagnostic\.code/);
  assert.match(js, /makeNode\("span", "", \(diagnostic\.message/);
  assert.match(js, /نجح تحليل QX والتحقق من QIR/);
  assert.match(js, /analyzeButton\.disabled = false/);
  assert.doesNotMatch(js, /innerHTML\s*=/);
});
