import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { verifyDurableAuditLog } from "../src/audit-store.js";

const testDirectory = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(testDirectory, "..");
const mobileEntry = join(packageRoot, "src", "mobile-stdio.js");

function withTimeout(promise, timeoutMs, message) {
  return new Promise((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => rejectPromise(new Error(message)), timeoutMs);
    promise.then(value => {
      clearTimeout(timer);
      resolvePromise(value);
    }, error => {
      clearTimeout(timer);
      rejectPromise(error);
    });
  });
}

async function runMobileRequest(homeDirectory, requests, { aiReadOnly = true, trailingNewlines = 1 } = {}) {
  const child = spawn(process.execPath, [mobileEntry], {
    cwd: packageRoot,
    env: { ...process.env, HOME: homeDirectory },
    stdio: ["pipe", "pipe", "pipe"]
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", chunk => { stdout += chunk; });
  child.stderr.on("data", chunk => { stderr += chunk; });

  const exited = new Promise((resolvePromise, rejectPromise) => {
    child.once("error", rejectPromise);
    child.once("close", (code, signal) => resolvePromise({ code, signal }));
  });

  const meta = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientInfo": { name: "mobile-audit-test", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": {}
  };
  const input = [
    JSON.stringify({ aiReadOnly }),
    ...requests.map(request => JSON.stringify({
      jsonrpc: "2.0",
      params: { _meta: meta, ...request.params },
      ...request.message
    }))
  ].join("\n") + "\n".repeat(trailingNewlines);
  child.stdin.end(input);

  const result = await withTimeout(exited, 12000, "Mobile MCP child process did not exit");
  assert.equal(result.code, 0, "Mobile MCP child failed: " + stderr);
  return stdout.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
}

test("mobile discovery and tools/list do not create durable audit storage; first tools/call does", {
  timeout: 30000
}, async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-mobile-audit-lazy-"));
  const auditDirectory = join(home, ".local", "share", "ali-qx", "audit");
  const registryDirectory = join(home, ".local", "share", "ali-qx", "approved-projects");
  try {
    const discovery = await runMobileRequest(home, [
      { message: { id: 1, method: "server/discover" } },
      { message: { id: 2, method: "tools/list" } }
    ]);
    assert.equal(discovery.length, 2);
    assert.equal(discovery[0].result?.resultType, "complete");
    assert.ok(Array.isArray(discovery[1].result?.tools));
    await assert.rejects(() => stat(auditDirectory), error => error.code === "ENOENT");
    await assert.rejects(() => stat(registryDirectory), error => error.code === "ENOENT");
    const advertisedNames = discovery[1].result.tools.map(tool => tool.name).sort();
    assert.deepEqual(advertisedNames, [
      "qx_android_toolchain_probe",
      "qx_environment_list",
      "qx_project_diagnose",
      "qx_project_list",
      "qx_project_manifest_validate",
      "qx_project_select"
    ].sort());

    const deniedHome = await mkdtemp(join(tmpdir(), "qx-mobile-readonly-denied-"));
    try {
      const deniedCall = await runMobileRequest(deniedHome, [
        {
          message: { id: 4, method: "tools/call" },
          params: { name: "qx_repair_execute", arguments: {} }
        }
      ]);
      assert.equal(deniedCall.length, 1);
      assert.equal(deniedCall[0].result?.isError, true);
      assert.match(deniedCall[0].result?.content?.[0]?.text ?? "", /QX_AI_MCP_TOOL_NOT_ALLOWED/);
    } finally {
      await rm(deniedHome, { recursive: true, force: true });
    }

    const toolCall = await runMobileRequest(home, [
      {
        message: {
          id: 3,
          method: "tools/call"
        },
        params: {
          name: "qx_environment_list",
          arguments: {}
        }
      }
    ]);
    assert.equal(toolCall.length, 1);
    assert.equal(toolCall[0].error, undefined);

    const audit = await verifyDurableAuditLog({ homeDirectory: home });
    assert.equal(audit.valid, true);
    assert.equal(audit.sequence, 2);
    assert.equal(audit.empty, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("mobile transport ignores extra trailing stdin blank lines", {
  timeout: 30000
}, async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-mobile-trailing-lines-"));
  try {
    const responses = await runMobileRequest(home, [
      {
        message: { id: 7, method: "tools/call" },
        params: { name: "qx_environment_list", arguments: {} }
      }
    ], { trailingNewlines: 3 });
    assert.equal(responses.length, 1);
    assert.equal(responses[0].error, undefined);
    assert.equal(responses[0].id, 7);
    assert.equal(responses[0].result?.isError, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
