import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../server.mjs";

async function withServer(run) {
  const server = createAppServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("health endpoint reports QX Core without claiming auth or persistence", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/health");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.qxCore, "available");
    assert.equal(body.authentication, "not-configured");
    assert.equal(body.persistence, "not-configured");
    assert.equal(response.headers.get("content-security-policy")?.includes("default-src 'self'"), true);
  });
});

test("static app entry is served with a restrictive policy and private source files stay hidden", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/");
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /lang="ar" dir="rtl"/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await fetch(base + "/server.mjs")).status, 404);
    assert.equal((await fetch(base + "/README.md")).status, 404);
    assert.equal((await fetch(base + "/tests/server.test.mjs")).status, 404);
  });
});

test("QX build endpoint compiles a valid source through the existing Web Backend", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/qx/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "DATA.CREATE(total, 4 + 5)", title: "Test Project" })
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.status, "built");
    assert.equal(body.format, "QX_WEB_PROJECT_V1");
    assert.equal(typeof body.files["index.html"], "string");
    assert.equal(typeof body.files["styles.css"], "string");
    assert.equal(typeof body.files["app.js"], "string");
    assert.equal(body.metadata.networkAccess, false);
  });
});

test("invalid QX source returns structured diagnostics without a server crash", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/qx/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "THIS IS NOT VALID QX" })
    });
    const body = await response.json();
    assert.equal(response.status, 422);
    assert.equal(typeof body.error, "string");
    assert.equal(Array.isArray(body.diagnostics), true);
  });
});

test("build endpoint rejects unsupported methods and cross-origin requests", async () => {
  await withServer(async (base) => {
    const methodResponse = await fetch(base + "/api/qx/build");
    assert.equal(methodResponse.status, 405);
    const crossOrigin = await fetch(base + "/api/health", { headers: { origin: "https://untrusted.example" } });
    assert.equal(crossOrigin.status, 403);
  });
});

test("build endpoint enforces JSON content type and rejects unknown fields", async () => {
  await withServer(async (base) => {
    const wrongType = await fetch(base + "/api/qx/build", { method: "POST", body: "source" });
    assert.equal(wrongType.status, 415);
    const unknownField = await fetch(base + "/api/qx/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: "DATA.CREATE(total, 1)", admin: true })
    });
    assert.equal(unknownField.status, 400);
  });
});
