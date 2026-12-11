import { createQXMCPServer } from "./index.js";
import { createTrustedMcpIntegrationRuntime } from "./trusted-integration-runtime.js";

function fail(message) {
  throw Object.assign(new Error(message), { code: "QX_MCP_TRUSTED_SERVER_INVALID" });
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Compose the trusted V2 integration runtime with the MCP tool server.
 *
 * All identity, policy, connector, project-context, and tool-routing inputs
 * remain explicit host-owned dependencies. This factory never selects or
 * activates an external provider.
 */
export function createTrustedQXMCPServer({
  authenticatedPolicyManifest,
  connectors,
  resolveTrustedAuthorizationContext,
  integrationToolBindings,
  providers = [],
  approvalHost = null,
  now,
  limits
} = {}) {
  if (!isPlainObject(integrationToolBindings) ||
      Object.keys(integrationToolBindings).length === 0) {
    fail("At least one explicit MCP tool-to-connector binding is required");
  }

  const integrationRuntime = createTrustedMcpIntegrationRuntime({
    authenticatedPolicyManifest,
    connectors,
    resolveTrustedAuthorizationContext,
    ...(now ? { now } : {}),
    ...(limits ? { limits } : {})
  });

  const server = createQXMCPServer({
    providers,
    approvalHost,
    integrationBroker: integrationRuntime.integrationBroker,
    integrationToolBindings,
    resolveIntegrationAuthorizationContext:
      integrationRuntime.resolveIntegrationAuthorizationContext
  });

  return Object.freeze({ server, integrationRuntime });
}
