import test from "node:test";
import assert from "node:assert/strict";
import { createTrustedMcpIntegrationRuntime } from "../src/trusted-integration-runtime.js";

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
        invoke: async ({ payload }) => JSON.stringify({ received: payload.value })
      }
    }
  }
};
const identity = {
  identityStatus: "verified_human",
  issuer: "https://identity.example.test",
  subject: "subject-1",
  actor: "human",
  scopes: ["qx:design"],
  authenticationMethods: ["fido"],
  toolName: "qx_language_execute",
  connector: "demo",
  operation: "lookup"
};

test("constructs a project-scoped V2 runtime from host-authenticated inputs", async () => {
  const runtime = createTrustedMcpIntegrationRuntime({
    authenticatedPolicyManifest: manifest,
    connectors,
    now: () => 1_900_000_000_000,
    resolveTrustedAuthorizationContext: async input => {
      assert.equal(input.subject, "subject-1");
      assert.equal(input.identityStatus, "verified_human");
      return {
        principalId: "user-1",
        projectId: "project-1",
        projectDigest: "sha256:revision-1"
      };
    }
  });
  assert.equal(runtime.integrationBroker.authorizationMode, "v2");
  const context = await runtime.resolveIntegrationAuthorizationContext(identity);
  const response = await runtime.integrationBroker.request("demo", "lookup", '{"value":"ok"}', {
    authorizationContext: context
  });
  assert.deepEqual(JSON.parse(response), { received: "ok" });
});

test("rejects unverified identities before calling the host resolver", async () => {
  let resolverCalls = 0;
  const runtime = createTrustedMcpIntegrationRuntime({
    authenticatedPolicyManifest: manifest,
    connectors,
    resolveTrustedAuthorizationContext: async () => {
      resolverCalls++;
      return { principalId: "user-1", projectId: "project-1", projectDigest: "sha256:revision-1" };
    }
  });
  await assert.rejects(
    runtime.resolveIntegrationAuthorizationContext({ ...identity, identityStatus: "unverified" }),
    error => error.code === "QX_MCP_TRUSTED_RUNTIME_INVALID"
  );
  assert.equal(resolverCalls, 0);
});

test("rejects resolver output for another project or revision", async () => {
  const runtime = createTrustedMcpIntegrationRuntime({
    authenticatedPolicyManifest: manifest,
    connectors,
    resolveTrustedAuthorizationContext: async () => ({
      principalId: "user-1",
      projectId: "project-1",
      projectDigest: "sha256:stale-revision"
    })
  });
  await assert.rejects(
    runtime.resolveIntegrationAuthorizationContext(identity),
    error => error.code === "QX_MCP_TRUSTED_RUNTIME_INVALID"
  );
});

test("rejects incomplete host configuration and malformed resolver output", async () => {
  assert.throws(() => createTrustedMcpIntegrationRuntime({
    authenticatedPolicyManifest: manifest,
    connectors
  }), error => error.code === "QX_MCP_TRUSTED_RUNTIME_INVALID");

  const runtime = createTrustedMcpIntegrationRuntime({
    authenticatedPolicyManifest: manifest,
    connectors,
    resolveTrustedAuthorizationContext: async () => ({
      principalId: "user-1",
      projectId: "project-1",
      projectDigest: "sha256:revision-1",
      trusted: true
    })
  });
  await assert.rejects(
    runtime.resolveIntegrationAuthorizationContext(identity),
    error => error.code === "QX_MCP_TRUSTED_RUNTIME_INVALID"
  );
});
