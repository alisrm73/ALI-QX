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
