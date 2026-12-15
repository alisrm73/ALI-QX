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

test("unimplemented services are not represented as connected", async () => {
  const html = await read("index.html");
  const js = await read("src/app.js");
  assert.match(html, /واجهة ALI-QX قيد التطوير/);
  assert.match(html, /0 متصل/);
  assert.match(js, /لم يتم ربط وظائفها بعد/);
  assert.match(js, /initializeAccountUI/);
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
  assert.match(packageJson, /"@netlify\/identity": "2\.0\.1"/);
  assert.match(packageJson, /"esbuild": "0\.28\.2"/);
  assert.match(packageJson, /"@neondatabase\/serverless": "1\.2\.2"/);
  assert.doesNotMatch(html + css + js + packageJson, /cloudflare|wrangler|workers\.dev|cdnjs|unpkg\.com/i);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/i);
  assert.doesNotMatch(css, /@import\s+url\(["']https?:/i);
});


test("account signup does not treat an unconfirmed registration as an authenticated session", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /await signup\(email\.input\.value\.trim\(\), password\.input\.value\);/);
  assert.match(auth, /if \(authenticatedUser\) \{[\s\S]*?setUser\(authenticatedUser\);[\s\S]*?render\("account"\);/);
  assert.match(auth, /else \{\s*setUser\(null\);\s*setStatus\(tr\("signupSent"\)/);
  assert.doesNotMatch(auth, /if \(created\) setUser\(created\)/);
});

test("account callback handles Firebase verification and password reset actions", async () => {
  const auth = await read("src/auth.js");
  const provider = await read("src/auth-provider.js");
  const serverProvider = await readFile(resolve(root, "../../netlify/functions/firebase-auth-provider.mjs"), "utf8");
  assert.ok(auth.includes('result?.type === "recovery"'));
  assert.ok(auth.includes('result?.type === "confirmation"'));
  assert.match(provider, /mode === "resetPassword"/);
  assert.match(provider, /verifyAndChangeEmail/);
});

test("account dialog handles identity lookup failures without an unhandled rejection", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /profileButton\.addEventListener\("click", async \(\) => \{[\s\S]*?try \{[\s\S]*?setUser\(await getUser\(\)\);[\s\S]*?render\(user \? "account" : "login"\);[\s\S]*?\} catch \{/);
  assert.match(auth, /setUser\(null\);\s*render\("login"\);\s*setStatus\(tr\("failed"\), "error"\);/);
});

test("account updates report a successful password change if the subsequent email change fails", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /let passwordUpdated = false/);
  assert.match(auth, /passwordUpdated \? tr\("passwordSavedEmailFailed"\) : tr\("failed"\)/);
  assert.match(auth, /emailAndPasswordPending/);
});


test("account refresh reports lookup failures and callers handle them explicitly", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /const refreshUser = async \(\) => \{\s*try \{\s*setUser\(await getUser\(\)\);\s*return true;\s*\} catch \{\s*return false;\s*\}\s*\};/);
  assert.equal((auth.match(/const refreshed = await refreshUser\(\);/g) || []).length, 2);
  assert.match(auth, /if \(!refreshed\) \{\s*setStatus\(tr\("refreshFailed"\), "error"\);/);
});


test("account signup recognizes an immediately authenticated user", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /authenticatedUser = await getUser\(\)/);
  assert.match(auth, /authenticatedUser = await getUser\(\);[\s\S]*?if \(authenticatedUser\) \{[\s\S]*?setUser\(authenticatedUser\);[\s\S]*?render\("account"\);[\s\S]*?setStatus\(tr\("loginSuccess"\)/);
});

test("account signup fails closed when session lookup fails", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /catch \{\s*setUser\(null\);\s*setStatus\(tr\("refreshFailed"\), "error"\);\s*return;/);
});


test("Firebase Edge gate protects both application entry routes", async () => {
  const edge = await readFile(resolve(root, "../../netlify/edge-functions/firebase-gate.js"), "utf8");
  const config = await readFile(resolve(root, "../..", "netlify.toml"), "utf8");
  assert.match(config, /function = "firebase-gate"/);
  assert.match(edge, /ali_qx_firebase/);
  assert.match(edge, /accounts:lookup/);
  assert.match(edge, /ALI_QX_ALLOWED_SIGNUP_EMAILS/);
  assert.match(edge, /login.html/);
});

test("persistence migration grants the least-privilege policy role to the runtime login", async () => {
  const migration = await readFile(resolve(root, "../../netlify/migrations/0001_persistence.sql"), "utf8");
  assert.match(migration, /qx_runtime must exist as a LOGIN role/);
  assert.match(migration, /qx_runtime must be NOSUPERUSER and NOBYPASSRLS/);
  assert.match(migration, /qx_runtime must not inherit neon_superuser membership/);
  assert.match(migration, /EXECUTE 'GRANT qx_app TO qx_runtime'/);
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
test("Firebase auth endpoints use server-only configuration and HttpOnly sessions", async () => {
  const handler = await readFile(resolve(root, "../../netlify/functions/firebase-auth.mjs"), "utf8");
  const provider = await read("src/auth-provider.js");
  const serverProvider = await readFile(resolve(root, "../../netlify/functions/firebase-auth-provider.mjs"), "utf8");
  assert.match(handler, /ALI_QX_FIREBASE_API_KEY/);
  assert.match(handler, /ALI_QX_ALLOWED_SIGNUP_EMAILS/);
  const persistence = await readFile(resolve(root, "../../netlify/functions/persistence.mjs"), "utf8");
  assert.match(persistence, /firebase-auth-provider\.mjs/);
  assert.match(handler, /HttpOnly; Secure; SameSite=Lax/);
  assert.match(serverProvider, /accounts:lookup/);
  assert.match(handler, /VERIFY_EMAIL/);
  assert.match(handler, /PASSWORD_RESET/);
  assert.match(handler, /if \(!validPassword\(body\.password\)\) return json\(400, \{ error:"WEAK_PASSWORD" \}\);/g);
  assert.match(provider, /credentials: "same-origin"/);
  assert.doesNotMatch(provider, /idToken|refreshToken/);
});
