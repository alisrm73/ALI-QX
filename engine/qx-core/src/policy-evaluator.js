const IDENTIFIER = /^[a-z][a-z0-9._:/-]{0,255}$/;
const MAX_FIELD_LENGTH = 256;
const POLICY_KEYS = ["id", "effect", "principalId", "action", "resource", "expiresAt"];

function plainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function exactKeys(value, expected) {
  const keys = Reflect.ownKeys(value);
  return keys.length === expected.length && keys.every(key => {
    if (typeof key !== "string" || !expected.includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, "value");
  });
}
function requiredText(value, label) {
  if (typeof value !== "string" || value.length === 0 ||
      value.length > MAX_FIELD_LENGTH || value.trim() !== value ||
      !IDENTIFIER.test(value)) {
    throw new TypeError(label + " must be a bounded opaque identifier");
  }
  return value;
}
function normalizeManifest(manifest) {
  if (!plainObject(manifest) ||
      !exactKeys(manifest, ["schemaVersion", "projectId", "projectDigest", "policies"]) ||
      manifest.schemaVersion !== "1.0.0" ||
      !Array.isArray(manifest.policies)) {
    throw new TypeError("Invalid QX policy manifest");
  }
  const projectId = requiredText(manifest.projectId, "projectId");
  const projectDigest = requiredText(manifest.projectDigest, "projectDigest");
  const seen = new Set();
  const policies = manifest.policies.map((policy, index) => {
    if (!plainObject(policy) || !exactKeys(policy, POLICY_KEYS)) {
      throw new TypeError("Policy " + index + " has an invalid shape");
    }
    const id = requiredText(policy.id, "policy.id");
    if (seen.has(id)) throw new TypeError("Duplicate policy id: " + id);
    if (policy.effect !== "allow" && policy.effect !== "deny") {
      throw new TypeError("Policy effect must be allow or deny");
    }
    const principalId = requiredText(policy.principalId, "policy.principalId");
    const action = requiredText(policy.action, "policy.action");
    const resource = requiredText(policy.resource, "policy.resource");
    if (!Number.isSafeInteger(policy.expiresAt) || policy.expiresAt < 1) {
      throw new TypeError("policy.expiresAt must be a positive safe integer timestamp");
    }
    seen.add(id);
    return Object.freeze({ id, effect: policy.effect, principalId, action, resource, expiresAt: policy.expiresAt });
  });
  return Object.freeze({
    schemaVersion: "1.0.0",
    projectId,
    projectDigest,
    policies: Object.freeze(policies)
  });
}
function normalizeRequest(request) {
  const keys = ["principalId", "projectId", "projectDigest", "action", "resource"];
  if (!plainObject(request) || !exactKeys(request, keys)) {
    throw new TypeError("Invalid QX authorization request");
  }
  return Object.freeze({
    principalId: requiredText(request.principalId, "request.principalId"),
    projectId: requiredText(request.projectId, "request.projectId"),
    projectDigest: requiredText(request.projectDigest, "request.projectDigest"),
    action: requiredText(request.action, "request.action"),
    resource: requiredText(request.resource, "request.resource")
  });
}

/**
 * Creates a host-owned, deny-by-default evaluator for a trusted V2 policy manifest.
 * Matching is exact; wildcards and caller-supplied clocks are deliberately unsupported.
 * The manifest must be loaded and authenticated by the host, not by QX source/QIR.
 */
export function createPolicyEvaluator({ manifest, now = Date.now } = {}) {
  if (typeof now !== "function") throw new TypeError("now must be a host clock function");
  const policyManifest = normalizeManifest(manifest);

  function evaluate(input) {
    const request = normalizeRequest(input);
    if (request.projectId !== policyManifest.projectId ||
        request.projectDigest !== policyManifest.projectDigest) {
      return Object.freeze({ allowed: false, code: "QX_POLICY_DENY_PROJECT_MISMATCH" });
    }
    const timestamp = now();
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new TypeError("Host clock must return a non-negative safe integer timestamp");
    }
    const matching = policyManifest.policies.filter(policy =>
      policy.expiresAt > timestamp &&
      policy.principalId === request.principalId &&
      policy.action === request.action &&
      policy.resource === request.resource
    );
    const denial = matching.find(policy => policy.effect === "deny");
    if (denial) {
      return Object.freeze({ allowed: false, code: "QX_POLICY_DENY_EXPLICIT", policyId: denial.id });
    }
    const allowance = matching.find(policy => policy.effect === "allow");
    if (allowance) {
      return Object.freeze({ allowed: true, code: "QX_POLICY_ALLOW", policyId: allowance.id });
    }
    return Object.freeze({ allowed: false, code: "QX_POLICY_DENY_NO_MATCH" });
  }

  return Object.freeze({
    evaluate,
    get projectId() { return policyManifest.projectId; },
    get projectDigest() { return policyManifest.projectDigest; }
  });
}
