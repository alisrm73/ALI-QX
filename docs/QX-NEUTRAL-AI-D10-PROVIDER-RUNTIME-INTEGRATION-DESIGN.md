# ALI-QX — D10 Provider Runtime Integration & Activation Gate

**Date:** 2026-12-21  
**Repository:** `alisrm73/ALI-QX`  
**Base branch:** `main`  
**Design baseline:** `7e282e89024ee0606481110da011f0652be0bd9c`  
**Status:** D10-A/B IMPLEMENTED AND VERIFIED — offline scope closed; live provider activation remains a separate approval gate.

## 1. Purpose

D10 defines the missing application-level composition between the already implemented provider settings, encrypted credential store, provider-neutral broker, HTTPS transport, consent UI, and durable assistant conversation coordinator.

The goal is not to activate Groq or send a request. The goal is to specify a provider-neutral runtime path that can later be implemented and validated offline with fakes, while keeping all live-network and provider-activation decisions behind a separate owner-controlled gate.

## 2. Verified baseline and current gap

The following components already exist on `main`:

- `AndroidProviderSettingsStore.kt`: stores provider/model identifiers selected from a trusted in-app catalog; it does not persist arbitrary endpoints.
- `AndroidProviderCredentialStore.kt`: provider-scoped Android Keystore AES-256-GCM credential storage, consuming mutable input buffers, and metadata-only credential presence checks.
- `AndroidProviderSettingsDialog.kt`: local provider/model management and masked credential entry; no activation or network action.
- `AndroidProviderBroker.kt`, `AndroidProviderBrokerSession.kt`, `AndroidProviderBridgeDispatcher.kt`: request validation, consent-bound broker execution and bridge dispatch primitives.
- `AndroidProviderConsentDialog.kt`: displays request details and outbound messages and fails closed on denial/lifecycle cancellation/timeout.
- `AndroidProviderHttpTransport.kt`: provider-neutral HTTPS transport with trusted descriptors, redirect rejection, bounds, timeout/cancellation and strict response parsing.
- `AssistantConversationCoordinator.kt`, `AssistantExecutionController.kt`, and durable conversation storage: local request lifecycle, cancellation and exactly-once completion persistence.
- `MainActivity.kt`: assistant UI currently constructs the coordinator with `broker = null` and `consentAuthorizer = null`, then calls `prepareLocalOnly`. Provider settings are not composed into the chat execution path.
- `AndroidManifest.xml`: Android INTERNET permission is absent.
- MCP provider registry remains empty by default; no provider is registered or active.

Therefore, the current app can save local provider metadata and an encrypted credential, but cannot produce a live provider response. The presence of transport and broker classes is not evidence that they are wired into MainActivity.

## 3. Non-negotiable invariants

1. QX Core remains provider-neutral and authoritative for QX language/build semantics.
2. Groq is an optional replaceable candidate, never a QX dependency or authority.
3. No provider is selected or activated implicitly by adding settings or saving a credential.
4. No conversation text, prior history, API key, or other private data is sent externally without a separate, explicit, request-scoped user approval.
5. The consent screen must show the exact provider, model, destination identity, limits, data summary, and every message body that would leave the device.
6. Denial, dialog dismissal, Activity stop/destruction, timeout, cancellation, invalid state, missing credential, or unknown provider/model must fail closed.
7. No automatic provider fallback. A failed request must never be silently retried against another vendor.
8. No API key may be passed to Termux, MCP, QX Core, logs, analytics, crash reports, conversation storage, or UI state.
9. No previous conversation messages may be retroactively transmitted after a provider is configured or enabled.
10. A local-only mode must remain available and must not require network permission or a provider credential.
11. Provider removal must be scoped: remove only that provider's metadata and credential; preserve chat history and shared broker/transport code.
12. No paid service, dependency, quota, account upgrade, or payment method may be introduced.

## 4. Proposed runtime composition

The proposed application path is:

`MainActivity`
→ `AssistantExecutionController` (single-flight worker and cancellation)
→ `AssistantConversationCoordinator`
→ provider selection snapshot from `AndroidProviderSettingsStore`
→ trusted provider descriptor/model allow-list
→ construct bounded request proposal and digest
→ `AndroidProviderConsentDialog` (explicit request-scoped grant)
→ `AndroidProviderBrokerSession` / `AndroidProviderBroker`
→ load provider-scoped credential only after consent
→ `AndroidProviderHttpTransport` (credential passed only to transport call)
→ strict provider response validation
→ verify request/provider/model identity and cancellation state
→ durable exactly-once assistant append and completion receipt
→ UI refresh.

This is a target composition, not a claim that the current code already follows this path. Exact class boundaries and constructor ownership must be checked against the current source during implementation.

### 4.1 Provider selection

- The selected provider and model must come only from the trusted catalog and validated local settings.
- A configured candidate is not an active provider.
- The runtime must reject missing, duplicate, stale, unsupported, or inconsistent settings.
- The app should expose a clear local-only choice and a separate explicit provider-use action.
- There must be no default vendor selected silently.

### 4.2 Request construction and data minimization

- Construct a fresh request from the current user action only.
- Include only the minimum conversation context required by the approved product behavior; do not silently include all history.
- Enforce existing message count, per-message character, UTF-8 byte, request lifetime and response-size limits before consent.
- Bind consent to the immutable request ID and payload digest; any change to provider, model, messages, destination or limits invalidates the grant.
- The consent screen must render the exact content from the immutable proposal, not a separately reconstructed approximation.

### 4.3 Credential custody

- Credential lookup/decryption occurs only after a valid consent grant and immediately before transport execution.
- Keep plaintext credential material within the narrowest possible call scope; clear mutable buffers in `finally` blocks where APIs permit.
- Never store plaintext credentials in fields, preferences, intents, saved state, logs or exceptions.
- Do not copy credentials into provider descriptors or request envelopes.
- Transport must not retain the credential after the request finishes.
- If the current transport API requires immutable `String` headers, document the JVM limitation and minimize references/lifetime; do not claim reliable zeroization of immutable strings.
- Missing/corrupt credential fails closed without attempting network access.

### 4.4 Transport and destination trust

- The UI and persisted settings must not supply arbitrary base URLs, paths, headers, or redirect targets.
- Destination origin/path and provider-specific request mapping come from a trusted, reviewed descriptor.
- HTTPS only; redirects rejected; bounded streaming response; strict UTF-8/JSON and plain-text response validation.
- No tools/function-calling payloads; no provider-specific behavior in QX Core or MCP.
- No fallback to a secondary provider.
- Timeouts and cancellation must close the active connection/stream and suppress late callbacks.

### 4.5 Response and conversation persistence

- Validate request ID, provider ID, model ID, response type, UTF-8 size, and terminal state before append.
- Preserve exactly-once append semantics using the existing durable request/receipt mechanism.
- A duplicate or late response must not append a second assistant message.
- A cancellation, process restart, reboot, expired request or stale Activity must not append a response.
- Provider/network error text must be redacted and bounded; never include credential/header/body secrets.

## 5. D10 implementation slices (not yet authorized)

### D10-A — offline composition

- Introduce a provider-neutral runtime composition/factory that receives trusted settings, credential store, broker, consent authorizer, transport and coordinator dependencies.
- Keep production network execution disabled in this slice; use fake transport and fake credentials only in tests.
- Wire MainActivity through the composition boundary without enabling real provider calls.
- Preserve explicit local-only behavior.
- Add a runtime readiness state that distinguishes: no provider configured, candidate configured, credential absent, credential present, provider not activated, and local-only mode. Do not label a candidate as active.
- Ensure no INTERNET permission or DNS/network operation is introduced.

### D10-B — fake-only integration validation

Use deterministic fake consent, fake credential store, fake transport and fake provider responses. Required cases:

- valid approval → one assistant append and one completion receipt;
- denial → no credential load, no transport invocation, no assistant reply;
- missing credential → no transport invocation;
- malformed/untrusted provider or model → fail before consent/transport;
- altered request after consent → grant rejected;
- cancellation before consent, during transport and after transport → no late append;
- Activity stop/destroy and timeout → fail closed;
- oversized/invalid UTF-8/invalid JSON/tool-call-shaped response → rejected;
- wrong request/provider/model identity → rejected;
- duplicate and late response → exactly-once persistence;
- provider removal during/after a pending request → pending request invalidated safely;
- local-only mode → no credential read and no transport invocation;
- provider-specific descriptor removal → shared runtime and other provider data remain intact.

Run Android host compilation and Android unit tests, inspect JUnit XML, and run Web Persistence on the exact final commit. No APK packaging or device installation is part of D10.

## 6. Separate live activation gate — explicitly outside D10

The following require a new, explicit owner decision after D10 design and offline implementation are reviewed:

- verifying the authenticated Groq account's actual Free tier, model limits and remaining quota;
- reviewing current vendor privacy/retention/ZDR settings and the exact destination/model policy;
- deciding whether to enter or use a real credential;
- enabling Android INTERNET permission;
- performing DNS/TLS/network activity;
- making a first synthetic, non-personal live request;
- deciding whether the provider should be considered active for normal chat.

No such action is authorized by approval of this design document. No account setting may be changed without separate explicit approval. Do not use personal conversation content for the first live request.

## 7. Risks and mitigations

| Risk | Required mitigation |
|---|---|
| Credential exposed before consent | Delay credential load until after consent; test that denial never reads it. |
| Consent applies to changed data | Immutable proposal and digest-bound grant; reject any mismatch. |
| Old response appears after cancel/restart | Request-scoped cancellation, durable terminal state and exactly-once receipt. |
| Arbitrary endpoint or model injection | Trusted catalog/descriptors only; reject unknown persisted values. |
| Accidental network use | No INTERNET permission and fake-only transport in D10; assert no transport calls in local-only tests. |
| Hidden vendor coupling | Keep vendor mapping inside descriptor/adapter; no Groq branches in QX Core/MCP. |
| Unintended history upload | Current-action context only, visible exact preview, no retroactive sending. |
| Cost or quota surprise | No live request until authenticated Free quota is verified; no billing/upgrade. |
| False security confidence | JVM fakes do not prove physical Android Keystore/TEE, TLS device behavior or real UI lifecycle. Record those as later device-validation requirements. |

## 8. Acceptance and closeout requirements

D10 may be closed only when:

- D10-A and D10-B are implemented within the approved offline scope;
- Android host compilation passes on the exact final source commit;
- Android unit tests pass with inspected XML counts and zero failures/errors/skips;
- Web Persistence passes on the exact final source commit;
- tests prove denial-before-credential-read, no-network local-only behavior, cancellation safety and exactly-once append;
- documentation records changed files, commits, test evidence, known limitations and the fact that no APK/device installation occurred;
- no provider is activated and no real credential/network request is used.

Any failing test blocks closeout. Do not weaken assertions to obtain a pass.

## 9. Explicit exclusions

D10 does not include provider activation, real API-key validation, live Groq/OpenRouter calls, INTERNET permission, account privacy/quota changes, paid services or dependencies, automatic failover, tool/function calling, sending prior chat history, QX Core semantic changes, MCP credential handling, APK packaging/signing/install, W3, or Netlify changes.

## 10. Owner review decisions requested

Please review and approve or amend these decisions before implementation:

1. Keep D10 fully offline and fake-only, with no INTERNET permission.
2. Use a provider-neutral composition boundary; no Groq-specific runtime logic outside its trusted descriptor/adapter.
3. Require explicit per-request consent bound to the exact immutable proposal and digest.
4. Load the credential only after consent; never pass it to Termux/MCP/QX Core.
5. Keep local-only mode and no automatic provider fallback.
6. Treat real provider activation and the first synthetic live request as a separate later approval gate.

**Owner decision (2026-12-21):** approved as written. D10-A/B may proceed strictly offline with fake-only provider tests. Live activation, real credential validation, INTERNET permission, DNS/TLS/network activity, and any external request remain unauthorized and require a separate explicit approval.


## 11. D10-A/B implementation and verification closeout

- Final source commit: `3e03edd74ea45795b1cfb00198cb11d43b2af4bf` on `main`.
- Android Workbench run `50811084377`: SUCCESS. QX Core synchronization, browser runtime validation, embedded UI syntax, Android host compilation and Android local unit tests all passed.
- Inspected Android JUnit XML artifact: 19 suites, **206 tests, 0 failures, 0 errors, 0 skipped**. `AssistantRuntimeCompositionTest`: 10/10; existing broker, transport, coordinator, durable-store and lifecycle suites also passed.
- Web Persistence run `50811084346`: SUCCESS. QX Core **762/762**, static web build passed, ALI-QX Web Persistence **55/55**, zero failures.
- Final manifest inspection confirms Android INTERNET permission remains absent. Production composition injects no broker or transport; MainActivity continues to use the explicit local-only coordinator.
- D10-A/B is closed for offline composition and fake-only integration validation. No APK was packaged or installed; no physical-device UI/Keystore test was performed.
- No real API key, provider activation, DNS/TLS/network request, external data transfer, account privacy/quota change, paid service/dependency, W3 or Netlify change.
- Live activation remains a separate owner approval gate and is not authorized by D10 closeout.
