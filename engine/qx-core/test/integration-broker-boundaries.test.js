import test from "node:test";
import assert from "node:assert/strict";
import { createIntegrationBroker, createPolicyEvaluator, QXIntegrationError } from "../src/index.js";

const NOW = 1_800_000_000_000;
const permissions = ["billing:read", "billing:write"];
const connector = (invoke) => ({
  billing: {
    id: "billing",
    version: "2.0.0",
    operations: {
      synchronize: { permissions, invoke }
    }
  }
});
const policy = (action) => ({
  id: "allow-" + action.replace(":", "-"),
  effect: "allow",
  principalId: "user-1",
  action,
  resource: "connector:billing/synchronize",
  expiresAt: NOW + 60_000
});
function createPolicyBroker({ allowed = permissions, invoke = async () => '{"ok":true}', resolve } = {}) {
  const evaluator = createPolicyEvaluator({
    manifest: {
      schemaVersion: "1.0.0",
      projectId: "project-1",
      projectDigest: "sha256:billing-revision",
      policies: allowed.map(policy)
    },
    now: () => NOW
  });
  return createIntegrationBroker({
    connectors: connector(invoke),
    policyEvaluator: evaluator,
    resolveAuthorizationContext: resolve ?? (() => ({
      principalId: "user-1",
      projectId: "project-1",
      projectDigest: "sha256:billing-revision"
    }))
  });
}

test("V2 broker requires an allow decision for every permission on a connector operation", async () => {
  let invoked = false;
  const broker = createPolicyBroker({
    allowed: ["billing:read"],
    invoke: async () => {
      invoked = true;
      return '{"ok":true}';
    }
  });

  await assert.rejects(
    broker.request("billing", "synchronize", '{"operation":"sync"}'),
    error => error instanceof QXIntegrationError &&
      error.code === "QX_INTEGRATION_PERMISSION_DENIED"
  );
  assert.equal(invoked, false, "a partial permission match must never invoke the connector");
});

test("V2 broker invokes only after every declared permission is authorized", async () => {
  let observed;
  const broker = createPolicyBroker({
    invoke: async request => {
      observed = request;
      return '{"synchronized":true}';
    }
  });

  assert.equal(
    await broker.request("billing", "synchronize", '{"operation":"sync"}'),
    '{"synchronized":true}'
  );
  assert.deepEqual(observed.payload, { operation: "sync" });
  assert.equal(observed.connectorVersion, "2.0.0");
});

test("V2 host-context resolver failures deny closed without invoking the adapter", async () => {
  let invoked = false;
  const broker = createPolicyBroker({
    invoke: async () => {
      invoked = true;
      return '{"ok":true}';
    },
    resolve: async () => {
      throw new Error("host identity service unavailable");
    }
  });

  await assert.rejects(
    broker.request("billing", "synchronize", "{}"),
    error => error instanceof QXIntegrationError &&
      error.code === "QX_INTEGRATION_PERMISSION_DENIED"
  );
  assert.equal(invoked, false);
});

test("V2 authorization metadata is immutable and excludes the request payload", async () => {
  let metadata;
  const broker = createPolicyBroker({
    resolve: async value => {
      metadata = value;
      assert.equal(Object.isFrozen(value), true);
      assert.equal(Object.isFrozen(value.permissions), true);
      assert.deepEqual(value.permissions, permissions);
      assert.equal(Object.hasOwn(value, "payload"), false);
      return {
        principalId: "user-1",
        projectId: "project-1",
        projectDigest: "sha256:billing-revision"
      };
    }
  });

  await broker.request("billing", "synchronize", '{"private":"not authorization context"}');
  assert.deepEqual(Object.keys(metadata).sort(), [
    "connector", "connectorVersion", "operation", "permissions"
  ]);
});
