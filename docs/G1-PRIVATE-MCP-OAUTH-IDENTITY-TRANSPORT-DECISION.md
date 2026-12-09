# ALI-QX — Private Tunnel Authentication Transport Decision

**Date:** 2026-12-10  
**Status:** DESIGN UPDATE — HUMAN IDENTITY GATE REQUIRED BEFORE REMOTE RUN

## 1. Finding

OpenAI's current Secure MCP Tunnel connector documentation describes two customer MCP bindings:
- STDIO via `MCP_COMMAND`.
- Streamable HTTP via `MCP_SERVER_URL`.

For OAuth-protected MCP connectors, the connector's inbound `Authorization` header is forwarded to the customer MCP server. The docs also describe OAuth protected-resource discovery and an authorization server that must be reachable by the actor performing authorization.

The current ALI-QX provisional private-tunnel entrypoint is STDIO. That is suitable for local protocol compatibility testing, but it does not provide an HTTP request-header boundary on which to base verified human identity.

## 2. Updated production topology

The remote, identity-aware path will use a local MCP Streamable HTTP endpoint bound only to loopback or a Unix-domain socket:

```
ChatGPT / Responses API connector
        |
        | private Secure MCP Tunnel
        v
OpenAI tunnel service
        ^
        | outbound HTTPS polling
        |
tunnel-client
        |
        | local Streamable HTTP over loopback / Unix socket
        v
ALI-QX MCP HTTP adapter
        |
        +-- OAuth bearer validation (trusted issuer, audience, expiry, scopes)
        +-- durable audit start/finish records
        +-- tool allowlist and authorization policy
        v
ALI-QX MCP tool server
```

No public inbound listener is required. The local HTTP endpoint must bind to `127.0.0.1` only, or use the tunnel-client's documented Unix-domain-socket binding. Do not bind to `0.0.0.0`, a LAN interface, or a public interface.

The STDIO entrypoint remains useful for local-only operation and compatibility smoke tests. It is not the final remote authenticated production binding.

## 3. Human identity contract

The tunnel runtime API key authenticates the tunnel-client process to the OpenAI control plane; it is not proof of the human who initiated a tool call.

The MCP HTTP adapter must:
- Require an OAuth bearer token on every protected MCP request.
- Validate signature against trusted issuer JWKS; exact `iss`, expected `aud`, `exp`, `nbf`, `sub`, and required scopes.
- Reject unsigned, expired, wrong-audience, wrong-issuer, revoked, or insufficient-scope tokens.
- Resolve the verified principal from issuer + subject, not a caller-supplied actor label.
- Record a non-PII stable principal identifier (for example a SHA-256 digest of issuer + subject) and `identityStatus=verified_oidc`.
- Keep device identity separate from human identity.
- Require step-up/device-presence approval for repair, write, and release actions even after OAuth authentication.
- Never store bearer tokens, refresh tokens, emails, or raw authorization headers in the audit log.

A generic OIDC verifier can be implemented without selecting a vendor, but a live connection requires a concrete issuer, audience/client registration, and permitted subject policy.

## 4. OAuth discovery and reachability

The private tunnel transports MCP requests; it does not generically tunnel the authorization server. The selected OIDC authorization server must expose its metadata and authorization/token endpoints to the browser or client performing the OAuth flow.

The MCP server must publish correct Protected Resource Metadata identifying the chosen authorization server and scopes. The issuer must support the OAuth flow expected by the target OpenAI product. This needs an end-to-end discovery/authorization test before identity can be called verified.

## 5. Safe interim behavior

Until W2 durable audit is integrated into the tunnel entrypoint and W3 OAuth identity is implemented:
- Keep the initial safe tool allowlist.
- Do not enable the remote `doctor` or `run` modes from the provisional STDIO launcher.
- The launcher allows only a local `--check` of the installed tunnel-client binary.
- No remote tunnel connection is reported or accepted as complete.

## 6. Product availability constraint

The current OpenAI Help Center states that custom MCP server connections/full MCP support in ChatGPT are available on Business and Enterprise/Edu web workspaces. Mobile ChatGPT is not a supported surface for creating custom MCP connections. The OpenAI API/Responses API is a separate integration path and has separate Platform credentials/billing.

Therefore the project can implement and test the private tunnel independently, but a direct ChatGPT UI connection requires an eligible workspace and its permissions. Do not claim that a Free ChatGPT account can create a custom MCP connection.

## 7. References

- OpenAI Secure MCP Tunnel: https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- Official tunnel-client connector behavior: https://github.com/openai/tunnel-client/blob/master/docs/connectors.md
- ChatGPT custom MCP availability: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
