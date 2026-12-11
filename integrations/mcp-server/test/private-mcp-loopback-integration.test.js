import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT
} from "jose";

import { createDurableAuditSink, verifyDurableAuditLog } from "../src/audit-store.js";
import { createQXMCPServer } from "../src/index.js";
import { createIntegrationBroker, createPolicyEvaluator } from "../../../engine/qx-core/src/index.js";
import { createOidcAccessTokenVerifier } from "../src/oauth-resource-server.js";
import { createQXStreamableHttpServer } from "../src/streamable-http-server.js";
import { buildPrivateHttpTunnelEnvironment } from "../scripts/private-http-tunnel-client.mjs";

const issuer = "https://identity.integration.test";
const audience = "https://mcp.integration.test/ali-qx";
const now = Math.floor(Date.now() / 1000);
const tunnelId = "tunnel_0123456789abcdef0123456789abcdef";
const runtimeKey = "test-runtime-key-must-not-enter-url-or-audit";
const { privateKey, publicKey } = await generateKeyPair("RS256");
const publicJwk = await exportJWK(publicKey);
publicJwk.kid = "integration-key";
publicJwk.alg = "RS256";
publicJwk.use = "sig";
const keySet = createLocalJWKSet({ keys: [publicJwk] });

async function makeHumanToken({ scope = "qx:read" } = {}) {
  return new SignJWT({
    scope,
    actor_type: "human",
    auth_time: now,
    amr: ["fido"]
  })
    .setProtectedHeader({ alg: "RS256", kid: "integration-key" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject("integration-user")
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(privateKey);
}

test("private tunnel loopback contract reaches the OIDC-protected MCP tool and records verified identity", async t => {
  const home = await mkdtemp(join(tmpdir(), "qx-private-mcp-integration-"));
  const audit = await createDurableAuditSink({ homeDirectory: home });
  const server = createQXMCPServer({ providers: [] });
  const http = createQXStreamableHttpServer({
    server,
    oidcVerifier: createOidcAccessTokenVerifier({ issuer, audience, keySet }),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    requireAudit: true,
    host: "127.0.0.1",
    port: 0
  });

  try {
    await http.listen();
    const endpoint = "http://127.0.0.1:" + http.address.port + "/mcp";
    const tunnelEnv = buildPrivateHttpTunnelEnvironment({
      CONTROL_PLANE_TUNNEL_ID: tunnelId,
      CONTROL_PLANE_API_KEY: runtimeKey,
      MCP_SERVER_URL: endpoint,
      MCP_COMMAND: "must-not-be-forwarded",
      OPENAI_API_KEY: "must-not-be-forwarded",
      OPENAI_ADMIN_KEY: "must-not-be-forwarded",
      CONTROL_PLANE_ADMIN_KEY: "must-not-be-forwarded"
    });

    assert.equal(tunnelEnv.MCP_SERVER_URL, endpoint);
    assert.equal(new URL(tunnelEnv.MCP_SERVER_URL).hostname, "127.0.0.1");
    assert.equal(new URL(tunnelEnv.MCP_SERVER_URL).pathname, "/mcp");
    assert.equal(tunnelEnv.CONTROL_PLANE_API_KEY, runtimeKey);
    for (const name of ["MCP_COMMAND", "OPENAI_API_KEY", "OPENAI_ADMIN_KEY", "CONTROL_PLANE_ADMIN_KEY"]) {
      assert.equal(Object.hasOwn(tunnelEnv, name), false, name + " must not be inherited by the tunnel client");
    }

    const token = await makeHumanToken();
    const response = await fetch(tunnelEnv.MCP_SERVER_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        authorization: "Bearer " + token
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "qx_environment_list",
          arguments: {},
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {}
          }
        }
      })
    });

    const responseText = await response.text();
    assert.equal(response.status, 200, responseText);
    assert.equal(JSON.parse(responseText).result.isError, false);

    const verification = await verifyDurableAuditLog({ homeDirectory: audit.directory });
    assert.equal(verification.valid, true);
    const log = await readFile(audit.logPath, "utf8");
    assert.match(log, /identity.integration.test#integration-user/);
    assert.doesNotMatch(log, new RegExp(runtimeKey));
    assert.doesNotMatch(log, new RegExp(token));
  } finally {
    await http.close();
    await audit.close();
    await rm(home, { recursive: true, force: true });
  }
});


test("verified read-only identity is denied design execution before MCP dispatch and the denial is audited", async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-private-mcp-denial-"));
  const audit = await createDurableAuditSink({ homeDirectory: home });
  const server = createQXMCPServer({ providers: [] });
  const http = createQXStreamableHttpServer({
    server,
    oidcVerifier: createOidcAccessTokenVerifier({ issuer, audience, keySet }),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    requireAudit: true,
    allowedTools: ["qx_language_execute"],
    host: "127.0.0.1",
    port: 0
  });

  try {
    await http.listen();
    const endpoint = "http://127.0.0.1:" + http.address.port + "/mcp";
    const token = await makeHumanToken();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        authorization: "Bearer " + token
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "qx_language_execute",
          arguments: { source: "LET value = 1;" },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {}
          }
        }
      })
    });

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "forbidden" });
    const verification = await verifyDurableAuditLog({ homeDirectory: audit.directory });
    assert.equal(verification.valid, true);
    const log = await readFile(audit.logPath, "utf8");
    assert.match(log, /"phase":"denied"/);
    assert.match(log, /"outcome":"denied"/);
    assert.match(log, /identity.integration.test#integration-user/);
    assert.doesNotMatch(log, /LET value/);
    assert.doesNotMatch(log, /Bearer /);
  } finally {
    await http.close();
    await audit.close();
    await rm(home, { recursive: true, force: true });
  }
});


test("OIDC design scope and V2 broker policy must both allow a mapped MCP tool", async t => {
  const cases = [
    { name: "broker denial", policies: [], expectedInvocations: 0, expectedError: true },
    {
      name: "broker allow",
      policies: [{
        id: "allow-demo-read",
        effect: "allow",
        principalId: issuer + "#integration-user",
        action: "demo:read",
        resource: "connector:demo/lookup",
        expiresAt: (Math.floor(Date.now() / 1000) + 300) * 1000
      }],
      expectedInvocations: 1,
      expectedError: false
    }
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      const home = await mkdtemp(join(tmpdir(), "qx-private-mcp-broker-"));
      const audit = await createDurableAuditSink({ homeDirectory: home });
      let invocations = 0;
      const policyEvaluator = createPolicyEvaluator({
        manifest: {
          schemaVersion: "1.0.0",
          projectId: "project-1",
          projectDigest: "sha256:revision-1",
          policies: scenario.policies
        }
      });
      const integrationBroker = createIntegrationBroker({
        connectors: {
          demo: {
            id: "demo",
            version: "1.0.0",
            operations: {
              lookup: {
                permissions: ["demo:read"],
                invoke: async ({ payload }) => {
                  invocations++;
                  return JSON.stringify({ brokerHandled: true, sourceLength: payload.source.length });
                }
              }
            }
          }
        },
        policyEvaluator,
        resolveAuthorizationContext: async (metadata, context) => ({
          ...context,
          connector: metadata.connector
        })
      });
      const server = createQXMCPServer({
        providers: [],
        integrationBroker,
        integrationToolBindings: {
          qx_language_execute: { connector: "demo", operation: "lookup" }
        },
        resolveIntegrationAuthorizationContext: async identity => ({
          principalId: identity.actor,
          projectId: "project-1",
          projectDigest: "sha256:revision-1"
        })
      });
      const http = createQXStreamableHttpServer({
        server,
        oidcVerifier: createOidcAccessTokenVerifier({ issuer, audience, keySet }),
        resourceUrl: audience,
        authorizationServerUrl: issuer,
        auditSink: audit,
        requireAudit: true,
        allowedTools: ["qx_language_execute"],
        host: "127.0.0.1",
        port: 0
      });

      try {
        await http.listen();
        const token = await makeHumanToken({ scope: "qx:design" });
        const response = await fetch("http://127.0.0.1:" + http.address.port + "/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2026-07-28",
            authorization: "Bearer " + token
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "qx_language_execute",
              arguments: { source: "LET value = 1;" },
              _meta: {
                "io.modelcontextprotocol/protocolVersion": "2026-07-28",
                "io.modelcontextprotocol/clientCapabilities": {}
              }
            }
          })
        });
        assert.equal(response.status, 200);
        const rpc = await response.json();
        assert.equal(rpc.result.isError, scenario.expectedError);
        if (!scenario.expectedError) {
          assert.deepEqual(rpc.result.structuredContent, { brokerHandled: true, sourceLength: 14 });
        }
        assert.equal(invocations, scenario.expectedInvocations);
      } finally {
        await http.close();
        await audit.close();
        await rm(home, { recursive: true, force: true });
      }
    });
  }
});
