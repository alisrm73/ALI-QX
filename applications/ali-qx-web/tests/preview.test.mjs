import test from "node:test";
import assert from "node:assert/strict";
import { createSandboxedPreviewDocument } from "../src/preview.js";

const html = \`<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'">
<link rel="stylesheet" href="./styles.css">
<script defer src="./app.js"></script>
</head><body><main id="qx-output"></main></body></html>\`;

test("embeds generated CSS and JavaScript without external asset URLs", () => {
  const document = createSandboxedPreviewDocument(html, "body { color: red; }", "document.body.textContent = 'ready';");
  assert.match(document, /<style>[\s\S]*body \{ color: red; \}[\s\S]*<\/style>/);
  assert.match(document, /<script>[\s\S]*document\.body\.textContent = 'ready';[\s\S]*<\/script>/);
  assert.doesNotMatch(document, /href="\.\/styles\.css"|src="\.\/app\.js"/);
});

test("preview CSP denies network, forms, nested frames, and external resources", () => {
  const document = createSandboxedPreviewDocument(html, "", "");
  assert.match(document, /default-src 'none'/);
  assert.match(document, /connect-src 'none'/);
  assert.match(document, /img-src data:/);
  assert.match(document, /object-src 'none'/);
  assert.match(document, /frame-src 'none'/);
  assert.match(document, /form-action 'none'/);
  assert.doesNotMatch(document, /script-src 'self'|style-src 'self'/);
});

test("closing raw-text tags in assets cannot escape their inline element", () => {
  const document = createSandboxedPreviewDocument(html, "x{content:'</style><script>'}", "const value = '</script><img src=x>';");
  assert.match(document, /<\\\/style/);
  assert.match(document, /<\\\/script/);
});

test("rejects incomplete or non-string build artifacts", () => {
  assert.throws(() => createSandboxedPreviewDocument(html, null, ""), /must be strings/);
  assert.throws(() => createSandboxedPreviewDocument("<html></html>", "", ""), /supported preview template/);
});
