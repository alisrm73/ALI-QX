import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  chmod,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const runner = new URL("../scripts/mobile-process-runner.sh", import.meta.url);
const cancel = new URL("../scripts/mobile-process-cancel.sh", import.meta.url);
const token = "0123456789abcdef0123456789abcdef";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "qx-mobile-process-"));
  const home = join(root, "home");
  const prefix = join(root, "prefix");
  const project = join(root, "project");
  const fakeNode = join(prefix, "bin", "node");
  const mobileScript = join(project, "integrations", "mcp-server", "src", "mobile-stdio.js");
  await mkdir(join(prefix, "bin"), { recursive: true });
  await mkdir(join(project, "integrations", "mcp-server", "src"), { recursive: true });
  await mkdir(home);
  await writeFile(mobileScript, "// fixture\n");
  await writeFile(fakeNode, `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$QX_MOBILE_PROCESS_TOKEN" > "$HOME/started"
trap 'printf "term\\n" > "$HOME/terminated"; exit 0' TERM
while :; do sleep 0.1; done
`);
  await chmod(fakeNode, 0o700);
  return { root, home, prefix, fakeNode, mobileScript };
}

function envFor(f) {
  return { ...process.env, HOME: f.home, PREFIX: f.prefix };
}

function runCancel(f, id = token) {
  return spawnSync("/bin/bash", [cancel.pathname, id], {
    encoding: "utf8",
    env: envFor(f),
    timeout: 10_000
  });
}

test("Termux process cancellation signals only the matching mobile MCP process", async () => {
  const f = await fixture();
  const child = spawn("/bin/bash", [runner.pathname, token, f.mobileScript], {
    env: envFor(f),
    stdio: "ignore"
  });
  try {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        await readFile(join(f.home, "started"), "utf8");
        break;
      } catch {
        await delay(25);
      }
    }
    assert.equal(await readFile(join(f.home, "started"), "utf8"), token + "\n");
    const result = runCancel(f);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /QX_MOBILE_CANCEL_RESULT: (term-sent|kill-sent)/);
    const exit = await Promise.race([
      new Promise(resolve => child.once("close", (code, signal) => resolve({ code, signal }))),
      delay(3000).then(() => null)
    ]);
    assert.ok(exit, "the selected mobile process should exit after cancellation");
    assert.equal(await readFile(join(f.home, "terminated"), "utf8"), "term\n");
  } finally {
    child.kill("SIGKILL");
    await rm(f.root, { recursive: true, force: true });
  }
});

test("cancellation arriving before process startup prevents late execution", async () => {
  const f = await fixture();
  try {
    const cancelled = runCancel(f);
    assert.equal(cancelled.status, 0, cancelled.stderr);
    const child = spawnSync("/bin/bash", [runner.pathname, token, f.mobileScript], {
      encoding: "utf8",
      env: envFor(f),
      timeout: 10_000
    });
    assert.equal(child.status, 143, child.stderr);
    await assert.rejects(() => readFile(join(f.home, "started")));
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("cancellation can stop the runner before it execs Node", async () => {
  const f = await fixture();
  const runnerPath = new URL("../scripts/mobile-process-runner.sh", import.meta.url).pathname;
  const child = spawn("/bin/bash", [
    "-c",
    'exec -a "$0" "$1" -e \'setInterval(() => {}, 1000)\'',
    runnerPath,
    process.execPath
  ], {
    env: envFor(f),
    stdio: "ignore"
  });
  try {
    const stat = spawnSync("awk", ["{print $22}", "/proc/" + child.pid + "/stat"], {
      encoding: "utf8"
    });
    assert.equal(stat.status, 0);
    const state = join(f.home, ".local", "share", "ali-qx", "mobile-processes");
    await mkdir(state, { recursive: true, mode: 0o700 });
    await writeFile(
      join(state, token + ".pid"),
      `${child.pid}\n${stat.stdout.trim()}\n${f.mobileScript}\n${runnerPath}\n`,
      { mode: 0o600 }
    );
    const result = runCancel(f);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /term-sent/);
    const exit = await Promise.race([
      new Promise(resolve => child.once("close", (code, signal) => resolve({ code, signal }))),
      delay(3000).then(() => null)
    ]);
    assert.ok(exit, "the runner process should stop before starting Node");
  } finally {
    child.kill("SIGKILL");
    await rm(f.root, { recursive: true, force: true });
  }
});

test("stale process records never signal a reused unrelated PID", async () => {
  const f = await fixture();
  try {
    const state = join(f.home, ".local", "share", "ali-qx", "mobile-processes");
    await mkdir(state, { recursive: true, mode: 0o700 });
    await writeFile(join(state, token + ".pid"), `${process.pid}\n1\n${f.mobileScript}\n${runner.pathname}\n`, { mode: 0o600 });
    const result = runCancel(f);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /stale-record/);
    process.kill(process.pid, 0);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("mobile process control rejects symlinked state ancestors", async () => {
  const f = await fixture();
  const outside = join(f.root, "outside");
  try {
    await mkdir(outside);
    await symlink(outside, join(f.home, ".local"), "dir");
    const result = runCancel(f);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /symlink or non-directory/);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("mobile process control rejects malformed request tokens", async () => {
  const f = await fixture();
  try {
    const result = runCancel(f, "../not-a-token");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /invalid process token/);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("mobile process cancellation rejects symlinked PID records and markers", async () => {
  const f = await fixture();
  const state = join(f.home, ".local", "share", "ali-qx", "mobile-processes");
  const outside = join(f.root, "outside-record");
  try {
    await mkdir(state, { recursive: true, mode: 0o700 });
    await writeFile(outside, "preserve");
    await symlink(outside, join(state, token + ".cancel"));
    const markerResult = runCancel(f);
    assert.notEqual(markerResult.status, 0);
    assert.match(markerResult.stderr, /unsafe cancellation marker/);
    assert.equal(await readFile(outside, "utf8"), "preserve");

    await rm(join(state, token + ".cancel"));
    await symlink(outside, join(state, token + ".pid"));
    const pidResult = runCancel(f);
    assert.notEqual(pidResult.status, 0);
    assert.match(pidResult.stderr, /unsafe process record/);
    assert.equal(await readFile(outside, "utf8"), "preserve");
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

