# QX Neutral AI Response Flow — Design Review and D1–D5 Plan

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`.
- Target branch: `main`.
- Status: D1–D4 and D5-A offline transport implementation/validation are closed on `main`. Groq is approved as the first optional candidate for a future synthetic-data trial; OpenRouter remains a replaceable alternative. No provider is registered, activated, or connected.
- Governing specification: `docs/QX-NEUTRAL-AI-PROVIDER-BRIDGE-SPEC.md` v1.0.
- Scope: complete the provider-neutral text-response path while preserving QX Core authority and the fully local default.

## 1. Verified implementation baseline

Reviewed the current `main` source at commit `7ecb7976ea5ec07d2100e2098147b6a71e991d97`, including:

- `integrations/mcp-server/src/ai-assistant-bridge-protocol.js`
- `integrations/mcp-server/src/ai-assistant-runtime.js`
- `integrations/mcp-server/src/mobile-stdio.js`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderBridgeDispatcher.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderBrokerSession.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `docs/QX-NEUTRAL-AI-PROVIDER-BRIDGE-SPEC.md`
- `docs/QX-INTELLIGENCE-WORKLOG.md`

Observed facts:

1. The existing runtime builds a system prompt containing the MCP tool catalogue and supports a tool-call loop. It is therefore not safe to reuse unchanged as the remote text-only model conversation.
2. `mobile-stdio.js` creates that runtime with `provider: null`; no provider proposal is currently produced.
3. `assistant/bridge` validates a `provider_response` envelope and returns acknowledgement metadata only. It does not validate the response against a persisted pending proposal, resume a runtime turn, or append a message to the Android conversation.
4. `AndroidProviderBrokerSession.dispatch()` composes the consent-bound broker and dispatcher, but the reviewed `MainActivity` conversation path does not invoke it.
5. Termux is invoked as a separate process for each MCP request. Pending request state must not depend on process memory.
6. Existing bridge v1 defines `prepare`, `provider_request`, `provider_response`, `cancel`, and `status`, but the current local bridge wiring exercises only prepare and response acknowledgement. The protocol validator's cancel/status payloads are currently empty and do not implement a pending-request lifecycle.
7. The provider registry remains empty, and no production HTTPS transport, Android INTERNET permission, or active provider is configured.

The above is a source review, not a new test run. The previously recorded MCP suite result remains 215/215; Android bridge validation remains 154/154 with Web Persistence successful as recorded in the work log.

## 2. Architectural decision

Use two deliberately separate assistant paths:

### A. Local QX tools path

- Keep the existing trusted local MCP tool catalogue and native approval boundaries.
- Tools remain invoked only through the existing explicit local UI/host flow.
- Do not pass this catalogue, tool results, workspace context, project files, shell access, build/repair operations, or Mwmbl capability to a remote model.

### B. Remote text-only conversation path

- Introduce a dedicated text-only runtime/API with no `mcpServer`, no `listTools()`, no tool catalogue, no tool-call parser/loop, and no host-action interface.
- Its only input is the bounded, explicitly selected conversation context plus provider/model identifiers and limits.
- Its only possible remote result is bounded assistant text and non-sensitive bounded status/usage metadata.
- QX remains responsible for policy and for deciding whether the returned text is eligible to append to the local conversation.
- Provider absence, denial, timeout, cancellation, invalid response, or provider outage must leave local QX tools and local-only conversation storage usable.

This separation is mandatory, not a prompt-only restriction. A remote model must not receive tool definitions even if instructed not to use them.

## 3. Stateless request lifecycle and authority

Because each Termux request runs in a separate process, the lifecycle is explicitly stateless on the Termux side.

- Android is the durable owner of the pending-request record and conversation persistence.
- The pending record binds protocol version, request ID, provider ID, model ID, exact outbound messages, data summary, limits, proposal digest, creation/expiry time, and lifecycle state.
- The Android broker obtains explicit consent for the exact provider/model/messages/digest before reading a credential or invoking any transport.
- The broker response is correlated against the Android pending record. A mismatched, expired, cancelled, already-consumed, or altered response is rejected.
- The pending record is transitioned atomically from pending to completed/cancelled/expired/failed and is single-use. Duplicate completion is rejected.
- No Termux process-local map or in-memory pending state is authoritative. A new process receives all required bounded context in its request and validates the contract afresh.
- The response text is treated as untrusted plain text. It is never interpreted as a tool call, command, JSON action, project instruction, or permission grant.
- Android appends the assistant message only after the broker result and correlation checks succeed. A Termux acknowledgement alone is not evidence that the conversation was updated.

The digest is an integrity/correlation check, not an authentication mechanism. Trust comes from the Android app boundary, the protected local invocation path, the consent grant, and Android's own pending record. Do not describe a bare SHA-256 digest as a signature or proof of sender identity.

## 4. Protocol evolution

Do not silently change the meaning of `qx-assistant-bridge-v1`. Preserve v1 validation and compatibility for existing prepare/acknowledgement callers.

Design a versioned v2 lifecycle contract before implementation. Exact field names and error codes are to be frozen in D2, with these required logical messages:

1. `prepare`: bounded selected messages and a request correlation ID; returns either local-disabled/ready metadata or a provider proposal. It must not perform network I/O.
2. `provider_request`: proposal only; contains provider/model IDs, exact messages, data summary, timeout/response limits, and a digest over canonical proposal fields. It contains no credentials or tool definitions.
3. `provider_response`: text-only result bound to the original request ID, provider/model IDs, proposal digest, and response digest. It is accepted only against the Android pending record.
4. `resume`: a fresh-process continuation carrying the minimum bounded correlation data needed to validate and return the text result. It must not rely on Termux memory from `prepare`.
5. `cancel`: idempotent cancellation for the exact pending request; it must stop broker/transport work when active and prevent later completion from being appended.
6. `status`: returns only the state of the exact request and must not expose message text, credentials, or unrelated conversation data.

Required lifecycle states: `prepared`, `awaiting_consent`, `running`, `completed`, `denied`, `cancelled`, `expired`, and `failed`. Terminal states are immutable. Only one successful completion is allowed per request ID.

D2 must define canonical digest inputs, UTF-8 byte accounting, exact expiry semantics, duplicate-ID behavior, cancellation races, allowed state transitions, and stable error codes. Use a new protocol identifier/version for these semantics rather than retrofitting v1.

## 5. D1–D5 implementation sequence

Each phase is separately validated, documented, and committed directly on `main`. Do not start a later phase until the preceding phase's acceptance criteria pass.

### D1 — Isolated text-only runtime contract

Scope:
- Design and implement a separate runtime entry point for text-only assistant conversations.
- No MCP server argument, tool catalogue, tool loop, tool call parsing, filesystem, shell, workspace, or host action.
- It may produce a provider-neutral proposal only; it does not call a provider or perform network I/O.
- Keep the existing local tool runtime unchanged.

Acceptance:
- Tests prove no tool catalogue or tool definitions can enter the text-only prompt/request.
- Tests reject tool-call-shaped provider output and accept only bounded plain text.
- Empty provider registry and provider-disabled behavior remain safe.
- Existing local runtime/tool tests remain unchanged and pass.

### D2 — Versioned pending-request protocol

Scope:
- Freeze v2 schemas, operation/state enums, canonical digest rules, limits, expiry, duplicate handling, cancellation races, and error codes.
- Implement Node and Kotlin validators and cross-language fixtures.
- Preserve v1 behavior for existing callers.

Acceptance:
- Cross-language fixtures produce matching canonical digests.
- Unknown fields/versions, oversized UTF-8 payloads, stale/duplicate IDs, altered proposals, mismatched responses, expired requests, and invalid state transitions fail closed.
- Cancellation and status are tested without relying on process-local state.

### D3 — Android broker-to-conversation wiring

Scope:
- Persist the pending-request record in Android app-private storage.
- Wire the native conversation path to the text-only prepare API and the existing consent/broker composition.
- Use only an injected fake transport in this phase; no production network transport.
- Correlate and consume the response once, then append only validated plain text to the local conversation.
- Add safe cancellation and lifecycle handling for Activity destruction/process restart.

Acceptance:
- End-to-end Android tests cover prepare → consent → fake response → correlation → local append.
- Denial, timeout, cancellation, process restart, duplicate response, stale response, and Activity teardown do not append text.
- No key enters Termux or conversation storage.
- Existing local assistant and tool flows continue to work.

### D4 — Adversarial and regression validation

Scope:
- Test malformed and hostile text, replay, races, payload substitution, response overflow, UTF-8 edge cases, transport failures, and provider-independent fallback.
- Verify Android and MCP full suites and Web Persistence.
- Inspect reports, not just workflow status.

Acceptance:
- All relevant suites pass with zero failures/errors/skips.
- No external network request, INTERNET permission, provider activation, or credential entry is used.
- QX local-only behavior and existing workspace/approval protections remain intact.

### D5 — Security review and closeout

Scope:
- Review data-flow inventory, consent copy, credential custody, log redaction, app lifecycle, backup/deletion behavior, response persistence, and provider isolation.
- Record residual risks and explicit non-goals.
- Close the local/offline response-flow milestone only when all D1–D4 evidence is present.

Acceptance:
- Independent checklist confirms no remote tool access, no implicit transmission, no credential crossing, no replay/double-append, and local fallback.
- Work log records exact commits, tests, results, errors, install state, and remaining limitations.

## 6. Explicitly excluded from D1–D5

- Selecting, registering, or activating Groq or any other provider.
- Entering or loading a real provider credential.
- Production HTTPS transport or any live external request.
- Adding Android INTERNET permission or changing WebView CSP.
- Paid service, quota, dependency, or upgrade.
- APK packaging, signing, installation, or device configuration.
- Changes to W3, Netlify, unrelated applications, or QX Core authority.
- Removing or rewriting the existing v1 protocol or local MCP tool runtime.

A later production-network phase requires a separate design review and explicit owner approval, including free-cost verification, privacy/retention review, permission review, and consent-flow review.

## 7. Current decision and next step

- Design direction: approved.
- D1, D2, and D3: implemented and validated; see the phase records below and docs/QX-INTELLIGENCE-WORKLOG.md.
- D4: owner-approved offline adversarial/regression validation is closed. Focused provider tests 12/12 and full MCP suite 250/250 passed; Web Persistence passed (QX Core 762/762, Web Persistence 55/55). Android source was unchanged; latest Android Workbench baseline remains 170/170 from D3, with no separate D4 Android rerun.
- D5: public provider research is documented in `docs/QX-NEUTRAL-AI-D5-PROVIDER-EVALUATION.md`. Owner decision: Groq is the first optional candidate for a future trial only; OpenRouter remains a possible replacement. This is not permission to register, activate, or send data.
- Critical integration gate: current Node adapter owns fetch and accepts a key, which conflicts with the approved Android-only credential/outbound-HTTPS boundary. Any live integration needs a separately reviewed Android-native transport design.
- Installation: none. Provider registration/activation, real credentials, production transport, and live network requests remain excluded.
- Next: separately review account Free-tier/$0 status, current model quota, ZDR state, exact endpoint/model and data disclosure before requesting any live-network approval.


## 8. D1 implementation record

- Added `integrations/mcp-server/src/ai-assistant-text-runtime.js` as a separate proposal/response boundary. It accepts no constructor dependencies, so an MCP server, provider adapter, or host-action object cannot be injected.
- The runtime prepares bounded user/assistant conversation proposals with provider/model identifiers, a bounded data summary, and timeout/response limits. It performs no provider invocation and no network I/O.
- The response validator accepts bounded plain text only and rejects recognizable tool-call/function-call envelopes. It enforces UTF-8 response byte limits.
- Added focused tests in `integrations/mcp-server/test/ai-assistant-text-runtime.test.js` for dependency isolation, proposal bounds, supported roles, tool-call rejection, plain-text acceptance, and UTF-8 limits.
- Exported the new module as `@ali-qx/mcp-bridge/ai-assistant-text-runtime`.
- Commits: source `84e88d58196f1845f76aee96d8f44ea0f30f037c`; tests `32e04aa400bf008dca61068476408edc95a8665c`; package export `dac0725d3c3693755a46157dc5fe301a510becd9`.
- Validation: owner-run focused `ai-assistant-text-runtime.test.js` passed (the chained command proceeded to `npm test`); full MCP package suite passed **224/224**, 0 failures, 0 cancelled, 0 skipped (12.48 seconds).
- No changes to the existing tool-enabled assistant runtime or mobile-stdio routing. No provider registration/selection/activation, credential access, transport, external request, INTERNET permission, paid dependency, APK build/install, W3 or Netlify change.
- D1 implementation and automated validation are complete. The runtime remains proposal/response validation only: no provider invocation, provider registration/selection/activation, credentials, transport, or network I/O. D2 remains unstarted and requires its own approved phase.


## 9. D3 detailed Android wiring design (2026-12-21)

The owner approved the D3 design direction: V2-only lifecycle, durable exactly-once append, preservation of existing conversations, strict text-only isolation, lifecycle/replay handling, and fake transport in tests only.

The detailed implementation contract is maintained in `docs/QX-NEUTRAL-AI-D3-ANDROID-WIRING-DESIGN.md`. Its key decisions are:

- Use a dedicated Termux entry point (`assistant-text-stdio.js`) that imports only the V2 protocol and `ai-assistant-text-runtime.js`. Do not route this flow through the tool-enabled `mobile-stdio.js` or create an MCP server.
- Keep Android as the sole durable authority. Upgrade the existing app-private conversation snapshot in place through a validated, same-directory atomic replacement; if atomic replacement/durability cannot be guaranteed, fail closed and preserve the original file. Do not use a non-atomic fallback.
- Commit pending-request state, assistant message append, and the completed-request receipt in one durable snapshot transaction. Each appended assistant message carries its source request ID. Retain a bounded 256-ID completion ledger; when full, refuse new D3 requests rather than evict replay protection.
- Preserve all v1 conversation message IDs, roles, exact text, and timestamps during migration. Keep existing limits of 100 messages, 8 KiB per message, and 128 KiB total conversation content. D3 response limit must be at most 8 KiB even though V2's protocol ceiling is larger.
- Use only V2 envelopes for D3; reject V1 rather than downgrade. Keep existing V1 callers and validator unchanged.
- Use existing consent/broker composition and an injected in-memory fake transport in tests only. No production transport/default, real credential, provider activation, network, or INTERNET permission.
- Persist and validate pending request identity, exact proposal, digest, expiry, process marker, and boot marker. Android process restart, Activity teardown, cancellation, expiry, or reboot invalidates an active request; no automatic continuation after Android process death.
- Validate the broker result with V2 response correlation and the D1 text-only response validator through a dedicated `resume` operation. Persist a bounded response candidate before final validation; append only after rechecking pending state and then atomically committing the assistant message, completion receipt, and terminal state.
- Required tests cover migration preservation, atomic-write failure, consent ordering, fake response, denial, timeout, cancellation races, Activity teardown, process restart, reboot, duplicate/stale response, text-only rejection, and unchanged local tool/V1 flows.

Review and implementation gates:
1. D3 detailed design is documented; no D3 source changes are authorized by this record.
2. Owner must review the detailed D3 document and explicitly approve implementation.
3. D3 implementation, if approved, proceeds in separately validated steps and remains offline/test-only.
4. D4–D5 and any production provider/network phase remain separate and unapproved.

This is a documentation update only. No source files or runtime behavior changed; no tests were run; no provider, credential, network permission, dependency, APK, or installation was added.

## 10. D3 implementation status (2026-12-21)

- The owner explicitly approved the revised D3 design and implementation on 2026-12-21.
- D3 implementation and offline/test-only validation are closed on `main`. The implementation and validation record is in `docs/QX-NEUTRAL-AI-D3-ANDROID-WIRING-DESIGN.md` section 14 and `docs/QX-INTELLIGENCE-WORKLOG.md`.
- Android Workbench run `50774365544`: host compilation succeeded without APK packaging; 170/170 Android unit tests passed.
- Web Persistence run `50774365412`: success.
- Focused Node tests: 9/9 passed; full MCP package suite: 245/245 passed, 0 failures/cancelled/skipped.
- No provider registration/selection/activation, credentials, production transport, external request, INTERNET permission, paid dependency/quota, APK build/sign/install, W3, or Netlify change.
- D4 and D5 were unapproved at the time of this D3 record; D4 was subsequently approved on 2026-12-21. D5 and production provider/network phases remain unapproved and unstarted.

## 11. D4 approved offline security/regression work (2026-12-21)

Owner approved D4 with strict offline/test-only boundaries: no real network, provider activation, real credentials, INTERNET permission, CSP changes, paid services/dependencies, APK build/install, W3, Netlify, or unrelated work.

### Implemented hardening

- integrations/mcp-server/src/ai-provider.js no longer buffers an unbounded response through response.text().
- The adapter now requests redirect: error and rejects responses marked redirected.
- Successful responses must have an application/json or +json content type.
- Content-Length is validated and rejected before reading when it exceeds 1 MiB.
- Response bodies are consumed as a stream with a 1 MiB cumulative byte ceiling; the reader is cancelled immediately on overflow.
- Invalid UTF-8 and non-JSON response bodies fail closed.
- Existing timeout and caller cancellation behavior remains in place.
- Tests use injected fake fetch and in-memory ReadableStream instances only.

### Files and commits

- Provider response hardening: d726f82c04e248e9e37be9d2f32c7688f1f21090.
- Corrected response header validators: 9fb3edc4a011ef3b3820652d11cb4c633ee5880b.
- Streaming, redirect, content-type, Content-Length, overflow-cancellation, and malformed UTF-8 tests: aada1ac82fb70a5cfe29d48e02b669da1d281eec.
- Caller-cancellation propagation test: 0ba245a8bed5d99c90d0b1441ed125bac7ef0030.

### Validation status

- Owner-run focused `ai-provider.test.js`: **12/12 passed**. Full MCP package suite: **250/250 passed**, 0 failures/cancelled/skipped (13.963 seconds).
- Web Persistence run `50779684753`: success; job logs confirm QX Core **762/762** and Web Persistence **55/55**, 0 failures/cancelled/skipped.
- No Android source file changed during D4. Android Workbench was not rerun specifically for D4; the latest unchanged Android source baseline is run `50774365544`, with successful host compilation and **170/170** unit tests. This distinction is intentional and is not represented as a D4 run.
- Existing D2/D3 adversarial tests cover V2 integrity, replay/expiry/lifecycle, persistence, exactly-once append, cancellation races, inert tool-like text, and provider-independent fallback. D4 adds streaming size enforcement, redirect/content-type rejection, malformed UTF-8 handling, stream cancellation, and caller-cancellation tests for the provider adapter.
- D4 offline/test-only work is closed. No production provider, credential, network, permission, APK, installation, or device configuration was activated or changed.


## D5 — Android-native transport design status

- Provider research is complete; Groq remains a conditional candidate only, not selected or registered.
- Android transport design is documented in `docs/QX-NEUTRAL-AI-ANDROID-TRANSPORT-DESIGN.md`.
- Design review gate: pending owner review. No transport source implementation has started.
- Any first implementation slice is restricted to synthetic fixtures and fake HTTPS connections; it must not open sockets or require Android INTERNET permission.
- Provider selection, credential entry, activation, INTERNET permission, live request, and APK build/sign/install each remain separate approval gates.


## D5-A — Android-native transport offline implementation status (2026-12-21)

- Owner approved the Android-native transport design and fake-connection-only offline implementation.
- `AndroidProviderHttpTransport.kt` and `AndroidProviderHttpTransportTest.kt` are committed on `main`.
- Android Workbench run `50782033270` and Web Persistence validation are pending; no success is claimed yet.
- No production endpoint is registered, no provider selected/activated, no credential entered, no INTERNET permission, and no live request.
- This stage remains offline/test-only. A later live-network stage requires separate explicit approval.


## 12. D5-A offline Android transport validation closeout (2026-12-21)

- D5-A offline transport implementation and validation are closed on `main`.
- Android Workbench run `50782220212` on source/test commit `ce7814b3fff2c86fed6d1fb421719ed1218d4e09`: success; Android host compile succeeded without APK packaging; **182/182** Android unit tests passed (0 failures, 0 errors, 0 skipped).
- Web Persistence run `50782289362`: success on the subsequent documentation-only main commit.
- The 12 fake-connection tests validate the Android-native transport boundaries without opening sockets. No provider is registered/selected/activated, no real credential is entered, no live request is sent, and INTERNET permission remains absent.
- No paid dependency/quota, APK build/sign/install, W3 or Netlify change.
- Any provider selection, credential entry, INTERNET permission, and first live request remain separate approval gates. D5-A closeout does not authorize them.


## 13. Owner decision — Groq is optional and replaceable (2026-12-21)

- Owner approved Groq as the first candidate for a future synthetic-data-only trial. OpenRouter remains a possible replacement; neither provider is registered or active.
- Mandatory architecture rule: QX Core, the local assistant runtime, conversation store, MCP tools, workspace, and approval system must not import, name, or depend on Groq. Provider selection is a small configuration/descriptor passed through the existing provider-neutral broker and transport contract.
- Keep provider-specific behavior at the edge: provider ID, HTTPS origin/path, allowed model IDs, and request-format mapping only. Do not add a Groq SDK, Groq-specific runtime branches, provider-specific state machines, or provider-specific conversation storage.
- The current Android-native transport is already provider-neutral. A Groq trial should require only one trusted endpoint/model descriptor and the existing broker credential entry, consent, and transport interfaces; do not build a second transport stack.
- Removal/replacement must be bounded: disable the Groq descriptor, delete only its credential using the existing provider-scoped credential deletion, and select another descriptor. The broker, conversation history, QX Core, local tools, and protocol remain unchanged. No broad cleanup or migration should be needed.
- A future OpenRouter replacement must use the same contract and must be rejected if its downstream provider/data-routing policy cannot meet the separately approved privacy requirements. No automatic fallback may send a request to a second provider.
- No source code, manifest, provider registry, account, credential, permission, dependency, APK, or network state was changed in this decision record. No tests were run. Groq remains inactive; live use requires a separate approval after account/quota/ZDR/endpoint/privacy checks and a separate INTERNET-permission decision.


## 14. Groq account and model compatibility review (2026-12-21)

- Public Groq documentation confirms the candidate chat endpoint `https://api.groq.com/openai/v1/chat/completions` and base URL `https://api.groq.com/openai/v1`.
- Recommended first synthetic-data model candidate is `openai/gpt-oss-120b`; vendor-published MMMLU average is 81.3% versus 75.7% for GPT-OSS 20B. This is not an independent Arabic benchmark. Both models list Free base limits of 10 RPM, 100 RPD, 8K TPM and 200K TPD; exact account limits require authenticated Console verification.
- Groq says inference data is not retained by default, but reliability/abuse monitoring can retain customer data up to 30 days. ZDR is available to all customers, but the account toggle is not verified. Usage metadata remains retained and excludes customer inputs/outputs. Any retained customer data is documented as stored in US GCP buckets.
- Developer-tier upgrade requires a valid payment method and usage billing. QX must remain Free; no payment method, upgrade, or paid tier.
- Compatibility blocker found: GPT-OSS includes a `reasoning` response field by default. The strict Android response parser rejects extra message fields. The provider-edge request mapping must send `include_reasoning: false` and explicitly disable tool choice without supplying tools. Do not loosen response validation or add Groq coupling to QX Core.
- Account Free tier, exact quota, and ZDR are not verified; no account was accessed. No source, permission, credential, provider activation, APK, or network request changed. No tests were run. Live request and INTERNET permission remain separate approval gates.


## D5-A2 offline mapping closeout (2026-12-21)

- The provider-neutral Android request builder now supports optional descriptor flags for include_reasoning:false and tool_choice:"none"; no tools array is sent. The strict assistant response parser remains unchanged.
- Android Workbench run 50789740684 passed on main commit 57b846ff00cf2e8b46fbe102101b1e068a5417ea: Android host compile successful and 182/182 tests passed, including AndroidProviderHttpTransport 12/12. The fake-connection test verifies both request fields and absence of tools.
- Web Persistence run 50789740654 was cancelled, so Web Persistence validation for this exact commit remains pending; do not treat it as successful.
- No application-level live provider integration is complete: transport is not registered or called by MainActivity, Groq remains inactive, and no credentials, outbound requests, INTERNET permission, APK packaging/signing/install, or paid services were used. A separate approval is required before live networking or provider activation.



## 15. D5-A2 Web Persistence rerun and D6 local app integration (2026-12-21)

- Web Persistence run 50789740654 was rerun after its first attempt was cancelled. Attempt 2 completed SUCCESS (job 156743125217), including QX Core tests, static web build and ALI-QX Web Persistence tests. This supersedes the earlier cancelled/pending note in section 14.
- MainActivity now delegates local assistant preparation to AssistantConversationCoordinator.prepareLocalOnly through TermuxAssistantTextBridge on a worker thread. The coordinator validates the V2 prepare/provider_request identity and exact messages, stores the unconfigured request as terminal failed, and returns the durable snapshot. No assistant answer is fabricated.
- Local-only coordinator construction has no broker or consent authorizer. The full provider execute path requires both dependencies and fails closed with QX_PROVIDER_DISABLED when absent.
- Added a focused local-only coordinator test. Final Android Workbench run 50792139277 on commit aea808f97de4501bb0c04e782bb1cf84b22296f1 passed host compilation and 183/183 Android unit tests (0 failures/errors/skips); AssistantConversationCoordinatorTest 4/4. Artifact 17433976463 inspected.
- Web Persistence run 50792139412 on the same commit completed SUCCESS.
- Source/test commits are sequential on main; no merge was required. No APK was packaged or installed.
- This closes only the local UI→coordinator→isolated Termux text-host path. It does not complete live model response integration: no provider is registered or active, Groq remains inactive, no credential is entered, no HTTPS request is made, and INTERNET permission remains absent. Account-level Free quota remains unverified. Provider activation, credential entry, INTERNET permission, and first synthetic live request remain separate owner approval gates.

 
## 16. D7 provider app integration design gate (2026-12-21)

- D6 local coordinator integration remains closed: MainActivity uses AssistantConversationCoordinator.prepareLocalOnly on a worker thread and the isolated Termux text host. The UI status wording now accurately describes local validation and states that no provider is active.
- D7 design is documented in docs/QX-NEUTRAL-AI-D7-PROVIDER-APP-INTEGRATION-DESIGN.md (commit 6a4b9dfadee38db4484088418ddf1ff6bd7e965a). It specifies the provider-neutral app execution path, lifecycle-safe worker/cancellation handling, consent dialog lifecycle, optional credential UX, fake-only end-to-end validation, and separate account/quota/ZDR/INTERNET-permission gates.
- Review identified a lifecycle gap to close before app provider integration: AndroidProviderConsentDialog waits on a worker thread and posts to the UI, but does not explicitly observe Activity onStop/onDestroy to cancel immediately. MainActivity currently uses an ad-hoc worker Thread and has no provider-execution cancellation lifecycle.
- Groq Global ZDR and Inference API ZDR were shown enabled by the owner; Batch and Fine-tuning/LoRA were off. The authenticated Limits page remains inaccessible, so exact account tier and model quota are not verified.
- D7 design is prepared for owner review only. No D7 implementation, provider descriptor/activation, API key/credential, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change is included.

 
## 17. D7 offline lifecycle/controller slice validation (2026-12-21)

- D7 design was owner-approved for offline/fake-only implementation. Activity-owned AssistantExecutionController now replaces the unmanaged MainActivity Thread; it runs work on a dedicated worker, propagates cancellation, suppresses late callbacks, and closes from onDestroy.
- AssistantConversationCoordinator.prepareLocalOnly propagates cancellation to TermuxAssistantTextBridge and persists terminal cancellation if cancellation wins after pending creation. AndroidProviderConsentDialog fails closed on the owning Activity onStop/onDestroy and on its 60-second timeout.
- Android Workbench run 50794156640 succeeded on source commit f2c7d15248192130f6da1d2bea0d36370f86a427; host compilation succeeded without APK packaging and Android tests passed **186/186** (0 failures/errors/skips), including 3/3 new controller tests.
- Web Persistence run 50794156597 succeeded on the same source commit.
- This closes only the offline lifecycle/controller slice. Provider configuration UX and a fully composed fake-only Android provider app path remain. No provider is registered/active, no credential/API key is stored, INTERNET permission is absent, and no outbound request occurred. Groq account Free tier/model quota remains unverified; live-network gate stays closed.

 
## 18. D7 final offline app-path validation (2026-12-21)

- AssistantExecutionController cancellation is now passed into AssistantConversationCoordinator.execute and reaches the broker/transport cancellation token.
- A new fake-only end-to-end regression confirms cancellation during transport stops the operation, prevents a late assistant append, records pending state cancelled, and writes no completion receipt.
- MainActivity exposes read-only provider status details: Groq optional/inactive, owner-provided ZDR state, account quota unverified, no saved key and no Internet permission. No credential entry or activation is offered.
- Android Workbench run 50794824347 on source commit 7bf94cf2a1715ec58bbf3aede94a7e967f006193 succeeded: host compile without APK and 187/187 Android unit tests (0 failures/errors/skips). Web Persistence run 50794824330 on the same commit succeeded.
- D7 offline app/controller/cancellation scope is validated. Credential entry and live provider activation remain gated on verified authenticated Free quota and separate owner approval. No provider, credential, INTERNET permission, outbound request, APK, W3 or Netlify change.

 
## 19. D7 fake-only full callback success validation (2026-12-21)

- Added a full Activity-controller/coordinator success-path regression using fake consent, fake in-memory credential loading, and fake transport. It proves exactly one completion callback, one assistant message tied to the original request ID, terminal completed state, and one durable receipt.
- Android Workbench run 50796208629 succeeded: host compile without APK and 188/188 Android tests (0 failures/errors/skips), including the new callback success test. Web Persistence run 50796208780 also succeeded.
- D7 fake-only callback path now covers success, consent denial, cancellation and exactly-once persistence. Credential entry remains gated because exact Groq Free tier/model quota is unverified. No provider, real credential, INTERNET permission, outbound request, APK, W3 or Netlify change.
