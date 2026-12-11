# Trusted MCP Integration Runtime

## Purpose

This module assembles the V2 Integration Broker and the MCP trusted authorization
resolver as one project-scoped runtime. It does not activate a connector or
identity provider by itself.

## Host contract

The embedding host calls `createTrustedMcpIntegrationRuntime` with:

- `authenticatedPolicyManifest`: a policy manifest the host has already
  authenticated and bound to one approved project revision;
- `connectors`: the host-owned connector registry and operation adapters;
- `resolveTrustedAuthorizationContext`: a host callback that maps verified
  OIDC identity metadata to an opaque principal and the exact trusted project
  ID/digest;
- optional broker limits and a host clock for deterministic testing.

The factory validates the manifest shape through the QX policy evaluator,
creates a V2-only broker, and rejects resolver results that do not match the
manifest's exact project ID and digest. The resolver output must contain exactly
`principalId`, `projectId`, and `projectDigest`. Only verified human identity
metadata is forwarded to the trusted resolver.

The returned `integrationBroker` and
`resolveIntegrationAuthorizationContext` are passed explicitly to
`createQXMCPServer` or `startPrivateMcpHttpServer`, together with an explicit
`integrationToolBindings` map.

## Security and activation boundary

- The factory does not load policy from environment variables, files, MCP
  arguments, or QX source. Authenticating and selecting the manifest remains
  the embedding host's responsibility.
- The factory is project-scoped: create a separate runtime for each approved
  project revision. A changed project digest requires a newly authenticated
  manifest and a newly constructed runtime.
- The host resolver must use trusted identity/project records; it must not
  derive principal or project identity from tool arguments.
- Connector adapters remain host-owned and must enforce their own outbound
  destination, credential, data-minimization, and timeout constraints.
- The default CLI remains unbound. No real provider, credential, tunnel,
  public listener, account setting, APK, App Bundle, signing, or publishing is
  configured by this module.

## Verification

The unit tests cover successful V2 construction and invocation, unverified
identity rejection, stale/wrong project context rejection, and malformed host
configuration. The existing MCP loopback tests continue to verify the OIDC
scope gate and broker policy gate independently.

## MCP server composition

Hosts that need complete in-process wiring can use the
`@ali-qx/mcp-bridge/trusted-mcp-server` export and call
`createTrustedQXMCPServer`. The host must still supply the authenticated
project policy manifest, connector registry, trusted identity-to-project
resolver, and a non-empty explicit MCP tool binding map. Optional environment
providers and a trusted approval callback remain separately supplied host
dependencies.

The returned object contains the MCP server and its project-scoped integration
runtime. This composition does not load configuration from the environment,
choose an identity or connector provider, open a listener, or start a tunnel.
It is suitable for deterministic in-process integration tests before any
deployment-specific host is selected.
