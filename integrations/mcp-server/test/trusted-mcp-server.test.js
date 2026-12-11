import test from "node:test";
import assert from "node:assert/strict";
import { createTrustedQXMCPServer } from "../src/trusted-mcp-server.js";

const manifest = {
  schemaVersion: "1.0.0",
  projectId: "project-1",
  projectDigest: "sha256:revision-1",
  policies: [{
    id: "allow-demo-read",
    effect: "allow",
    principalId: "user-1",
    action: "demo:read",
    resource: "connector:demo/lookup",
    expiresAt: 2_000_000_000_000
  }]
};

const connectors = {
  demo: {
    id: "demo",
    version: "1.0.0",
    operations: {
      lookup: {
        permissions: ["demo:read"],
        invoke: async ({ payload }) => JSON.stringify({
          received: payload.source,
          route: "trusted-v2"
        })
      }
    }
  }
};

const principal = {
  identityStatus: "verified_human",
  issuer: "https://identity.example.test",
  subject: "subject-1",
  actor: "human",
  scopes: ["qx:design"],
  authenticationMethods: ["fido"]
};

function createServer(overrides = {}) {
  return createTrustedQXMCPServer({
    authenticatedPolicyManifest: manifest,
    connectors,
    resolveTrustedAuthorizationContext: async identity => {
      assert.equal(identity.identityStatus, "verified_human");
      assert.equal(identity.subject, "subject-1");
      return {
        principalId: "user-1",
        projectId: "project-1",
        projectDigest: "sha256:revision-1"
      };
    },
    integrationToolBindings: {
      qx_language_execute: { connector: "demo", operation: "lookup" }
    },
    now: () => 1_900_000_000_000,
    ...overrides
  });
}

test("composes MCP tool dispatch with the trusted project-scoped V2 broker", async () => {
  const { server, integrationRuntime } = createServer();
  assert.equal(integrationRuntime.integrationBroker.authorizationMode, "v2");

  const response = await server.callTool(
    "qx_language_execute",
    { source: "not executed locally" },
    { principal }
  );

  assert.equal(response.isError, false);
  assert.deepEqual(response.structuredContent, {
    received: "not executed locally",
    route: "trusted-v2"
  });
});

test("fails closed when the host omits explicit tool bindings", () => {
  assert.throws(
    () => createServer({ integrationToolBindings: {} }),
    error => error.code === "QX_MCP_TRUSTED_SERVER_INVALID"
  );
});

test("does not dispatch a bound tool without a verified human principal", async () => {
  const { server } = createServer();
  const response = await server.callTool(
    "qx_language_execute",
    { source: "must not dispatch" },
    { principal: { ...principal, identityStatus: "unverified" } }
  );
  assert.equal(response.isError, true);
  assert.equal(response.content[0].text.includes("QX_MCP_HUMAN_IDENTITY_REQUIRED"), true);
});
