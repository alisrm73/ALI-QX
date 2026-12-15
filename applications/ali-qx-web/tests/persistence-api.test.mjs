import test from "node:test";
import assert from "node:assert/strict";
import { createPersistenceHandler } from "../../../netlify/functions/persistence-handler.mjs";
import { PERSISTENCE_METHODS } from "../src/persistence/provider.mjs";

const base = "https://ali-qx.example";
const projectId = "7c6f4a6e-4e9a-4a2b-9a1f-6f0b4d2e8c11";
const identityConfig = () => ({ url: base + "/.netlify/identity" });
const owner = async () => ({ id: "trusted-owner-id", roles: ["member"] });
const verifyOrigin = (request) => {
  if (new URL(request.headers.get("origin") || "null").origin !== new URL(request.url).origin) {
    throw new Error("Untrusted origin");
  }
};

function makeProvider(overrides = {}) {
  const calls = [];
  const provider = Object.fromEntries(PERSISTENCE_METHODS.map((method) => [
    method,
    async (...args) => {
      calls.push({ method, args });
      if (method === "listProjects") return [];
      if (method === "getProject") return { id: args[1], ownerId: args[0], revision: 1 };
      if (method === "getFiles" || method === "getRevisions") return [];
      if (method === "deleteProject") return true;
      if (method === "createProject") return { id: projectId, ...args[1], revision: 1 };
      if (method === "saveFiles") return { revision: args[2].expectedRevision + 1 };
      if (method === "updateProject" || method === "restoreRevision") return { id: args[1], revision: args[2].expectedRevision + 1 };
      return null;
    }
  ]));
  Object.assign(provider, overrides);
  return { provider, calls };
}

function request(path, method = "GET", body, origin = base) {
  return new Request(base + path, {
    method,
    headers: {
      ...(origin ? { origin } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

function makeHandler({ user = null, configured = true, provider, getUser } = {}) {
  return createPersistenceHandler({
    getIdentityConfig: configured ? identityConfig : () => null,
    getUser: getUser || (async () => user),
    verifyRequestOrigin: verifyOrigin,
    provider
  });
}

test("project collection requires member identity and lists only through the trusted owner id", async () => {
  const { provider, calls } = makeProvider();
  const handler = makeHandler({ user: await owner(), provider });
  const result = await handler(request("/api/projects"));
  assert.equal(result.status, 200);
  assert.deepEqual(calls[0], { method: "listProjects", args: ["trusted-owner-id"] });
});

test("project creation ignores client-supplied ownership fields and rejects unknown fields", async () => {
  const { provider, calls } = makeProvider();
  const handler = makeHandler({ user: await owner(), provider });
  const good = await handler(request("/api/projects", "POST", { name: "My project" }));
  assert.equal(good.status, 201);
  assert.deepEqual(calls[0].args, ["trusted-owner-id", { name: "My project", description: "", language: "qx" }]);
  const bad = await handler(request("/api/projects", "POST", { name: "Bad", ownerId: "attacker" }));
  assert.equal(bad.status, 400);
});

test("project reads are scoped by the authenticated owner and reject malformed ids", async () => {
  const { provider, calls } = makeProvider();
  const handler = makeHandler({ user: await owner(), provider });
  assert.equal((await handler(request("/api/projects/" + projectId))).status, 200);
  assert.deepEqual(calls[0].args, ["trusted-owner-id", projectId]);
  assert.equal((await handler(request("/api/projects/not-a-uuid"))).status, 400);
});

test("file saves require expected revision and safe unique relative paths", async () => {
  const { provider, calls } = makeProvider();
  const handler = makeHandler({ user: await owner(), provider });
  const good = await handler(request("/api/projects/" + projectId + "/files", "PUT", {
    expectedRevision: 3, files: [{ path: "src/main.qx", content: "DATA.CREATE(x, 1)" }]
  }));
  assert.equal(good.status, 200);
  assert.deepEqual(calls[0].args[0], "trusted-owner-id");
  assert.equal(calls[0].args[2].expectedRevision, 3);
  const emptySnapshot = await handler(request("/api/projects/" + projectId + "/files", "PUT", {
    expectedRevision: 4, files: []
  }));
  assert.equal(emptySnapshot.status, 200);

  for (const path of ["../secret", "/root", "src\\..\\secret", "a//b"]) {
    const bad = await handler(request("/api/projects/" + projectId + "/files", "PUT", {
      expectedRevision: 3, files: [{ path, content: "x" }]
    }));
    assert.equal(bad.status, 400, path);
  }
});

test("revision conflicts are returned as HTTP 409 without masking the conflict", async () => {
  const { provider } = makeProvider({
    saveFiles: async () => { const error = new Error("conflict"); error.code = "REVISION_CONFLICT"; throw error; }
  });
  const handler = makeHandler({ user: await owner(), provider });
  const result = await handler(request("/api/projects/" + projectId + "/files", "PUT", {
    expectedRevision: 2, files: [{ path: "main.qx", content: "x" }]
  }));
  assert.equal(result.status, 409);
  assert.equal((await result.json()).error, "REVISION_CONFLICT");
});

test("authentication, role, origin, and provider configuration fail closed", async () => {
  const { provider } = makeProvider();
  assert.equal((await makeHandler({ configured: false, user: await owner(), provider })(request("/api/projects"))).status, 503);
  assert.equal((await makeHandler({ user: null, provider })(request("/api/projects"))).status, 401);
  assert.equal((await makeHandler({ user: { id: "x", roles: ["visitor"] }, provider })(request("/api/projects"))).status, 403);
  assert.equal((await makeHandler({ user: await owner() })(request("/api/projects"))).status, 503);
  assert.equal((await makeHandler({ user: await owner(), provider })(request("/api/projects", "GET", undefined, "https://evil.example"))).status, 403);
  assert.equal((await makeHandler({ user: await owner(), provider })(request("/api/projects", "GET", undefined, null))).status, 200);
});

test("provider failures do not leak database error details", async () => {
  const { provider } = makeProvider({
    listProjects: async () => { throw new Error("postgres://secret:password@host/db"); }
  });
  const result = await makeHandler({ user: await owner(), provider })(request("/api/projects"));
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: "PERSISTENCE_UNAVAILABLE" });
});

test("project export is owner-scoped and available only through the authenticated provider", async () => {
  const exported = { format: "ALI_QX_PROJECT_EXPORT_V1", project: { id: projectId }, files: [], revisions: [] };
  const { provider, calls } = makeProvider({ exportProject: async (...args) => { calls.push({ method:"exportProject", args }); return exported; } });
  const handler = makeHandler({ user: await owner(), provider });
  const result = await handler(request("/api/projects/" + projectId + "/export"));
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).export, exported);
  assert.deepEqual(calls[0].args, ["trusted-owner-id", projectId]);
});


test("persistence passes the incoming request to the Firebase session adapter", async () => {
  const { provider } = makeProvider();
  const incoming = request("/api/projects");
  let received = null;
  const handler = makeHandler({
    provider,
    getUser: async (value) => { received = value; return await owner(); }
  });
  const response = await handler(incoming);
  assert.equal(response.status, 200);
  assert.equal(received, incoming);
});
