import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import path from "node:path";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
delete env.ALI_QX_MCP_REGISTRY_DIR;

const child = spawn(process.execPath, ["src/stdio.js"], {
  cwd: packageRoot,
  env,
  stdio: ["pipe", "pipe", "pipe"]
});

const pending = new Map();
let nextId = 1;
let stderr = "";
let stdoutProtocolError = null;

child.stderr.setEncoding("utf8");
child.stderr.on("data", chunk => { stderr += chunk; });
const lines = createInterface({ input: child.stdout });
lines.on("line", line => {
  let message;
  try {
    message = JSON.parse(line);
  } catch (error) {
    stdoutProtocolError = new Error("Server wrote non-JSON data to STDOUT: " + line, { cause: error });
    for (const entry of pending.values()) entry.reject(stdoutProtocolError);
    pending.clear();
    return;
  }
  if (!Object.hasOwn(message, "id")) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  clearTimeout(entry.timer);
  entry.resolve(message);
});

child.on("error", error => {
  for (const entry of pending.values()) entry.reject(error);
  pending.clear();
});

function request(method, extraParams = {}) {
  const id = nextId++;
  const message = {
    jsonrpc: "2.0",
    id,
    method,
    params: {
      ...extraParams,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": {
          name: "ali-qx-independent-stdio-smoke",
          version: "1.0.0"
        },
        "io.modelcontextprotocol/clientCapabilities": {}
      }
    }
  };

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("Timed out waiting for " + method + " response"));
    }, 5000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(JSON.stringify(message) + "\n", error => {
      if (!error) return;
      clearTimeout(timer);
      pending.delete(id);
      reject(error);
    });
  });
}

async function main() {
  assert.equal(child.pid > 0, true, "MCP server process did not start");

  const discovery = await request("server/discover");
  assert.equal(discovery.error, undefined, JSON.stringify(discovery.error));
  assert.deepEqual(discovery.result?.supportedVersions, ["2026-07-28"]);
  assert.equal(
    discovery.result?._meta?.["io.modelcontextprotocol/serverInfo"]?.name,
    "ali-qx-mcp-bridge"
  );
  console.log("PASS server/discover");

  const listed = await request("tools/list");
  assert.equal(listed.error, undefined, JSON.stringify(listed.error));
  const names = (listed.result?.tools ?? []).map(tool => tool.name);
  assert.ok(names.includes("qx_environment_list"), "qx_environment_list is missing");
  assert.ok(names.includes("qx_language_execute"), "qx_language_execute is missing");
  console.log("PASS tools/list (" + names.length + " tools)");

  const called = await request("tools/call", {
    name: "qx_environment_list",
    arguments: {}
  });
  assert.equal(called.error, undefined, JSON.stringify(called.error));
  assert.equal(called.result?.isError, false, "Tool call returned isError");
  assert.deepEqual(called.result?.structuredContent, []);
  assert.equal(
    called.result?._meta?.["io.modelcontextprotocol/serverInfo"]?.name,
    "ali-qx-mcp-bridge"
  );
  console.log("PASS tools/call qx_environment_list (empty provider list; registry deliberately disabled)");

  if (stdoutProtocolError) throw stdoutProtocolError;
  console.log("PASS independent child-process STDIO session: discovery -> tool listing -> tool call");
}

try {
  await main();
} catch (error) {
  console.error("FAIL independent MCP STDIO smoke:", error?.stack ?? error);
  if (stderr.trim()) console.error("--- MCP server STDERR ---\n" + stderr.trim());
  process.exitCode = 1;
} finally {
  for (const entry of pending.values()) {
    clearTimeout(entry.timer);
    entry.reject(new Error("MCP smoke client shutting down"));
  }
  pending.clear();
  child.stdin.end();
  child.kill("SIGTERM");
  await new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once("exit", resolve);
    setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 1500);
  });
}
