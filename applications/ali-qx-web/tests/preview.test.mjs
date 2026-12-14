import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createSandboxedPreviewDocument } from "../src/preview.js";

const html = [
  "<!doctype html><html><head>",
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\'">',
  '<link rel="stylesheet" href="./styles.css">',
  '<script defer src="./app.js"></script>',
  "</head><body><main id=\"qx-output\"></main></body></html>"
].join("\\n");

test("embeds generated CSS and JavaScript without external asset URLs", () => {
  const document = createSandboxedPreviewDocument(html, "body { color: red; }", "document.body.textContent = 'ready';");
  assert.ok(document.includes("<style>"));
  assert.ok(document.includes("body { color: red; }"));
  assert.ok(document.includes("</style>"));
  assert.ok(document.includes("document.body.textContent = 'ready';"));
  assert.ok(document.includes("</script>"));
  assert.doesNotMatch(document, /href="\\.\\/styles\\.css"|src="\\.\\/app\\.js"/);
});

test("preview CSP denies network, forms, nested frames, and external resources", () => {
  const document = createSandboxedPreviewDocument(html, "", "");
  for (const directive of ["default-src 'none'", "connect-src 'none'", "img-src data:", "object-src 'none'", "frame-src 'none'", "form-action 'none'"]) {
    assert.ok(document.includes(directive), "missing CSP directive: " + directive);
  }
  assert.doesNotMatch(document, /script-src 'self'|style-src 'self'/);
});

test("closing raw-text tags in assets cannot escape their inline element", () => {
  const document = createSandboxedPreviewDocument(html, "x{content:'</style><script>'}", "const value = '</script><img src=x>';");
  assert.ok(document.includes("<\\\\/style"));
  assert.ok(document.includes("<\\\\/script"));
});

test("the parent iframe enables scripts only and does not grant origin or navigation privileges", async () => {
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(app, /setAttribute\\("sandbox", "allow-scripts"\\)/);
  assert.doesNotMatch(app, /allow-same-origin|allow-top-navigation|allow-popups/);
});

test("rejects incomplete or non-string build artifacts", () => {
  assert.throws(() => createSandboxedPreviewDocument(html, null, ""), /must be strings/);
  assert.throws(() => createSandboxedPreviewDocument("<html></html>", "", ""), /supported preview template/);
});
