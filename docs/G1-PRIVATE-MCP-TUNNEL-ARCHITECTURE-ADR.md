# ALI-QX — G1 Private MCP Tunnel Architecture Decision Record

**Date:** 2026-12-10  
**Baseline:** `main` `c35a332b431110aa9781e01537858859c03f9155`  
**Status:** DESIGN CANDIDATE — OWNER DIRECTION APPROVED; PLATFORM/DEVICE VALIDATION PENDING

## 1. Decision context

The owner selected a private tunnel, not a public MCP listener. The existing MCP server is a local STDIO process and the Android Workspace bridge is deliberately loopback-only.

The leading implementation candidate is **OpenAI Secure MCP Tunnel** using the official `openai/tunnel-client` runtime. It is the closest match to the approved requirement because the client initiates outbound HTTPS, polls OpenAI for queued MCP requests, and forwards them to a private MCP server over STDIO or HTTP. The private server does not need a public listener.

This is a technical recommendation for the approved private-tunnel direction. It does not create a tunnel, provision credentials, or prove that this repository can run the tunnel client on Android.

## 2. Official integration contract reviewed

Official documentation:
- Secure MCP Tunnel: https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- Tunnel client source and releases: https://github.com/openai/tunnel-client
- ChatGPT custom MCP connection availability: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt

Documented behavior relevant to ALI-QX:
- `tunnel-client` supports a local MCP server launched as a STDIO child command; an HTTP MCP server is also supported.
- The client makes outbound HTTPS connections to OpenAI and does not require inbound access to the private host.
- The runtime requires a provisioned `tunnel_id` and a runtime API key. The key must remain outside source control, process arguments, logs, screenshots, and committed configuration.
- Tunnel creation/editing and runtime use have separate Platform permissions.
- The service documents a 120-second absolute request deadline, including queue time; this is a service limit, not a latency guarantee.
- The documented standard release bundles list Linux, macOS, and Windows architectures. Android/Termux is not listed as an official release target in the reviewed release documentation.
- For STDIO, the documented deployment model allows only one active `tunnel-client` instance per tunnel ID. Do not run overlapping instances during restart/upgrade.
- The tunnel is a transport path only; ALI-QX must still enforce its own tool authorization, identity, and audit requirements.

## 3. Existing ALI-QX protocol compatibility

The current `stdio-transport.js` uses the stateless modern request shape:
- `params._meta["io.modelcontextprotocol/protocolVersion"] = "2026-07-28"`
- `params._meta["io.modelcontextprotocol/clientCapabilities"]` is an object
- `server/discover`, `tools/list`, and `tools/call` are handled without a stateful initialize/session requirement.

The reviewed tunnel-client documentation states that self-contained modern requests with protocol version `2026-07-28` or later and a client-capabilities object in `params._meta` pass through without the legacy initialize handshake. This is a promising protocol match, but it is not an interoperability test. The next implementation gate must prove it with the official tunnel client and a real local MCP child.

## 4. Proposed deployment topology

Preferred target after compatibility testing:

```
Supported OpenAI product
        |
        v
OpenAI-hosted Secure MCP Tunnel
        ^
        | outbound HTTPS only
        |
tunnel-client runtime (same trust boundary)
        |
        | supervised STDIO child
        v
node integrations/mcp-server/src/stdio.js
        |
        v
ALI-QX MCP server / approved providers
```

Security boundaries:
- Do not expose `stdio.js`, `mobile-stdio.js`, or the Android Workspace HTTP bridge on a public interface.
- Do not change the Workspace bridge from IPv4 loopback binding to a public or LAN binding to make tunnelling work.
- Do not pass runtime keys or tunnel identifiers in shell command arguments. Tunnel ID is not a secret, but keep runtime credentials in a protected environment/secret store.
- Do not put an OpenAI Platform admin key in the runtime profile. The daemon needs only the restricted runtime key.
- Restrict the tunnel to the intended organization/workspace and the approved ALI-QX tool set.
- Keep one active STDIO tunnel client per tunnel ID.

## 5. Android/Termux feasibility gate

Official release documentation reviewed for this ADR lists Linux `amd64/arm64`, macOS `amd64/arm64`, and Windows `amd64/arm64` artifacts; it does not list Android/Termux.

Therefore:
1. First test whether a supported `tunnel-client` binary can run correctly in the actual Termux environment or whether a source build targeting Android is viable.
2. Do not assume a Linux ARM64/glibc binary will execute on Android/Termux.
3. If the device target is unsupported, evaluate a small Linux relay host in the same private trust boundary that can safely launch/reach the MCP process. This alternative must not require a public inbound listener on the phone.
4. Do not claim the tunnel is operational until the official client reports healthy/ready and an end-to-end MCP discovery plus a safe tool call succeeds.

## 6. Request deadline compatibility

OpenAI Secure MCP Tunnel documents an absolute 120-second request deadline, including queue time. ALI-QX currently permits a Smart Test timeout up to 300 seconds.

Before exposing long-running tools through the tunnel:
- Define a smaller tunnel-safe request budget with queue/transport margin.
- Propagate the deadline into tool/provider execution.
- Return a deterministic timeout result and ensure cleanup.
- Do not silently truncate or replay writes.
- Keep longer local-only workflows separate until the tunnel's deadline semantics are explicitly handled.

## 7. ChatGPT product availability constraint

The current ChatGPT Help Center documentation states that custom MCP server connections are available on ChatGPT Business and Enterprise/Edu on web, and describes selecting Tunnel when adding a custom MCP server. The OpenAI API documentation separately describes tunnel-backed use with the Responses API.

Consequently, a private tunnel can be implemented and validated independently of the ChatGPT UI, but connecting it inside ChatGPT requires the target workspace/account to have the documented custom-MCP capability and the required workspace/Platform permissions. API use is a separate integration path and may require separate API billing/credentials. Do not represent a ChatGPT UI connection as available until the actual target workspace exposes the required controls.

## 8. Required acceptance tests

1. Official `tunnel-client doctor` validates the profile without revealing credentials.
2. Tunnel runtime reaches healthy and ready state.
3. Tunnel client launches the intended ALI-QX STDIO command; no unrelated command or executable path can be substituted.
4. Official tunnel client performs discovery and lists the expected 13 core tools.
5. A safe read-only call to `qx_environment_list` succeeds end-to-end.
6. A second client using an invalid/revoked runtime credential is rejected.
7. No inbound public listener is opened on the Termux device.
8. Stop/restart behavior leaves no duplicate active tunnel client for the same tunnel ID.
9. Tunnel request deadline and local tool deadline are reconciled; timeout does not leave orphaned work.
10. Logs and diagnostics contain no API key, authorization header, tunnel secret, or raw tool arguments.

## 9. G1 status

**Architecture candidate:** OpenAI Secure MCP Tunnel + official `tunnel-client` using local STDIO.

**Not yet selected operationally / not verified:**
- No Platform tunnel has been created or inspected.
- No runtime key has been provisioned.
- No ChatGPT workspace association or permissions have been verified.
- No `tunnel-client` binary has been run on Termux.
- No official tunnel interoperability test has been executed.

**Next action:** Build a provider-neutral launch/configuration boundary and an isolated compatibility test harness; validate the official tunnel client against the existing STDIO server before adding credentials or changing the Android bridge.


## 10. Implementation update — 2026-12-10

The first local implementation slice now exists:
- `private-tunnel-stdio.js` starts a persistent STDIO MCP process and creates the Termux approved-project registry under the private home directory.
- The entrypoint rejects symlink path components and publishes only the six-tool initial allowlist: language execution (bounded local VM), manifest validation, environment list, project list, project select, and project diagnostics.
- Repair execution and other write/state-transition tools are denied by this entrypoint until durable audit and trusted identity controls are implemented.
- `private-mcp-tunnel.mjs` validates the tunnel ID format, requires a runtime key from the local environment, passes a minimal inherited environment, and removes tunnel/API/admin credentials before starting the MCP child.
- No credentials or tunnel identifiers are committed.

**CI evidence on source head `1959a8cf4a27ae3e23f4fb9ffbd0a09f4dbd5039`:**
- MCP package tests: 40/40 PASS.
- Independent custom STDIO smoke: PASS (discovery, 13 core tools, `qx_environment_list`).
- QIR, VM, browser, and Flutter workflows: success; Flutter reports 97 tests passed.

**G1 status:** local launcher and safe STDIO entrypoint implemented and CI-verified. Official Secure MCP Tunnel interoperability, tunnel provisioning, runtime key provisioning, ChatGPT workspace association, Android/Termux support, and field operation remain NOT RUN / NOT VERIFIED. No tunnel is reported as connected.
