import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { createQXMCPServer, createQXStdioTransport } from "../src/index.js";

function nextMessage(stream) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const onData = chunk => {
      buffer += chunk.toString("utf8");
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      stream.off("data", onData);
      try { resolve(JSON.parse(buffer.slice(0, newline))); }
      catch (error) { reject(error); }
    };
    stream.on("data", onData);
  });
}

function nextMessageWithId(stream, expectedId) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const onData = chunk => {
      buffer += chunk.toString("utf8");
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        try {
          const message = JSON.parse(line);
          if (message.id === expectedId) {
            stream.off("data", onData);
            resolve(message);
            return;
          }
        } catch (error) {
          stream.off("data", onData);
          reject(error);
          return;
        }
      }
    };
    stream.on("data", onData);
  });
}

function meta(protocolVersion = "2026-07-28") {
  return {
    "io.modelcontextprotocol/protocolVersion": protocolVersion,
    "io.modelcontextprotocol/clientInfo": { name: "test-client", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": {}
  };
}

test("stdio transport serves stateless MCP discovery and tool listing", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const errors = [];
  const server = createQXMCPServer();
  const transport = createQXStdioTransport(server, {
    input,
    output,
    onError: error => errors.push(error)
  });

  let response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "server/discover",
    params: { _meta: meta() }
  }) + "\n");
  const discovery = await response;
  assert.equal(discovery.result.resultType, "complete");
  assert.deepEqual(discovery.result.supportedVersions, ["2026-07-28"]);
  assert.equal(discovery.result._meta["io.modelcontextprotocol/serverInfo"].name, "ali-qx-mcp-bridge");

  response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: { _meta: meta() }
  }) + "\n");
  const listed = await response;
  assert.equal(listed.result.resultType, "complete");
  assert.ok(listed.result.tools.some(tool => tool.name === "qx_environment_list"));
  assert.ok(listed.result.tools.some(tool => tool.name === "qx_repair_execute"));
  assert.deepEqual(errors, []);

  transport.close();
  input.destroy();
  output.destroy();
});

test("stdio transport rejects requests without required per-request metadata", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const server = createQXMCPServer();
  const transport = createQXStdioTransport(server, { input, output, onError: () => {} });

  const response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/list",
    params: {}
  }) + "\n");
  const rejected = await response;
  assert.equal(rejected.error.code, -32602);

  transport.close();
  input.destroy();
  output.destroy();
});

test("stdio transport rejects unsupported protocol versions with supported versions", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const server = createQXMCPServer();
  const transport = createQXStdioTransport(server, { input, output, onError: () => {} });

  const response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 4,
    method: "server/discover",
    params: { _meta: meta("2025-11-25") }
  }) + "\n");
  const rejected = await response;
  assert.equal(rejected.error.code, -32022);
  assert.deepEqual(rejected.error.data.supportedVersions, ["2026-07-28"]);

  transport.close();
  input.destroy();
  output.destroy();
});


test("stdio transport enforces a global concurrent tool-call limit and emits metadata-only audit records", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  let releaseFirst;
  let calls = 0;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool() {
      calls += 1;
      if (calls === 1) {
        return await new Promise(resolve => { releaseFirst = resolve; });
      }
      return { isError: false, structuredContent: { ok: true } };
    }
  };
  const transport = createQXStdioTransport(server, {
    input, output, onError: () => {}, onAudit: record => audit.push(record),
    maxConcurrentRequests: 1, maxRequestsPerWindow: 10
  });
  const request = (id, projectId) => JSON.stringify({
    jsonrpc: "2.0", id, method: "tools/call",
    params: { _meta: meta(), name: "qx_project_list", arguments: { providerId: "test-provider", projectId, secret: "must-not-be-logged" } }
  }) + "\n";

  const firstResponse = nextMessageWithId(output, 10);
  input.write(request(10, "project-one"));
  await Promise.resolve();
  const secondResponse = nextMessageWithId(output, 11);
  input.write(request(11, "project-two"));

  const limited = await secondResponse;
  assert.equal(limited.error.code, -32028);
  assert.equal(calls, 1);

  releaseFirst({ isError: false, structuredContent: { ok: true } });
  const completed = await firstResponse;
  assert.equal(completed.result.structuredContent.ok, true);
  assert.deepEqual(audit.map(item => item.outcome), ["concurrency_limited", "success"]);
  assert.equal(audit[0].projectId, "project-two");
  assert.equal(audit[1].projectId, "project-one");
  assert.ok(audit.every(item => item.actor === "stdio-client" && item.method === "tools/call"));
  assert.ok(audit.every(item => !Object.hasOwn(item, "secret") && !Object.hasOwn(item, "arguments")));

  transport.close();
  input.destroy();
  output.destroy();
});

test("stdio transport enforces a per-process request rate limit", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool() { return { isError: false, structuredContent: { ok: true } }; }
  };
  const transport = createQXStdioTransport(server, {
    input, output, onError: () => {}, onAudit: record => audit.push(record),
    maxRequestsPerWindow: 1, rateWindowMs: 60000
  });
  const request = id => JSON.stringify({
    jsonrpc: "2.0", id, method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n";

  let response = nextMessage(output);
  input.write(request(20));
  assert.equal((await response).result.structuredContent.ok, true);

  response = nextMessage(output);
  input.write(request(21));
  const limited = await response;
  assert.equal(limited.error.code, -32029);
  assert.deepEqual(audit.map(item => item.outcome), ["success", "rate_limited"]);

  transport.close();
  input.destroy();
  output.destroy();
});


test("stdio cancellation notification aborts an active smart-test tool call", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  let receivedSignal;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool(name, args, { signal }) {
      receivedSignal = signal;
      return await new Promise(resolve => {
        if (signal.aborted) {
          resolve({ isError: false, structuredContent: { status: "cancelled" } });
          return;
        }
        signal.addEventListener("abort", () => {
          resolve({ isError: false, structuredContent: { status: "cancelled" } });
        }, { once: true });
      });
    }
  };
  const transport = createQXStdioTransport(server, {
    input, output, onError: () => {}, onAudit: record => audit.push(record)
  });
  const response = nextMessageWithId(output, 30);
  input.write(JSON.stringify({
    jsonrpc: "2.0", id: 30, method: "tools/call",
    params: { _meta: meta(), name: "qx_smart_test", arguments: { providerId: "test", projectId: "project" } }
  }) + "\n");
  await new Promise(resolve => setImmediate(resolve));
  input.write(JSON.stringify({
    jsonrpc: "2.0", method: "notifications/cancelled",
    params: { requestId: 30, reason: "test cancellation" }
  }) + "\n");

  const completed = await response;
  assert.equal(receivedSignal.aborted, true);
  assert.equal(completed.result.structuredContent.status, "cancelled");
  assert.equal(audit[0].outcome, "cancelled");

  transport.close();
  input.destroy();
  output.destroy();
});


test("stdio transport rejects empty and duplicate active request ids without replacing the active request", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let releaseFirst;
  let calls = 0;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool() {
      calls += 1;
      return await new Promise(resolve => { releaseFirst = resolve; });
    }
  };
  const transport = createQXStdioTransport(server, { input, output, onError: () => {} });
  const request = id => JSON.stringify({
    jsonrpc: "2.0", id, method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n";

  const emptyResponse = nextMessage(output);
  input.write(request(""));
  assert.equal((await emptyResponse).error.code, -32600);
  assert.equal(calls, 0);

  input.write(request(40));
  await new Promise(resolve => setImmediate(resolve));
  const duplicateResponse = nextMessage(output);
  input.write(request(40));
  const duplicate = await duplicateResponse;
  assert.equal(duplicate.id, 40);
  assert.equal(duplicate.error.code, -32600);
  assert.equal(calls, 1);

  const firstResponse = nextMessage(output);
  releaseFirst({ isError: false, structuredContent: { ok: true } });
  const completed = await firstResponse;
  assert.equal(completed.id, 40);
  assert.equal(completed.result.structuredContent.ok, true);

  transport.close();
  input.destroy();
  output.destroy();
});


test("required audit is persisted before a tool is allowed to execute", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let calls = 0;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool() {
      calls += 1;
      return { isError: false, structuredContent: { ok: true } };
    }
  };
  const transport = createQXStdioTransport(server, {
    input,
    output,
    requireAudit: true,
    onError: () => {},
    onAudit: async () => { throw Object.assign(new Error("disk unavailable"), { code: "EIO" }); }
  });

  const response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 501,
    method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n");
  const rejected = await response;
  assert.equal(rejected.error.code, -32050);
  assert.equal(rejected.error.data.operationMayHaveCompleted, false);
  assert.equal(calls, 0);

  transport.close();
  input.destroy();
  output.destroy();
});

test("required audit records start and finish before returning a tool result", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  let calls = 0;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool() {
      calls += 1;
      return { isError: false, structuredContent: { ok: true } };
    }
  };
  const transport = createQXStdioTransport(server, {
    input,
    output,
    requireAudit: true,
    onError: () => {},
    onAudit: async record => { audit.push(record); }
  });

  const response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 502,
    method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n");
  const result = await response;
  assert.equal(result.result.structuredContent.ok, true);
  assert.equal(calls, 1);
  assert.deepEqual(audit.map(record => [record.phase, record.outcome]), [
    ["start", "started"],
    ["finish", "success"]
  ]);

  transport.close();
  input.destroy();
  output.destroy();
});

test("required audit finalization failure reports that the operation may have completed", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let auditCalls = 0;
  let toolCalls = 0;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool() {
      toolCalls += 1;
      return { isError: false, structuredContent: { ok: true } };
    }
  };
  const transport = createQXStdioTransport(server, {
    input,
    output,
    requireAudit: true,
    onError: () => {},
    onAudit: async () => {
      auditCalls += 1;
      if (auditCalls === 2) throw new Error("checkpoint write failed");
    }
  });

  const response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 503,
    method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n");
  const rejected = await response;
  assert.equal(toolCalls, 1);
  assert.equal(rejected.error.code, -32050);
  assert.equal(rejected.error.data.operationMayHaveCompleted, true);

  transport.close();
  input.destroy();
  output.destroy();
});


test("stdio cancellation applies to non-smart-test tool calls", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  let receivedSignal;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool(name, args, { signal }) {
      receivedSignal = signal;
      return await new Promise(resolve => {
        if (signal.aborted) {
          resolve({ isError: false, structuredContent: { status: "cancelled" } });
          return;
        }
        signal.addEventListener("abort", () => {
          resolve({ isError: false, structuredContent: { status: "cancelled" } });
        }, { once: true });
      });
    }
  };
  const transport = createQXStdioTransport(server, {
    input, output, onError: () => {}, onAudit: record => audit.push(record)
  });
  const response = nextMessageWithId(output, 601);
  input.write(JSON.stringify({
    jsonrpc: "2.0", id: 601, method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n");
  await new Promise(resolve => setImmediate(resolve));
  input.write(JSON.stringify({
    jsonrpc: "2.0", method: "notifications/cancelled",
    params: { requestId: 601, reason: "cancel read request" }
  }) + "\n");

  const completed = await response;
  assert.equal(receivedSignal.aborted, true);
  assert.equal(receivedSignal.reason.code, "QX_MCP_REQUEST_CANCELLED");
  assert.equal(completed.result.structuredContent.status, "cancelled");
  assert.equal(audit[0].outcome, "cancelled");

  transport.close();
  input.destroy();
  output.destroy();
});

test("stdio transport enforces a request-wide execution deadline", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  let receivedSignal;
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool(name, args, { signal }) {
      receivedSignal = signal;
      return await new Promise(resolve => {
        if (signal.aborted) {
          resolve({ isError: false, structuredContent: { status: "cancelled" } });
          return;
        }
        signal.addEventListener("abort", () => {
          resolve({ isError: false, structuredContent: { status: "cancelled" } });
        }, { once: true });
      });
    }
  };
  const transport = createQXStdioTransport(server, {
    input, output, onError: () => {}, onAudit: record => audit.push(record),
    maxToolExecutionMs: 100
  });
  const response = nextMessageWithId(output, 602);
  input.write(JSON.stringify({
    jsonrpc: "2.0", id: 602, method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n");

  const completed = await response;
  assert.equal(receivedSignal.aborted, true);
  assert.equal(receivedSignal.reason.code, "QX_MCP_REQUEST_DEADLINE_EXCEEDED");
  assert.equal(completed.result.structuredContent.status, "cancelled");
  assert.equal(audit[0].outcome, "deadline_exceeded");
  assert.equal(audit[0].errorCode, "QX_MCP_REQUEST_DEADLINE_EXCEEDED");

  transport.close();
  input.destroy();
  output.destroy();
});


test("stdio transport applies an extended deadline only to the named APK transfer tool", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const audit = [];
  const signals = [];
  const server = {
    name: "test-mcp",
    version: "1.0.0",
    listTools: () => [],
    async callTool(name, args, { signal }) {
      signals.push({ name, signal });
      return await new Promise(resolve => {
        const timer = setTimeout(() => resolve({
          isError: false, structuredContent: { status: "completed", tool: name }
        }), 150);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          resolve({ isError: false, structuredContent: { status: "cancelled", tool: name } });
        }, { once: true });
      });
    }
  };
  const transport = createQXStdioTransport(server, {
    input, output, onError: () => {}, onAudit: record => audit.push(record),
    maxToolExecutionMs: 100,
    toolExecutionMsByName: { qx_android_build_debug_artifact_transfer: 300 }
  });

  const transferResponse = nextMessageWithId(output, 603);
  input.write(JSON.stringify({
    jsonrpc: "2.0", id: 603, method: "tools/call",
    params: { _meta: meta(), name: "qx_android_build_debug_artifact_transfer", arguments: {} }
  }) + "\n");
  const transfer = await transferResponse;
  assert.equal(signals[0].signal.aborted, false);
  assert.equal(transfer.result.structuredContent.status, "completed");

  const ordinaryResponse = nextMessageWithId(output, 604);
  input.write(JSON.stringify({
    jsonrpc: "2.0", id: 604, method: "tools/call",
    params: { _meta: meta(), name: "qx_environment_list", arguments: {} }
  }) + "\n");
  const ordinary = await ordinaryResponse;
  assert.equal(signals[1].signal.aborted, true);
  assert.equal(signals[1].signal.reason.code, "QX_MCP_REQUEST_DEADLINE_EXCEEDED");
  assert.equal(ordinary.result.structuredContent.status, "cancelled");
  assert.deepEqual(audit.map(record => record.outcome), ["success", "deadline_exceeded"]);

  transport.close();
  input.destroy();
  output.destroy();
});
