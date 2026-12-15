import test from "node:test";
import assert from "node:assert/strict";
import { createQxBuildHandler } from "../../../netlify/functions/qx-build-handler.mjs";
import identityHandler from "../../../netlify/functions/identity.mjs";

const base = "https://ali-qx.example";
const identityConfig = () => ({ url: base + "/.netlify/identity" });
const owner = async () => ({ id: "test-user", email: "owner@example.test", roles: ["member"] });
const verifyOrigin = (request) => {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    throw new Error("Untrusted origin");
  }
};

function makeHandler({ user = null, configured = true, verify = verifyOrigin } = {}) {
  return createQxBuildHandler({
    getIdentityConfig: configured ? identityConfig : () => null,
    getUser: async () => user,
    verifyRequestOrigin: verify
  });
}

function buildRequest(input, headers = {}) {
  return new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { origin: base, "content-type": "application/json", ...headers },
    body: JSON.stringify(input)
  });
}

test("health reports Identity configuration without claiming persistence", async () => {
  const response = await makeHandler()(new Request(base + "/api/health"));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.qxCore, "available");
  assert.equal(body.authentication, "configured");
  assert.equal(body.persistence, "not-configured");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("health reports Identity as not configured when absent", async () => {
  const response = await makeHandler({ configured: false })(new Request(base + "/api/health"));
  assert.equal((await response.json()).authentication, "not-configured");
});

test("build fails closed when Identity is not configured", async () => {
  const response = await makeHandler({ configured: false, user: await owner() })(
    buildRequest({ source: "DATA.CREATE(total, 1)" })
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "AUTHENTICATION_NOT_CONFIGURED");
});

test("build rejects unauthenticated users", async () => {
  const response = await makeHandler()(buildRequest({ source: "DATA.CREATE(total, 1)" }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "AUTHENTICATION_REQUIRED");
});

test("build rejects authenticated users without the member role", async () => {
  const users = [
    { id: "unprivileged-user", email: "other@example.test" },
    { id: "unprivileged-user", roles: ["visitor"] }
  ];

  for (const user of users) {
    const response = await makeHandler({ user })(
      buildRequest({ source: "DATA.CREATE(total, 1)" })
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "INSUFFICIENT_ROLE");
  }
});

test("build fails closed when server-side Identity verification errors", async () => {
  const handler = createQxBuildHandler({
    getIdentityConfig: identityConfig,
    getUser: async () => { throw new Error("Identity unavailable"); },
    verifyRequestOrigin: verifyOrigin
  });
  const response = await handler(buildRequest({ source: "DATA.CREATE(total, 1)" }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "AUTHENTICATION_UNAVAILABLE");
});

test("authenticated build compiles valid QX source through the existing Web Backend", async () => {
  const response = await makeHandler({ user: await owner() })(
    buildRequest({ source: "DATA.CREATE(total, 4 + 5)", title: "Test Project" })
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "built");
  assert.equal(body.format, "QX_WEB_PROJECT_V1");
  assert.equal(typeof body.files["index.html"], "string");
  assert.equal(typeof body.files["styles.css"], "string");
  assert.equal(typeof body.files["app.js"], "string");
  assert.equal(body.metadata.networkAccess, false);
});

test("authenticated build returns structured diagnostics for invalid QX source", async () => {
  const response = await makeHandler({ user: await owner() })(
    buildRequest({ source: "THIS IS NOT VALID QX" })
  );
  const body = await response.json();
  assert.equal(response.status, 422);
  assert.equal(typeof body.error, "string");
  assert.equal(Array.isArray(body.diagnostics), true);
});

test("build rejects wrong methods, content types, and unknown fields", async () => {
  const handler = makeHandler({ user: await owner() });
  assert.equal((await handler(new Request(base + "/api/qx/build"))).status, 405);
  const wrongType = await handler(new Request(base + "/api/qx/build", {
    method: "POST", headers: { origin: base }, body: "source"
  }));
  assert.equal(wrongType.status, 415);
  const unknown = await handler(buildRequest({ source: "DATA.CREATE(total, 1)", admin: true }));
  assert.equal(unknown.status, 400);
});

test("build enforces the 1 MiB request limit", async () => {
  const handler = makeHandler({ user: await owner() });
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({ source: "x".repeat(1024 * 1024) })
  }));
  assert.equal(response.status, 413);
});

test("API rejects cross-origin requests", async () => {
  const handler = makeHandler({ user: await owner() });
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { origin: "https://untrusted.example", "content-type": "application/json" },
    body: JSON.stringify({ source: "DATA.CREATE(total, 1)" })
  }));
  assert.equal(response.status, 403);
});

test("API rejects build requests without an Origin header", async () => {
  const handler = makeHandler({ user: await owner() });
  const response = await handler(new Request(base + "/api/qx/build", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "DATA.CREATE(total, 1)" })
  }));
  assert.equal(response.status, 403);
});


test("signup preserves existing metadata without granting member automatically", () => {
  const user = { id: "new-user", appMetadata: { roles: ["visitor"] } };
  const result = identityHandler.userSignup({ user });

  assert.deepEqual(result.user, user);
  assert.deepEqual(result.user.appMetadata.roles, ["visitor"]);
  assert.equal(result.user.appMetadata.roles.includes("member"), false);
});

test("health reports persistence configuration from the server environment adapter", async () => {
  const handler = createQxBuildHandler({
    getIdentityConfig: identityConfig,
    getUser: async () => await owner(),
    verifyRequestOrigin: verifyOrigin,
    isPersistenceConfigured: () => true
  });
  const response = await handler(new Request(base + "/api/health"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).persistence, "configured");
});


test("session endpoint returns only the approved member identity", async () => {
  const handler = makeHandler({ user: await owner() });
  const response = await handler(new Request(base + "/api/auth/session", {
    headers: { authorization: "Bearer valid-access-token" }
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    user: { id: "test-user", email: "owner@example.test" }
  });
  const cookie = response.headers.get("set-cookie") || "";
  assert.match(cookie, /ali_qx_access=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test("session endpoint denies missing and unapproved identities", async () => {
  const missing = await makeHandler()(new Request(base + "/api/auth/session"));
  assert.equal(missing.status, 401);
  const unapproved = await makeHandler({
    user: { id: "visitor", email: "visitor@example.test", roles: [] }
  })(new Request(base + "/api/auth/session", {
    headers: { authorization: "Bearer valid-access-token" }
  }));
  assert.equal(unapproved.status, 403);
});
