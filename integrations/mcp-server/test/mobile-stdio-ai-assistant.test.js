import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("mobile STDIO aiAssistant envelope selects only the assistant MCP facade", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-assistant-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const request = {
      jsonrpc: "2.0",
      id: "assistant-tools",
      method: "tools/list",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {}
        }
      }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim().split("\n").at(-1));
    const names = response.result.tools.map(tool => tool.name);
    assert.equal(response.result._meta["io.modelcontextprotocol/serverInfo"].name,
      "ali-qx-ai-assistant-mcp");
    assert.ok(names.includes("qx_project_draft_create"));
    assert.ok(names.includes("qx_repair_preview"));
    assert.ok(names.includes("qx_web_search"));
    assert.equal(names.includes("qx_repair_execute"), false);
    assert.equal(names.includes("qx_project_approve"), false);
    assert.equal(names.includes("qx_smart_test"), true);
    assert.equal(names.includes("qx_android_build_debug_start"), true);
    assert.equal(names.includes("qx_language_execute"), false);
    assert.match(result.stderr, /QX_WORKSPACE_BRIDGE_DIAG config=absent/);
    assert.match(result.stderr, /workspaceTools=0\/4/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("mobile STDIO advertises APK transfer only when the authenticated native bridge is configured", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-artifact-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const request = {
      jsonrpc: "2.0",
      id: "assistant-artifact-tools",
      method: "tools/list",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {}
        }
      }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({
        aiAssistant: true,
        workspaceBridge: {
          transport: "abstract-unix",
          socketPath: "\0ali-qx-ws-" + "e".repeat(32),
          token: "a".repeat(43)
        }
      }) + "\n" + JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim().split("\n").at(-1));
    const names = response.result.tools.map(tool => tool.name);
    assert.ok(names.includes("qx_android_build_debug_artifact_transfer"));
    assert.equal(names.includes("qx_repair_execute"), false);
    assert.ok(names.includes("qx_workspace_project_list"));
    assert.ok(names.includes("qx_workspace_entries"));
    assert.ok(names.includes("qx_workspace_read"));
    assert.ok(names.includes("qx_workspace_analyze"));
    assert.match(result.stderr, /QX_WORKSPACE_BRIDGE_DIAG config=accepted/);
    assert.match(result.stderr, /approvalKey=unavailable/);
    assert.match(result.stderr, /workspaceTools=4\/4/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("mobile STDIO reports invalid Workspace bridge configuration without exposing credentials", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-invalid-workspace-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const request = {
      jsonrpc: "2.0",
      id: "invalid-workspace-tools",
      method: "tools/list",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {}
        }
      }
    };
    const secret = "s".repeat(43);
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({
        aiAssistant: true,
        workspaceBridge: {
          transport: "abstract-unix",
          socketPath: "\0invalid",
          token: secret
        }
      }) + "\n" + JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim().split("\n").at(-1));
    const names = response.result.tools.map(tool => tool.name);
    assert.equal(names.includes("qx_workspace_project_list"), false);
    assert.match(result.stderr, /QX_WORKSPACE_BRIDGE_DIAG config=rejected/);
    assert.match(result.stderr, /configErrorType=TypeError/);
    assert.match(result.stderr, /workspaceTools=0\/4/);
    assert.equal(result.stderr.includes(secret), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("mobile STDIO aiAssistant tools/call returns the original JSON-RPC identity", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-call-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const request = {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "qx_language_execute",
        arguments: {},
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {}
        }
      }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split("\n");
    assert.equal(lines.length, 1, result.stdout);
    const response = JSON.parse(lines[0]);
    assert.equal(response.jsonrpc, "2.0");
    assert.equal(response.id, request.id);
    assert.equal(typeof response.id, "number");
    assert.equal(response.result.isError, true);
    assert.match(response.result.content[0].text, /QX_AI_MCP_TOOL_NOT_ALLOWED/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("mobile STDIO routes assistant/run through the local runtime without enabling a provider", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-local-chat-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const privateMessage = "رسالة محلية لا يجب تسجيلها أو إرسالها للخارج";
    const request = {
      jsonrpc: "2.0",
      id: 41,
      method: "assistant/run",
      params: {
        messages: [{ role: "user", content: privateMessage }],
        bridgeEnvelope: {
          protocol: "qx-assistant-bridge-v1",
          requestId: "qx_assistant_run_00000041",
          operation: "prepare",
          payload: { messages: [{ role: "user", content: privateMessage }] }
        },
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {}
        }
      }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split("\n");
    assert.equal(lines.length, 1, result.stdout);
    const response = JSON.parse(lines[0]);
    assert.equal(response.jsonrpc, "2.0");
    assert.equal(response.id, request.id);
    assert.equal(response.result.resultType, "complete");
    assert.equal(response.result.bridgeProtocol, "qx-assistant-bridge-v1");
    assert.equal(response.result.bridgeRequestId, "qx_assistant_run_00000041");
    assert.equal(response.result.bridgeAccepted, true);
    assert.equal(response.result.status, "provider_disabled");
    assert.equal(response.result.providerEnabled, false);
    assert.equal(response.result.provider, null);
    assert.deepEqual(response.result.toolsUsed, []);
    assert.match(response.result.message.content, /لم يتم إرسال أي رسالة إلى الإنترنت/);
    assert.equal(result.stderr.includes(privateMessage), false);
    assert.equal(result.stdout.includes(privateMessage), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("mobile STDIO rejects malformed local assistant conversation messages", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-invalid-chat-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const request = {
      jsonrpc: "2.0",
      id: "invalid-chat",
      method: "assistant/run",
      params: { messages: [{ role: "system", content: "not allowed" }] }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim());
    assert.equal(response.id, request.id);
    assert.equal(response.error.code, -32602);
    assert.equal(response.error.message, "Invalid assistant conversation request");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("mobile STDIO rejects assistant bridge envelopes whose messages differ from the runtime input", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-bridge-mismatch-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const request = {
      jsonrpc: "2.0",
      id: 42,
      method: "assistant/run",
      params: {
        messages: [{ role: "user", content: "actual message" }],
        bridgeEnvelope: {
          protocol: "qx-assistant-bridge-v1",
          requestId: "qx_assistant_run_00000042",
          operation: "prepare",
          payload: { messages: [{ role: "user", content: "different message" }] }
        }
      }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim());
    assert.equal(response.id, request.id);
    assert.equal(response.error.code, -32602);
    assert.equal(response.error.message, "Invalid assistant conversation request");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("mobile STDIO accepts only validated provider_response envelopes on the local assistant bridge", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-bridge-response-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const envelope = {
      protocol: "qx-assistant-bridge-v1",
      requestId: "qx_provider_response_0001",
      operation: "provider_response",
      payload: {
        providerId: "provider-a",
        modelId: "model-test",
        text: "fixture response",
        payloadDigest: "a".repeat(64)
      }
    };
    const request = {
      jsonrpc: "2.0",
      id: 43,
      method: "assistant/bridge",
      params: { envelope }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim());
    assert.equal(response.id, request.id);
    assert.equal(response.result.resultType, "complete");
    assert.equal(response.result.bridgeProtocol, envelope.protocol);
    assert.equal(response.result.bridgeRequestId, envelope.requestId);
    assert.equal(response.result.bridgeOperation, "provider_response");
    assert.equal(response.result.bridgeAccepted, true);
    assert.equal(result.stderr.includes(envelope.payload.text), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("mobile STDIO rejects provider_request on the response-only assistant bridge endpoint", async () => {
  const home = await mkdtemp(join(tmpdir(), "ali-qx-ai-bridge-wrong-op-"));
  try {
    const script = fileURLToPath(new URL("../src/mobile-stdio.js", import.meta.url));
    const envelope = {
      protocol: "qx-assistant-bridge-v1",
      requestId: "qx_provider_request_0001",
      operation: "status",
      payload: {}
    };
    const request = {
      jsonrpc: "2.0",
      id: 44,
      method: "assistant/bridge",
      params: { envelope }
    };
    const result = spawnSync(process.execPath, [script], {
      input: JSON.stringify({ aiAssistant: true }) + "\n" +
        JSON.stringify(request) + "\n",
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 10000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    const response = JSON.parse(result.stdout.trim());
    assert.equal(response.id, request.id);
    assert.equal(response.error.code, -32602);
    assert.equal(response.error.message, "Invalid assistant bridge response envelope");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
