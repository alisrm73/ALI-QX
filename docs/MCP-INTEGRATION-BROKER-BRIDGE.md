# MCP Integration Broker Bridge

## Runtime contract

`createQXMCPServer` accepts an optional host-owned `integrationBroker`,
an explicit `integrationToolBindings` map, and a trusted
`resolveIntegrationAuthorizationContext` callback. A binding maps one
registered MCP tool name to exactly one connector/operation pair. No wildcard
or caller-selected connector routing is supported.

A bound tool is dispatched through the broker instead of its built-in handler.
The original built-in handler is not used as a fallback. The broker must expose
`authorizationMode === "v2"`; static V1 grants are rejected for MCP
bindings. Each request must also carry a verified human principal from the
existing OIDC-protected HTTP layer.

## Authorization sequence

1. The private HTTP endpoint verifies the OIDC token and `authorizeMcpTool`
   enforces the MCP tool scope (for example `qx:design`).
2. The MCP host callback receives only verified identity metadata and the
   configured connector/operation binding. It must resolve a trusted opaque
   `principalId`, `projectId`, and `projectDigest` from host-owned
   identity and project state. It must not trust QX source or request payload
   values for these fields.
3. The broker resolves its authorization context using the host-supplied
   context and evaluates every declared connector permission against the exact
   `connector:<id>/<operation>` resource. Missing, expired, mismatched,
   malformed, or denied policy fails closed before adapter invocation.
4. Only after both authorization layers allow the request does the connector
   adapter run. The HTTP request AbortSignal is propagated into the broker and
   adapter.

## Host configuration

`startPrivateMcpHttpServer` accepts broker, binding, and trusted resolver
dependencies as function arguments for an embedding host. No policy manifest,
connector, identity provider, credential, or remote endpoint is loaded from
environment variables by this bridge. The command-line private server remains
unbound unless a trusted embedding host supplies these dependencies.

The host is responsible for authenticating/loading the policy manifest,
constructing the V2 evaluator and broker, selecting connector adapters, and
resolving project identity/digest from trusted state. This change does not
enable a real external connector or choose a provider.

## Validation scope

The integration tests exercise the real loopback MCP HTTP endpoint with a
locally signed OIDC human token, an explicit tool binding, a V2 broker policy
denial (adapter not invoked), and a V2 allow (adapter invoked). They also retain
the existing test that OIDC scope denial occurs before MCP dispatch.

No public bind, external tunnel, provider credential, account setting, APK,
App Bundle, signing, or publishing is introduced.
