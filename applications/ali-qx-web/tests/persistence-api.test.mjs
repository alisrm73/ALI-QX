import test from "node:test";
import assert from "node:assert/strict";
import { createPersistenceHandler } from "../../../netlify/functions/persistence-handler.mjs";
import { PERSISTENCE_METHODS } from "../src/persistence/provider.mjs";

const base = "https://ali-qx.example";
const projectId = "7c6f4a6e-4e9a-4a2b-9a1f-6f0b4d2e8c11";
const PUBLIC_ID = "ali-qx-public-workspace";
const verifyOrigin = (request) => {
  if (new URL(request.headers.get("origin") || "null").origin !== new URL(request.url).origin) throw new Error("Untrusted origin");
};
function makeProvider(overrides = {}) {
  const calls = [];
  const provider = Object.fromEntries(PERSISTENCE_METHODS.map((method) => [method, async (...args) => {
    calls.push({ method, args });
    if (method === "listProjects") return [];
    if (method === "getProject") return { id: args[1], ownerId: args[0], revision: 1 };
    if (method === "getFiles" || method === "getRevisions") return [];
    if (method === "deleteProject") return true;
    if (method === "createProject") return { id: projectId, ...args[1], revision: 1 };
    if (method === "saveFiles") return { revision: args[2].expectedRevision + 1 };
    if (method === "updateProject" || method === "restoreRevision") return { id: args[1], revision: args[2].expectedRevision + 1 };
    return null;
  }]));
  Object.assign(provider, overrides);
  return { provider, calls };
}
function request(path, method = "GET", body, origin = base) {
  return new Request(base + path, { method, headers: { ...(origin ? { origin } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
function makeHandler(provider) { return createPersistenceHandler({ verifyRequestOrigin: verifyOrigin, provider }); }

test("public project collection is available without identity and uses one shared workspace", async () => {
  const { provider, calls } = makeProvider();
  const result = await makeHandler(provider)(request("/api/projects"));
  assert.equal(result.status, 200);
  assert.deepEqual(calls[0], { method: "listProjects", args: [PUBLIC_ID] });
});

test("all visitors create projects in the same public workspace", async () => {
  const { provider, calls } = makeProvider();
  const handler = makeHandler(provider);
  const result = await handler(request("/api/projects", "POST", { name: "Shared project" }));
  assert.equal(result.status, 201);
  assert.deepEqual(calls[0].args, [PUBLIC_ID, { name: "Shared project", description: "", language: "qx" }]);
  assert.equal((await handler(request("/api/projects", "POST", { name: "Bad", ownerId: "private" }))).status, 400);
});

test("public project reads and saves use the shared workspace id", async () => {
  const { provider, calls } = makeProvider();
  const handler = makeHandler(provider);
  assert.equal((await handler(request("/api/projects/" + projectId))).status, 200);
  assert.deepEqual(calls[0].args, [PUBLIC_ID, projectId]);
  const saved = await handler(request("/api/projects/" + projectId + "/files", "PUT", { expectedRevision: 3, files: [{ path: "src/main.qx", content: "DATA.CREATE(x, 1)" }] }));
  assert.equal(saved.status, 200);
  assert.equal(calls[1].args[0], PUBLIC_ID);
});

test("public file saves still validate relative paths and revisions", async () => {
  const { provider } = makeProvider();
  const handler = makeHandler(provider);
  for (const path of ["../secret", "/root", "src\\..\\secret", "a//b"]) {
    const bad = await handler(request("/api/projects/" + projectId + "/files", "PUT", { expectedRevision: 3, files: [{ path, content: "x" }] }));
    assert.equal(bad.status, 400, path);
  }
  assert.equal((await handler(request("/api/projects/not-a-uuid"))).status, 400);
});

test("revision conflicts remain explicit in the shared workspace", async () => {
  const { provider } = makeProvider({ saveFiles: async () => { const error = new Error("conflict"); error.code = "REVISION_CONFLICT"; throw error; } });
  const result = await makeHandler(provider)(request("/api/projects/" + projectId + "/files", "PUT", { expectedRevision: 2, files: [{ path: "main.qx", content: "x" }] }));
  assert.equal(result.status, 409);
  assert.equal((await result.json()).error, "REVISION_CONFLICT");
});

test("request origin and provider availability are checked without account authentication", async () => {
  const { provider } = makeProvider();
  assert.equal((await makeHandler(null)(request("/api/projects"))).status, 503);
  assert.equal((await makeHandler(provider)(request("/api/projects", "GET", undefined, "https://evil.example"))).status, 403);
  assert.equal((await makeHandler(provider)(request("/api/projects", "GET", undefined, null))).status, 200);
});

test("provider failures do not leak database error details", async () => {
  const { provider } = makeProvider({ listProjects: async () => { throw new Error("postgres://secret:password@host/db"); } });
  const result = await makeHandler(provider)(request("/api/projects"));
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: "PERSISTENCE_UNAVAILABLE" });
});

test("project export is available from the shared workspace", async () => {
  const exported = { format: "ALI_QX_PROJECT_EXPORT_V1", project: { id: projectId }, files: [], revisions: [] };
  const { provider, calls } = makeProvider({ exportProject: async (...args) => { calls.push({ method: "exportProject", args }); return exported; } });
  const result = await makeHandler(provider)(request("/api/projects/" + projectId + "/export"));
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).export, exported);
  assert.deepEqual(calls[0].args, [PUBLIC_ID, projectId]);
});
