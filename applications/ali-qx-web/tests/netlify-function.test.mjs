import test from "node:test";
import assert from "node:assert/strict";
import { createQxBuildHandler } from "../../../netlify/functions/qx-build-handler.mjs";

const base = "https://ali-qx.example";
const makeHandler = () => createQxBuildHandler({ isPersistenceConfigured: () => false });
function buildRequest(input, headers = {}) {
  return new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { origin: base, "content-type": "application/json", ...headers },
    body: JSON.stringify(input)
  });
}

test("health reports the app as public with persistence status", async () => {
  const response = await makeHandler()(new Request(base + "/api/health"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.qxCore, "available");
  assert.equal(body.authentication, "disabled");
  assert.equal(body.persistence, "not-configured");
});

test("build is available without an account or password", async () => {
  const response = await makeHandler()(buildRequest({ source: "DATA.CREATE(total, 4 + 5)", title: "Public Project" }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "built");
  assert.equal(body.format, "QX_WEB_PROJECT_V1");
  assert.equal(typeof body.files["index.html"], "string");
  assert.equal(body.metadata.networkAccess, false);
});

test("build returns structured diagnostics for invalid QX source", async () => {
  const response = await makeHandler()(buildRequest({ source: "THIS IS NOT VALID QX" }));
  const body = await response.json();
  assert.equal(response.status, 422);
  assert.equal(typeof body.error, "string");
  assert.equal(Array.isArray(body.diagnostics), true);
});

test("build rejects wrong methods, content types, and unknown fields", async () => {
  const handler = makeHandler();
  assert.equal((await handler(new Request(base + "/api/qx/build"))).status, 405);
  const wrongType = await handler(new Request(base + "/api/qx/build", { method: "POST", headers: { origin: base }, body: "source" }));
  assert.equal(wrongType.status, 415);
  const unknown = await handler(buildRequest({ source: "DATA.CREATE(total, 1)", admin: true }));
  assert.equal(unknown.status, 400);
});

test("build enforces the 1 MiB request limit", async () => {
  const response = await makeHandler()(new Request(base + "/api/qx/build", {
    method: "POST", headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({ source: "x".repeat(1024 * 1024) })
  }));
  assert.equal(response.status, 413);
});

test("API rejects cross-origin requests", async () => {
  const response = await makeHandler()(buildRequest({ source: "DATA.CREATE(total, 1)" }, { origin: "https://untrusted.example" }));
  assert.equal(response.status, 403);
});

test("health reports persistence configuration from the server environment adapter", async () => {
  const handler = createQxBuildHandler({ isPersistenceConfigured: () => true });
  const response = await handler(new Request(base + "/api/health"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).persistence, "configured");
});
