import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, lstat, rm, symlink, writeFile, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createDurableAuditSink, withDurableAuditSnapshot } from "../src/audit-store.js";

async function makeHome() {
  return mkdtemp(join(tmpdir(), "qx-audit-export-"));
}

function runExport(home, destination) {
  return spawnSync(process.execPath, ["scripts/export-audit-log.mjs"], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      QX_AUDIT_EXPORT_DIR: destination
    }
  });
}

test("audit export copies and independently verifies a protected snapshot", async () => {
  const home = await makeHome();
  const destinationParent = join(home, "backups");
  const destination = join(destinationParent, "snapshot");
  try {
    await mkdir(destinationParent, { mode: 0o700 });
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 1, method: "tools/call", toolName: "test", outcome: "success" });
    await sink.close();

    const result = runExport(home, destination);
    assert.equal(result.status, 0, result.stderr);
    const directory = await lstat(destination);
    const key = await lstat(join(destination, "mcp-audit.key"));
    const log = await lstat(join(destination, "mcp-audit.jsonl"));
    const head = await lstat(join(destination, "mcp-audit.head"));
    assert.equal(directory.mode & 0o777, 0o700);
    assert.equal(key.mode & 0o777, 0o600);
    assert.equal(log.mode & 0o777, 0o600);
    assert.equal(head.mode & 0o777, 0o600);
    assert.match(result.stdout, /"exported":true/);
    assert.match(result.stdout, /contains the HMAC key/);
    await sink.close();
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit export refuses to overwrite an existing destination", async () => {
  const home = await makeHome();
  const destination = join(home, "existing");
  try {
    await mkdir(destination);
    await writeFile(join(destination, "keep.txt"), "preserve");
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 2, method: "tools/call", toolName: "test", outcome: "success" });
    await sink.close();

    const result = runExport(home, destination);
    assert.notEqual(result.status, 0);
    assert.equal(await readFile(join(destination, "keep.txt"), "utf8"), "preserve");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit export refuses an invalid source chain", async () => {
  const home = await makeHome();
  const destination = join(home, "snapshot");
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 3, method: "tools/call", toolName: "test", outcome: "success" });
    await sink.close();
    const logPath = join(sink.directory, "mcp-audit.jsonl");
    const original = await readFile(logPath, "utf8");
    await writeFile(logPath, original.replace('"outcome":"success"', '"outcome":"forged"'));

    const result = runExport(home, destination);
    assert.notEqual(result.status, 0);
    await assert.rejects(() => lstat(destination), error => error.code === "ENOENT");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});


test("audit export rejects destination paths with symlink ancestors", async () => {
  const home = await makeHome();
  const realParent = join(home, "real-backups");
  const linkedParent = join(home, "linked-backups");
  const destination = join(linkedParent, "snapshot");
  try {
    await mkdir(realParent);
    await symlink(realParent, linkedParent, "dir");
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 6, method: "tools/call", toolName: "test", outcome: "success" });
    await sink.close();

    const result = runExport(home, destination);
    assert.notEqual(result.status, 0);
    await assert.rejects(() => lstat(join(realParent, "snapshot")), error => error.code === "ENOENT");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit snapshot holds the append lock until the complete snapshot callback finishes", async () => {
  const home = await makeHome();
  let releaseSnapshot;
  let enteredSnapshot;
  const snapshotGate = new Promise(resolve => { releaseSnapshot = resolve; });
  const snapshotEntered = new Promise(resolve => { enteredSnapshot = resolve; });
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 4, method: "tools/call", toolName: "before", outcome: "success" });

    const snapshotPromise = withDurableAuditSnapshot(
      { directory: sink.directory },
      async state => {
        enteredSnapshot(state);
        await snapshotGate;
      }
    );
    const state = await snapshotEntered;
    assert.equal(state.sequence, 1);

    let appendFinished = false;
    const appendPromise = sink({
      requestId: 5,
      method: "tools/call",
      toolName: "during",
      outcome: "success"
    }).then(result => {
      appendFinished = true;
      return result;
    });

    await new Promise(resolve => setTimeout(resolve, 75));
    assert.equal(appendFinished, false, "append must wait while the snapshot lock is held");

    releaseSnapshot();
    await snapshotPromise;
    const appended = await appendPromise;
    assert.equal(appended.sequence, 2);
    assert.equal((await sink.verify()).sequence, 2);
    await sink.close();
  } finally {
    releaseSnapshot();
    await rm(home, { recursive: true, force: true });
  }
});

test("audit export refuses symlinked source files without following them", async () => {
  const home = await makeHome();
  const destination = join(home, "snapshot");
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 7, method: "tools/call", toolName: "test", outcome: "success" });
    await sink.close();

    const sourceLog = join(sink.directory, "mcp-audit.jsonl");
    const externalLog = join(home, "external-audit.jsonl");
    await writeFile(externalLog, await readFile(sourceLog));
    await rm(sourceLog);
    await symlink(externalLog, sourceLog);

    const result = runExport(home, destination);
    assert.notEqual(result.status, 0);
    await assert.rejects(() => lstat(destination), error => error.code === "ENOENT");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("audit export refuses source paths with symlinked ancestor directories", async () => {
  const home = await makeHome();
  const destination = join(home, "snapshot");
  try {
    const sink = await createDurableAuditSink({ homeDirectory: home });
    await sink({ requestId: 8, method: "tools/call", toolName: "test", outcome: "success" });
    await sink.close();

    const localDirectory = join(home, ".local");
    const realLocalDirectory = join(home, ".local-real");
    await rename(localDirectory, realLocalDirectory);
    await symlink(realLocalDirectory, localDirectory, "dir");

    const result = runExport(home, destination);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ELOOP|symbolic|symlink|not a directory/i);
    await assert.rejects(() => lstat(destination), error => error.code === "ENOENT");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
