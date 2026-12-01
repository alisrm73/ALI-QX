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

test("stdio transport negotiates MCP and exposes registered tools after initialization", async () => {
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
    method: "initialize",
    params: { protocolVersion: "2025-03-26" }
  }) + "\n");
  const initialized = await response;
  assert.equal(initialized.result.protocolVersion, "2025-03-26");
  assert.equal(initialized.result.serverInfo.name, "ali-qx-mcp-bridge");

  input.write(JSON.stringify({
    jsonrpc: "2.0",
    method: "notifications/initialized"
  }) + "\n");

  response = nextMessage(output);
  input.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list"
  }) + "\n");
  const listed = await response;
  assert.ok(listed.result.tools.some(tool => tool.name === "qx_environment_list"));
  assert.ok(listed.result.tools.some(tool => tool.name === "qx_repair_execute"));
  assert.deepEqual(errors, []);

  transport.close();
  input.destroy();
  output.destroy();
});
