import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppServer, getLocalListenHost } from "../server.mjs";

async function withServer(run) {
  const dataDirectory = await mkdtemp(join(tmpdir(), "ali-qx-local-"));
  const server = createAppServer({ dataDirectory });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  try {
    await run("http://127.0.0.1:" + address.port, dataDirectory);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(dataDirectory, { recursive: true, force: true });
  }
}

async function jsonRequest(base, path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { response, body: await response.json() };
}

test("personal server rejects every non-loopback bind address", () => {
  assert.equal(getLocalListenHost(), "127.0.0.1");
  assert.equal(getLocalListenHost("::1"), "::1");
  assert.throws(() => getLocalListenHost("0.0.0.0"), /loopback only/);
  assert.throws(() => getLocalListenHost("192.168.1.10"), /loopback only/);
});

test("health endpoint reports local owner-device persistence without login", async () => {
  await withServer(async (base) => {
    const response = await fetch(base + "/api/health");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.qxCore, "available");
    assert.equal(body.authentication, "disabled");
    assert.equal(body.persistence, "local");
    assert.equal(body.workspace, "owner-device");
    assert.equal(body.networkBinding, "loopback");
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

test("local project archive and restore are revision-safe and preserve files", async () => {
  await withServer(async (base) => {
    const created = await jsonRequest(base, "/api/projects", "POST", { name: "Archive me" });
    const id = created.body.project.id;
    await jsonRequest(base, "/api/projects/" + id + "/files", "PUT", {
      expectedRevision: 1,
      files: [{ path: "main.qx", content: "DATA.CREATE(kept, true)" }]
    });
    const archived = await jsonRequest(base, "/api/projects/" + id, "PATCH", {
      status: "archived",
      expectedRevision: 2
    });
    assert.equal(archived.response.status, 200);
    assert.equal(archived.body.project.status, "archived");
    assert.equal(archived.body.project.revision, 3);

    const stale = await jsonRequest(base, "/api/projects/" + id, "PATCH", {
      status: "active",
      expectedRevision: 2
    });
    assert.equal(stale.response.status, 409);

    const restored = await jsonRequest(base, "/api/projects/" + id, "PATCH", {
      status: "active",
      expectedRevision: 3
    });
    assert.equal(restored.response.status, 200);
    assert.equal(restored.body.project.status, "active");
    assert.equal(restored.body.project.revision, 4);
    const files = await jsonRequest(base, "/api/projects/" + id + "/files");
    assert.equal(files.body.files[0].content, "DATA.CREATE(kept, true)");
  });
});

test("local project rename uses revision checks and preserves project files", async () => {
  await withServer(async (base) => {
    const created = await jsonRequest(base, "/api/projects", "POST", {
      name: "Original name",
      description: "Keep this description"
    });
    const id = created.body.project.id;
    const saved = await jsonRequest(base, "/api/projects/" + id + "/files", "PUT", {
      expectedRevision: 1,
      files: [{ path: "main.qx", content: "DATA.CREATE(total, 9)" }]
    });
    assert.equal(saved.body.project.revision, 2);

    const renamed = await jsonRequest(base, "/api/projects/" + id, "PATCH", {
      name: "Renamed project",
      expectedRevision: 2
    });
    assert.equal(renamed.response.status, 200);
    assert.equal(renamed.body.project.name, "Renamed project");
    assert.equal(renamed.body.project.revision, 3);

    const stale = await jsonRequest(base, "/api/projects/" + id, "PATCH", {
      name: "Stale rename",
      expectedRevision: 2
    });
    assert.equal(stale.response.status, 409);
    assert.equal(stale.body.error, "REVISION_CONFLICT");

    const project = await jsonRequest(base, "/api/projects/" + id);
    const files = await jsonRequest(base, "/api/projects/" + id + "/files");
    assert.equal(project.body.project.description, "Keep this description");
    assert.equal(files.body.files[0].content, "DATA.CREATE(total, 9)");
  });
});

test("local project API creates, edits, saves, reloads, exports, restores and deletes projects", async () => {
  await withServer(async (base, dataDirectory) => {
    const created = await jsonRequest(base, "/api/projects", "POST", {
      name: "Local sample",
      description: "Phone workspace",
      language: "qx"
    });
    assert.equal(created.response.status, 201);
    const id = created.body.project.id;
    assert.equal(created.body.project.revision, 1);

    const saved = await jsonRequest(base, "/api/projects/" + id + "/files", "PUT", {
      expectedRevision: 1,
      files: [{ path: "main.qx", content: "DATA.CREATE(total, 4 + 5)" }]
    });
    assert.equal(saved.response.status, 200);
    assert.equal(saved.body.project.revision, 2);

    const loaded = await jsonRequest(base, "/api/projects/" + id + "/files");
    assert.equal(loaded.response.status, 200);
    assert.equal(loaded.body.files[0].content, "DATA.CREATE(total, 4 + 5)");

    const exported = await jsonRequest(base, "/api/projects/" + id + "/export");
    assert.equal(exported.body.export.format, "ALI_QX_PROJECT_EXPORT_V1");
    assert.equal(exported.body.export.files.length, 1);

    const revisions = await jsonRequest(base, "/api/projects/" + id + "/revisions");
    assert.deepEqual(revisions.body.revisions.map((item) => item.revision), [2, 1]);

    const restored = await jsonRequest(base, "/api/projects/" + id + "/revisions/1/restore", "POST", {
      expectedRevision: 2
    });
    assert.equal(restored.response.status, 200);
    assert.equal(restored.body.project.revision, 3);
    const restoredFiles = await jsonRequest(base, "/api/projects/" + id + "/files");
    assert.deepEqual(restoredFiles.body.files, []);

    const persisted = JSON.parse(await readFile(join(dataDirectory, "projects.json"), "utf8"));
    assert.equal(persisted.projects[0].revision, 3);

    const deleted = await jsonRequest(base, "/api/projects/" + id, "DELETE", { expectedRevision: 3 });
    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.body.deleted, true);
    const list = await jsonRequest(base, "/api/projects");
    assert.deepEqual(list.body.projects, []);
  });
});

test("local project import creates a new project without replacing existing data", async () => {
  await withServer(async (base) => {
    const created = await jsonRequest(base, "/api/projects", "POST", { name: "Original backup" });
    const id = created.body.project.id;
    await jsonRequest(base, "/api/projects/" + id + "/files", "PUT", {
      expectedRevision: 1,
      files: [{ path: "src/main.qx", content: "DATA.CREATE(total, 42)" }]
    });
    const exported = (await jsonRequest(base, "/api/projects/" + id + "/export")).body.export;
    exported.project.name = "Imported copy";

    const imported = await jsonRequest(base, "/api/local/import", "POST", { export: exported });
    assert.equal(imported.response.status, 201);
    assert.notEqual(imported.body.project.id, id);
    assert.equal(imported.body.project.name, "Imported copy");
    assert.equal(imported.body.project.revision, 1);
    assert.equal(imported.body.imported.historyImported, false);
    assert.equal(imported.body.imported.sourceRevision, 2);
    const importedFiles = await jsonRequest(base, "/api/projects/" + imported.body.project.id + "/files");
    assert.deepEqual(importedFiles.body.files, exported.files);

    const originalFiles = await jsonRequest(base, "/api/projects/" + id + "/files");
    assert.equal(originalFiles.body.files[0].content, "DATA.CREATE(total, 42)");
    const duplicateName = await jsonRequest(base, "/api/local/import", "POST", { export: exported });
    assert.equal(duplicateName.response.status, 409);
    assert.equal(duplicateName.body.error, "PROJECT_NAME_CONFLICT");
  });
});

test("local project import rejects invalid formats, unsafe paths and duplicate file paths without writes", async () => {
  await withServer(async (base) => {
    const created = await jsonRequest(base, "/api/projects", "POST", { name: "Import guard" });
    const id = created.body.project.id;
    const exported = (await jsonRequest(base, "/api/projects/" + id + "/export")).body.export;

    const badFormat = await jsonRequest(base, "/api/local/import", "POST", {
      export: { ...exported, format: "ALI_QX_PROJECT_EXPORT_V99" }
    });
    assert.equal(badFormat.response.status, 400);
    assert.equal(badFormat.body.error, "INVALID_PROJECT_EXPORT");

    const unsafePath = await jsonRequest(base, "/api/local/import", "POST", {
      export: { ...exported, project: { ...exported.project, name: "Unsafe copy" },
        files: [{ path: "../outside.qx", content: "DATA.CREATE(x, 1)" }] }
    });
    assert.equal(unsafePath.response.status, 400);

    const duplicatePaths = await jsonRequest(base, "/api/local/import", "POST", {
      export: { ...exported, project: { ...exported.project, name: "Duplicate paths" },
        files: [{ path: "main.qx", content: "a" }, { path: "main.qx", content: "b" }] }
    });
    assert.equal(duplicatePaths.response.status, 400);

    const projects = await jsonRequest(base, "/api/projects");
    assert.equal(projects.body.projects.length, 1);
    assert.equal(projects.body.projects[0].id, id);
  });
});

test("local project import rejects malformed JSON and unsupported methods", async () => {
  await withServer(async (base) => {
    const method = await fetch(base + "/api/local/import", { method: "GET" });
    assert.equal(method.status, 405);
    const malformed = await fetch(base + "/api/local/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{"
    });
    assert.equal(malformed.status, 400);
  });
});

test("local persistence rejects stale revisions, unsafe paths and cross-origin mutations", async () => {
  await withServer(async (base) => {
    const created = await jsonRequest(base, "/api/projects", "POST", { name: "Guarded" });
    const id = created.body.project.id;

    const conflict = await jsonRequest(base, "/api/projects/" + id + "/files", "PUT", {
      expectedRevision: 9,
      files: []
    });
    assert.equal(conflict.response.status, 409);
    assert.equal(conflict.body.error, "REVISION_CONFLICT");

    const unsafe = await jsonRequest(base, "/api/projects/" + id + "/files", "PUT", {
      expectedRevision: 1,
      files: [{ path: "../outside.txt", content: "no" }]
    });
    assert.equal(unsafe.response.status, 400);
    assert.equal(unsafe.body.error, "INVALID_FILE_SAVE");

    const crossOrigin = await fetch(base + "/api/projects", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://untrusted.example"
      },
      body: JSON.stringify({ name: "Nope" })
    });
    assert.equal(crossOrigin.status, 403);
  });
});

test("capability registry reports connected and unavailable operations without claiming readiness", async () => {
  await withServer(async (base) => {
    const { response, body } = await jsonRequest(base, "/api/capabilities");
    assert.equal(response.status, 200);
    assert.equal(body.schemaVersion, "1.0.0");
    const states = Object.fromEntries(body.capabilities.map((item) => [item.id, item.state]));
    assert.equal(states["qx.analysis"], "available");
    assert.equal(states["qx.diagnostics"], "available");
    assert.equal(states["qx.web-build"], "available");
    assert.equal(states["qx.build-orchestrator"], "engine_only");
    assert.equal(states["qx.android-build"], "host_unavailable");
    assert.equal(states["qx.smart-tests"], "engine_only");
    assert.equal(states["qx.approved-repair"], "engine_only");
    assert.equal(body.capabilities.find((item) => item.id === "qx.smart-tests").operation, null);
    assert.equal(body.capabilities.find((item) => item.id === "qx.android-build").operation, null);
    const method = await fetch(base + "/api/capabilities", { method: "POST" });
    assert.equal(method.status, 405);
  });
});

test("QX analysis endpoint connects parser, semantic analyzer and QIR validation", async () => {
  await withServer(async (base) => {
    const valid = await jsonRequest(base, "/api/qx/analyze", "POST", {
      source: "DATA.CREATE(total, 4 + 5)"
    });
    assert.equal(valid.response.status, 200);
    assert.equal(valid.body.status, "analyzed");
    assert.equal(valid.body.semantic.valid, true);
    assert.equal(valid.body.qir.valid, true);
    assert.equal(valid.body.syntax.topLevelStatements, 1);
    assert.equal(typeof valid.body.qir.instructionCount, "number");

    const invalid = await jsonRequest(base, "/api/qx/analyze", "POST", {
      source: "THIS IS NOT VALID QX"
    });
    assert.equal(invalid.response.status, 422);
    assert.equal(invalid.body.status, "invalid");
    assert.equal(invalid.body.phase, "parse");
    assert.equal(Array.isArray(invalid.body.diagnostics), true);
  });
});

test("QX analysis endpoint returns semantic diagnostics with source locations", async () => {
  await withServer(async (base) => {
    const result = await jsonRequest(base, "/api/qx/analyze", "POST", {
      source: ["DATA.CREATE(value, 1)", "DATA.CREATE(value, 2)", "DATA.SET(missing, 3)"].join("\n")
    });
    assert.equal(result.response.status, 422);
    assert.equal(result.body.status, "invalid");
    assert.equal(result.body.phase, "semantic");
    assert.ok(result.body.diagnostics.some((item) => item.code === "QX3001"));
    assert.ok(result.body.diagnostics.some((item) => item.code === "QX3003"));
    for (const item of result.body.diagnostics) {
      assert.equal(typeof item.code, "string");
      assert.equal(typeof item.message, "string");
      assert.ok(Number.isInteger(item.location?.line) && item.location.line > 0);
      assert.ok(Number.isInteger(item.location?.column) && item.location.column > 0);
    }
  });
});
test("QX analysis endpoint rejects unsupported methods and oversized or unknown input fields", async () => {
  await withServer(async (base) => {
    const method = await fetch(base + "/api/qx/analyze");
    assert.equal(method.status, 405);
    const unknown = await jsonRequest(base, "/api/qx/analyze", "POST", {
      source: "DATA.CREATE(total, 1)",
      permissions: ["anything"]
    });
    assert.equal(unknown.response.status, 400);
    assert.equal(unknown.body.error, "INVALID_ANALYSIS_INPUT");
  });
});

test("QX analysis endpoint enforces JSON and source-size boundaries", async () => {
  await withServer(async (base) => {
    const wrongType = await fetch(base + "/api/qx/analyze", { method: "POST", body: "source" });
    assert.equal(wrongType.status, 415);

    const empty = await jsonRequest(base, "/api/qx/analyze", "POST", { source: "" });
    assert.equal(empty.response.status, 400);
    assert.equal(empty.body.error, "INVALID_ANALYSIS_INPUT");

    const oversized = await jsonRequest(base, "/api/qx/analyze", "POST", { source: "x".repeat(100_001) });
    assert.equal(oversized.response.status, 400);
    assert.equal(oversized.body.error, "INVALID_ANALYSIS_INPUT");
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
    assert.match(body.metadata.sourceDigest, /^sha256:[a-f0-9]{64}$/);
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
