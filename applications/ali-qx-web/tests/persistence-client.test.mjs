import test from "node:test";
import assert from "node:assert/strict";
import { createPersistenceClient } from "../src/persistence/client.js";

test("persistence client uses same-origin authenticated requests and encodes project identifiers", async () => {
  const calls = [];
  const client = createPersistenceClient(async (path, options) => {
    calls.push({ path, options });
    return new Response(JSON.stringify({ project: { id: "project" } }), { status: 200 });
  });
  await client.getProject("id/with spaces");
  assert.equal(calls[0].path, "/api/projects/id%2Fwith%20spaces");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.cache, "no-store");
});

test("persistence client does not send owner identity from the browser", async () => {
  let captured;
  const client = createPersistenceClient(async (path, options) => {
    captured = { path, options };
    return new Response(JSON.stringify({ project: { id: "p" } }), { status: 201 });
  });
  await client.createProject({ name: "Example" });
  assert.equal(captured.path, "/api/projects");
  assert.deepEqual(JSON.parse(captured.options.body), { name: "Example" });
  assert.equal("ownerId" in JSON.parse(captured.options.body), false);
});

test("persistence client preserves conflict status for optimistic concurrency UI", async () => {
  const client = createPersistenceClient(async () =>
    new Response(JSON.stringify({ error: "REVISION_CONFLICT" }), { status: 409 })
  );
  await assert.rejects(client.saveFiles("p", { expectedRevision: 1, files: [] }), error =>
    error.code === "REVISION_CONFLICT" && error.status === 409
  );
});

test("persistence client retrieves a portable project export", async () => {
  let requestedPath = "";
  const exported = { format: "ALI_QX_PROJECT_EXPORT_V1", files: [] };
  const client = createPersistenceClient(async (path) => {
    requestedPath = path;
    return new Response(JSON.stringify({ export: exported }), { status: 200 });
  });
  assert.deepEqual(await client.exportProject("project-id"), exported);
  assert.equal(requestedPath, "/api/projects/project-id/export");
});
