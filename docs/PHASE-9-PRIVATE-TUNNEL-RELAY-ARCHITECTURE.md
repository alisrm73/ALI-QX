# ALI-QX — Private MCP Tunnel Relay Architecture

**Date:** 2026-12-10  
**Status:** Selected architecture candidate — relay host not yet selected or deployed  
**Scope:** W1 private MCP tunnel, W3 OAuth resource authentication, W4 bounded requests

## 1. Decision

Use OpenAI Secure MCP Tunnel with the official tunnel-client on a supported Linux relay host. Do not assume the official tunnel-client release binary runs natively on Android/Termux.

The Termux device remains the source/runtime host for ALI-QX. It runs the MCP Streamable HTTP server bound only to 127.0.0.1. Termux initiates an SSH reverse port forward to the owner's Linux relay host. The remote forwarded port is bound only to relay loopback. The Linux relay runs tunnel-client and connects to that forwarded loopback endpoint.

This keeps the MCP endpoint private:
- No public MCP listener on the phone.
- No public MCP listener on the relay.
- The only network ingress to the relay, if the owner chooses a public VPS, is the restricted SSH service; the MCP port remains loopback-only.
- tunnel-client initiates outbound HTTPS to the OpenAI control plane.

## 2. Why a relay host is required

The current official tunnel-client release archive list includes Linux, macOS, and Windows builds for amd64/arm64; Android is not listed. The official troubleshooting guide specifically warns that a stock Linux binary on Android may not read Termux's resolver configuration and states that its Android/Termux DNS diagnostics do not establish Android support.

Therefore a Linux relay is the supported path until a separately built Android target passes DNS, TLS, process supervision, and field tests.

## 3. Topology

```
ALI-QX Termux device
  MCP Streamable HTTP server
  bind 127.0.0.1:LOCAL_PORT
          |
          | outbound SSH reverse forward
          | remote bind 127.0.0.1:RELAY_PORT
          v
Owner-controlled Linux relay
  127.0.0.1:RELAY_PORT
          |
          | tunnel-client -> local HTTP MCP
          | outbound HTTPS only
          v
OpenAI Secure MCP Tunnel
          |
          v
Eligible ChatGPT connector or Responses API client
```

Termux command shape (illustrative only; do not run before relay details and server-side restrictions are confirmed):

```sh
ssh -N -T \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -o GatewayPorts=no \
  -R 127.0.0.1:RELAY_PORT:127.0.0.1:LOCAL_PORT \
  qx-tunnel@RELAY_HOST
```

The relay account must be dedicated and restricted:
- Key-only authentication.
- No interactive shell, PTY, agent forwarding, X11 forwarding, or user RC.
- Permit remote forwarding only, restricted to the exact 127.0.0.1 bind address and relay port.
- `GatewayPorts no`; firewall must not expose the MCP relay port.
- SSH host key must be pinned/verified; no `StrictHostKeyChecking=no`.
- Private key is stored on the Termux device with restrictive permissions and never committed.

## 4. Tunnel-client configuration

The relay host runs a supported Linux tunnel-client build. It points to the local forwarded HTTP endpoint, not to a public MCP URL. Use a protected runtime API key and a provisioned tunnel ID from the owner's Platform organization. The runtime key must be held in a secret file/environment reference, not command arguments or repository files.

The existing PR #157 STDIO launcher remains a local compatibility prototype only. The final remote path uses Streamable HTTP because the OAuth Authorization header and Protected Resource Metadata discovery belong to the HTTP resource-server path.

## 5. OAuth and identity

The HTTP MCP server must:
- Serve OAuth Protected Resource Metadata and a valid Bearer challenge.
- Validate access-token signature, exact issuer, exact audience, expiry, issue time, authentication time, and configured human-actor claim.
- Authorize each tool by scope; approval and repair require step-up authentication.
- Record the verified issuer/subject actor in the durable audit chain before dispatch.
- Never accept identity, scopes, actor, or authorization status from MCP tool arguments.

The authorization server itself is not automatically tunneled. Its metadata and browser authorization endpoints must be reachable wherever the OAuth flow requires them. The issuer must be selected and validated before the tunnel is enabled.

## 6. Product access constraint

Current ChatGPT Help Center documentation lists custom MCP connections for Business and Enterprise/Edu workspaces on web. A tunnel can still be implemented and tested independently. An API-based client using the Responses API is a separate integration path and uses API platform credentials/billing, not the ChatGPT subscription.

Do not claim the ChatGPT UI connector is available until the target workspace actually exposes the custom MCP/Tunnel controls.

## 7. Required relay acceptance

1. SSH reverse forwarding succeeds from Termux to the relay with pinned host key and restricted account.
2. Relay port is listening only on 127.0.0.1; attempts from a non-loopback peer fail.
3. Termux MCP listener remains bound only to 127.0.0.1.
4. Tunnel-client reports healthy and ready on the relay.
5. OAuth Protected Resource Metadata discovery succeeds.
6. A valid human token can list tools and call qx_environment_list.
7. Invalid, expired, wrong-audience, wrong-issuer, non-human, insufficient-scope, and missing-step-up tokens are rejected.
8. No API key, SSH key, token, or Authorization header appears in logs or repo.
9. Disconnecting SSH removes the relay's forwarded listener; reconnect does not create duplicate tunnel-client processes.
10. No public MCP listener is present on either host.

## 8. Open deployment inputs

The owner has approved the private-tunnel architecture but has not yet supplied/selected:
- Linux relay host (existing owner-controlled VPS/VM or private host).
- SSH hostname, port, account, and host-key fingerprint.
- Actual OIDC issuer and its supported human actor/auth_time/amr/scope claims.
- Tunnel ID and restricted runtime key (must be entered locally, never pasted into chat or committed).
- Target product path: ChatGPT Business/Enterprise/Edu connector or separate Responses API client.

No relay was provisioned, no SSH key generated, no tunnel created, and no credentials were accessed while producing this design.
