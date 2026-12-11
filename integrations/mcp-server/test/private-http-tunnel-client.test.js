import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPrivateHttpTunnelEnvironment
} from "../scripts/private-http-tunnel-client.mjs";

const tunnelId = "tunnel_0123456789abcdef0123456789abcdef";
const runtimeKey = "runtime-secret-not-for-argv";

test("private HTTP tunnel client accepts only the forwarded relay loopback endpoint", () => {
  const env = buildPrivateHttpTunnelEnvironment({
    CONTROL_PLANE_TUNNEL_ID: tunnelId,
    CONTROL_PLANE_API_KEY: runtimeKey,
    MCP_SERVER_URL: "http://127.0.0.1:8765/mcp",
    MCP_COMMAND: "must-not-be-used",
    OPENAI_API_KEY: "unrelated",
    OPENAI_ADMIN_KEY: "admin",
    CONTROL_PLANE_ADMIN_KEY: "admin"
  });
  assert.equal(env.MCP_SERVER_URL, "http://127.0.0.1:8765/mcp");
  assert.equal(env.CONTROL_PLANE_API_KEY, runtimeKey);
  assert.equal("MCP_COMMAND" in env, false);
  assert.equal("OPENAI_API_KEY" in env, false);
  assert.equal("OPENAI_ADMIN_KEY" in env, false);
  assert.equal("CONTROL_PLANE_ADMIN_KEY" in env, false);
});

test("private HTTP tunnel client rejects non-loopback, non-HTTP, and wrong-path endpoints", () => {
  for (const url of [
    "https://127.0.0.1:8765/mcp",
    "http://0.0.0.0:8765/mcp",
    "http://192.0.2.1:8765/mcp",
    "http://127.0.0.1:8765/other",
    "http://127.0.0.1:8765/mcp?token=secret"
  ]) {
    assert.throws(() => buildPrivateHttpTunnelEnvironment({
      CONTROL_PLANE_TUNNEL_ID: tunnelId,
      CONTROL_PLANE_API_KEY: runtimeKey,
      MCP_SERVER_URL: url
    }), /MCP_SERVER_URL/);
  }
});

test("private HTTP tunnel client rejects malformed identifiers and missing runtime keys", () => {
  assert.throws(() => buildPrivateHttpTunnelEnvironment({
    CONTROL_PLANE_TUNNEL_ID: "not-valid",
    CONTROL_PLANE_API_KEY: runtimeKey,
    MCP_SERVER_URL: "http://127.0.0.1:8765/mcp"
  }), /invalid format/);
  assert.throws(() => buildPrivateHttpTunnelEnvironment({
    CONTROL_PLANE_TUNNEL_ID: tunnelId,
    CONTROL_PLANE_API_KEY: "",
    MCP_SERVER_URL: "http://127.0.0.1:8765/mcp"
  }), /CONTROL_PLANE_API_KEY/);
});
