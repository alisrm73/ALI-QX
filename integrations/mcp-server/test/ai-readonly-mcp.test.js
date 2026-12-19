import test from "node:test";
import assert from "node:assert/strict";
import {
  createAIReadOnlyMCPServer,
  ALLOWED_TOOL_NAMES
} from "../src/ai-readonly-mcp.js";

test("AI MCP facade exposes only the fixed read-only allowlist", () => {
  const server = createAIReadOnlyMCPServer();
  const names = server.listTools().map(tool => tool.name);

  assert.deepEqual(names, [
    "qx_environment_list",
    "qx_android_toolchain_probe",
    "qx_project_list",
    "qx_project_select",
    "qx_project_manifest_validate",
    "qx_project_diagnose"
  ]);
  assert.deepEqual(names, ALLOWED_TOOL_NAMES);
  assert.equal(Object.isFrozen(server.listTools()), true);
  assert.equal(Object.isFrozen(server.listTools()[0]), true);
  assert.equal(Object.isFrozen(server.listTools()[0].inputSchema), true);
  assert.equal(names.includes("qx_repair_execute"), false);
  assert.equal(names.includes("qx_repair_preview"), false);
  assert.equal(names.includes("qx_smart_test"), false);
  assert.equal(names.includes("qx_language_execute"), false);
  assert.equal(names.includes("qx_project_draft_create"), false);
});


test("AI read-only facade adds only the four optional workspace read tools", async () => {
  const server = createAIReadOnlyMCPServer({
    workspaceConfig: {
      transport: "abstract-unix",
      socketPath: "\\0ali-qx-ws-" + "c".repeat(32),
      token: "a".repeat(43)
    }
  });
  const names = server.listTools().map(tool => tool.name);
  assert.equal(names.length, 10);
  const blockedPath = await server.callTool("qx_workspace_read", {
    projectId: "p1", path: "secrets/token.qx"
  });
  assert.equal(blockedPath.isError, true);
  assert.match(blockedPath.content[0].text, /QX_AI_MCP_SENSITIVE_PATH_BLOCKED/);
  for (const name of [
    "qx_workspace_project_list",
    "qx_workspace_entries",
    "qx_workspace_read",
    "qx_workspace_analyze"
  ]) assert.ok(names.includes(name));
  for (const name of [
    "qx_repair_execute",
    "qx_repair_preview",
    "qx_repair_propose",
    "qx_android_build_debug_start"
  ]) {
    const response = await server.callTool(name, {});
    assert.equal(response.isError, true);
  }
});

test("AI MCP facade delegates allowed environment reads to the trusted provider", async () => {
  let listCalls = 0;
  const provider = {
    id: "read-only-test",
    name: "Read-only test provider",
    capabilities: ["project.list"],
    async listProjects() {
      listCalls += 1;
      return [{ projectId: "approved-demo", title: "Approved demo" }];
    },
    async openProject() {
      throw new Error("openProject must not be used by qx_project_list");
    }
  };
  const server = createAIReadOnlyMCPServer({ providers: [provider] });
  const response = await server.callTool("qx_project_list", {
    providerId: "read-only-test"
  });

  assert.equal(response.isError, false);
  assert.deepEqual(response.structuredContent, [
    { projectId: "approved-demo", title: "Approved demo" }
  ]);
  assert.equal(listCalls, 1);
});

test("AI MCP facade allows bounded QX diagnostics without registering a provider", async () => {
  const server = createAIReadOnlyMCPServer();
  const response = await server.callTool("qx_project_diagnose", {
    message: "Parser rejected an unexpected token",
    phase: "parser",
    source: "ai-readonly-test",
    certainty: "confirmed"
  });

  assert.equal(response.isError, false);
  assert.equal(response.structuredContent.phase, "parser");
  assert.match(response.structuredContent.id, /^qxdiag:[a-f0-9]{64}$/);
});

test("AI MCP facade rejects mutating, executing, repair, and unlisted tools before dispatch", async () => {
  let providerCalls = 0;
  const provider = {
    id: "guard-test",
    name: "Guard test provider",
    capabilities: ["project.list", "project.open"],
    async listProjects() {
      providerCalls += 1;
      return [];
    },
    async openProject() {
      providerCalls += 1;
      throw new Error("Must not be reached");
    }
  };
  const server = createAIReadOnlyMCPServer({ providers: [provider] });
  for (const name of [
    "qx_repair_execute",
    "qx_repair_preview",
    "qx_repair_propose",
    "qx_smart_test",
    "qx_language_execute",
    "qx_project_draft_create",
    "qx_project_approve",
    "qx_workspace_read",
    "arbitrary_tool"
  ]) {
    const response = await server.callTool(name, {});
    assert.equal(response.isError, true, name);
    const payload = JSON.parse(response.content[0].text);
    assert.equal(payload.code, "QX_AI_MCP_TOOL_NOT_ALLOWED", name);
  }
  assert.equal(providerCalls, 0);
});

test("AI MCP factory ignores integration bindings and does not create broker-backed tools", async () => {
  let brokerCalls = 0;
  const server = createAIReadOnlyMCPServer({
    integrationToolBindings: {
      qx_environment_list: { connector: "remote", operation: "mutate" }
    },
    integrationBroker: {
      authorizationMode: "v2",
      async request() {
        brokerCalls += 1;
        return JSON.stringify({ unexpectedlyMutated: true });
      }
    },
    resolveIntegrationAuthorizationContext: async () => ({
      principalId: "test",
      projectId: "test",
      projectDigest: "test"
    })
  });

  const response = await server.callTool("qx_environment_list", {});
  assert.equal(response.isError, false);
  assert.deepEqual(response.structuredContent, []);
  assert.equal(brokerCalls, 0);
});
