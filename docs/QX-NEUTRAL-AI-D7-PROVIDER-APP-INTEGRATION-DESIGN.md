# D7 — Provider App Integration and Activation Gate

Date: 2026-12-21
Status: owner-approved for offline implementation and fake-only validation; live network remains separately gated.

## 1. Purpose

D6 connected the assistant screen to the local conversation coordinator and isolated Termux text host. The next missing capability is the optional provider-response path reaching the Android conversation UI without weakening the local-first policy.

This document defines the implementation boundary. It does not activate Groq, create a provider descriptor, request a credential, add network permission, or send data.

## 2. Verified current state

- MainActivity.sendAssistantMessage persists the user message, runs AssistantConversationCoordinator.prepareLocalOnly on a worker thread, reloads the durable conversation, and updates UI status on the main thread.
- AssistantConversationCoordinator.execute already composes V2 proposal validation, durable pending state, exact consent, AndroidProviderBroker, V2 response correlation, Termux resume/text validation, and exactly-once conversation completion.
- Existing coordinator tests exercise an in-memory fake transport: success/exactly-once append, consent denial/no credential read, cancellation/no late append, and local-only preparation.
- AndroidProviderBrokerSession composes the Android Keystore credential loader, native consent dialog, and an explicitly injected transport. It has no default transport.
- AndroidProviderHttpTransport is implemented and fake-connection tested, including optional include_reasoning:false and tool_choice:none mapping. It is not instantiated by MainActivity or registered as an active provider.
- The manifest has no android.permission.INTERNET; cleartext traffic remains disabled.
- Groq is only the optional first candidate. The owner-provided console state showed Global ZDR and Inference API ZDR enabled, with Batch and Fine-tuning/LoRA off. The authenticated organization Limits page returned Access denied, so the exact account tier and model quota remain unverified.
- No provider credential has been entered or loaded, and no outbound model request has occurred.

## 3. Mandatory architecture

1. MainActivity is UI orchestration only. It must not build provider JSON, hold API keys, or call transport directly.
2. AssistantConversationCoordinator remains the single owner of V2 request identity, pending lifecycle, response correlation, cancellation checks, and exactly-once append.
3. AndroidProviderBrokerSession is constructed only from a trusted provider descriptor and the shared native transport. No descriptor is supplied by Termux, model output, or conversation content.
4. The broker loads the provider-scoped credential only after the user approves the exact request and the coordinator revalidates the pending request.
5. The native transport is the only component allowed to receive the credential. The key must never cross into Termux, Node, MCP, QX Core, logs, analytics, or conversation storage.
6. Provider-specific configuration stays at the transport edge. No Groq-specific branch or dependency may enter QX Core, the local assistant runtime, conversation coordinator/store, or MCP tools.
7. No automatic provider failover or retry. A provider switch requires an explicit new selection and fresh per-request consent.
8. With no provider enabled, the existing local-only path remains usable and no model answer is fabricated.

## 4. Android lifecycle and consent requirements

The current consent presenter blocks a worker thread while posting a dialog to the main thread. The integration must retain this worker-thread boundary and close lifecycle gaps before production use:

- Never call AndroidProviderBroker.execute or ProviderConsentAuthorizer.requestConsent from the UI thread.
- Replace ad-hoc thread creation with a lifecycle-owned executor/controller. UI callbacks must verify that the Activity is still active before touching views.
- Bind cancellation to explicit user cancellation, Activity destruction, request expiry, and process teardown. A late callback must never append a response after the durable pending state becomes terminal.
- The consent dialog must fail closed if the Activity is finishing/destroyed, is stopped before approval, or the 60-second consent deadline expires. It must not retain an obsolete Activity or leave a worker blocked until timeout after teardown.
- Do not use Future.get, CountDownLatch.await, or other blocking waits on the main thread.
- Preserve the exact request ID/digest binding and display the exact outbound message list, provider/model, timeout, response cap, and clear data disclosure.
- On consent denial/cancel, credential reads and transport opens must both remain zero.

## 5. Provider configuration and credential UX

Any future configuration UI must be explicit and provider-neutral:

- Show provider status as disabled until all required gates pass.
- A provider descriptor must be immutable trusted app configuration: provider ID, exact HTTPS host/path, allowed model IDs, request mapping flags, and bounded limits.
- For Groq GPT-OSS, the reviewed candidate mapping is include_reasoning:false and tool_choice:none; no tools array. The strict role/content response parser remains unchanged.
- Credential entry must use a masked field and store only through the existing Android Keystore-backed provider-scoped credential store. No plaintext preferences, files, Termux arguments, source, logs, or backup.
- A remove-provider action may delete only that provider's credential and disable its descriptor. It must not delete conversation history or alter shared QX components.
- Do not ask for or store a real API key before the account/quota and live-network gates are approved.

## 6. Required gate before any live request

All of the following must be visibly confirmed and separately approved:

- The account is on the $0 Free tier, with no paid upgrade, payment method, top-up, or paid quota requirement.
- The exact organization/model quota is verified in the authenticated Limits page. Public base quotas are not sufficient.
- Global ZDR and Inference API ZDR state are reviewed; if any setting changes, obtain owner confirmation before changing it.
- Exact provider ID, model ID, endpoint, request mapping, synthetic prompt, and expected disclosure are reviewed.
- A narrowly scoped Android INTERNET permission change is reviewed, including merged-manifest impact.
- Consent, cancellation, timeout, no-retry, no-retroactive-send, and local-only fallback behavior are verified.
- First live request uses synthetic non-personal text only. No private conversation, files, project data, tool results, or secrets.
- The owner explicitly approves the live-network action. Approval of this design or prior fake-transport tests is not live-network approval.

If the account tier/quota cannot be verified or ZDR is not confirmed, do not send a request.

## 7. D7 implementation sequence (only after design approval)

A. Add a lifecycle-safe provider execution controller and inject the coordinator/session; keep all blocking work off the main thread.
B. Add provider-neutral disabled/configured status UI and masked credential entry/removal, without selecting or activating a provider by default.
C. Add a trusted optional Groq descriptor only after the owner approves provider configuration; do not make it mandatory or default.
D. Exercise the full app callback path with fake consent, fake credential loader, and fake transport; prove success appends exactly once and denial/cancel/teardown append nothing.
E. Re-run Android Workbench and Web Persistence; inspect reports; update worklog and commit all successful work on main.
F. Stop before INTERNET permission or any live request. Those are a separate gate.

## 8. Acceptance criteria

- The assistant UI remains independent of MCP tool discovery/readiness.
- Local-only mode works with no provider descriptor, credential, or network permission.
- No provider request can start before exact consent.
- No credential read occurs on denied, cancelled, expired, stale, or malformed requests.
- No network connection opens on denied/cancelled/stale requests.
- No Activity reference is used after teardown; no main-thread blocking.
- The final assistant response is appended once with its source request ID and durable completion receipt.
- Arbitrary model text is never parsed or dispatched as a QX tool/action.
- Removing a provider does not change QX Core, local tools, protocols, or conversation history.
- All automated tests use fake credentials and fake transport. No socket, DNS, account access, or real credential is used in the offline implementation.

## 9. Explicit exclusions

Until the separate live gate is approved: no provider activation, real API key, INTERNET permission, outbound request, paid service/quota/dependency, APK packaging/signing/install, W3 changes, or Netlify changes.


## 10. Owner approval and implementation progress (2026-12-21)

- Owner approved the D7 design ("نعتمد د") for implementation within the offline/fake-only boundary.
- Added Activity-owned single-flight AssistantExecutionController. It runs assistant orchestration on a dedicated worker, propagates cancellation, suppresses late callbacks, rejects work after close, and is closed from MainActivity.onDestroy.
- MainActivity local-only assistant preparation now uses this controller instead of creating an unmanaged Thread.
- prepareLocalOnly accepts a cancellation token, propagates it to TermuxAssistantTextBridge, and marks a persisted in-flight request cancelled if cancellation occurs before terminal local-only completion.
- AndroidProviderConsentDialog now observes the exact Activity's onStop/onDestroy via Application.ActivityLifecycleCallbacks; either lifecycle event or the 60-second timeout denies and dismisses the dialog. Main-thread blocking remains prohibited.
- Added focused controller tests for worker execution, cancellation/late callback suppression, and close/rejection behavior.
- Commits so far: controller e5484f64508418dd2a77dc3a65706f458168077c; coordinator cancellation d114a187895cc88bafa885738f55cdf498dfdb43; consent lifecycle bebb649833dd6e74bf5f6f4f85fcb16da78d0dfe; controller tests 0da0d2828dc97176e6b77a38241ef91211a7a29e; MainActivity worker integration 84e1e7c18b64dca17a12e5287c72b94cc0276bfb.
- CI validation for the current implementation is pending. No D7 closeout is claimed yet.
- Scope remains offline: no provider descriptor, provider activation, credential/API key, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.

 
## 11. D7 offline implementation validation and closeout (2026-12-21)

- Added Activity-owned AssistantExecutionController with a single-flight executor, cancellation propagation, callback suppression after cancellation/close, and rejection after close.
- MainActivity now delegates local assistant preparation to that controller and closes it from onDestroy. This replaces the previous unmanaged raw Thread.
- AssistantConversationCoordinator.prepareLocalOnly propagates cancellation through TermuxAssistantTextBridge and records cancellation rather than leaving a non-terminal pending request if cancellation wins after durable pending creation.
- AndroidProviderConsentDialog observes onActivityStopped and onActivityDestroyed for its exact Activity. Lifecycle loss and the 60-second timeout fail closed, dismiss the dialog, and release the worker. It refuses to block the main thread.
- Added three AssistantExecutionControllerTest cases: work executes on a worker and returns a result; cancellation suppresses late completion; close cancels active work and rejects new work.
- Android Workbench run 50794156640, job 156751738942, on source commit f2c7d15248192130f6da1d2bea0d36370f86a427 completed SUCCESS. QX Core synchronization, browser runtime, embedded JavaScript syntax, Android host compilation without APK packaging, and Android unit tests all passed. Test report: **186 tests, 0 failures, 0 errors, 0 skipped**. All three new controller tests passed.
- Web Persistence run 50794156597 on the same source commit completed SUCCESS; locked dependency install, QX Core tests, static web build and ALI-QX Web Persistence tests all passed.
- This closes the offline D7 lifecycle/controller slice. It does not activate or configure a provider, nor claim a live response path. No provider descriptor, API key, credential entry, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.
- Groq remains an optional research candidate only. Global ZDR and Inference API ZDR were shown enabled by the owner; exact organization Free tier/model quota remains unverified because the authenticated Limits page returned Access denied. The separate live-network gate remains closed.

 
## 12. D7 app-path integration and final offline validation (2026-12-21)

- Exposed the lifecycle controller's cancellation token to AssistantConversationCoordinator.execute so Activity/controller cancellation reaches the same token used by the broker and provider transport. Existing default behavior remains unchanged for test and non-UI callers.
- Added an end-to-end fake-only regression: AssistantExecutionController cancellation reaches the coordinator and broker while fake transport is active, prevents the assistant message from being appended, leaves no completion receipt, and persists the pending request as cancelled.
- Added read-only provider status details in the assistant screen. The UI states Groq is optional/inactive, reports the owner-provided Global/Inference ZDR state, explains that account-level free quota remains unverified, and confirms no key is stored or network permission granted. It provides no credential input and performs no activation.
- Corrected status dialog line breaks and verified the current MainActivity source.
- Final Android Workbench run 50794824347, job 156754335045, on source commit 7bf94cf2a1715ec58bbf3aede94a7e967f006193 completed SUCCESS. Host compile succeeded without APK packaging. **187 Android tests passed; 0 failures, 0 errors, 0 skipped.** New lifecycleControllerCancellationReachesBrokerAndPreventsAssistantAppend passed; all 3 AssistantExecutionControllerTest cases passed.
- Web Persistence run 50794824330 on the same source commit completed SUCCESS; QX Core tests, static web build and ALI-QX Web Persistence tests all passed.
- Additional source/test commits: 71baacb529d92be343075cea15c3c05a51584d2f (external cancellation injection); 556e499cd588b4c93d44a549a223e3c9812c3946 (end-to-end cancellation regression); 656c7e17ae9e41a16206fcd252f8a542713cb528 (provider status details); a95397dbd6b275b042ef5d0d9769af2c9b156fca (dialog line-break correction); 7bf94cf2a1715ec58bbf3aede94a7e967f006193 (test assertion import correction and final source/test state).
- D7 offline app/controller and cancellation slice is validated. Credential entry and provider activation remain intentionally deferred because authenticated account quota/free tier could not be verified. No provider descriptor/registration/activation, API key/credential, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.

 
## 13. D7 fake-only full callback success path (2026-12-21)

- Added `lifecycleControllerSuccessPathAppendsOneAssistantReplyExactlyOnce` to `AssistantConversationCoordinatorTest`.
- The test runs the Activity-owned `AssistantExecutionController` with the real coordinator/store state machine and fake consent, fake in-memory credential loader, and fake provider transport. It verifies one callback, one assistant message, matching source request ID, terminal completed state, and exactly one durable completion receipt.
- Android Workbench run 50796208629, job 156758621141, on test commit 3fe02623c10e3f5b72d90710a804333e65ed4e4e completed SUCCESS. Android host compile succeeded without APK packaging. **188 tests; 0 failures, 0 errors, 0 skipped.** The new full callback success test passed.
- Web Persistence run 50796208780 completed SUCCESS on the same commit; QX Core tests, static web build, and ALI-QX Web Persistence suite passed.
- D7 sequence D (fake-only callback success + denial/cancellation regressions) is now covered. Provider configuration/credential entry remains intentionally gated: the authenticated account Limits page is inaccessible, so exact $0 tier and model quota cannot be confirmed. No real API key was requested or stored.
- No provider descriptor/registration/activation, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.
