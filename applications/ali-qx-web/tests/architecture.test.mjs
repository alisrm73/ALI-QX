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
  assert.match(html, /لم يتم بعد ربطها بمحرك QX/);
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
  assert.match(packageJson, /"@netlify\\/identity": "2\\.0\\.1"/);
  assert.match(packageJson, /"esbuild": "0\\.28\\.2"/);
  assert.doesNotMatch(html + css + js + packageJson, /cloudflare|wrangler|workers\\.dev|cdnjs|unpkg\\.com/i);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/i);
  assert.doesNotMatch(css, /@import\s+url\(["']https?:/i);
});
