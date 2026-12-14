import test from "node:test";
import assert from "node:assert/strict";
import handler from "../../../netlify/functions/qx-build.mjs";

const base = "https://ali-qx.example";

test("health route reports the existing QX Core without claiming auth or persistence", async () => {
  const response = await handler(new Request(base + "/api/health"));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.qxCore, "available");
  assert.equal(body.authentication, "not-configured");
  assert.equal(body.persistence, "not-configured");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("build route compiles valid QX source through the existing Web Backend", async () => {
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "DATA.CREATE(total, 4 + 5)", title: "Test Project" })
  }));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "built");
  assert.equal(body.format, "QX_WEB_PROJECT_V1");
  assert.equal(typeof body.files["index.html"], "string");
  assert.equal(typeof body.files["styles.css"], "string");
  assert.equal(typeof body.files["app.js"], "string");
  assert.equal(body.metadata.networkAccess, false);
});

test("invalid QX source returns structured diagnostics", async () => {
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "THIS IS NOT VALID QX" })
  }));
  const body = await response.json();

  assert.equal(response.status, 422);
  assert.equal(typeof body.error, "string");
  assert.equal(Array.isArray(body.diagnostics), true);
});

test("build route rejects wrong methods, content types, and unknown fields", async () => {
  assert.equal((await handler(new Request(base + "/api/qx/build"))).status, 405);

  const wrongType = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    body: "source"
  }));
  assert.equal(wrongType.status, 415);

  const unknownField = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "DATA.CREATE(total, 1)", admin: true })
  }));
  assert.equal(unknownField.status, 400);
});

test("build route enforces the 1 MiB request limit", async () => {
  const body = JSON.stringify({ source: "x".repeat(1024 * 1024) });
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body
  }));
  assert.equal(response.status, 413);
});

test("API rejects cross-origin requests", async () => {
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: {
      origin: "https://untrusted.example",
      "content-type": "application/json"
    },
    body: JSON.stringify({ source: "DATA.CREATE(total, 1)" })
  }));
  assert.equal(response.status, 403);
});
