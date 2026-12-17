import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, unlink, lstat, mkdtemp, mkdir, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { rename } from "node:fs/promises";

import {
  createDurableAuditSink,
  verifyDurableAuditLog
} from "../src/audit-store.js";

async function makeHome(prefix = "qx-audit-test-") {
  return mkdtemp(join(tmpdir(), prefix));
}

function event(requestId, overrides = {}) {
  return {
    timestamp: "2026-12-10T00:00:00.000Z",
    actor: "stdio-client",
    requestId,
    method: "tools/call",
    toolName: "qx_environment_list",
    providerId: null,
    projectId: null,
    phase: "complete",
    outcome: "success",
    durationMs: 2,
    requestBytes: 120,
    errorCode: null,
    ...overrides
  };
}

test("durable audit records survive restart and verify their HMAC chain", async () => {
  const home = await makeHome();
  try {
    const first = await createDurableAuditSink({ homeDirectory: home });
    await first(event(1));
    await first(event(2, { outcome: "tool_error", errorCode: "QX_TEST_ERROR" }));
    await first.close();

    const second = await createDurableAuditSink({ homeDirectory: home });
    const verified = await second.verify();
    assert.equal(verified.sequence, 2);
    assert.equal(verified.mac.length, 64);
    const external = await verifyDurableAuditLog({ homeDirectory: home });
    assert.equal(external.valid, true);
    assert.equal(external.sequence, 2);
    await second.close();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit payload is metadata-only and never persists raw arguments or extra fields", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(7, {
      arguments: { password: "do-not-store-this-secret" },
      rawPayload: "sensitive-content",
      customSecret: "hidden"
    }));
    await sink.close();

    const stored = await readFile(sink.logPath, "utf8");
    assert.equal(stored.includes("do-not-store-this-secret"), false);
    assert.equal(stored.includes("sensitive-content"), false);
    assert.equal(stored.includes("customSecret"), false);
    assert.equal(stored.includes('"identityStatus":"unverified"'), true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit verifier detects modification of an existing record", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink.close();
    const text = await readFile(sink.logPath, "utf8");
    await writeFile(sink.logPath, text.replace('"outcome":"success"', '"outcome":"forged"'));
    await assert.rejects(
      () => verifyDurableAuditLog({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_TAMPER_DETECTED"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("persisted checkpoint detects tail truncation", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink(event(2));
    await sink.close();
    const lines = (await readFile(sink.logPath, "utf8")).trimEnd().split("\n");
    await writeFile(sink.logPath, lines[0] + "\n");
    await assert.rejects(
      () => verifyDurableAuditLog({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_ROLLBACK_DETECTED"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit history fails closed if its key is missing", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink.close();
    await unlink(join(sink.directory, "mcp-audit.key"));
    await assert.rejects(
      () => createDurableAuditSink({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_KEY_MISSING"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit directory rejects symbolic-link path components", async () => {
  const home = await makeHome();
  const outside = await makeHome("qx-audit-outside-");
  try {
    await symlink(outside, join(home, ".local"));
    await assert.rejects(
      () => createDurableAuditSink({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_DIRECTORY_UNSAFE"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("concurrent writers serialize append operations into one valid chain", async () => {
  const home = await makeHome();
  try {
    const [left, right] = await Promise.all([
      createDurableAuditSink({ homeDirectory: home }),
      createDurableAuditSink({ homeDirectory: home })
    ]);
    await Promise.all(Array.from({ length: 24 }, (_, index) =>
      (index % 2 ? left : right)(event(index + 1))
    ));
    const verified = await left.verify();
    assert.equal(verified.sequence, 24);
    await left.close();
    await right.close();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit key and log are created with private file permissions", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink.close();
    const keyInfo = await lstat(join(sink.directory, "mcp-audit.key"));
    const logInfo = await lstat(sink.logPath);
    assert.equal(keyInfo.mode & 0o777, 0o600);
    assert.equal(logInfo.mode & 0o777, 0o600);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("durable audit records a verified human principal only when the trusted adapter marks it", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(81, {
      actor: "https://identity.example.test#opaque-user",
      identityStatus: "verified_human"
    }));
    await sink(event(82, {
      actor: "caller-supplied-actor",
      identityStatus: "administrator"
    }));
    const records = (await readFile(sink.logPath, "utf8"))
      .trim().split("\n").map(line => JSON.parse(line));
    assert.equal(records[0].payload.actor, "https://identity.example.test#opaque-user");
    assert.equal(records[0].payload.identityStatus, "verified_human");
    assert.equal(records[1].payload.identityStatus, "unverified");
    await assert.rejects(
      () => sink(event(83, { actor: null, identityStatus: "verified_human" })),
      error => error.code === "QX_AUDIT_ACTOR_INVALID"
    );
    await sink.close();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("audit log capacity fails closed without truncating or replacing verified history", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({
      homeDirectory: home,
      maxLogBytes: 1024
    });
    let written = 0;
    let full = false;

    for (let requestId = 1; requestId <= 20; requestId += 1) {
      try {
        await sink(event(requestId));
        written += 1;
      } catch (error) {
        assert.equal(error.code, "QX_AUDIT_LOG_FULL");
        full = true;
        break;
      }
    }

    assert.equal(full, true);
    assert.ok(written > 0);

    const before = await sink.verify();
    assert.equal(before.sequence, written);
    assert.ok(before.bytes <= 1024);

    await assert.rejects(
      () => sink(event(999)),
      error => error.code === "QX_AUDIT_LOG_FULL"
    );

    const after = await verifyDurableAuditLog({ homeDirectory: home });
    assert.equal(after.valid, true);
    assert.equal(after.sequence, written);
    assert.equal(after.bytes, before.bytes);
    await sink.close();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("audit verifier rejects reordered records", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink(event(2));
    await sink.close();
    const lines = (await readFile(sink.logPath, "utf8")).trimEnd().split("\n");
    await writeFile(sink.logPath, lines.reverse().join("\n") + "\n");
    await assert.rejects(
      () => verifyDurableAuditLog({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_CHAIN_INVALID"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit verifier rejects deletion of an interior record", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink(event(2));
    await sink(event(3));
    await sink.close();
    const lines = (await readFile(sink.logPath, "utf8")).trimEnd().split("\n");
    await writeFile(sink.logPath, lines.filter((_, index) => index !== 1).join("\n") + "\n");
    await assert.rejects(
      () => verifyDurableAuditLog({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_CHAIN_INVALID"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit verifier fails closed when checkpoint is deleted", async () => {
  const home = await makeHome();
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink(event(1));
    await sink.close();
    await unlink(sink.headPath);
    await assert.rejects(
      () => verifyDurableAuditLog({ homeDirectory: home }),
      error => error.code === "QX_AUDIT_HEAD_MISSING"
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("explicit audit directory is used exactly and verified without an extra home suffix", async () => {
  const root = await makeHome("qx-audit-exact-root-");
  const exactDirectory = join(root, "custom", "audit");
  try {
    const sink = await createDurableAuditSink({ directory: exactDirectory });
    await sink(event(91));
    await sink.close();

    assert.equal(sink.directory, exactDirectory);
    const verified = await verifyDurableAuditLog({ directory: exactDirectory });
    assert.equal(verified.valid, true);
    assert.equal(verified.empty, false);
    assert.equal(verified.sequence, 1);

    await assert.rejects(
      () => lstat(join(exactDirectory, ".local")),
      error => error.code === "ENOENT"
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("open audit directory descriptor remains anchored when its parent path is replaced", async () => {
  const home = await makeHome("qx-audit-parent-swap-");
  const outside = await makeHome("qx-audit-parent-swap-outside-");
  const sink = await createDurableAuditSink({ homeDirectory: home });
  const originalDirectory = sink.directory;
  const parentDirectory = dirname(originalDirectory);
  const movedParent = parentDirectory + ".pinned";
  try {
    await sink(event(1));
    await rename(parentDirectory, movedParent);
    await symlink(outside, parentDirectory);

    await sink(event(2));
    const inProcess = await sink.verify();
    assert.equal(inProcess.sequence, 2);
    await sink.close();

    const pinnedDirectory = join(movedParent, "audit");
    const external = await verifyDurableAuditLog({ directory: pinnedDirectory });
    assert.equal(external.valid, true);
    assert.equal(external.sequence, 2);
    await assert.rejects(
      () => lstat(join(outside, "audit")),
      error => error.code === "ENOENT"
    );
  } finally {
    await sink.close().catch(() => {});
    await rm(home, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
    await rm(movedParent, { recursive: true, force: true });
  }
});

