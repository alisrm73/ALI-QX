# ALI-QX — Android Provider Transport Design (D5 Gate)

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, target branch `main`.
- Status: **Offline implementation committed; Android CI validation pending. No provider activation or live network.**
- Depends on: provider-neutral bridge specification, D1–D4 offline implementation, and D5 provider evaluation.
- Candidate: Groq is a conditional test candidate only. It is not selected, registered, configured, or enabled.

## 1. Purpose and strict scope

Define a native Android HTTPS transport boundary so that a future provider request can be sent without moving credentials into Termux, Node, MCP, QX Core, source files, logs, or conversation storage.

This document authorizes no live request. It does not authorize adding Android INTERNET permission, creating or entering credentials, registering/selecting/activating Groq, changing the provider registry, building/signing/installing an APK, or sending even synthetic data to a remote endpoint.

The first implementation slice, if separately approved, must be offline/test-only: a transport implementation behind injected test seams, exercised exclusively with fake HTTPS connections and synthetic fixtures. A live-network slice remains a separate approval gate.

## 2. Existing code facts inspected on main

- `AndroidProviderBroker.kt` already validates the proposal, obtains consent, loads the credential only after consent, and passes the credential only to an injected `ProviderTransport`. No production transport is supplied.
- `AndroidProviderBrokerFactory.kt` requires a transport argument; it has no default network transport.
- `AndroidProviderBrokerSession.kt` composes the consent UI and broker but does not choose a provider or transport.
- `AndroidProviderCredentialStore.kt` stores encrypted credentials with an Android Keystore-backed AES-256-GCM key. No credential was read or created during this review.
- `AndroidManifest.xml` has no `android.permission.INTERNET`; `usesCleartextTraffic=false`.
- `ai-provider.js` is a Node-side OpenAI-compatible adapter that performs its own fetch. It must not be used with a real credential or live provider in this architecture.
- The provider registry remains empty. No production transport is present.

## 3. Authority and data-flow contract

The only permitted future outbound path is:

1. Android receives a V2 provider proposal over the existing local bridge.
2. Android validates the V2 envelope, pending-request identity, digest, expiry, and lifecycle state.
3. Native consent UI displays the exact provider ID, model ID, and every outbound message. The user approves this exact digest for this exact request.
4. Only after approval does the Android broker load the credential from the encrypted app-private store.
5. The broker passes the credential and approved request to one injected native transport.
6. The transport returns bounded text and provider/model identity only.
7. Android validates the response and V2 correlation, then the existing durable coordinator performs exactly-once append.
8. No credential or authorization header is returned to Termux. The local bridge receives only the bounded response envelope required by the existing protocol.

The remote model receives only the explicitly approved text messages. It receives no MCP tool catalogue, tool results, workspace/project files, filesystem paths, shell commands, build/repair controls, QX approval capabilities, or hidden conversation history.

The provider remains optional. Empty registry, denied consent, absent credentials, network failure, timeout, cancellation, or provider removal must preserve local-only operation and all local QX tools.

## 4. Native transport shape

### 4.1 Provider-neutral descriptor

A provider descriptor is trusted application configuration, never supplied by a model response or an untrusted bridge field. It contains:
- stable provider ID;
- exact HTTPS origin (scheme, hostname, port);
- exact chat-completions path;
- supported API dialect/version;
- allowed model ID set;
- request/response limits;
- required response media types.

No arbitrary URL, hostname, port, path, custom header, redirect target, or certificate override may be accepted from Termux, a model, or a conversation.

For the first future Groq-only compatibility trial, the candidate endpoint would be the documented Groq Chat Completions endpoint on `api.groq.com`; this document does not register that descriptor or select a model. The endpoint must be rechecked against current official provider documentation immediately before any separately approved live test.

### 4.2 Request construction

- Build the JSON body natively from the validated proposal: selected model and only the approved `role/content` messages.
- Do not forward arbitrary JSON from Termux.
- Do not include tool definitions, `tools`, `tool_choice`, functions, response-format directives, cookies, or caller-supplied headers.
- Set `Content-Type: application/json`, `Accept: application/json`, and `Accept-Encoding: identity`.
- Add `Authorization: Bearer <credential>` only inside the native transport, immediately before connection.
- Never put credentials in URL parameters, exception text, analytics, crash reports, debug output, or response envelopes.
- Bound serialized request bytes before opening a connection; reject rather than truncate.

### 4.3 HTTPS and endpoint enforcement

Use Android/JVM built-in `HttpsURLConnection` (no additional library) for the first implementation, behind a small injectable connection factory for unit tests.

Before connecting:
- require HTTPS, port 443, exact descriptor hostname and exact path;
- reject userinfo, query, fragment, IP-literal hosts, unexpected ports, and host/path mismatches;
- reject all redirects (`instanceFollowRedirects=false`); do not follow 301/302/303/307/308 manually;
- retain platform TLS certificate and hostname verification; do not install trust-all managers, custom permissive hostname verifiers, or certificate bypasses;
- disable caches and do not enable cleartext traffic;
- do not accept endpoint or DNS overrides from remote content.

No DNS pinning or custom certificate pinning is proposed in this first slice; introducing either would require a separate threat-model review because unsafe pinning can break certificate rotation. Platform hostname/TLS verification remains mandatory.

### 4.4 Timeouts and cancellation

- Honor the V2 request lifetime and the broker-provided timeout; enforce one monotonic overall deadline, not merely independent connect/read timeouts.
- Set finite connect and read timeouts. Before each blocking read, recompute remaining deadline and fail closed when exhausted.
- Register `connection.disconnect()` with the request cancellation token before connecting.
- On user cancellation, Activity teardown, request expiry, or broker cancellation: disconnect, stop reading, discard partial bytes, and never return a response candidate.
- Do not automatically retry. A retry would require a new request ID, a fresh consent decision, and a new durable pending record.
- Transport work must execute off the UI thread. The UI remains responsive and cancellation remains available while the request runs.

### 4.5 Response streaming and validation

- Require HTTP 2xx; do not parse or expose error response bodies.
- Require `application/json` or an explicitly supported `+json` media type.
- Validate `Content-Length` syntax and reject a declared length over the effective cap before reading.
- Read incrementally; enforce the smaller of the proposal's response cap and the global 1 MiB cap. Cancel/disconnect immediately on overflow.
- Decode UTF-8 strictly; reject malformed UTF-8 and malformed JSON.
- Accept only a non-empty assistant text field in the documented response shape. Reject tool calls, function calls, multimodal payloads, unexpected roles, missing content, and provider/model identity mismatches.
- Count UTF-8 bytes, not Kotlin character count, for all transport limits.
- Do not retain raw request/response bodies after parsing; discard partial bodies on all failure paths.

## 5. Credential lifetime and diagnostics

- Credential lookup occurs only after exact per-request consent and final pending-request validation.
- Credential bytes are never sent to Termux, Node, MCP, QX Core, or the conversation store.
- Do not log request/response text, credential values, authorization headers, full URLs containing sensitive query data, or raw provider error bodies.
- Emit only stable redacted error codes and safe metadata (provider ID, model ID, request ID, elapsed time, HTTP status class).
- The current credential API returns a Kotlin `String`, which cannot be reliably zeroized. Keep its lifetime as short as possible and never copy it unnecessarily. A future byte/char-array credential API with explicit wiping should be evaluated before production credential entry; do not claim perfect in-memory erasure.
- Android backup remains disabled as currently configured. Keystore invalidation or missing credentials must fail closed; never fall back to plaintext storage.

## 6. Offline implementation slice proposed for separate review

If approved, implement only:
- a provider-neutral native transport class behind an injectable `HttpsURLConnection` factory;
- strict URL/host/path policy, request serialization, header construction, timeout/deadline and cancellation behavior, streaming byte cap, strict JSON/text response parsing, and redacted errors;
- fake connection tests covering success, wrong host/path/port, HTTP, redirects, content type, declared and streamed oversize, invalid UTF-8/JSON, tool-call payloads, timeout, cancellation/disconnect, and identity mismatch;
- broker-order tests proving consent denial never opens a connection and credential loading remains after consent;
- synthetic fixture data only.

Offline tests must not open sockets, resolve provider DNS, access a Groq account, read a real credential, or send data externally. No production descriptor should be registered as active. Do not add Android INTERNET permission in this slice.

## 7. Separate live-network approval gate

A later live trial requires a new, explicit owner approval after the offline transport implementation and tests are reviewed. Before that gate:
- independently verify the Groq account is still on the $0 Free tier and no payment method, paid upgrade, or top-up is required or added;
- owner must inspect and confirm the account's Zero Data Retention setting is enabled; public documentation alone is not proof of the account setting;
- verify exact current model availability and limits in the account;
- approve the exact provider ID, model ID, endpoint, synthetic prompt, and expected data disclosure;
- review a narrowly scoped Android INTERNET permission change and its merged-manifest effect;
- confirm local-only fallback, no automatic retry, no retroactive message transmission, and explicit per-request consent;
- use only synthetic, non-personal text; no project data, personal conversation, files, tool results, or secrets.

If ZDR or $0 status cannot be verified, do not send a request. Provider selection, credential entry, activation, permission change, and first live request are not implied by approval of this design or its offline implementation.

## 8. Acceptance criteria

- No key appears in Termux/MCP/Node payloads, logs, source, APK assets, or conversation state.
- No network connection is attempted before exact consent.
- Denial, expiry, cancellation, and malformed proposals cause zero connection attempts.
- Only a trusted descriptor can select the exact HTTPS host/path.
- Redirects, unsafe TLS, wrong host/path/port, malformed headers, invalid content type, oversized responses, invalid UTF-8/JSON, tool payloads, and identity mismatch fail closed.
- Response streaming is bounded and disconnects on overflow/cancellation.
- Response is correlated to the exact pending request and appended once by the existing durable coordinator.
- Provider absence/failure leaves local QX tools and local-only conversation usable.
- Offline tests prove behavior using fake connections only; no real network is used.
- No paid dependency, provider registration, INTERNET permission, APK build/install, or live API request is included in this stage.

## 9. Offline implementation record (2026-12-21)

- Owner approved the design and the offline/test-only implementation using synthetic data and fake HTTPS connections.
- Added `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderHttpTransport.kt`: native `HttpsURLConnection` transport behind an injected factory; trusted fixed endpoint descriptor and model allow-list; exact HTTPS/443 constraints; no redirects; fixed-length bounded JSON request; post-consent broker injection; monotonic deadline; cancellation disconnect; content-type/encoding/length checks; incremental response cap; strict UTF-8/JSON parsing; text-only assistant response and model identity checks; redacted transport failures.
- Added `applications/ali-qx-android/app/src/test/java/com/ali/qx/AndroidProviderHttpTransportTest.kt`: fake HTTPS connection tests for request construction, endpoint/model validation, redirect rejection, media type, declared/streamed limits, invalid UTF-8, tool-call rejection, identity mismatch, cancellation, and proof that broker consent denial causes zero connection opens and zero credential reads.
- Source commits: `4a9d756bf96a8ac58f10852f7b8ab470aaf2c18a`; hardening `d33d90b1ab883e85fe32bfbdb52724e30a1e353a`; test coverage `f79ac75badde6c7b49bb33c991bb55709eb0cb9d`, `8540f7bbaf1f02b4c23b5454293fc3b81a906113`, and `3b1fe953bdff2aca54eb1d73dbde62688026456a`; fixed-length streaming `cbecde9db75eed51413872b3fab8e213d2edf51a`; trusted connection-origin enforcement `96e84c261737b882d896f70559506c805f7025e5`; redacted endpoint-substitution assertion `ce7814b3fff2c86fed6d1fb421719ed1218d4e09`.
- No production descriptor is registered or wired into UI/session creation. No real credential, provider registration/selection/activation, network request, Android INTERNET permission, dependency, APK build/sign/install, W3, or Netlify change.
- Android Workbench run for the latest test commit `ce7814b...` is pending at time of this record; earlier intermediate runs were cancelled by subsequent commits and are not validation evidence. No test success is claimed until the latest run completes.

## 10. Decision record

- D5 research: completed; Groq is a conditional candidate only.
- Android transport design: approved by owner.
- Offline transport implementation: committed; Android CI validation pending.
- Provider selection/credential entry/activation: not authorized.
- Android INTERNET permission/live request: not authorized.
- APK build/sign/install: not authorized.


## 11. Validation closeout (2026-12-21)

- Status: **offline implementation and CI validation closed**.
- Latest source/test commit: `ce7814b3fff2c86fed6d1fb421719ed1218d4e09`.
- Android Workbench run `50782220212`: success. QX Core asset synchronization, Android host Kotlin compilation, and local unit tests all succeeded. No APK was packaged.
- Android unit-test report: **182 tests; 0 failures; 0 errors; 0 skipped**. The 12 `AndroidProviderHttpTransportTest` cases passed.
- Web Persistence run `50782289362`: success on the subsequent documentation-only main commit; this is separate from the Android Workbench evidence.
- No production endpoint descriptor was registered or wired into UI/session creation. No provider selected or activated, no real credential/account access, no live request, no Android INTERNET permission, no paid dependency/quota, and no APK build/sign/install.
- The next live-network gate remains separate and requires explicit owner approval after checking exact provider/model/endpoint, $0 account status, ZDR setting, data disclosure, and narrowly scoped INTERNET permission. This closeout does not authorize that gate.


## 12. Provider adapter isolation and removal rule (2026-12-21)

- The transport remains generic and provider-neutral; do not introduce a Groq SDK or embed Groq-specific branching in the broker, conversation coordinator, QX Core, or local assistant runtime.
- A provider integration is represented only by a small trusted descriptor (provider ID, exact HTTPS origin/path, and explicit model allow-list) plus the minimum request/response formatting needed at the transport edge.
- Credentials remain scoped to provider ID in the existing Android Keystore-backed credential store. Consent remains per request and displays the exact provider/model/messages. The provider key never enters Termux, logs, conversation storage, or QX Core.
- To remove or replace a provider: disable/remove its descriptor, delete only that provider's credential through the existing targeted deletion path, and choose another descriptor implementing the same broker contract. Do not alter conversation data, common protocol, QX Core, local MCP tools, or the shared transport.
- No provider-specific automatic failover: a failed Groq request must stop and return a local error. Switching to OpenRouter or another provider requires a separately visible selection and fresh consent for that provider and exact outbound text.
- The owner selected Groq only as the first optional candidate for a future synthetic-data trial. No descriptor or credential is currently registered; no live request or INTERNET permission is authorized by this decision.


## 13. Groq GPT-OSS response compatibility gate (2026-12-21)

- Groq documents that GPT-OSS 20B/120B may include a separate `reasoning` field in the assistant message by default. The current Android transport intentionally accepts exactly `role` and `content`; it will reject that default response. Do not weaken the parser to accept/store reasoning.
- Before any Groq synthetic request, the provider-edge request mapping must set `include_reasoning: false`. Also send no `tools` array and explicitly set `tool_choice: "none"` where supported. The remote assistant remains text-only and receives no QX tool catalogue. This is a small edge-format setting, not a QX Core/provider-specific runtime branch.
- Candidate model: `openai/gpt-oss-120b` for the first synthetic Arabic evaluation; vendor-published MMMLU average is 81.3% versus 75.7% for GPT-OSS 20B. This is not an independent Arabic evaluation. Both share the same listed Free limits; exact organization quota must be checked in Console.
- Endpoint: `https://api.groq.com/openai/v1/chat/completions`; base URL `https://api.groq.com/openai/v1`.
- Account-level ZDR is not verified. No request may be sent until Free tier, exact quota, and enabled ZDR are visibly confirmed, and a separate live-network/INTERNET-permission approval is granted.
- No source code or manifest was changed in this review; no account or credential was accessed; no test or network request was performed.

## GPT-OSS request compatibility mapping — offline-only follow-up (2026-12-21)

- Owner approved a narrowly scoped provider-edge request mapping change using fake HTTPS connections and synthetic fixtures only.
- AndroidProviderEndpoint now supports trusted optional includeReasoning and disableToolChoice descriptor settings. When configured, the shared transport emits include_reasoning: false and tool_choice: "none" in the request body; it never emits a tools catalogue. Unconfigured providers omit these optional fields.
- This remains provider-neutral descriptor configuration: no Groq SDK, no Groq-specific branch, no QX Core/runtime coupling, and no response-parser relaxation. Strict assistant role/content response validation is unchanged.
- The fake HTTPS success test verifies both options are present and that the tools array is absent. CI/local validation is pending at this record's creation.
- No endpoint descriptor is registered, no provider selected or activated, no credential entered, no real network request, no Android INTERNET permission, no APK packaging/signing/install, and no paid dependency/quota.


## D5-A2 validation outcome (2026-12-21)

- Android Workbench run 50789740684 succeeded on commit 57b846ff00cf2e8b46fbe102101b1e068a5417ea. Android host compilation succeeded without APK packaging; 182/182 unit tests passed, including AndroidProviderHttpTransport 12/12.
- The exact fake-connection test verifies include_reasoning:false, tool_choice:"none", and no tools array. Strict response parsing remains unchanged.
- Web Persistence run 50789740654 for the same commit was cancelled. This is not a pass or a test failure; rerun remains pending because no workflow-dispatch capability is available in the connected GitHub tools.
- This closes the offline Android request-mapping implementation only. The transport remains unwired: no trusted Groq endpoint descriptor is registered, no provider is active, and MainActivity does not instantiate the transport. No credentials, real requests, INTERNET permission, APK packaging/signing/install, or payment were used.
