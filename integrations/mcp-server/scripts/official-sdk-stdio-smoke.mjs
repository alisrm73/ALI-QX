import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
delete env.ALI_QX_MCP_REGISTRY_DIR;

const client = new Client(
  { name: "ali-qx-official-sdk-smoke", version: "1.0.0" },
  { versionNegotiation: { mode: { pin: "2026-07-28" } } }
);
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["src/stdio.js"],
  cwd: packageRoot,
  env
});

try {
  await client.connect(transport);

  const { tools } = await client.listTools();
  const names = new Set(tools.map(tool => tool.name));
  assert.ok(names.has("qx_environment_list"), "qx_environment_list is missing");
  assert.ok(names.has("qx_language_execute"), "qx_language_execute is missing");
  console.log("PASS official MCP SDK connect (protocol pinned to 2026-07-28)");
  console.log("PASS official MCP SDK tools/list (" + tools.length + " tools)");

  const result = await client.callTool({
    name: "qx_environment_list",
    arguments: {}
  });
  assert.notEqual(result.isError, true, "qx_environment_list returned an MCP tool error");
  assert.deepEqual(result.structuredContent, []);
  console.log("PASS official MCP SDK tools/call qx_environment_list");
} finally {
  await client.close();
}
