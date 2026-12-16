import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const script = new URL("../scripts/private-mcp-reverse-tunnel.sh", import.meta.url);

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "qx-reverse-tunnel-"));
  const home = join(root, "home");
  const sshDir = join(home, ".ssh");
  const binDir = join(root, "bin");
  await mkdir(sshDir, { recursive: true });
  await mkdir(binDir);
  const key = join(sshDir, "relay-key");
  const knownHosts = join(sshDir, "known_hosts");
  await writeFile(key, "test-private-key");
  await writeFile(knownHosts, "relay.example.test ssh-ed25519 AAAATEST");
  const capture = join(root, "ssh-args.txt");
  const fakeSsh = join(binDir, "ssh");
  await writeFile(fakeSsh, '#!/usr/bin/env bash\nprintf "%s\\n" "$@" > "$CAPTURE"\n');
  const chmod = spawnSync("chmod", ["700", fakeSsh]);
  assert.equal(chmod.status, 0);
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, home, binDir, key, knownHosts, capture };
}

test("reverse tunnel expands validated settings and binds only relay loopback", async t => {
  const f = await fixture(t);
  const result = spawnSync("bash", [script.pathname], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: f.home,
      PATH: f.binDir + ":" + process.env.PATH,
      CAPTURE: f.capture,
      QX_RELAY_SSH_HOST: "relay.example.test",
      QX_RELAY_SSH_USER: "qx",
      QX_RELAY_SSH_PORT: "2222",
      QX_MCP_PORT: "8765",
      QX_RELAY_MCP_PORT: "8765",
      QX_RELAY_SSH_KEY: f.key,
      QX_RELAY_KNOWN_HOSTS: f.knownHosts
    }
  });
  assert.equal(result.status, 0, result.stderr);
  const args = (await readFile(f.capture, "utf8")).trim().split("\n");
  assert.ok(args.includes("qx@relay.example.test"));
  assert.ok(args.includes("2222"));
  assert.ok(args.includes("127.0.0.1:8765:127.0.0.1:8765"));
  assert.ok(args.includes("StrictHostKeyChecking=yes"));
  assert.ok(args.includes("ExitOnForwardFailure=yes"));
  assert.ok(args.includes("ClearAllForwardings=yes"));
});

test("reverse tunnel rejects host injection before invoking SSH", async t => {
  const f = await fixture(t);
  const result = spawnSync("bash", [script.pathname], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: f.home,
      PATH: f.binDir + ":" + process.env.PATH,
      CAPTURE: f.capture,
      QX_RELAY_SSH_HOST: "relay.example.test;touch",
      QX_RELAY_SSH_USER: "qx",
      QX_RELAY_SSH_KEY: f.key,
      QX_RELAY_KNOWN_HOSTS: f.knownHosts
    }
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /QX_RELAY_SSH_HOST/);
  await assert.rejects(() => readFile(f.capture, "utf8"), error => error.code === "ENOENT");
});


test("reverse tunnel rejects SSH key paths that escape HOME/.ssh", async t => {
  const f = await fixture(t);
  const outsideKey = join(f.home, "outside-key");
  await writeFile(outsideKey, "outside-private-key");
  const result = spawnSync("bash", [script.pathname], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: f.home,
      PATH: f.binDir + ":" + process.env.PATH,
      CAPTURE: f.capture,
      QX_RELAY_SSH_HOST: "relay.example.test",
      QX_RELAY_SSH_USER: "qx",
      QX_RELAY_SSH_KEY: join(f.home, ".ssh", "..", "outside-key"),
      QX_RELAY_KNOWN_HOSTS: f.knownHosts
    }
  });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes("SSH private key must be stored directly under HOME/.ssh"));
  await assert.rejects(() => readFile(f.capture, "utf8"), error => error.code === "ENOENT");
});

test("reverse tunnel rejects known_hosts paths that escape HOME/.ssh", async t => {
  const f = await fixture(t);
  const outsideKnownHosts = join(f.home, "outside-known-hosts");
  await writeFile(outsideKnownHosts, "relay.example.test ssh-ed25519 AAAATEST");
  const result = spawnSync("bash", [script.pathname], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: f.home,
      PATH: f.binDir + ":" + process.env.PATH,
      CAPTURE: f.capture,
      QX_RELAY_SSH_HOST: "relay.example.test",
      QX_RELAY_SSH_USER: "qx",
      QX_RELAY_SSH_KEY: f.key,
      QX_RELAY_KNOWN_HOSTS: join(f.home, ".ssh", "..", "outside-known-hosts")
    }
  });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes("Pinned known_hosts file must be stored directly under HOME/.ssh"));
  await assert.rejects(() => readFile(f.capture, "utf8"), error => error.code === "ENOENT");
});

test("reverse tunnel rejects a symbolic-link HOME/.ssh directory", async t => {
  const f = await fixture(t);
  const realSshDir = join(f.root, "real-ssh");
  await rename(join(f.home, ".ssh"), realSshDir);
  await symlink(realSshDir, join(f.home, ".ssh"));
  const result = spawnSync("bash", [script.pathname], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: f.home,
      PATH: f.binDir + ":" + process.env.PATH,
      CAPTURE: f.capture,
      QX_RELAY_SSH_HOST: "relay.example.test",
      QX_RELAY_SSH_USER: "qx"
    }
  });
  assert.equal(result.status, 2);
  assert.ok(result.stderr.includes("HOME/.ssh must be a real directory"));
  await assert.rejects(() => readFile(f.capture, "utf8"), error => error.code === "ENOENT");
});
