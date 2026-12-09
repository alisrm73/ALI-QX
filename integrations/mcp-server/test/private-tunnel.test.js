import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, lstat, readlink, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createPrivateTunnelMcpServer,
  preparePrivateTermuxRegistry,
  PRIVATE_TUNNEL_TOOL_ALLOWLIST
} from "../src/private-tunnel-stdio.js";
import {
  buildPrivateMcpCommand,
  buildPrivateTunnelEnvironment,
  main,
  privateTunnelArgs
} from "../scripts/private-mcp-tunnel.mjs";

test("private Termux registry is created under home with restrictive final permissions", async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-private-tunnel-home-"));
  try {
    const registry = await preparePrivateTermuxRegistry(home);
    const info = await lstat(registry);
    assert.equal(info.isDirectory(), true);
    assert.equal(info.isSymbolicLink(), false);
    assert.equal(info.mode & 0o777, 0o700);
    assert.equal(registry, join(home, ".local", "share", "ali-qx", "approved-projects"));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("private Termux registry rejects a symbolic-link path component", async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-private-tunnel-symlink-"));
  try {
    const outside = await mkdtemp(join(tmpdir(), "qx-private-tunnel-outside-"));
    await symlink(outside, join(home, ".local"));
    await assert.rejects(
      () => preparePrivateTermuxRegistry(home),
      error => error.code === "QX_TUNNEL_REGISTRY_UNSAFE"
    );
    await rm(outside, { recursive: true, force: true });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("private tunnel MCP server advertises only the initial read-only allowlist", async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-private-tunnel-tools-"));
  try {
    const registryRoot = await preparePrivateTermuxRegistry(home);
    const server = createPrivateTunnelMcpServer({ registryRoot });
    const names = server.listTools().map(tool => tool.name);
    assert.deepEqual(names, [...PRIVATE_TUNNEL_TOOL_ALLOWLIST]);
    assert.equal(names.includes("qx_repair_execute"), false);
    const denied = await server.callTool("qx_repair_execute", {});
    assert.equal(denied.isError, true);
    assert.equal(denied.structuredContent.code, "QX_MCP_TUNNEL_TOOL_NOT_ALLOWED");
    const listed = await server.callTool("qx_environment_list", {});
    assert.equal(listed.isError, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("private tunnel environment validates identifiers and keeps runtime key out of argv", () => {
  const secret = "runtime-secret-not-for-argv";
  const env = buildPrivateTunnelEnvironment({
    CONTROL_PLANE_TUNNEL_ID: "tunnel_0123456789abcdef0123456789abcdef",
    CONTROL_PLANE_API_KEY: secret,
    OPENAI_API_KEY: "unrelated-key",
    OPENAI_ADMIN_KEY: "admin-key",
    GITHUB_TOKEN: "unrelated-github-secret",
    PATH: "/usr/bin",
    HOME: "/tmp/test-home",
    MCP_SERVER_URL: "https://must-not-be-used.invalid"
  }, {
    nodeExecutable: "/data/data/com.termux/files/usr/bin/node",
    mcpEntrypoint: "/data/data/com.termux/files/home/ALI-QX/private-tunnel-stdio.js"
  });

  assert.equal(env.CONTROL_PLANE_API_KEY, secret);
  assert.match(env.MCP_COMMAND, /private-tunnel-stdio\.js/);
  assert.equal("OPENAI_API_KEY" in env, false);
  assert.equal("OPENAI_ADMIN_KEY" in env, false);
  assert.equal("MCP_SERVER_URL" in env, false);
  assert.equal("GITHUB_TOKEN" in env, false);
  assert.equal(env.PATH, "/usr/bin");
  assert.match(env.MCP_COMMAND, /unset CONTROL_PLANE_API_KEY/);
  assert.match(env.MCP_COMMAND, /OPENAI_ADMIN_KEY/);
  assert.equal(env.MCP_COMMAND.includes(secret), false);
  assert.equal(buildPrivateMcpCommand("/node", "/entry.js").includes(secret), false);
  assert.deepEqual(privateTunnelArgs("run"), ["run"]);
  assert.equal(privateTunnelArgs("run").includes(secret), false);
  assert.throws(() => buildPrivateTunnelEnvironment({
    CONTROL_PLANE_TUNNEL_ID: "not-a-tunnel",
    CONTROL_PLANE_API_KEY: secret
  }), /invalid format/);
  assert.throws(() => buildPrivateTunnelEnvironment({
    CONTROL_PLANE_TUNNEL_ID: "tunnel_0123456789abcdef0123456789abcdef",
    CONTROL_PLANE_API_KEY: ""
  }), /CONTROL_PLANE_API_KEY/);
});

test("private tunnel launcher rejects unsupported modes", () => {
  assert.throws(() => privateTunnelArgs("publish"), /Mode must be/);
});


test("private tunnel remote execution remains disabled until OAuth and audit gates pass", async () => {
  const env = {
    CONTROL_PLANE_TUNNEL_ID: "tunnel_0123456789abcdef0123456789abcdef",
    CONTROL_PLANE_API_KEY: "runtime-key-not-used"
  };
  assert.equal(await main(["--run"], env), 3);
  assert.equal(await main(["--doctor"], env), 3);
});
