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
import { createTrustedQXMCPServer } from "../src/trusted-mcp-server.js";
import { createOidcAccessTokenVerifier } from "../src/oauth-resource-server.js";
import { createQXStreamableHttpServer } from "../src/streamable-http-server.js";

const issuer = "https://trusted-runtime.integration.test";
const audience = "https://mcp.integration.test/trusted-runtime";
const tokenNow = Math.floor(Date.now() / 1000);
const { privateKey, publicKey } = await generateKeyPair("RS256");
const publicJwk = await exportJWK(publicKey);
publicJwk.kid = "trusted-runtime-test-key";
publicJwk.alg = "RS256";
publicJwk.use = "sig";
const keySet = createLocalJWKSet({ keys: [publicJwk] });

async function makeHumanToken() {
  return new SignJWT({
    scope: "qx:design",
    actor_type: "human",
    auth_time: tokenNow,
    amr: ["fido"]
  })
    .setProtectedHeader({ alg: "RS256", kid: "trusted-runtime-test-key" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject("trusted-user")
    .setIssuedAt(tokenNow)
    .setExpirationTime(tokenNow + 300)
    .sign(privateKey);
}

function createTrustedServer({ allow, invocations, resolverCalls }) {
  return createTrustedQXMCPServer({
    authenticatedPolicyManifest: {
      schemaVersion: "1.0.0",
      projectId: "trusted-project",
      projectDigest: "sha256:trusted-revision",
      policies: allow ? [{
        id: "allow-demo-read",
        effect: "allow",
        principalId: "trusted-principal",
        action: "demo:read",
        resource: "connector:demo/lookup",
        expiresAt: 2_000_000_000_000
      }] : []
    },
    connectors: {
      demo: {
        id: "demo",
        version: "1.0.0",
        operations: {
          lookup: {
            permissions: ["demo:read"],
            invoke: async ({ payload }) => {
              invocations.count += 1;
              return JSON.stringify({
                received: payload.source,
                route: "trusted-v2-http"
              });
            }
          }
        }
      }
    },
    resolveTrustedAuthorizationContext: async identity => {
      resolverCalls.count += 1;
      assert.equal(identity.identityStatus, "verified_human");
      assert.equal(identity.issuer, issuer);
      assert.equal(identity.subject, "trusted-user");
      assert.equal(identity.actor, issuer + "#trusted-user");
      assert.equal(identity.toolName, "qx_language_execute");
      assert.equal(identity.connector, "demo");
      assert.equal(identity.operation, "lookup");
      return {
        principalId: "trusted-principal",
        projectId: "trusted-project",
        projectDigest: "sha256:trusted-revision"
      };
    },
    integrationToolBindings: {
      qx_language_execute: { connector: "demo", operation: "lookup" }
    },
    providers: [],
    now: () => 1_900_000_000_000
  });
}

test("trusted MCP composition completes an authenticated HTTP tools/call through the V2 broker", async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-trusted-mcp-http-"));
  const audit = await createDurableAuditSink({ homeDirectory: home });
  const invocations = { count: 0 };
  const resolverCalls = { count: 0 };
  const { server, integrationRuntime } = createTrustedServer({
    allow: true,
    invocations,
    resolverCalls
  });
  assert.equal(integrationRuntime.integrationBroker.authorizationMode, "v2");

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
    const token = await makeHumanToken();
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
        id: 41,
        method: "tools/call",
        params: {
          name: "qx_language_execute",
          arguments: { source: "LET value = 7;" },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {}
          }
        }
      })
    });

    assert.equal(response.status, 200);
    const rpc = await response.json();
    assert.equal(rpc.result.isError, false);
    assert.deepEqual(rpc.result.structuredContent, {
      received: "LET value = 7;",
      route: "trusted-v2-http"
    });
    assert.equal(invocations.count, 1);
    assert.equal(resolverCalls.count, 1);

    const verification = await verifyDurableAuditLog({ homeDirectory: audit.directory });
    assert.equal(verification.valid, true);
    const log = await readFile(audit.logPath, "utf8");
    assert.match(log, /"phase":"start"/);
    assert.match(log, /"phase":"finish"/);
    assert.match(log, /"outcome":"success"/);
    assert.doesNotMatch(log, /LET value/);
    assert.doesNotMatch(log, new RegExp(token));
  } finally {
    await http.close();
    await audit.close();
    await rm(home, { recursive: true, force: true });
  }
});

test("trusted MCP HTTP lifecycle preserves V2 broker denial without invoking the connector", async () => {
  const home = await mkdtemp(join(tmpdir(), "qx-trusted-mcp-http-denied-"));
  const audit = await createDurableAuditSink({ homeDirectory: home });
  const invocations = { count: 0 };
  const resolverCalls = { count: 0 };
  const { server } = createTrustedServer({
    allow: false,
    invocations,
    resolverCalls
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
    const token = await makeHumanToken();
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
        id: 42,
        method: "tools/call",
        params: {
          name: "qx_language_execute",
          arguments: { source: "LET denied = true;" },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {}
          }
        }
      })
    });

    assert.equal(response.status, 200);
    const rpc = await response.json();
    assert.equal(rpc.result.isError, true);
    assert.equal(invocations.count, 0);
    assert.equal(resolverCalls.count, 1);

    const verification = await verifyDurableAuditLog({ homeDirectory: audit.directory });
    assert.equal(verification.valid, true);
    const log = await readFile(audit.logPath, "utf8");
    assert.match(log, /"outcome":"tool_error"/);
    assert.doesNotMatch(log, /LET denied/);
    assert.doesNotMatch(log, new RegExp(token));
  } finally {
    await http.close();
    await audit.close();
    await rm(home, { recursive: true, force: true });
  }
});
