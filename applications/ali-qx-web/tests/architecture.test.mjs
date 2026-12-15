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
  assert.match(html, /لم يتم الربط/);
  assert.match(html, /غير متصل/);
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


test("self-service account creation is blocked and invitation guidance is displayed", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /create:"الحسابات بالدعوة فقط"/);
  assert.match(auth, /inviteOnly:"إنشاء الحساب متاح عبر دعوة فقط/);
  assert.match(auth, /create:"Accounts are invite-only"/);
  assert.match(auth, /inviteOnly:"Accounts can only be created through an invitation/);
  assert.match(auth, /if \(mode === "signup"\) \{[\s\S]*?tr\("inviteOnly"\)/);
  assert.doesNotMatch(auth, /await signup\(/);
});

test("account callback explicitly handles confirmed email changes", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /result\?\.type === "email_change" && result\.user/);
  assert.match(auth, /setStatus\(tr\("emailChanged"\), "success"\)/);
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


test("invite-only notice returns users to the login form", async () => {
  const auth = await read("src/auth.js");
  assert.match(auth, /const back = button\(tr\("back"\), "account-link", "button"\)/);
  assert.match(auth, /back\.addEventListener\("click", \(\) => render\("login"\)\)/);
});

test("Netlify invitation callback collects a password and accepts the invite token", async () => {
  const auth = await read("src/auth.js");
  const provider = await read("src/auth-provider.js");
  assert.match(provider, /acceptInvite/);
  assert.match(auth, /result\?\.type === "invite" && result\.token/);
  assert.match(auth, /pendingInviteToken = result\.token/);
  assert.match(auth, /invitePrompt:"Choose a password to finish creating your account\."/);
  assert.match(auth, /await acceptInvite\(pendingInviteToken, password\.input\.value\)/);
  assert.match(auth, /if \(password\.input\.value !== confirm\.input\.value\)/);
  assert.match(auth, /pendingInviteToken = null/);
  assert.ok(
    auth.indexOf('const form = el("form", "account-form")') < auth.indexOf('if (mode === "invite")'),
    "invite form must be initialized before it is used"
  );
  assert.match(auth, /window\.location\.replace\("\/"\)/);
  assert.doesNotMatch(auth, /\["confirmation", "oauth", "invite"\]/);
});


test("Netlify protects both application entry routes with member role and login fallbacks", async () => {
  const config = await readFile(resolve(root, "../..", "netlify.toml"), "utf8");
  const blocks = config.split(/\[\[redirects\]\]/).slice(1);
  const rootRole = blocks.find((block) => /from = "\/"/.test(block) && /conditions = \{Role = \["member"\]\}/.test(block));
  const rootFallback = blocks.find((block) => /from = "\/"/.test(block) && /to = "\/login\.html"/.test(block));
  const indexRole = blocks.find((block) => /from = "\/index\.html"/.test(block) && /conditions = \{Role = \["member"\]\}/.test(block));
  const indexFallback = blocks.find((block) => /from = "\/index\.html"/.test(block) && /to = "\/login\.html"/.test(block));

  assert.ok(rootRole, "root route must require the member role");
  assert.ok(rootFallback, "root route must have a login fallback");
  assert.ok(indexRole, "index.html must require the member role");
  assert.ok(indexFallback, "index.html must have a login fallback");
  for (const block of [rootRole, rootFallback, indexRole, indexFallback]) {
    assert.match(block, /force = true/);
  }
  assert.match(config, /to = "\/login\.html"/);
  assert.equal(blocks.some((block) => /from = "\/login\.html"/.test(block) && /conditions = \{Role/.test(block)), false, "login page must remain publicly reachable");
});

test("persistence migration grants the least-privilege policy role to the runtime login", async () => {
  const migration = await readFile(resolve(root, "../../netlify/migrations/0001_persistence.sql"), "utf8");
  assert.match(migration, /qx_runtime must exist as a LOGIN role/);
  assert.match(migration, /qx_runtime must be NOSUPERUSER and NOBYPASSRLS/);
  assert.match(migration, /qx_runtime must not inherit neon_superuser membership/);
  assert.match(migration, /EXECUTE 'GRANT qx_app TO qx_runtime'/);
  assert.match(migration, /DO \$\$[\s\S]*?qx_runtime must exist as a LOGIN role[\s\S]*?END\s+\$\$;/);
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
