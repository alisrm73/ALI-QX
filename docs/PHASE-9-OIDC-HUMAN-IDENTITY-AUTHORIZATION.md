# ALI-QX — W3 OIDC Human Identity and MCP Authorization

Date: 2026-12-10  
Branch: feat/phase-9-mcp-oidc-identity-policy  
Parent: W2 durable audit branch feat/phase-9-durable-mcp-audit at 79d4e3dc56bc1e121ad8f457621e73a92ff945a0  
Status: IMPLEMENTED IN PRIVATE HTTP DISPATCH AND DURABLE AUDIT — REAL IDP VALIDATION PENDING

## 1. Protocol and trust boundary

The selected Secure MCP Tunnel forwards connector Authorization headers to an HTTP MCP server. The MCP server must validate the access token itself. STDIO has no HTTP Authorization-header hop and cannot establish per-request human identity by itself.

Implementation direction:
- Secure MCP Tunnel client -> local Streamable HTTP MCP endpoint.
- Local HTTP endpoint binds only to a Unix-domain socket or loopback address.
- OAuth/OIDC authorization server issues access tokens.
- ALI-QX acts as the OAuth resource server: validates signature, issuer, audience, time claims, subject, and scopes.
- ALI-QX does not issue tokens and does not forward the inbound access token to any downstream service.

Official protocol references:
- MCP Authorization specification: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- OAuth 2.0 Protected Resource Metadata (RFC 9728): https://www.rfc-editor.org/rfc/rfc9728
- Secure MCP Tunnel: https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- Tunnel client architecture: https://github.com/openai/tunnel-client/blob/master/docs/architecture.md

## 2. Implemented module

oauth-resource-server.js uses jose for standards-based JWT verification. It provides:
- Strict HTTPS issuer and JWKS URL configuration.
- Exact audience binding and issuer validation.
- RS256/ES256 algorithm allowlist; no algorithm negotiation from untrusted token input.
- Required sub, iat, exp, and auth_time claims; bounded token age and authentication age.
- Configurable trusted human-actor claim mapping (default claim actor_type=human). A token subject alone is not treated as proof of a human.
- Per-tool scope policy:
  - qx:read: environment/project read and validation tools.
  - qx:design: language execution, draft/review, repair proposal/preview.
  - qx:test: smart test.
  - qx:approve: project approval.
  - qx:repair: repair execution.
- Approval and repair execution require an explicit step-up AMR (mfa, otp, hwk, fido, or webauthn).
- Protected Resource Metadata document builder and Bearer challenge builder.
- Token size bounds and generic failure messages that do not disclose signature/key details.

## 3. Configuration contract

The eventual HTTP service must receive these values from protected deployment configuration, never from MCP tool arguments:
- QX_MCP_OIDC_ISSUER
- QX_MCP_OIDC_AUDIENCE
- QX_MCP_OIDC_JWKS_URI
- QX_MCP_OIDC_HUMAN_ACTOR_CLAIM (default actor_type)
- QX_MCP_OIDC_HUMAN_ACTOR_VALUE (default human)
- QX_MCP_RESOURCE_URL
- QX_MCP_AUTHORIZATION_SERVER_URL

The issuer, audience, JWKS endpoint, and human-actor claim mapping must be chosen and reviewed with the actual identity provider before remote use is enabled. The server must not accept issuer/JWKS/audience values supplied by a caller.

## 4. Important boundaries

- A valid signed token with a sub claim is not automatically a human identity. The trusted issuer must assert the configured human actor claim and recent authentication time.
- The private Streamable HTTP adapter now invokes the verifier before dispatch, applies the per-tool scope/step-up policy, and writes the verified issuer/subject actor to durable audit start/finish records.
- The durable audit normalizer accepts identityStatus=verified_human only when a bounded actor identifier is present; other caller-supplied identity labels are downgraded to unverified.
- authenticationMethods is populated only from the verified token amr claim; it must never be accepted from request data.
- No OAuth authorization server or user account was created.
- No token, client secret, refresh token, JWKS private key, or Platform credential was added to the repository.
- No tunnel was provisioned and no listener was opened.
- Until a real issuer is selected and tested, human identity remains NOT PROVEN in production.

## 5. Acceptance tests

The test suite generates a local signing keypair and verifies:
1. Valid signed human subject with correct issuer/audience.
2. Wrong audience and wrong issuer rejection.
3. Non-human actor claim rejection.
4. Stale or missing authentication-time rejection.
5. Scope separation across read/design/test/approve/repair.
6. Step-up requirement for approval and repair.
7. Bearer parsing and token size bounds.
8. HTTPS-only resource metadata and challenge construction.
9. Unsafe verifier configuration rejection.

The local generated keypair is test-only and does not represent a production identity provider.

## 6. Next integration gate

Before the tunnel can be enabled:
1. Select the actual OIDC issuer and confirm it can issue a signed access token with the required human-actor, auth_time, amr, aud, and scope claims.
2. Add the official MCP Streamable HTTP server transport and RFC 9728 metadata/401 handling.
3. Bind the HTTP transport to a Unix-domain socket or strict loopback-only endpoint; keep public listeners disabled.
4. Pass the verified principal to tool authorization and durable audit before dispatch; reject unauthorized calls before execution.
5. Run interoperability tests using the official tunnel-client and an actual issuer.


## 7. CI evidence — exact PR head

Validated source head: abd255b3f0e0567d92836a18fb97798490650f69  
Workflow: MCP package tests, run 48419766276 — completed success.

- MCP package tests: 54 passed, 0 failed.
- Independent custom STDIO client: PASS — discovery, 13-tool listing, and qx_environment_list call.
- Durable audit verification after the independent client: valid=true, sequence=2, bytes=891.
- Dependency installation for the exact pinned jose version completed successfully.

This run validates the OIDC verifier unit tests and the W2 audit/STDIO package path on this exact PR head. No QIR, VM, browser, Flutter, real identity-provider, Streamable HTTP, tunnel, Android field, or release workflow was triggered by this PR's path filters. Those remain separately unverified.


## 7. HTTP integration and CI evidence

At source head dafe54bfca6f601f2cba497f7353f74b9f2d05c5:
- Private Streamable HTTP OAuth metadata and Bearer challenge tests passed.
- A signed local test token authenticated as a human principal, listed only the initial remote allowlist, and invoked qx_environment_list.
- Durable audit verification succeeded and recorded the verified issuer/subject actor on both start and finish events.
- Scope/allowlist rejection, request cancellation, and deadline tests passed.
- MCP package workflow: 66/66 passed, 0 failed.
- QX Core workflow: 690/690 passed.

These tests use generated local test keys and a test issuer. They do not prove compatibility with a real OIDC provider, ChatGPT OAuth authorization flow, or official tunnel-client. The production identity status remains NOT PROVEN until those external integration steps are completed.
