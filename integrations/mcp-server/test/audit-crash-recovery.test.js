import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, stat, utimes, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  createDurableAuditSink,
  verifyDurableAuditLog
} from "../src/audit-store.js";

const crashPoints = [
  { point: "append-after-open", expectedSequence: 0 },
  { point: "append-after-write", expectedSequence: 1 },
  { point: "append-after-sync", expectedSequence: 1 },
  { point: "head-after-temp-sync", expectedSequence: 1 },
  { point: "head-after-rename", expectedSequence: 1 }
];

function event(requestId) {
  return {
    timestamp: "2026-12-17T00:00:00.000Z",
    actor: "stdio-client",
    requestId,
    method: "tools/call",
    toolName: "qx_environment_list",
    phase: "complete",
    outcome: "success"
  };
}

async function makeHome() {
  return mkdtemp(join(tmpdir(), "qx-audit-crash-"));
}

async function killWriterAt(home, point) {
  const moduleUrl = pathToFileURL(resolve("src/audit-store.js")).href;
  const script = `
    const { createDurableAuditSink } = await import(${JSON.stringify(moduleUrl)});
    const sink = await createDurableAuditSink({ homeDirectory: process.env.QX_AUDIT_TEST_HOME });
    await sink({ timestamp: "2026-12-17T00:00:00.000Z", actor: "stdio-client",
      requestId: 1, method: "tools/call", toolName: "qx_environment_list",
      phase: "complete", outcome: "success" });
    await sink.close();
  `;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
    cwd: resolve("."),
    env: {
      ...process.env,
      NODE_ENV: "test",
      QX_AUDIT_TEST_HOME: home,
      QX_AUDIT_TEST_CRASH_POINT: point
    },
    stdio: "ignore"
  });
  const [code, signal] = await once(child, "exit");
  assert.equal(code, null, "crash worker must not exit normally");
  assert.equal(signal, "SIGKILL", "crash worker must be killed at the selected durability boundary");
}

async function ageAbandonedLock(directory) {
  const lockPath = join(directory, ".mcp-audit.lock");
  try {
    await stat(lockPath);
    const old = new Date(Date.now() - 31_000);
    await utimes(lockPath, old, old);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

for (const scenario of crashPoints) {
  test(`recovers a valid audit state after SIGKILL at ${scenario.point}`, async () => {
    const home = await makeHome();
    try {
      const directory = join(home, ".local", "share", "ali-qx", "audit");
      await killWriterAt(home, scenario.point);
      await ageAbandonedLock(directory);

      const recovered = await createDurableAuditSink({ homeDirectory: home });
      const state = await recovered.verify();
      assert.equal(state.sequence, scenario.expectedSequence);
      await recovered.close();

      const external = await verifyDurableAuditLog({ homeDirectory: home });
      assert.equal(external.valid, true);
      assert.equal(external.sequence, scenario.expectedSequence);

      if (scenario.expectedSequence === 0) {
        const resumed = await createDurableAuditSink({ homeDirectory: home });
        await resumed(event(2));
        assert.equal((await resumed.verify()).sequence, 1);
        await resumed.close();
      }

      if (scenario.point === "head-after-temp-sync") {
        const names = await readdir(directory);
        assert.ok(names.some(name => name.startsWith(".mcp-audit.head.") && name.endsWith(".tmp")),
          "SIGKILL before rename should leave an ignored temporary checkpoint");
      }
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
}
