import test from "node:test";
import assert from "node:assert/strict";
import { createPolicyEvaluator } from "../src/index.js";

const NOW = 1_800_000_000_000;
const request = (overrides = {}) => ({
  principalId: "user-1",
  projectId: "project-1",
  projectDigest: "sha256:project-revision-1",
  action: "connector:read",
  resource: "connector:demo/customer-42",
  ...overrides
});
const policy = (overrides = {}) => ({
  id: "allow-customer-read",
  effect: "allow",
  principalId: "user-1",
  action: "connector:read",
  resource: "connector:demo/customer-42",
  expiresAt: NOW + 60_000,
  ...overrides
});
const manifest = (policies = [policy()], overrides = {}) => ({
  schemaVersion: "1.0.0",
  projectId: "project-1",
  projectDigest: "sha256:project-revision-1",
  policies,
  ...overrides
});
const evaluator = (policies, options = {}) => createPolicyEvaluator({
  manifest: manifest(policies),
  now: options.now ?? (() => NOW)
});

test("allows an exact active principal, project, action, and resource match", () => {
  const result = evaluator([policy()]).evaluate(request());
  assert.equal(result.allowed, true);
  assert.equal(result.code, "QX_POLICY_ALLOW");
  assert.equal(result.policyId, "allow-customer-read");
  assert.equal(Object.isFrozen(result), true);
});
test("denies by default when no policy matches", () => {
  const result = evaluator([]).evaluate(request());
  assert.deepEqual(result, { allowed: false, code: "QX_POLICY_DENY_NO_MATCH" });
});
test("denies a different principal", () => {
  assert.equal(evaluator([policy()]).evaluate(request({ principalId: "user-2" })).allowed, false);
});
test("denies a different project or project digest", () => {
  const check = evaluator([policy()]);
  assert.equal(check.evaluate(request({ projectId: "project-2" })).code, "QX_POLICY_DENY_PROJECT_MISMATCH");
  assert.equal(check.evaluate(request({ projectDigest: "sha256:other-revision" })).code, "QX_POLICY_DENY_PROJECT_MISMATCH");
});
test("denies a different action or resource", () => {
  const check = evaluator([policy()]);
  assert.equal(check.evaluate(request({ action: "connector:write" })).allowed, false);
  assert.equal(check.evaluate(request({ resource: "connector:demo/customer-43" })).allowed, false);
});
test("denies expired allow policies", () => {
  const check = evaluator([policy({ expiresAt: NOW })]);
  assert.deepEqual(check.evaluate(request()), { allowed: false, code: "QX_POLICY_DENY_NO_MATCH" });
});
test("an active explicit deny takes precedence over an active allow", () => {
  const check = evaluator([
    policy(),
    policy({ id: "deny-customer-read", effect: "deny" })
  ]);
  assert.deepEqual(check.evaluate(request()), {
    allowed: false,
    code: "QX_POLICY_DENY_EXPLICIT",
    policyId: "deny-customer-read"
  });
});
test("rejects malformed manifests, policies, and requests", () => {
  assert.throws(() => createPolicyEvaluator({ manifest: null }), /Invalid QX policy manifest/);
  assert.throws(() => evaluator([policy({ effect: "permit" })]), /effect must be allow or deny/);
  assert.throws(() => evaluator([policy({ expiresAt: "later" })]), /positive safe integer/);
  assert.throws(() => evaluator([policy(), policy()]), /Duplicate policy id/);
  assert.throws(() => evaluator([policy()]).evaluate({ ...request(), wildcard: true }), /Invalid QX authorization request/);
  const accessorRequest = request();
  Object.defineProperty(accessorRequest, "principalId", { enumerable: true, get: () => "user-1" });
  assert.throws(() => evaluator([policy()]).evaluate(accessorRequest), /Invalid QX authorization request/);
  const symbolRequest = request();
  symbolRequest[Symbol("hidden")] = true;
  assert.throws(() => evaluator([policy()]).evaluate(symbolRequest), /Invalid QX authorization request/);
  assert.throws(() => evaluator([policy()]).evaluate(request({ principalId: "*" })), /opaque identifier/);
});
test("rejects an invalid host clock", () => {
  const check = evaluator([policy()], { now: () => NaN });
  assert.throws(() => check.evaluate(request()), /Host clock/);
});
test("does not allow callers to override the host clock through a request", () => {
  const check = evaluator([policy()]);
  assert.throws(() => check.evaluate({ ...request(), now: 0 }), /Invalid QX authorization request/);
});
