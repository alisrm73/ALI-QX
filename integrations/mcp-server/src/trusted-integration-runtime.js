import {
  createIntegrationBroker,
  createPolicyEvaluator
} from "../../../engine/qx-core/src/index.js";

function fail(message) {
  throw Object.assign(new Error(message), { code: "QX_MCP_TRUSTED_RUNTIME_INVALID" });
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Builds a project-scoped MCP integration runtime.
 *
 * The embedding host MUST authenticate the policy manifest and resolve project
 * identity from trusted state before calling this factory. No environment,
 * request payload, or QX source value is used as an identity or policy source.
 */
export function createTrustedMcpIntegrationRuntime({
  authenticatedPolicyManifest,
  connectors,
  resolveTrustedAuthorizationContext,
  now,
  limits
} = {}) {
  if (!isPlainObject(authenticatedPolicyManifest) ||
      authenticatedPolicyManifest.schemaVersion !== "1.0.0" ||
      typeof authenticatedPolicyManifest.projectId !== "string" ||
      typeof authenticatedPolicyManifest.projectDigest !== "string" ||
      !Array.isArray(authenticatedPolicyManifest.policies)) {
    fail("An authenticated, project-scoped QX policy manifest is required");
  }
  if (typeof resolveTrustedAuthorizationContext !== "function") {
    fail("A trusted identity-to-project context resolver is required");
  }

  const policyEvaluator = createPolicyEvaluator({
    manifest: authenticatedPolicyManifest,
    ...(now ? { now } : {})
  });
  const integrationBroker = createIntegrationBroker({
    connectors,
    ...(limits ? { limits } : {}),
    policyEvaluator,
    resolveAuthorizationContext: async (_metadata, context) => context
  });

  async function resolveIntegrationAuthorizationContext(identity) {
    if (!isPlainObject(identity) ||
        identity.identityStatus !== "verified_human" ||
        typeof identity.issuer !== "string" || !identity.issuer ||
        typeof identity.subject !== "string" || !identity.subject ||
        typeof identity.actor !== "string" || !identity.actor ||
        typeof identity.toolName !== "string" || !identity.toolName ||
        typeof identity.connector !== "string" || !identity.connector ||
        typeof identity.operation !== "string" || !identity.operation ||
        !Array.isArray(identity.scopes) ||
        !Array.isArray(identity.authenticationMethods)) {
      fail("Only verified human MCP identity metadata can enter the trusted resolver");
    }

    const resolved = await resolveTrustedAuthorizationContext(Object.freeze({
      identityStatus: identity.identityStatus,
      issuer: identity.issuer,
      subject: identity.subject,
      actor: identity.actor,
      scopes: Object.freeze([...identity.scopes]),
      authenticationMethods: Object.freeze([...identity.authenticationMethods]),
      toolName: identity.toolName,
      connector: identity.connector,
      operation: identity.operation
    }));

    const keys = ["principalId", "projectId", "projectDigest"];
    if (!isPlainObject(resolved) ||
        Reflect.ownKeys(resolved).length !== keys.length ||
        keys.some(key => !Object.hasOwn(resolved, key) ||
          typeof resolved[key] !== "string" || !resolved[key])) {
      fail("Trusted resolver must return exactly principalId, projectId, and projectDigest");
    }
    if (resolved.projectId !== policyEvaluator.projectId ||
        resolved.projectDigest !== policyEvaluator.projectDigest) {
      fail("Trusted identity context does not match this runtime's authenticated project policy");
    }
    return Object.freeze({
      principalId: resolved.principalId,
      projectId: resolved.projectId,
      projectDigest: resolved.projectDigest
    });
  }

  return Object.freeze({
    integrationBroker,
    resolveIntegrationAuthorizationContext,
    projectId: policyEvaluator.projectId,
    projectDigest: policyEvaluator.projectDigest
  });
}
