import test from "node:test";
import assert from "node:assert/strict";
import { createAIAssistantMCPServer, filterSensitiveWorkspaceEntries, isSensitiveWorkspacePath } from "../src/ai-assistant-mcp.js";

function provider(capabilities = ["project.list", "project.open"]) {
  return {
    id: "test-local",
    name: "Test local provider",
    capabilities,
    async listProjects() { return []; },
    async openProject() { throw new Error("not used"); },
    async getAndroidBuildJob({ jobId, projectId }) {
      return { jobId, projectId, status: "succeeded" };
    },
    async startAndroidBuild({ project, expectedProjectDigest }) {
      return { jobId: "12345678-1234-4234-8234-123456789012", projectId: project.projectId, projectDigest: expectedProjectDigest, status: "queued" };
    },
    async getLatestAndroidBuildJob({ projectId }) {
      return { jobId: "12345678-1234-4234-8234-123456789012", projectId, status: "succeeded" };
    },
    async transferAndroidBuildArtifact() {
      return { jobId: "12345678-1234-4234-8234-123456789012" };
    }
  };
}

test("AI assistant facade exposes build-job status only when the provider supports it", async () => {
  const withoutBuild = createAIAssistantMCPServer({ providers: [provider()] });
  assert.equal(withoutBuild.listTools().some(tool => tool.name === "qx_android_build_debug_latest"), false);
  const withBuild = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "android.build.debug.status", "android.build.debug.start"])]
  });
  const names = withBuild.listTools().map(tool => tool.name);
  assert.ok(names.includes("qx_android_build_debug_latest"));
  assert.ok(names.includes("qx_android_build_debug_status"));
  assert.ok(names.includes("qx_android_build_debug_start"));
  const statusOnly = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "android.build.debug.status"])]
  });
  assert.equal(statusOnly.listTools().some(tool => tool.name === "qx_android_build_debug_start"), false);
  const latest = await withBuild.callTool("qx_android_build_debug_latest", {
    providerId: "test-local", projectId: "demo"
  });
  assert.equal(latest.isError, false);
  assert.equal(latest.structuredContent.job.status, "succeeded");
});

test("AI assistant exposes APK transfer only with the private workspace bridge and provider capability", () => {
  const noBridge = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "android.build.debug.status",
      "android.build.debug.start", "android.build.debug.transfer"])]
  });
  assert.equal(noBridge.listTools().some(tool =>
    tool.name === "qx_android_build_debug_artifact_transfer"), false);

  const withBridge = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "android.build.debug.status",
      "android.build.debug.start", "android.build.debug.transfer"])],
    workspaceConfig: {
      transport: "abstract-unix",
      socketPath: "\0ali-qx-ws-" + "d".repeat(32),
      token: "a".repeat(43)
    }
  });
  assert.equal(withBridge.listTools().some(tool =>
    tool.name === "qx_android_build_debug_artifact_transfer"), true);
});

test("AI assistant facade exposes read, draft, review, and repair preparation tools only", () => {
  const server = createAIAssistantMCPServer({ providers: [provider()] });
  const names = server.listTools().map(tool => tool.name);
  assert.deepEqual(names, [
    "qx_environment_list",
    "qx_android_toolchain_probe",
    "qx_project_list",
    "qx_project_select",
    "qx_project_manifest_validate",
    "qx_project_diagnose",
    "qx_project_draft_create",
    "qx_project_review_submit",
    "qx_repair_propose",
    "qx_repair_preview"
  ]);
  for (const forbidden of [
    "qx_project_approve",
    "qx_repair_execute",
    "qx_smart_test",
    "qx_android_build_debug_start",
    "qx_language_execute",
    "qx_workspace_read",
    "shell_exec"
  ]) {
    assert.equal(names.includes(forbidden), false);
  }
});

test("AI assistant advertises smart tests only for providers with a trusted test context", () => {
  const withoutTests = createAIAssistantMCPServer({ providers: [provider()] });
  assert.equal(withoutTests.listTools().some(tool => tool.name === "qx_smart_test"), false);
  const withTests = createAIAssistantMCPServer({
    providers: [({ ...provider(["project.list", "project.open", "test.run"]), createSmartTestContext: async () => ({}) })]
  });
  assert.equal(withTests.listTools().some(tool => tool.name === "qx_smart_test"), true);
});

test("repair execution requires a validated workspace bridge, write capability, and trusted approval host", () => {
  const readOnly = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "workspace.write"])]
  });
  assert.equal(readOnly.listTools().some(tool => tool.name === "qx_repair_execute"), false);

  const approvedHost = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "workspace.write"])],
    approvalHost: async () => ({ approved: false }),
    workspaceConfig: {
      endpoint: "http://127.0.0.1:43127",
      token: "a".repeat(48)
    }
  });
  assert.equal(approvedHost.listTools().some(tool => tool.name === "qx_repair_execute"), true);
  assert.equal(approvedHost.listTools().some(tool => tool.name === "qx_project_approve"), false);
});

test("unadvertised project approval and execution calls are denied before core dispatch", async () => {
  const server = createAIAssistantMCPServer({ providers: [provider()] });
  for (const name of ["qx_project_approve", "qx_repair_execute", "qx_smart_test", "shell_exec"]) {
    const result = await server.callTool(name, {});
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /QX_AI_MCP_TOOL_NOT_ALLOWED/);
  }
});

test("draft creation is a pure operation and returns an unpersisted draft", async () => {
  const server = createAIAssistantMCPServer();
  const result = await server.callTool("qx_project_draft_create", {
    projectId: "assistant-draft",
    target: "web",
    title: "Assistant draft",
    description: "A draft generated by the assistant",
    requirements: ["Show a welcome page"],
    pages: [{ id: "home", title: "Home" }]
  });
  assert.equal(result.isError, false);
  assert.equal(result.structuredContent.status, "draft");
  assert.equal(result.structuredContent.projectId, "assistant-draft");
});

test("assistant facade exposes only read-only Workspace tools when a validated bridge is configured", () => {
  const server = createAIAssistantMCPServer({
    workspaceConfig: {
      endpoint: "http://127.0.0.1:43127",
      token: "a".repeat(48)
    }
  });
  const names = server.listTools().map(tool => tool.name);
  assert.ok(names.includes("qx_workspace_project_list"));
  assert.ok(names.includes("qx_workspace_entries"));
  assert.ok(names.includes("qx_workspace_read"));
  assert.ok(names.includes("qx_workspace_analyze"));
  for (const forbidden of [
    "qx_workspace_write",
    "qx_workspace_delete",
    "qx_workspace_create",
    "qx_project_approve",
    "qx_repair_execute",
    "shell_exec"
  ]) {
    assert.equal(names.includes(forbidden), false);
  }
});

test("assistant blocks common credentials, signing material, and internal metadata paths", () => {
  for (const path of [
    ".env",
    ".env.production",
    ".ssh/id_ed25519",
    ".aws/credentials",
    "secrets/access-token.json",
    "android/key.properties",
    "release/production.jks",
    "private-key.pem",
    "../outside.txt",
    "/absolute/path.txt",
    "C:\\private\\credentials.json"
  ]) {
    assert.equal(isSensitiveWorkspacePath(path), true, path);
  }
  for (const path of ["lib/main.dart", "assets/logo.svg", "docs/README.md"]) {
    assert.equal(isSensitiveWorkspacePath(path), false, path);
  }
});

test("workspace entry results hide sensitive file and directory names", () => {
  const result = filterSensitiveWorkspaceEntries({
    isError: false,
    content: [],
    structuredContent: {
      project: { projectId: "demo" },
      entries: [
        { path: "lib/main.dart", directory: false },
        { path: ".env", directory: false },
        { path: "keys/release.jks", directory: false },
        { path: ".ssh", directory: true }
      ]
    }
  });
  assert.deepEqual(
    result.structuredContent.entries.map(entry => entry.path),
    ["lib/main.dart"]
  );
  assert.match(result.content[0].text, /lib\/main\.dart/);
  assert.doesNotMatch(result.content[0].text, /release\.jks|\.env|\.ssh/);
});

test("assistant refuses secret-path reads and repairs before dispatch or approval", async () => {
  let approvals = 0;
  const server = createAIAssistantMCPServer({
    providers: [provider(["project.list", "project.open", "workspace.write"])],
    approvalHost: async () => {
      approvals += 1;
      return { approved: true, signature: "not-used" };
    },
    workspaceConfig: {
      endpoint: "http://127.0.0.1:43127",
      token: "a".repeat(48)
    }
  });
  const read = await server.callTool("qx_workspace_read", {
    projectId: "demo",
    path: ".env"
  });
  const preview = await server.callTool("qx_repair_preview", {
    changes: [{ relativePath: "android/key.properties" }]
  });
  const execute = await server.callTool("qx_repair_execute", {
    changes: [{ relativePath: "release/production.jks" }]
  });
  for (const result of [read, preview, execute]) {
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /QX_AI_MCP_SENSITIVE_PATH_BLOCKED/);
  }
  assert.equal(approvals, 0);
});


test("Mwmbl search is advertised only when a trusted search host is injected", () => {
  const withoutSearch = createAIAssistantMCPServer();
  assert.equal(withoutSearch.listTools().some(tool => tool.name === "qx_web_search"), false);
  const withSearch = createAIAssistantMCPServer({
    webSearch: { async search() { return { provider: "mwmbl", results: [] }; } }
  });
  const definition = withSearch.listTools().find(tool => tool.name === "qx_web_search");
  assert.ok(definition);
  assert.deepEqual(definition.inputSchema.required, ["query"]);
  assert.equal(definition.inputSchema.properties.query.maxLength, 500);
});

test("Mwmbl search sends only the bounded query to the trusted host and returns bounded untrusted results", async () => {
  let received;
  const controller = new AbortController();
  const server = createAIAssistantMCPServer({
    webSearch: {
      async search(query, options) {
        received = { query, signal: options.signal };
        return {
          provider: "mwmbl",
          query,
          resultCount: 1,
          results: [{ title: "QX docs", url: "https://example.org/qx", snippet: "External data" }]
        };
      }
    }
  });
  const result = await server.callTool("qx_web_search", { query: "QX Core" }, { signal: controller.signal });
  assert.equal(received.query, "QX Core");
  assert.equal(received.signal, controller.signal);
  assert.equal(result.isError, false);
  assert.equal(result.structuredContent.provider, "mwmbl");
  assert.match(result.content[0].text, /External data/);
});

test("Mwmbl search rejects malformed queries and does not invoke the host", async () => {
  let calls = 0;
  const server = createAIAssistantMCPServer({
    webSearch: { async search() { calls += 1; return { results: [] }; } }
  });
  for (const query of ["", "   ", "x".repeat(501)]) {
    const result = await server.callTool("qx_web_search", { query });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /QX_WEB_SEARCH_INPUT_INVALID/);
  }
  assert.equal(calls, 0);
});

test("Mwmbl search hides upstream error details and returns a stable error envelope", async () => {
  const server = createAIAssistantMCPServer({
    webSearch: {
      async search() {
        throw Object.assign(new Error("private upstream detail"), { code: "QX_WEB_SEARCH_HTTP_ERROR" });
      }
    }
  });
  const result = await server.callTool("qx_web_search", { query: "QX" });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /QX_WEB_SEARCH_HTTP_ERROR/);
  assert.doesNotMatch(result.content[0].text, /private upstream detail/);
});

test("Mwmbl keeps structured results without duplicating them in text content", async () => {
  const payload = {
    provider: "mwmbl",
    results: [{
      title: "UNIQUE_RESULT_TITLE",
      url: "https://example.com",
      snippet: "UNIQUE_RESULT_SNIPPET"
    }]
  };
  const server = createAIAssistantMCPServer({
    webSearch: { async search() { return payload; } }
  });
  const result = await server.callTool("qx_web_search", { query: "QX" });
  assert.equal(result.isError, false);
  assert.deepEqual(result.structuredContent, payload);
  assert.equal(result.content.length, 1);
  assert.doesNotMatch(result.content[0].text, /UNIQUE_RESULT_TITLE|UNIQUE_RESULT_SNIPPET/);
});
