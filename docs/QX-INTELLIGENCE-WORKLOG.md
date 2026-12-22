# QX Intelligence Work Log

## Phase 1 — local assistant coordinator foundation

- Date: 2026-12-21.
- Repository: \`alisrm73/ALI-QX\`, branch \`main\`.
- Starting main commit inspected: \`15c0e3995327185d9f94bca2c9e034bbf3266613\`.
- Scope approved by owner: implement the first hybrid-QX intelligence phase; preserve existing files and work; no paid services, installations, or configuration changes without explicit approval.
- Implementation: provider-neutral assistant coordinator; explicit injected provider only; bounded JSON text protocol; read-only MCP allowlist; QX Core idea-analysis delegation; offline mock-provider tests.
- Security boundary: no default model/provider/endpoint/credentials; no direct network/filesystem/shell access; no project approval, repair execution, write, smart test, build start, artifact transfer, or connector tool callable by model output.
- Files: \`integrations/mcp-server/src/ai-assistant-runtime.js\`, \`integrations/mcp-server/test/ai-assistant-runtime.test.js\`, \`integrations/mcp-server/AI-ASSISTANT-RUNTIME.md\`, \`integrations/mcp-server/package.json\`, and this work log.
- Initial local validation: Node.js 22.16.0 isolated scratch harness; syntax checks passed and 12/12 mock-focused runtime tests passed. A thirteenth integration test was subsequently added for the real QX Core default dynamic import and passed in the Termux repository worktree (13/13 total).
- At initial commit time, the complete MCP suite and live services had not been run. Later owner-run verification is recorded in the verification update below. No live provider, live Mwmbl request, Android build, APK signing, installation, device UI test, or GitHub Actions was run.
- Cost/environment: no dependency installation, package upgrade, service activation, network request, CI workflow, or paid quota used.
- APK/build/install status: not part of Phase 1; no APK build or installation.
- Decision: retain the coordinator as an isolated Termux-side foundation. Next verification should run the focused test in the actual repository and separately exercise the default QX Core import before connecting Android UI.

- Follow-up coverage added: a direct test now exercises the default dynamic import of the real QX Core analyzeProjectIdea() and asserts the resulting model is only ready_for_review, with no approval and no persistence. This additional test is committed but awaits execution in the actual repository checkout.


## Verification update — Phase 1 and MCP baseline

- Date: 2026-12-21.
- Owner-run focused QX Assistant Runtime tests: 13/13 passed, including the default dynamic import of the real QX Core idea analyzer.
- Owner-run full MCP suite before web-search integration: 186/186 passed, 0 failed, 0 skipped. The isolated test worktree initially could not resolve the existing `jose@6.3.1` dependency; tests passed after linking its `node_modules` to the already-existing local dependency directory. No package installation or dependency change occurred.

## Phase 2 — trusted Mwmbl web-search tool

- Owner approval: 2026-12-21. Approved sending only explicit search-query text to the free anonymous Mwmbl HTTPS API.
- Implementation scope: expose `qx_web_search` only when a trusted search host is injected; instantiate the fixed Mwmbl client only in mobile AI-assistant mode; permit this exact tool through the QX Assistant Runtime allowlist.
- Security limits: fixed HTTPS endpoint; query length at most 500 characters; Mwmbl client limits result count, response bytes, timeout, and request rate; only HTTPS result links survive normalization; result payload is bounded to 64 KiB before returning to MCP; no arbitrary URL fetch or page scraping; upstream error details are not exposed; tool results remain untrusted data.
- Network behavior: constructing the Mwmbl client and listing tools makes no request. A network request occurs only when `qx_web_search` is explicitly called. No Android INTERNET permission or WebView CSP change is part of this phase.
- Files changed: `integrations/mcp-server/src/ai-web-search.js`, `integrations/mcp-server/src/ai-assistant-mcp.js`, `integrations/mcp-server/src/mobile-stdio.js`, `integrations/mcp-server/src/ai-assistant-runtime.js`, `integrations/mcp-server/test/ai-assistant-mcp.test.js`, `integrations/mcp-server/test/mobile-stdio-ai-assistant.test.js`, `integrations/mcp-server/test/ai-assistant-runtime.test.js`, and this documentation.
- Tests added: trusted-host injection/advertisement, bounded query validation, signal forwarding, safe error envelopes, mobile tools/list exposure, runtime dispatch, and untrusted-result framing.
- Verification completed in the isolated Termux worktree at commit `47202ce391ad7275ba764ffdf6d31879bba7c46d` (short: `47202ce3`): focused Mwmbl/runtime/mobile coverage passed 33/33; the complete MCP suite passed 191/191 with 0 failures and 0 skips.
- Not done: no model/provider configured, no Android UI wiring, no APK build/install, no permission/CSP/configuration changes, no dependency installation, no paid service or quota.
- Live read-only verification (2026-12-21): a direct Mwmbl client call returned 8 normalized results; the real `mobile-stdio.js` process then handled an MCP `tools/call` for `qx_web_search` and returned `isError: false`, `resultCount: 8`, provider `mwmbl`, and `resultType: complete`. This confirms the Termux mobile-STDIO/MCP host path, not the installed Android app UI.
- Test-worktree state after verification: detached HEAD at `47202ce3`; no tracked file modifications; the only untracked item is the existing `integrations/mcp-server/node_modules` dependency symlink used to avoid installing packages. The original `~/ALI-QX` worktree was not modified by these tests.
- Not done: no model/provider configured, no Android UI wiring, no APK build/install, no Android INTERNET permission or WebView CSP/configuration changes, no dependency installation, no paid service or quota.
- Decision: the bounded Mwmbl MCP tool and Termux mobile-STDIO path are verified. Keep conversational model activation and Android UI integration separate and pending explicit design review/approval.


## Android MCP handshake guard — optional trusted web-search catalogue compatibility

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Implementation commits already present on main: `9c8aede770f741a78cf03a2b9ba4a1a09fd1cf4e` (guard change) and `00c9531619fc590fbc8018effc00c45bb50a65f7` (focused tests).
- Files changed by those implementation commits: `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpHandshakeGuards.java` and `applications/ali-qx-android/app/src/test/java/com/ali/qx/TermuxMcpHandshakeGuardsTest.java`.
- Behavior: permit only the exact `qx_web_search` name as an optional assistant tool; accept the previously approved exact assistant catalogue profiles with that optional entry; keep the separate read-only execution allowlist unchanged; reject any additional unapproved tool.
- Owner-run standalone Java verification in isolated worktree `~/ALI-QX-websearch-android-guard-test` at commit `00c95316`: compiled the guard source and a temporary standalone harness using `javac --release 21`; all 4 checks passed (approved catalogue profiles, exact assistant tool name, exclusion from read-only allowlist, and rejection of an unexpected tool). `GIT_PAGER=cat git diff --check` also passed.
- Test limitation: JUnit/Hamcrest jars were not available locally, so this was not an Android JUnit or Gradle test run. No Android build was attempted.
- Environment/cost: no package installation, dependency change, SDK installation, or permanent Git configuration change.
- APK/build/install status: no APK built or installed.
- Security/configuration status: no provider activation, Android INTERNET permission, WebView CSP, or other Android network configuration change.
- Decision: record the standalone guard verification as passed. Continue Android integration only within the approved bounded search scope; any provider activation, network permission, or APK installation remains separate and requires explicit approval.


## Android assistant-path read-only integration review

- Date: 2026-12-21.
- Review target: current `main` after `a734102d6c3fd08741d7225b625894b920240139`; review was read-only.
- Files inspected: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`, `TermuxMcpClient.kt`, `TermuxMcpHandshakeGuards.java`, `TermuxMcpTransportGuards.java`, and `app/src/main/AndroidManifest.xml`; recursive Android source tree also checked for assistant/chat/search implementation files.
- Confirmed: `TermuxMcpClient.discoverToolsBlocking()` performs protocol discovery, validates server identity, reads `tools/list`, and validates the exact approved catalogue. `callAssistantTool()` applies the assistant-only native allowlist; `callReadOnlyTool()` applies the separate read-only allowlist.
- Confirmed: the optional exact `qx_web_search` tool can pass the native assistant name/catalogue guards, while it remains excluded from the read-only allowlist.
- Current UI gap: `MainActivity` has generic `runMcpAssistantTool()` dispatch and existing purpose-specific MCP controls, but no dedicated assistant/chat/search screen or direct `qx_web_search` UI entry was found. The Android source tree contains no separate assistant/chat/search implementation file.
- Network boundary: Android manifest still has no `android.permission.INTERNET`; WebView runtime remains local-only by the existing design. No manifest, CSP, or network setting was changed.
- No implementation, build, JUnit/Gradle test, APK build, or installation was performed during this review.
- Decision: native handshake compatibility is complete, but user-facing assistant integration is not yet implemented. Before coding, prepare and review a detailed Android-to-Termux assistant flow that keeps QX Core local, sends only explicit search queries to the bounded Mwmbl tool, keeps provider activation disabled, preserves human approval boundaries, and makes no Android network-permission/CSP changes unless separately approved.

## Phase 3 — explicit Android Mwmbl search UI

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Scope approved by owner: add a bounded, user-triggered Mwmbl search surface to the existing native QX Assistant screen, using the already-approved `qx_web_search` Termux MCP tool.
- Implementation: added an Arabic search field (maximum 500 characters), explicit Search button, progress/error/empty states, and up to eight result cards with title, snippet, and an explicit open-link action.
- Invocation boundary: no request is sent while rendering or typing. Search runs only after the user taps Search, only after the exact `qx_web_search` tool has been discovered in the validated MCP catalogue, and only through the existing assistant-tool client.
- Result handling: requires structured content identifying provider `mwmbl`; caps displayed results and text lengths; accepts only HTTPS links with a host and no embedded user information; revalidates links before opening. Search requests share the existing MCP in-flight guard to prevent overlapping assistant operations.
- Files changed: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt` and this work log.
- Implementation commits on `main`: `e7c8302a3abe029daf9da76b1ce97c0d9441bbd1` (UI and invocation), `52a5da92de22a0aedf53605c72b5d68fcf632aa2` (contain malformed response handling), `0c1185b9fd5b5ba63acbb0c53f4b63e25c903020` (serialize MCP calls).
- Validation status: source review and GitHub content checks only so far. Android Gradle/JUnit tests, APK build, and device UI verification have not yet been run for this change; do not treat the feature as build-verified or device-verified.
- Not changed: Android manifest or INTERNET permission, WebView CSP/settings, Termux MCP server, QX Core, model/provider configuration, W3, dependencies, paid services/quota, or Netlify.
- APK/install status: no APK built or installed.
- Decision: implementation is committed directly to `main`; no merge is required. Next step is to run the existing Android validation in the owner's Termux environment, then review the actual test output before closing this phase.


## Phase 3 — final automated verification and closeout

- Date: 2026-12-21.
- Final Android workflow: run `50742850098` (run #412), associated with implementation commit `0c1185b9fd5b5ba63acbb0c53f4b63e25c903020`, completed with conclusion `success`.
- All 14 substantive workflow steps completed successfully, including QX Core synchronization, browser-runtime verification, embedded JavaScript syntax check, Android host compilation, and Android local unit tests. Detailed test report and XML reports were published/uploaded.
- Android compilation was explicitly performed without packaging an APK. No APK was built, signed, installed, or tested on-device in this phase.
- Web Persistence workflow: run `50742866763` (run #778), associated with documentation commit `92ec6d0cb58e424d4c2d1747ce5ef502478d3f6d`, completed with conclusion `success`; QX Core and Web Persistence validation passed (762/762 QX Core tests and 55/55 Web Persistence tests, as reported by the workflow).
- Final scope remains limited to the approved native Android Mwmbl search UI and its work-log record. No provider activation, new permissions/CSP changes, dependency installation, paid services/quota, W3, Netlify, or unrelated project paths were changed.
- Repository state: implementation and documentation commits are directly on `main`; no merge commit is needed. The phase is closed for automated validation. Device UI validation and any APK build/install remain separate and were not performed.
- Decision: accept Phase 3 as implementation- and CI-verified; retain the no-APK/no-install boundary. Next work should be a separate owner-approved phase, not an automatic expansion of this feature.


## Phase 4 — bounded Mwmbl response streaming

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Approved scope: harden the already-approved anonymous Mwmbl search response handling; no provider activation or expansion to other network services.
- Implementation commit: `4824d6d7899551e85970836847b9a8bfe6c2fda0` — `integrations/mcp-server/src/ai-web-search.js`.
- Regression-test commit: `b123022f84ea0933ed90d3387b8caa44a3ab3546` — `integrations/mcp-server/test/ai-web-search.test.js`.
- Behavior: enforce the 1 MiB response-byte ceiling while streaming, reject oversized declared Content-Length before reading, cancel the response body on oversize and non-success HTTP responses, require a readable stream, and reject invalid UTF-8 rather than silently replacing malformed bytes. Existing endpoint, query limits, result validation, timeout, and rate-limit boundaries remain unchanged.
- Focused validation in detached worktree `~/ALI-QX-mwmbl-validation`: 12/12 Mwmbl tests passed, including proof that over-limit streaming stops after the second chunk and cancels the body, and that oversized Content-Length is rejected before any body read.
- Full MCP validation: after installing the already-declared package dependencies in the isolated `integrations/mcp-server` worktree only, `npm test` passed 194/194, 0 failures, 0 skipped (Node.js 26.15.1; duration 10.69 seconds).
- Environment note: the initial detached worktree lacked its nested MCP dependencies; the root install alone did not install this package's dependencies. The package's existing `jose@6.3.1` and MCP dependencies were installed locally under the isolated worktree with install scripts disabled and package-lock writing disabled. No tracked dependency manifest or lockfile was changed; the original `~/ALI-QX` worktree was not modified.
- No APK build/sign/install, Android configuration change, provider activation, paid service/quota, Netlify/W3 change, or unrelated project modification.
- Decision: accept the bounded-streaming fix as locally verified. Both commits are directly on `main`; no merge is required. Keep this phase limited to Mwmbl response safety.


## Phase 5 — local Android ↔ Termux assistant conversation bridge

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Approved policy: fully local by default; no conversation text is sent to an external provider automatically; enabling any external provider requires separate explicit consent; enabling it does not retroactively send prior messages; the user can return to local-only mode.
- Implementation baseline: `a867ac1c10191e0bfe1f7ee97a8a2b98edf73ac9` — bounded Android conversation context, navigation preservation, local Termux MCP assistant request handling, and runtime behavior that clearly reports when no provider is enabled. No provider was configured or activated.
- Android compile correction: `68a7e01016db3cef0b0ef6a5b4ec2e837491d23f` — add the missing `org.json.JSONArray` import in `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt`, required by the conversation payload parser.
- Local tests in detached worktree `~/ALI-QX-mwmbl-validation`: MCP suite 196/196 passed (0 failures, 0 skipped); QX Core suite 762/762 passed (0 failures, 0 skipped). Worktree was fast-forwarded to `a867ac1c`; original `~/ALI-QX` worktree and its pre-existing local changes were not modified.
- Android Workbench Verification: run `50747195060` completed successfully on `68a7e010`. Gradle QX Core synchronization succeeded; `:app:compileDebugKotlin` succeeded; Android local unit tests: 129, failures 0, errors 0, skipped 0. No APK was packaged.
- Web Persistence workflow: run `50747195085` completed successfully on `68a7e010`; QX Core tests, static web build, and Web Persistence tests all passed.
- No provider activation, external conversation transmission, credential setup, paid service/quota, dependency installation in the original worktree, APK build/install, W3, Netlify, or unrelated project change.
- Decision: accept the local transport implementation and automated verification. The assistant does not generate natural-language answers while no model provider is enabled; it reports this state explicitly. Provider selection, secret storage, and any external data-sharing consent remain separate future design/approval steps.

## Phase 6 — neutral AI provider bridge specification

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Owner decision: QX Core remains provider-neutral; Groq and every other provider are optional, replaceable, and subordinate to QX policy.
- Specification committed: `docs/QX-NEUTRAL-AI-PROVIDER-BRIDGE-SPEC.md`, commit `84fcf53658cfcfe4a0e376389f84a7b1aa77e88b`.
- The specification defines architecture, provider adapter contract, local bridge envelope and operations, data boundaries, Android Keystore credential custody, per-request consent, resource limits, isolation rules, acceptance tests, and staged phases A–F.
- Explicit non-authorization: no provider selection/activation, credential entry, external network request, Android INTERNET permission, APK build, or installation.
- Phase A is the only next implementation scope: local protocol contract and validation/tests using fixtures and in-memory test doubles. No secrets, provider registration, live network, or provider execution.
- No implementation or tests are claimed by this documentation entry.

## Phase A — local assistant bridge protocol contract

- Date: 2026-12-21.
- Scope: local-only protocol definition and validation. No provider registration, credentials, network calls, INTERNET permission, or APK work.
- Node protocol validator: `integrations/mcp-server/src/ai-assistant-bridge-protocol.js`.
- Node regression tests: `integrations/mcp-server/test/ai-assistant-bridge-protocol.test.js`.
- Android protocol validator: `applications/ali-qx-android/app/src/main/java/com/ali/qx/AssistantBridgeProtocol.kt`.
- Android regression tests: `applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantBridgeProtocolTest.kt`.
- Contract: `qx-assistant-bridge-v1`; operations `prepare`, `provider_request`, `provider_response`, `cancel`, and `status`; request IDs are bounded; envelope ceiling 128 KiB; up to 40 user/assistant messages of at most 20,000 characters; provider response ceiling 1 MiB; timeout ceiling 60 seconds; provider request proposal binds the approved payload with SHA-256 digest.
- Fail-closed validation rejects unknown protocol/operation/fields, credential-bearing fields, system messages, invalid limits, oversized data, and digest mismatch.
- Commits: specification `84fcf53658cfcfe4a0e376389f84a7b1aa77e88b`; work-log entry `9bf137adb17562469400615be4a7a2af6ba1636c`; Node protocol `aba9a36d131a213ccc491a8200f0f02feb64b329`; Node tests `b6d7c7bb286da25058305420503aeeae580fad62`; Android validator `3e8ad86df5e689ddbba09c95fd9c0eae584c2def`; Android tests `1bb1f101858b86f601cc0148c2f47684152a9b74`.
- Validation status: source and tests committed; runtime test execution is pending. Do not mark Phase A complete until focused Node tests, full MCP tests, Android compile, and Android local unit tests pass.
- Not implemented in Phase A: pending-request session manager, Android-to-Termux exchange wiring, Android Keystore, provider broker, outbound HTTP, provider registration, model selection, or live provider.


## Phase A — Android JVM test runtime correction

- Date: 2026-12-21.
- Cause: the Android Workbench run `50750126450` compiled the Android app successfully but its four `AssistantBridgeProtocolTest` cases failed before assertions because the local JVM test environment supplied the Android stub `org.json.JSONObject`, whose `put()` method is not implemented.
- Approved correction: added `testImplementation("org.json:json:20240303")` to `applications/ali-qx-android/app/build.gradle.kts`. This is a free test-scope-only implementation; it does not enter the application runtime or APK dependency graph.
- Commit: `5693d68540c489dc768d9a8d99dfd182a488cde0`.
- No production source, protocol contract, Android permissions, provider configuration, credentials, network behavior, or runtime dependency was changed.
- Final validation: owner-run focused Node protocol tests passed; the complete MCP suite passed 212/212 (0 failures, 0 skipped).
- Android Workbench run #420, ID `50750733725`, on implementation commit `5693d68540c489dc768d9a8d99dfd182a488cde0`: SUCCESS. QX Core asset synchronization, browser runtime, embedded JavaScript syntax, and Android host compilation all passed. Android local unit tests passed 133/133, including AssistantBridgeProtocol 4/4; 0 failures, 0 errors, 0 skipped.
- Android test report artifact: `17416082342`; all nine XML suites were inspected and independently summed to 133 tests with zero failures/errors/skips.
- Web Persistence run #804, ID `50750749155`, triggered by the work-log commit: SUCCESS. QX Core tests, static web build, and Web Persistence test suite all completed successfully.
- Closeout: Phase A is complete and verified. Commits are sequential on `main`; no merge is required.
- Explicitly not done: no APK packaging, signing, installation, or device install; no Android INTERNET permission; no provider registration/selection/activation; no credentials; no outbound provider request; no Keystore or broker yet.
- Next stage: Phase B — Android Keystore-backed credential custody and lifecycle tests only. It must not activate a provider or make network requests. The protocol validator is present in Android source, but end-to-end app/Termux bridge wiring is not yet implemented and must follow the approved staged design.
## Phase B — Android provider credential custody (implementation in validation)

- Date: 2026-12-21.
- Scope: add an Android app-private encrypted credential store only. No provider is selected or registered; no real credential is entered; no network request or Termux credential transfer is implemented.
- Implementation: `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderCredentialStore.kt` uses AES-256-GCM with a fresh 96-bit nonce, a 128-bit authentication tag, provider-ID-bound associated data, and an Android Keystore non-exportable AES key. Ciphertext is stored under the app-private `filesDir`; provider IDs are validated and hashed for filenames/key aliases.
- Lifecycle behavior: bounded credentials (8 KiB), atomic file replacement, strict envelope parsing, fail-closed behavior on missing/invalid Keystore keys or tampered ciphertext, preservation of corrupt ciphertext for diagnosis, and targeted deletion of one provider's ciphertext/key.
- Tests: `applications/ali-qx-android/app/src/test/java/com/ali/qx/AndroidProviderCredentialStoreTest.kt` adds eight JVM tests using an in-memory AES key-store test double. Tests cover encrypted-at-rest roundtrip, replacement with fresh nonce, invalid/oversized input, tamper detection, missing-key behavior, Keystore failure, targeted deletion, and corrupt-file preservation.
- Commits: implementation `96eef3610423c5179f26ca8fbbff24986a2a8078`; lifecycle/fail-closed corrections `7ea21400a6c01d3c55b6b0ba1b39300c80d77d53`, `0d6c703ee92f50e49db3b7ac6c35de34e0caee7a`, `7b692d94ec3aa74e5ed65fd2fc2d57bbabc53d01`; tests `f0e85c63791d26071af316a519e54c95f1ccfe46`.
- Existing protections preserved: Android manifest still has `android:allowBackup="false"`; no INTERNET permission, dependency, provider configuration, credential, or network code was added.
- Validation: Android Workbench run #425 (`50751614444`) is queued/pending; Web Persistence run #810 (`50751614414`) completed successfully. Do not mark Phase B complete until Android compilation and the full local unit-test report pass.
- Not yet verified: execution against the physical device's Android Keystore, StrongBox/TEE level, backup/restore behavior on device, UI integration, and end-to-end app/Termux bridge.
- APK status: no APK packaged, signed, installed, or tested on-device.
- Next step: finish CI validation and correct any evidenced failure before wiring this store into a credential-entry UI or moving to the outbound broker phase.


## Phase B — Android credential-store validation correction

- Date: 2026-12-21.
- Android Workbench run #425 (`50751614444`) completed with failure after successful QX Core synchronization, browser runtime verification, embedded JavaScript syntax check, and Android host compilation.
- Inspected the uploaded XML report artifact `17416133961`: 1 test failed in `AndroidProviderCredentialStoreTest.corruptEnvelopeIsRejectedAndPreserved`; the other 7 credential-store tests and all tests in the other suites passed.
- Root cause: `load()` used Kotlin `require` for the persisted envelope file-length invariant, causing malformed stored state to escape as `IllegalArgumentException`; the storage API and regression test expect corrupt persisted state to fail as `IllegalStateException`.
- Correction committed directly on `main`: `6dcf7e921410f222312863ec30d70a9008d45c6d`. Changed only the persisted-file invariant from `require` to `check`, preserving fail-closed behavior and the original corrupt file without mutation.
- No production crypto algorithm, key custody, credential format, permissions, dependencies, provider configuration, network behavior, or UI was changed.
- Validation after correction: pending a fresh Android Workbench run. Phase B remains open until the focused credential-store tests and full Android unit suite pass.
- No APK packaging/signing/install, physical-device Keystore validation, provider activation, credential entry, or outbound network request.


## Phase B — Android provider credential custody (closed)

- Date: 2026-12-21.
- Final implementation commit: `6dcf7e921410f222312863ec30d70a9008d45c6d`; final source correction changes malformed persisted-envelope length handling to fail with `IllegalStateException` while preserving the corrupt file unchanged.
- Android Workbench run #426, ID `50753726469`, on `main` at `6dcf7e921410f222312863ec30d70a9008d45c6d`: SUCCESS. QX Core synchronization, browser runtime verification, embedded UI JavaScript syntax, Android host compilation, and Android local unit tests all passed.
- Inspected report artifact `17416829213` (10 XML suites): **141 tests, 0 failures, 0 errors, 0 skipped**. `AndroidProviderCredentialStoreTest` passed 8/8; `AssistantBridgeProtocolTest` passed 4/4; all pre-existing Android suites also passed.
- Web Persistence run #813, ID `50753741848`, triggered by this work-log update's predecessor commit: SUCCESS. QX Core tests, static web build, and Web Persistence suite all passed.
- Earlier Web Persistence run #812 (`50753726484`) was cancelled; the subsequent run #813 on the work-log commit completed successfully and is the recorded final result.
- Phase B acceptance status: implementation, Android compilation, full Android JVM unit suite, and cross-project Web Persistence validation passed. Phase B is closed.
- Validation limitation: the credential-store JVM tests use an in-memory AES key-store test double. No physical-device Android Keystore/TEE/StrongBox validation, backup/restore test, credential entry, or UI integration is claimed.
- Security boundary preserved: no provider registration/selection/activation, no real credential, no outbound request, no Android INTERNET permission, no Termux credential transfer, and no APK packaging/signing/install.
- Commits remain sequential on `main`; no merge is required.
- Next stage per the approved specification: Phase C — Android outbound broker and explicit per-request consent. Implement/test offline with injected fake transport first. Adding Android INTERNET permission or issuing any live request requires a separate explicit approval; no provider selection or credential entry is authorized by this phase closeout.


## Phase C — offline Android provider broker (validation pending)
- Date: 2026-12-21. Scope is local-only; no production HTTP transport or provider activation.
- Added `AndroidProviderBroker.kt`: validates request identity, provider/model, limits and SHA-256 digest; requires consent bound to the exact request ID/digest; reads the encrypted credential only after consent; passes it only to an injected transport; supports cancellation, response identity/UTF-8 byte checks, and redacted transport errors.
- Added `AndroidProviderBrokerTest.kt`: ten tests covering approval, denial, consent mismatch, stale digest, missing credential, cancellation, response bounds/identity, and error redaction.
- Commits: `c95997958de1a91d05a7051bf96dc191f5355c67`, `68cb352d24c336f83134788a4f41968461ddc005`, `98b8f067389f109a5ddd561a50165ca52a28a9fd`, `0d3404e21268fe1761c7301e07143739e575ab81`.
- Web Persistence #818 (`50756631463`) succeeded. Android Workbench #427 (`50756563370`) was still compiling; final-code run #430 (`50756631362`) was queued. Android compile and unit-test success are not yet claimed.
- Not implemented: native consent dialog, production HTTPS transport, credential/provider setup UI, or runtime bridge wiring. The injected transport has no network implementation.
- No INTERNET permission, live request, provider activation, real credential, Termux/MCP credential transfer, APK build/install, W3 or Netlify change. Commits are direct on `main`; no merge is required. Phase C remains open.


### Phase C — consent and credential wiring follow-up (2026-12-21)
- Android Workbench run #430 (`50756631362`) completed successfully on source commit `0d3404e21268fe1761c7301e07143739e575ab81`: QX Core sync, browser runtime, embedded JavaScript syntax, Android host compilation, and Android unit tests all passed. The downloaded JUnit XML artifact `17419275414` was inspected: **151 tests, 0 failures, 0 errors, 0 skipped**, including `AndroidProviderBrokerTest` 10/10.
- Added `AndroidProviderConsentDialog.kt`: native Arabic confirmation dialog that displays provider/model, request ID, timeout/response limits, data summary, and every outbound message exactly; only explicit acceptance returns a grant bound to the reviewed request ID and digest. Cancel, activity teardown, interruption, or 60-second timeout fail closed. It must be invoked from a worker thread.
- Added `AndroidProviderBrokerFactory.kt`: connects the broker credential loader to `AndroidProviderCredentialStore`; transport remains explicitly injected, with no implicit network implementation.
- Added `AndroidProviderBrokerSession.kt`: composes the native consent presenter, encrypted credential store factory, and injected transport behind one session API.
- Hardened consent-dialog timeout handling so a delayed UI callback cannot display a stale dialog after the consent wait has expired.
- Commits: consent dialog `9cec270958dc6538bec9e9732daad720d3620738`; credential-store factory `adbbecb52a89f023a2215c3cc1635699b3aa2760`; stale-dialog timeout guard `127cc9d3675190c9c159653e014b5ca5e3adc7df`; composed session `2de6e0cd7156838ea15071af9315d00a907b0664`.
- Final Android Workbench run #434 (`50757069889`) is validating the consent/factory/session additions. Runs #431–#433 were cancelled by newer sequential pushes; they are not treated as validation results. Web Persistence #823 (`50757069872`) succeeded.
- Not yet implemented: production HTTPS transport, runtime proposal/response wiring (Phase D), provider/model registration or selection, credential-entry UI, and live provider requests. No Android INTERNET permission, no live request, no real credential, no APK packaging/signing/install, and no W3/Netlify changes. Phase C remains open pending run #434 and separate owner approval for network permission/live transmission.


### Phase C — final offline validation (2026-12-21)
- Android Workbench run #434 (`50757069889`) completed successfully on the consent-dialog, credential-store factory, and broker-session source. All build/verification steps passed, including Android host compilation and Android local unit tests.
- Downloaded and inspected report artifact `17419550334`: 11 XML suites, **151 tests, 0 failures, 0 errors, 0 skipped**. `AndroidProviderBrokerTest` 10/10, `AndroidProviderCredentialStoreTest` 8/8, and `AssistantBridgeProtocolTest` 4/4.
- Web Persistence run #823 (`50757069872`) succeeded.
- Phase C offline coordinator/consent/credential-custody integration is validated. The production HTTPS transport portion remains intentionally unimplemented and deferred: no INTERNET permission, no live request, no provider selection/registration, and no credential-entry UI. This is a scoped offline closeout, not a claim that outbound networking is complete.
- The broker session is currently a tested composition API and is not yet invoked by `MainActivity` or the Termux assistant runtime. Phase D must connect the local runtime bridge to Android's broker while keeping the provider registry empty and external transmission disabled.
- No APK packaging/signing/install, physical-device Keystore/TEE validation, W3 or Netlify changes. Commits remain sequential on `main`; no merge is required.

 
## Phase D — local Android/Termux assistant bridge wiring (in validation)

- Date: 2026-12-21. Scope remains offline-only; provider registry stays empty and no external transmission is enabled.
- Android TermuxMcpClient.runAssistantConversation() now creates a unique qx-assistant-bridge-v1 prepare envelope, validates it locally, and sends it with the bounded conversation to Termux.
- Termux mobile-stdio.js validates the envelope, requires its messages to exactly match the assistant/run messages, and returns only protocol/request acknowledgement metadata (not the conversation content). Android rejects a response unless protocol, request ID, and acceptance status match.
- Added the response leg: Android submitAssistantBridgeResponse() accepts only a validated provider_response envelope and sends it through the dedicated local assistant/bridge JSON-RPC method. Termux validates the envelope and acknowledges its protocol/request/operation identity without logging or echoing response text.
- AndroidProviderBrokerSession now exposes dispatch(envelope) through AndroidProviderBridgeDispatcher, so a future, explicitly configured broker transport can process a validated provider proposal and produce the response envelope consumed by the local Termux response endpoint. No default transport is supplied.
- Node tests cover the prepare handshake, message mismatch rejection, response envelope acceptance, and rejection of unsupported response operations.
- Implementation commits: cb599b4069b58cd51e1c8a61adba3ddc426b3e2e, bb6671c3c5df8e94a2c9a999c3fdfed936e63dce, 2f3445e55ebc182260c26043cc33300e259a248a, cf94d1fb4e26634023e3cbfdf51b2c10b51e9fe6, 05d4959b9a90fea32221ba02ddcfddb114cce094, 180e2515594e8066a45996c06e523cf59afff746.
- Android Workbench run #439 (50759573976) and Web Persistence run #834 (50759573876) are pending/in progress at the time of this record; do not mark Phase D complete until their final results and Android XML reports are inspected.
- Current boundary: the local prepare/response protocol legs and broker dispatch API are connected and validated in source, but no provider proposal is generated by the current runtime because provider: null remains deliberate. The broker dispatch API is not yet invoked by MainActivity; end-to-end live model response handling remains unavailable until a provider is separately selected/configured and a production transport is separately authorized. No credential entry, provider registration/selection/activation, INTERNET permission, HTTPS transport, live request, APK packaging/signing/install, W3 or Netlify change.
- Commits are sequential on main; no merge is required.

 
### Phase D — local bridge Android validation results (2026-12-21)

- Android Workbench run #439 (50759573976), source commit 180e2515594e8066a45996c06e523cf59afff746: SUCCESS. QX Core synchronization, browser runtime, embedded JavaScript syntax, Android host compilation, and local unit tests all passed.
- Inspected Android test artifact 17419153624: 12 XML suites, **154 tests, 0 failures, 0 errors, 0 skipped**. AndroidProviderBridgeDispatcherTest passed 3/3; existing broker 10/10, credential store 8/8, and bridge protocol 4/4 also passed.
- Web Persistence run #835 (50759667833), triggered by the work-log commit: SUCCESS.
- Phase D remains in progress: Android↔Termux prepare handshake and provider_response validation/acknowledgement are implemented; the broker session exposes the dispatcher. The current assistant runtime still deliberately uses provider:null and does not produce provider_request proposals. MainActivity does not yet invoke the broker dispatch API, so no complete provider-response-to-chat flow is claimed.
- The full integrations/mcp-server npm test suite has not yet been rerun for the new mobile-stdio tests. Android Workbench does not run that package suite. It remains a validation item before Phase D closeout.
- No provider registration/selection/activation, credential entry, HTTPS transport, INTERNET permission, live request, APK packaging/signing/install, W3 or Netlify change. No merge required; commits are direct and sequential on main.


## Phase D — MCP full-suite validation (2026-12-21)

- Owner-run `npm test` in detached validation worktree `~/ALI-QX-mwmbl-validation`, fast-forwarded to `origin/main`: **215 passed, 0 failed, 0 cancelled, 0 skipped** (11.81 seconds).
- This confirms the complete MCP package suite, including the latest mobile-stdio prepare/response bridge tests.
- Phase D offline protocol and Android/MCP validation is closed. Functional limitation remains: runtime intentionally uses `provider: null`, produces no `provider_request`, MainActivity does not invoke broker dispatch, and Termux response endpoint acknowledges rather than appending a model response to chat. This is not a complete live model-response-to-chat feature.
- No provider registration/selection/activation, credentials, HTTPS transport, Android INTERNET permission, live request, APK packaging/signing/install, W3 or Netlify change. All code commits remain sequential on `main`; no merge is required.
- Next step: any end-to-end provider proposal/response consumption is a separate phase requiring implementation review and approval.


## Neutral AI response flow — design review and D1–D5 plan

- Date: 2026-12-21.
- Reviewed the current source on `main` at baseline commit `7ecb7976ea5ec07d2100e2098147b6a71e991d97`, including the neutral provider specification, bridge protocol, assistant runtime, mobile-stdio endpoints, Android bridge dispatcher/session, Termux client, and MainActivity.
- Confirmed: the current assistant runtime includes the MCP tool catalogue and tool-call loop; mobile-stdio deliberately injects `provider: null`; the response endpoint only validates and acknowledges; the Android conversation path does not invoke broker dispatch; and Termux runs each request in a separate process. These are source-review findings, not new test results.
- Added `docs/QX-NEUTRAL-AI-RESPONSE-FLOW-DESIGN.md`, defining the strict separation between local QX tools and remote text-only conversation, Android-owned durable pending state, stateless Termux continuation, response correlation/single-use rules, and a versioned v2 protocol plan while preserving v1.
- Defined D1–D5: isolated text-only runtime; versioned pending-request protocol; Android broker-to-conversation wiring using fake transport only; adversarial/regression validation; security review and closeout.
- Explicit exclusions: no provider selection/registration/activation, real credential, production HTTPS transport, live external request, INTERNET permission, paid service/quota/dependency, APK build/sign/install, W3 or Netlify change.
- Design document commit: `59671608cc916c509aa1824535c6bc6f02ddb714`.
- This work is documentation/design only. No source implementation changed and no tests were run during this review. Previously recorded validation remains MCP 215/215, Android 154/154, and Web Persistence successful.
- Decision: design direction approved; implementation not started. Next eligible phase is D1 only, with its own focused tests and commit on `main`. No merge is required for direct sequential commits.
# QX Intelligence Work Log

## Phase 1 — local assistant coordinator foundation

- Date: 2026-12-21.
- Repository: \`alisrm73/ALI-QX\`, branch \`main\`.
- Starting main commit inspected: \`15c0e3995327185d9f94bca2c9e034bbf3266613\`.
- Scope approved by owner: implement the first hybrid-QX intelligence phase; preserve existing files and work; no paid services, installations, or configuration changes without explicit approval.
- Implementation: provider-neutral assistant coordinator; explicit injected provider only; bounded JSON text protocol; read-only MCP allowlist; QX Core idea-analysis delegation; offline mock-provider tests.
- Security boundary: no default model/provider/endpoint/credentials; no direct network/filesystem/shell access; no project approval, repair execution, write, smart test, build start, artifact transfer, or connector tool callable by model output.
- Files: \`integrations/mcp-server/src/ai-assistant-runtime.js\`, \`integrations/mcp-server/test/ai-assistant-runtime.test.js\`, \`integrations/mcp-server/AI-ASSISTANT-RUNTIME.md\`, \`integrations/mcp-server/package.json\`, and this work log.
- Initial local validation: Node.js 22.16.0 isolated scratch harness; syntax checks passed and 12/12 mock-focused runtime tests passed. A thirteenth integration test was subsequently added for the real QX Core default dynamic import and passed in the Termux repository worktree (13/13 total).
- At initial commit time, the complete MCP suite and live services had not been run. Later owner-run verification is recorded in the verification update below. No live provider, live Mwmbl request, Android build, APK signing, installation, device UI test, or GitHub Actions was run.
- Cost/environment: no dependency installation, package upgrade, service activation, network request, CI workflow, or paid quota used.
- APK/build/install status: not part of Phase 1; no APK build or installation.
- Decision: retain the coordinator as an isolated Termux-side foundation. Next verification should run the focused test in the actual repository and separately exercise the default QX Core import before connecting Android UI.

- Follow-up coverage added: a direct test now exercises the default dynamic import of the real QX Core analyzeProjectIdea() and asserts the resulting model is only ready_for_review, with no approval and no persistence. This additional test is committed but awaits execution in the actual repository checkout.


## Verification update — Phase 1 and MCP baseline

- Date: 2026-12-21.
- Owner-run focused QX Assistant Runtime tests: 13/13 passed, including the default dynamic import of the real QX Core idea analyzer.
- Owner-run full MCP suite before web-search integration: 186/186 passed, 0 failed, 0 skipped. The isolated test worktree initially could not resolve the existing `jose@6.3.1` dependency; tests passed after linking its `node_modules` to the already-existing local dependency directory. No package installation or dependency change occurred.

## Phase 2 — trusted Mwmbl web-search tool

- Owner approval: 2026-12-21. Approved sending only explicit search-query text to the free anonymous Mwmbl HTTPS API.
- Implementation scope: expose `qx_web_search` only when a trusted search host is injected; instantiate the fixed Mwmbl client only in mobile AI-assistant mode; permit this exact tool through the QX Assistant Runtime allowlist.
- Security limits: fixed HTTPS endpoint; query length at most 500 characters; Mwmbl client limits result count, response bytes, timeout, and request rate; only HTTPS result links survive normalization; result payload is bounded to 64 KiB before returning to MCP; no arbitrary URL fetch or page scraping; upstream error details are not exposed; tool results remain untrusted data.
- Network behavior: constructing the Mwmbl client and listing tools makes no request. A network request occurs only when `qx_web_search` is explicitly called. No Android INTERNET permission or WebView CSP change is part of this phase.
- Files changed: `integrations/mcp-server/src/ai-web-search.js`, `integrations/mcp-server/src/ai-assistant-mcp.js`, `integrations/mcp-server/src/mobile-stdio.js`, `integrations/mcp-server/src/ai-assistant-runtime.js`, `integrations/mcp-server/test/ai-assistant-mcp.test.js`, `integrations/mcp-server/test/mobile-stdio-ai-assistant.test.js`, `integrations/mcp-server/test/ai-assistant-runtime.test.js`, and this documentation.
- Tests added: trusted-host injection/advertisement, bounded query validation, signal forwarding, safe error envelopes, mobile tools/list exposure, runtime dispatch, and untrusted-result framing.
- Verification completed in the isolated Termux worktree at commit `47202ce391ad7275ba764ffdf6d31879bba7c46d` (short: `47202ce3`): focused Mwmbl/runtime/mobile coverage passed 33/33; the complete MCP suite passed 191/191 with 0 failures and 0 skips.
- Not done: no model/provider configured, no Android UI wiring, no APK build/install, no permission/CSP/configuration changes, no dependency installation, no paid service or quota.
- Live read-only verification (2026-12-21): a direct Mwmbl client call returned 8 normalized results; the real `mobile-stdio.js` process then handled an MCP `tools/call` for `qx_web_search` and returned `isError: false`, `resultCount: 8`, provider `mwmbl`, and `resultType: complete`. This confirms the Termux mobile-STDIO/MCP host path, not the installed Android app UI.
- Test-worktree state after verification: detached HEAD at `47202ce3`; no tracked file modifications; the only untracked item is the existing `integrations/mcp-server/node_modules` dependency symlink used to avoid installing packages. The original `~/ALI-QX` worktree was not modified by these tests.
- Not done: no model/provider configured, no Android UI wiring, no APK build/install, no Android INTERNET permission or WebView CSP/configuration changes, no dependency installation, no paid service or quota.
- Decision: the bounded Mwmbl MCP tool and Termux mobile-STDIO path are verified. Keep conversational model activation and Android UI integration separate and pending explicit design review/approval.


## Android MCP handshake guard — optional trusted web-search catalogue compatibility

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Implementation commits already present on main: `9c8aede770f741a78cf03a2b9ba4a1a09fd1cf4e` (guard change) and `00c9531619fc590fbc8018effc00c45bb50a65f7` (focused tests).
- Files changed by those implementation commits: `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpHandshakeGuards.java` and `applications/ali-qx-android/app/src/test/java/com/ali/qx/TermuxMcpHandshakeGuardsTest.java`.
- Behavior: permit only the exact `qx_web_search` name as an optional assistant tool; accept the previously approved exact assistant catalogue profiles with that optional entry; keep the separate read-only execution allowlist unchanged; reject any additional unapproved tool.
- Owner-run standalone Java verification in isolated worktree `~/ALI-QX-websearch-android-guard-test` at commit `00c95316`: compiled the guard source and a temporary standalone harness using `javac --release 21`; all 4 checks passed (approved catalogue profiles, exact assistant tool name, exclusion from read-only allowlist, and rejection of an unexpected tool). `GIT_PAGER=cat git diff --check` also passed.
- Test limitation: JUnit/Hamcrest jars were not available locally, so this was not an Android JUnit or Gradle test run. No Android build was attempted.
- Environment/cost: no package installation, dependency change, SDK installation, or permanent Git configuration change.
- APK/build/install status: no APK built or installed.
- Security/configuration status: no provider activation, Android INTERNET permission, WebView CSP, or other Android network configuration change.
- Decision: record the standalone guard verification as passed. Continue Android integration only within the approved bounded search scope; any provider activation, network permission, or APK installation remains separate and requires explicit approval.


## Android assistant-path read-only integration review

- Date: 2026-12-21.
- Review target: current `main` after `a734102d6c3fd08741d7225b625894b920240139`; review was read-only.
- Files inspected: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`, `TermuxMcpClient.kt`, `TermuxMcpHandshakeGuards.java`, `TermuxMcpTransportGuards.java`, and `app/src/main/AndroidManifest.xml`; recursive Android source tree also checked for assistant/chat/search implementation files.
- Confirmed: `TermuxMcpClient.discoverToolsBlocking()` performs protocol discovery, validates server identity, reads `tools/list`, and validates the exact approved catalogue. `callAssistantTool()` applies the assistant-only native allowlist; `callReadOnlyTool()` applies the separate read-only allowlist.
- Confirmed: the optional exact `qx_web_search` tool can pass the native assistant name/catalogue guards, while it remains excluded from the read-only allowlist.
- Current UI gap: `MainActivity` has generic `runMcpAssistantTool()` dispatch and existing purpose-specific MCP controls, but no dedicated assistant/chat/search screen or direct `qx_web_search` UI entry was found. The Android source tree contains no separate assistant/chat/search implementation file.
- Network boundary: Android manifest still has no `android.permission.INTERNET`; WebView runtime remains local-only by the existing design. No manifest, CSP, or network setting was changed.
- No implementation, build, JUnit/Gradle test, APK build, or installation was performed during this review.
- Decision: native handshake compatibility is complete, but user-facing assistant integration is not yet implemented. Before coding, prepare and review a detailed Android-to-Termux assistant flow that keeps QX Core local, sends only explicit search queries to the bounded Mwmbl tool, keeps provider activation disabled, preserves human approval boundaries, and makes no Android network-permission/CSP changes unless separately approved.

## Phase 3 — explicit Android Mwmbl search UI

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Scope approved by owner: add a bounded, user-triggered Mwmbl search surface to the existing native QX Assistant screen, using the already-approved `qx_web_search` Termux MCP tool.
- Implementation: added an Arabic search field (maximum 500 characters), explicit Search button, progress/error/empty states, and up to eight result cards with title, snippet, and an explicit open-link action.
- Invocation boundary: no request is sent while rendering or typing. Search runs only after the user taps Search, only after the exact `qx_web_search` tool has been discovered in the validated MCP catalogue, and only through the existing assistant-tool client.
- Result handling: requires structured content identifying provider `mwmbl`; caps displayed results and text lengths; accepts only HTTPS links with a host and no embedded user information; revalidates links before opening. Search requests share the existing MCP in-flight guard to prevent overlapping assistant operations.
- Files changed: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt` and this work log.
- Implementation commits on `main`: `e7c8302a3abe029daf9da76b1ce97c0d9441bbd1` (UI and invocation), `52a5da92de22a0aedf53605c72b5d68fcf632aa2` (contain malformed response handling), `0c1185b9fd5b5ba63acbb0c53f4b63e25c903020` (serialize MCP calls).
- Validation status: source review and GitHub content checks only so far. Android Gradle/JUnit tests, APK build, and device UI verification have not yet been run for this change; do not treat the feature as build-verified or device-verified.
- Not changed: Android manifest or INTERNET permission, WebView CSP/settings, Termux MCP server, QX Core, model/provider configuration, W3, dependencies, paid services/quota, or Netlify.
- APK/install status: no APK built or installed.
- Decision: implementation is committed directly to `main`; no merge is required. Next step is to run the existing Android validation in the owner's Termux environment, then review the actual test output before closing this phase.


## Phase 3 — final automated verification and closeout

- Date: 2026-12-21.
- Final Android workflow: run `50742850098` (run #412), associated with implementation commit `0c1185b9fd5b5ba63acbb0c53f4b63e25c903020`, completed with conclusion `success`.
- All 14 substantive workflow steps completed successfully, including QX Core synchronization, browser-runtime verification, embedded JavaScript syntax check, Android host compilation, and Android local unit tests. Detailed test report and XML reports were published/uploaded.
- Android compilation was explicitly performed without packaging an APK. No APK was built, signed, installed, or tested on-device in this phase.
- Web Persistence workflow: run `50742866763` (run #778), associated with documentation commit `92ec6d0cb58e424d4c2d1747ce5ef502478d3f6d`, completed with conclusion `success`; QX Core and Web Persistence validation passed (762/762 QX Core tests and 55/55 Web Persistence tests, as reported by the workflow).
- Final scope remains limited to the approved native Android Mwmbl search UI and its work-log record. No provider activation, new permissions/CSP changes, dependency installation, paid services/quota, W3, Netlify, or unrelated project paths were changed.
- Repository state: implementation and documentation commits are directly on `main`; no merge commit is needed. The phase is closed for automated validation. Device UI validation and any APK build/install remain separate and were not performed.
- Decision: accept Phase 3 as implementation- and CI-verified; retain the no-APK/no-install boundary. Next work should be a separate owner-approved phase, not an automatic expansion of this feature.


## Phase 4 — bounded Mwmbl response streaming

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Approved scope: harden the already-approved anonymous Mwmbl search response handling; no provider activation or expansion to other network services.
- Implementation commit: `4824d6d7899551e85970836847b9a8bfe6c2fda0` — `integrations/mcp-server/src/ai-web-search.js`.
- Regression-test commit: `b123022f84ea0933ed90d3387b8caa44a3ab3546` — `integrations/mcp-server/test/ai-web-search.test.js`.
- Behavior: enforce the 1 MiB response-byte ceiling while streaming, reject oversized declared Content-Length before reading, cancel the response body on oversize and non-success HTTP responses, require a readable stream, and reject invalid UTF-8 rather than silently replacing malformed bytes. Existing endpoint, query limits, result validation, timeout, and rate-limit boundaries remain unchanged.
- Focused validation in detached worktree `~/ALI-QX-mwmbl-validation`: 12/12 Mwmbl tests passed, including proof that over-limit streaming stops after the second chunk and cancels the body, and that oversized Content-Length is rejected before any body read.
- Full MCP validation: after installing the already-declared package dependencies in the isolated `integrations/mcp-server` worktree only, `npm test` passed 194/194, 0 failures, 0 skipped (Node.js 26.15.1; duration 10.69 seconds).
- Environment note: the initial detached worktree lacked its nested MCP dependencies; the root install alone did not install this package's dependencies. The package's existing `jose@6.3.1` and MCP dependencies were installed locally under the isolated worktree with install scripts disabled and package-lock writing disabled. No tracked dependency manifest or lockfile was changed; the original `~/ALI-QX` worktree was not modified.
- No APK build/sign/install, Android configuration change, provider activation, paid service/quota, Netlify/W3 change, or unrelated project modification.
- Decision: accept the bounded-streaming fix as locally verified. Both commits are directly on `main`; no merge is required. Keep this phase limited to Mwmbl response safety.


## Phase 5 — local Android ↔ Termux assistant conversation bridge

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Approved policy: fully local by default; no conversation text is sent to an external provider automatically; enabling any external provider requires separate explicit consent; enabling it does not retroactively send prior messages; the user can return to local-only mode.
- Implementation baseline: `a867ac1c10191e0bfe1f7ee97a8a2b98edf73ac9` — bounded Android conversation context, navigation preservation, local Termux MCP assistant request handling, and runtime behavior that clearly reports when no provider is enabled. No provider was configured or activated.
- Android compile correction: `68a7e01016db3cef0b0ef6a5b4ec2e837491d23f` — add the missing `org.json.JSONArray` import in `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt`, required by the conversation payload parser.
- Local tests in detached worktree `~/ALI-QX-mwmbl-validation`: MCP suite 196/196 passed (0 failures, 0 skipped); QX Core suite 762/762 passed (0 failures, 0 skipped). Worktree was fast-forwarded to `a867ac1c`; original `~/ALI-QX` worktree and its pre-existing local changes were not modified.
- Android Workbench Verification: run `50747195060` completed successfully on `68a7e010`. Gradle QX Core synchronization succeeded; `:app:compileDebugKotlin` succeeded; Android local unit tests: 129, failures 0, errors 0, skipped 0. No APK was packaged.
- Web Persistence workflow: run `50747195085` completed successfully on `68a7e010`; QX Core tests, static web build, and Web Persistence tests all passed.
- No provider activation, external conversation transmission, credential setup, paid service/quota, dependency installation in the original worktree, APK build/install, W3, Netlify, or unrelated project change.
- Decision: accept the local transport implementation and automated verification. The assistant does not generate natural-language answers while no model provider is enabled; it reports this state explicitly. Provider selection, secret storage, and any external data-sharing consent remain separate future design/approval steps.

## Phase 6 — neutral AI provider bridge specification

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`, branch `main`.
- Owner decision: QX Core remains provider-neutral; Groq and every other provider are optional, replaceable, and subordinate to QX policy.
- Specification committed: `docs/QX-NEUTRAL-AI-PROVIDER-BRIDGE-SPEC.md`, commit `84fcf53658cfcfe4a0e376389f84a7b1aa77e88b`.
- The specification defines architecture, provider adapter contract, local bridge envelope and operations, data boundaries, Android Keystore credential custody, per-request consent, resource limits, isolation rules, acceptance tests, and staged phases A–F.
- Explicit non-authorization: no provider selection/activation, credential entry, external network request, Android INTERNET permission, APK build, or installation.
- Phase A is the only next implementation scope: local protocol contract and validation/tests using fixtures and in-memory test doubles. No secrets, provider registration, live network, or provider execution.
- No implementation or tests are claimed by this documentation entry.

## Phase A — local assistant bridge protocol contract

- Date: 2026-12-21.
- Scope: local-only protocol definition and validation. No provider registration, credentials, network calls, INTERNET permission, or APK work.
- Node protocol validator: `integrations/mcp-server/src/ai-assistant-bridge-protocol.js`.
- Node regression tests: `integrations/mcp-server/test/ai-assistant-bridge-protocol.test.js`.
- Android protocol validator: `applications/ali-qx-android/app/src/main/java/com/ali/qx/AssistantBridgeProtocol.kt`.
- Android regression tests: `applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantBridgeProtocolTest.kt`.
- Contract: `qx-assistant-bridge-v1`; operations `prepare`, `provider_request`, `provider_response`, `cancel`, and `status`; request IDs are bounded; envelope ceiling 128 KiB; up to 40 user/assistant messages of at most 20,000 characters; provider response ceiling 1 MiB; timeout ceiling 60 seconds; provider request proposal binds the approved payload with SHA-256 digest.
- Fail-closed validation rejects unknown protocol/operation/fields, credential-bearing fields, system messages, invalid limits, oversized data, and digest mismatch.
- Commits: specification `84fcf53658cfcfe4a0e376389f84a7b1aa77e88b`; work-log entry `9bf137adb17562469400615be4a7a2af6ba1636c`; Node protocol `aba9a36d131a213ccc491a8200f0f02feb64b329`; Node tests `b6d7c7bb286da25058305420503aeeae580fad62`; Android validator `3e8ad86df5e689ddbba09c95fd9c0eae584c2def`; Android tests `1bb1f101858b86f601cc0148c2f47684152a9b74`.
- Validation status: source and tests committed; runtime test execution is pending. Do not mark Phase A complete until focused Node tests, full MCP tests, Android compile, and Android local unit tests pass.
- Not implemented in Phase A: pending-request session manager, Android-to-Termux exchange wiring, Android Keystore, provider broker, outbound HTTP, provider registration, model selection, or live provider.


## Phase A — Android JVM test runtime correction

- Date: 2026-12-21.
- Cause: the Android Workbench run `50750126450` compiled the Android app successfully but its four `AssistantBridgeProtocolTest` cases failed before assertions because the local JVM test environment supplied the Android stub `org.json.JSONObject`, whose `put()` method is not implemented.
- Approved correction: added `testImplementation("org.json:json:20240303")` to `applications/ali-qx-android/app/build.gradle.kts`. This is a free test-scope-only implementation; it does not enter the application runtime or APK dependency graph.
- Commit: `5693d68540c489dc768d9a8d99dfd182a488cde0`.
- No production source, protocol contract, Android permissions, provider configuration, credentials, network behavior, or runtime dependency was changed.
- Final validation: owner-run focused Node protocol tests passed; the complete MCP suite passed 212/212 (0 failures, 0 skipped).
- Android Workbench run #420, ID `50750733725`, on implementation commit `5693d68540c489dc768d9a8d99dfd182a488cde0`: SUCCESS. QX Core asset synchronization, browser runtime, embedded JavaScript syntax, and Android host compilation all passed. Android local unit tests passed 133/133, including AssistantBridgeProtocol 4/4; 0 failures, 0 errors, 0 skipped.
- Android test report artifact: `17416082342`; all nine XML suites were inspected and independently summed to 133 tests with zero failures/errors/skips.
- Web Persistence run #804, ID `50750749155`, triggered by the work-log commit: SUCCESS. QX Core tests, static web build, and Web Persistence test suite all completed successfully.
- Closeout: Phase A is complete and verified. Commits are sequential on `main`; no merge is required.
- Explicitly not done: no APK packaging, signing, installation, or device install; no Android INTERNET permission; no provider registration/selection/activation; no credentials; no outbound provider request; no Keystore or broker yet.
- Next stage: Phase B — Android Keystore-backed credential custody and lifecycle tests only. It must not activate a provider or make network requests. The protocol validator is present in Android source, but end-to-end app/Termux bridge wiring is not yet implemented and must follow the approved staged design.
## Phase B — Android provider credential custody (implementation in validation)

- Date: 2026-12-21.
- Scope: add an Android app-private encrypted credential store only. No provider is selected or registered; no real credential is entered; no network request or Termux credential transfer is implemented.
- Implementation: `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderCredentialStore.kt` uses AES-256-GCM with a fresh 96-bit nonce, a 128-bit authentication tag, provider-ID-bound associated data, and an Android Keystore non-exportable AES key. Ciphertext is stored under the app-private `filesDir`; provider IDs are validated and hashed for filenames/key aliases.
- Lifecycle behavior: bounded credentials (8 KiB), atomic file replacement, strict envelope parsing, fail-closed behavior on missing/invalid Keystore keys or tampered ciphertext, preservation of corrupt ciphertext for diagnosis, and targeted deletion of one provider's ciphertext/key.
- Tests: `applications/ali-qx-android/app/src/test/java/com/ali/qx/AndroidProviderCredentialStoreTest.kt` adds eight JVM tests using an in-memory AES key-store test double. Tests cover encrypted-at-rest roundtrip, replacement with fresh nonce, invalid/oversized input, tamper detection, missing-key behavior, Keystore failure, targeted deletion, and corrupt-file preservation.
- Commits: implementation `96eef3610423c5179f26ca8fbbff24986a2a8078`; lifecycle/fail-closed corrections `7ea21400a6c01d3c55b6b0ba1b39300c80d77d53`, `0d6c703ee92f50e49db3b7ac6c35de34e0caee7a`, `7b692d94ec3aa74e5ed65fd2fc2d57bbabc53d01`; tests `f0e85c63791d26071af316a519e54c95f1ccfe46`.
- Existing protections preserved: Android manifest still has `android:allowBackup="false"`; no INTERNET permission, dependency, provider configuration, credential, or network code was added.
- Validation: Android Workbench run #425 (`50751614444`) is queued/pending; Web Persistence run #810 (`50751614414`) completed successfully. Do not mark Phase B complete until Android compilation and the full local unit-test report pass.
- Not yet verified: execution against the physical device's Android Keystore, StrongBox/TEE level, backup/restore behavior on device, UI integration, and end-to-end app/Termux bridge.
- APK status: no APK packaged, signed, installed, or tested on-device.
- Next step: finish CI validation and correct any evidenced failure before wiring this store into a credential-entry UI or moving to the outbound broker phase.


## Phase B — Android credential-store validation correction

- Date: 2026-12-21.
- Android Workbench run #425 (`50751614444`) completed with failure after successful QX Core synchronization, browser runtime verification, embedded JavaScript syntax check, and Android host compilation.
- Inspected the uploaded XML report artifact `17416133961`: 1 test failed in `AndroidProviderCredentialStoreTest.corruptEnvelopeIsRejectedAndPreserved`; the other 7 credential-store tests and all tests in the other suites passed.
- Root cause: `load()` used Kotlin `require` for the persisted envelope file-length invariant, causing malformed stored state to escape as `IllegalArgumentException`; the storage API and regression test expect corrupt persisted state to fail as `IllegalStateException`.
- Correction committed directly on `main`: `6dcf7e921410f222312863ec30d70a9008d45c6d`. Changed only the persisted-file invariant from `require` to `check`, preserving fail-closed behavior and the original corrupt file without mutation.
- No production crypto algorithm, key custody, credential format, permissions, dependencies, provider configuration, network behavior, or UI was changed.
- Validation after correction: pending a fresh Android Workbench run. Phase B remains open until the focused credential-store tests and full Android unit suite pass.
- No APK packaging/signing/install, physical-device Keystore validation, provider activation, credential entry, or outbound network request.


## Phase B — Android provider credential custody (closed)

- Date: 2026-12-21.
- Final implementation commit: `6dcf7e921410f222312863ec30d70a9008d45c6d`; final source correction changes malformed persisted-envelope length handling to fail with `IllegalStateException` while preserving the corrupt file unchanged.
- Android Workbench run #426, ID `50753726469`, on `main` at `6dcf7e921410f222312863ec30d70a9008d45c6d`: SUCCESS. QX Core synchronization, browser runtime verification, embedded UI JavaScript syntax, Android host compilation, and Android local unit tests all passed.
- Inspected report artifact `17416829213` (10 XML suites): **141 tests, 0 failures, 0 errors, 0 skipped**. `AndroidProviderCredentialStoreTest` passed 8/8; `AssistantBridgeProtocolTest` passed 4/4; all pre-existing Android suites also passed.
- Web Persistence run #813, ID `50753741848`, triggered by this work-log update's predecessor commit: SUCCESS. QX Core tests, static web build, and Web Persistence suite all passed.
- Earlier Web Persistence run #812 (`50753726484`) was cancelled; the subsequent run #813 on the work-log commit completed successfully and is the recorded final result.
- Phase B acceptance status: implementation, Android compilation, full Android JVM unit suite, and cross-project Web Persistence validation passed. Phase B is closed.
- Validation limitation: the credential-store JVM tests use an in-memory AES key-store test double. No physical-device Android Keystore/TEE/StrongBox validation, backup/restore test, credential entry, or UI integration is claimed.
- Security boundary preserved: no provider registration/selection/activation, no real credential, no outbound request, no Android INTERNET permission, no Termux credential transfer, and no APK packaging/signing/install.
- Commits remain sequential on `main`; no merge is required.
- Next stage per the approved specification: Phase C — Android outbound broker and explicit per-request consent. Implement/test offline with injected fake transport first. Adding Android INTERNET permission or issuing any live request requires a separate explicit approval; no provider selection or credential entry is authorized by this phase closeout.


## Phase C — offline Android provider broker (validation pending)
- Date: 2026-12-21. Scope is local-only; no production HTTP transport or provider activation.
- Added `AndroidProviderBroker.kt`: validates request identity, provider/model, limits and SHA-256 digest; requires consent bound to the exact request ID/digest; reads the encrypted credential only after consent; passes it only to an injected transport; supports cancellation, response identity/UTF-8 byte checks, and redacted transport errors.
- Added `AndroidProviderBrokerTest.kt`: ten tests covering approval, denial, consent mismatch, stale digest, missing credential, cancellation, response bounds/identity, and error redaction.
- Commits: `c95997958de1a91d05a7051bf96dc191f5355c67`, `68cb352d24c336f83134788a4f41968461ddc005`, `98b8f067389f109a5ddd561a50165ca52a28a9fd`, `0d3404e21268fe1761c7301e07143739e575ab81`.
- Web Persistence #818 (`50756631463`) succeeded. Android Workbench #427 (`50756563370`) was still compiling; final-code run #430 (`50756631362`) was queued. Android compile and unit-test success are not yet claimed.
- Not implemented: native consent dialog, production HTTPS transport, credential/provider setup UI, or runtime bridge wiring. The injected transport has no network implementation.
- No INTERNET permission, live request, provider activation, real credential, Termux/MCP credential transfer, APK build/install, W3 or Netlify change. Commits are direct on `main`; no merge is required. Phase C remains open.


### Phase C — consent and credential wiring follow-up (2026-12-21)
- Android Workbench run #430 (`50756631362`) completed successfully on source commit `0d3404e21268fe1761c7301e07143739e575ab81`: QX Core sync, browser runtime, embedded JavaScript syntax, Android host compilation, and Android unit tests all passed. The downloaded JUnit XML artifact `17419275414` was inspected: **151 tests, 0 failures, 0 errors, 0 skipped**, including `AndroidProviderBrokerTest` 10/10.
- Added `AndroidProviderConsentDialog.kt`: native Arabic confirmation dialog that displays provider/model, request ID, timeout/response limits, data summary, and every outbound message exactly; only explicit acceptance returns a grant bound to the reviewed request ID and digest. Cancel, activity teardown, interruption, or 60-second timeout fail closed. It must be invoked from a worker thread.
- Added `AndroidProviderBrokerFactory.kt`: connects the broker credential loader to `AndroidProviderCredentialStore`; transport remains explicitly injected, with no implicit network implementation.
- Added `AndroidProviderBrokerSession.kt`: composes the native consent presenter, encrypted credential store factory, and injected transport behind one session API.
- Hardened consent-dialog timeout handling so a delayed UI callback cannot display a stale dialog after the consent wait has expired.
- Commits: consent dialog `9cec270958dc6538bec9e9732daad720d3620738`; credential-store factory `adbbecb52a89f023a2215c3cc1635699b3aa2760`; stale-dialog timeout guard `127cc9d3675190c9c159653e014b5ca5e3adc7df`; composed session `2de6e0cd7156838ea15071af9315d00a907b0664`.
- Final Android Workbench run #434 (`50757069889`) is validating the consent/factory/session additions. Runs #431–#433 were cancelled by newer sequential pushes; they are not treated as validation results. Web Persistence #823 (`50757069872`) succeeded.
- Not yet implemented: production HTTPS transport, runtime proposal/response wiring (Phase D), provider/model registration or selection, credential-entry UI, and live provider requests. No Android INTERNET permission, no live request, no real credential, no APK packaging/signing/install, and no W3/Netlify changes. Phase C remains open pending run #434 and separate owner approval for network permission/live transmission.


### Phase C — final offline validation (2026-12-21)
- Android Workbench run #434 (`50757069889`) completed successfully on the consent-dialog, credential-store factory, and broker-session source. All build/verification steps passed, including Android host compilation and Android local unit tests.
- Downloaded and inspected report artifact `17419550334`: 11 XML suites, **151 tests, 0 failures, 0 errors, 0 skipped**. `AndroidProviderBrokerTest` 10/10, `AndroidProviderCredentialStoreTest` 8/8, and `AssistantBridgeProtocolTest` 4/4.
- Web Persistence run #823 (`50757069872`) succeeded.
- Phase C offline coordinator/consent/credential-custody integration is validated. The production HTTPS transport portion remains intentionally unimplemented and deferred: no INTERNET permission, no live request, no provider selection/registration, and no credential-entry UI. This is a scoped offline closeout, not a claim that outbound networking is complete.
- The broker session is currently a tested composition API and is not yet invoked by `MainActivity` or the Termux assistant runtime. Phase D must connect the local runtime bridge to Android's broker while keeping the provider registry empty and external transmission disabled.
- No APK packaging/signing/install, physical-device Keystore/TEE validation, W3 or Netlify changes. Commits remain sequential on `main`; no merge is required.

 
## Phase D — local Android/Termux assistant bridge wiring (in validation)

- Date: 2026-12-21. Scope remains offline-only; provider registry stays empty and no external transmission is enabled.
- Android TermuxMcpClient.runAssistantConversation() now creates a unique qx-assistant-bridge-v1 prepare envelope, validates it locally, and sends it with the bounded conversation to Termux.
- Termux mobile-stdio.js validates the envelope, requires its messages to exactly match the assistant/run messages, and returns only protocol/request acknowledgement metadata (not the conversation content). Android rejects a response unless protocol, request ID, and acceptance status match.
- Added the response leg: Android submitAssistantBridgeResponse() accepts only a validated provider_response envelope and sends it through the dedicated local assistant/bridge JSON-RPC method. Termux validates the envelope and acknowledges its protocol/request/operation identity without logging or echoing response text.
- AndroidProviderBrokerSession now exposes dispatch(envelope) through AndroidProviderBridgeDispatcher, so a future, explicitly configured broker transport can process a validated provider proposal and produce the response envelope consumed by the local Termux response endpoint. No default transport is supplied.
- Node tests cover the prepare handshake, message mismatch rejection, response envelope acceptance, and rejection of unsupported response operations.
- Implementation commits: cb599b4069b58cd51e1c8a61adba3ddc426b3e2e, bb6671c3c5df8e94a2c9a999c3fdfed936e63dce, 2f3445e55ebc182260c26043cc33300e259a248a, cf94d1fb4e26634023e3cbfdf51b2c10b51e9fe6, 05d4959b9a90fea32221ba02ddcfddb114cce094, 180e2515594e8066a45996c06e523cf59afff746.
- Android Workbench run #439 (50759573976) and Web Persistence run #834 (50759573876) are pending/in progress at the time of this record; do not mark Phase D complete until their final results and Android XML reports are inspected.
- Current boundary: the local prepare/response protocol legs and broker dispatch API are connected and validated in source, but no provider proposal is generated by the current runtime because provider: null remains deliberate. The broker dispatch API is not yet invoked by MainActivity; end-to-end live model response handling remains unavailable until a provider is separately selected/configured and a production transport is separately authorized. No credential entry, provider registration/selection/activation, INTERNET permission, HTTPS transport, live request, APK packaging/signing/install, W3 or Netlify change.
- Commits are sequential on main; no merge is required.

 
### Phase D — local bridge Android validation results (2026-12-21)

- Android Workbench run #439 (50759573976), source commit 180e2515594e8066a45996c06e523cf59afff746: SUCCESS. QX Core synchronization, browser runtime, embedded JavaScript syntax, Android host compilation, and local unit tests all passed.
- Inspected Android test artifact 17419153624: 12 XML suites, **154 tests, 0 failures, 0 errors, 0 skipped**. AndroidProviderBridgeDispatcherTest passed 3/3; existing broker 10/10, credential store 8/8, and bridge protocol 4/4 also passed.
- Web Persistence run #835 (50759667833), triggered by the work-log commit: SUCCESS.
- Phase D remains in progress: Android↔Termux prepare handshake and provider_response validation/acknowledgement are implemented; the broker session exposes the dispatcher. The current assistant runtime still deliberately uses provider:null and does not produce provider_request proposals. MainActivity does not yet invoke the broker dispatch API, so no complete provider-response-to-chat flow is claimed.
- The full integrations/mcp-server npm test suite has not yet been rerun for the new mobile-stdio tests. Android Workbench does not run that package suite. It remains a validation item before Phase D closeout.
- No provider registration/selection/activation, credential entry, HTTPS transport, INTERNET permission, live request, APK packaging/signing/install, W3 or Netlify change. No merge required; commits are direct and sequential on main.


## Phase D — MCP full-suite validation (2026-12-21)

- Owner-run `npm test` in detached validation worktree `~/ALI-QX-mwmbl-validation`, fast-forwarded to `origin/main`: **215 passed, 0 failed, 0 cancelled, 0 skipped** (11.81 seconds).
- This confirms the complete MCP package suite, including the latest mobile-stdio prepare/response bridge tests.
- Phase D offline protocol and Android/MCP validation is closed. Functional limitation remains: runtime intentionally uses `provider: null`, produces no `provider_request`, MainActivity does not invoke broker dispatch, and Termux response endpoint acknowledges rather than appending a model response to chat. This is not a complete live model-response-to-chat feature.
- No provider registration/selection/activation, credentials, HTTPS transport, Android INTERNET permission, live request, APK packaging/signing/install, W3 or Netlify change. All code commits remain sequential on `main`; no merge is required.
- Next step: any end-to-end provider proposal/response consumption is a separate phase requiring implementation review and approval.


## Neutral AI response flow — design review and D1–D5 plan

- Date: 2026-12-21.
- Reviewed the current source on `main` at baseline commit `7ecb7976ea5ec07d2100e2098147b6a71e991d97`, including the neutral provider specification, bridge protocol, assistant runtime, mobile-stdio endpoints, Android bridge dispatcher/session, Termux client, and MainActivity.
- Confirmed: the current assistant runtime includes the MCP tool catalogue and tool-call loop; mobile-stdio deliberately injects `provider: null`; the response endpoint only validates and acknowledges; the Android conversation path does not invoke broker dispatch; and Termux runs each request in a separate process. These are source-review findings, not new test results.
- Added `docs/QX-NEUTRAL-AI-RESPONSE-FLOW-DESIGN.md`, defining the strict separation between local QX tools and remote text-only conversation, Android-owned durable pending state, stateless Termux continuation, response correlation/single-use rules, and a versioned v2 protocol plan while preserving v1.
- Defined D1–D5: isolated text-only runtime; versioned pending-request protocol; Android broker-to-conversation wiring using fake transport only; adversarial/regression validation; security review and closeout.
- Explicit exclusions: no provider selection/registration/activation, real credential, production HTTPS transport, live external request, INTERNET permission, paid service/quota/dependency, APK build/sign/install, W3 or Netlify change.
- Design document commit: `59671608cc916c509aa1824535c6bc6f02ddb714`.
- This work is documentation/design only. No source implementation changed and no tests were run during this review. Previously recorded validation remains MCP 215/215, Android 154/154, and Web Persistence successful.
- Decision: design direction approved; implementation not started. Next eligible phase is D1 only, with its own focused tests and commit on `main`. No merge is required for direct sequential commits.


## D1 — isolated text-only assistant runtime (validation pending)

- Date: 2026-12-21. Began D1 only, on `main`, following the owner-approved neutral response-flow design.
- Added `integrations/mcp-server/src/ai-assistant-text-runtime.js`: a standalone runtime with no MCP/provider/host-action dependencies; bounded proposal preparation; provider/model identity and limits validation; and plain-text-only response validation that rejects tool-call/function-call envelopes.
- Added `integrations/mcp-server/test/ai-assistant-text-runtime.test.js`: focused tests for isolation, input/UTF-8 bounds, allowed roles, provider/model/limits validation, plain-text acceptance, and tool-call-shaped output rejection.
- Added package export `./ai-assistant-text-runtime`.
- Commits: source `84e88d58196f1845f76aee96d8f44ea0f30f037c`; tests `32e04aa400bf008dca61068476408edc95a8665c`; package export `dac0725d3c3693755a46157dc5fe301a510becd9`; design status update `39db8e0574d973b18c3fe2fab1f156d64be8804d`.
- Tests have not yet been run in the owner validation environment. D1 remains open; no test success is claimed.
- Existing `ai-assistant-runtime.js` and local MCP tool path were not changed. No provider invocation, registration, activation, credentials, network transport, external request, INTERNET permission, paid dependency, APK build/install, W3 or Netlify change.
- Next: owner-run focused D1 tests and full `npm test` in the existing detached validation worktree after fast-forwarding it to `origin/main`. Fix only failures evidenced by test output, then record final results before closing D1.


## D1 — isolated text-only assistant runtime validation and closeout

- Date: 2026-12-21.
- Repository/branch: `alisrm73/ALI-QX`, `main`; validation checkout: detached worktree `~/ALI-QX-mwmbl-validation`, fast-forwarded to `origin/main` before running tests.
- Owner-run focused test: `node --test test/ai-assistant-text-runtime.test.js` passed. The command was chained with `&&` and proceeded to the full package test, confirming the focused test exited successfully.
- Owner-run full MCP package suite: **224 tests passed, 0 failed, 0 cancelled, 0 skipped**; duration 12,479.774 ms.
- The only correction after the first focused run was a test-fixture correction: the aggregate UTF-8-size test now uses seven individually valid 19,000-character Arabic messages, so it reaches the aggregate byte-limit assertion instead of failing the per-message character limit. Runtime source behavior was not changed by that correction. Fixture commit: `374bab7a2f0022d10ba5c49826da84d6ea3e9adb`.
- D1 implementation commits remain: runtime `84e88d58196f1845f76aee96d8f44ea0f30f037c`; tests `32e04aa400bf008dca61068476408edc95a8665c`; package export `dac0725d3c3693755a46157dc5fe301a510becd9`; fixture correction `374bab7a2f0022d10ba5c49826da84d6ea3e9adb`.
- D1 acceptance: separate text-only runtime, bounded proposal validation, plain-text response validation, tool-call-shaped output rejection, and focused/full MCP tests all passed. Existing local tool-enabled runtime was not changed.
- Security/cost boundary: no provider selected/registered/activated; no credential, provider invocation, transport, external request, Android INTERNET permission, paid dependency/quota, APK build/sign/install, W3 or Netlify change.
- Install state: no APK packaged, signed, or installed.
- Decision: **D1 closed**. D2 (versioned pending-request protocol) remains unstarted; do not begin it automatically. All commits are sequential on `main`; no merge is required.


## D2 — versioned pending-request protocol design prepared

- Date: 2026-12-21.
- Owner approved preparation/review of the D2 design only. This is not approval to implement D2.
- Reviewed the existing D1 text-only runtime, v1 bridge validator, assistant runtime, governing provider-bridge specification, and D1–D5 response-flow design on `main`.
- Added `docs/QX-NEUTRAL-AI-BRIDGE-V2-PROTOCOL-DESIGN.md`.
- Design commit: `e8b56ae494f894fe0cec8885b4b8e3762981b815`.
- The design defines a separate `qx-assistant-bridge-v2` protocol while preserving v1; exact operation payloads; 32-byte random request IDs; 128 KiB envelope and UTF-8 limits; fixed-order binary SHA-256 proposal/response framing; lifecycle states and immutable terminal states; replay/duplicate handling; cancellation races; single-use response consumption; expiry and clock rules; stable error codes; Node/Kotlin golden fixtures; and planned file boundaries.
- The design explicitly keeps Android as the durable pending-state authority and Termux stateless. It requires atomic completion/append or a durable idempotency receipt to prevent duplicate visible messages.
- No source code, tests, Android storage, runtime wiring, credentials, provider, transport, external network request, INTERNET permission, APK build/sign/install, paid dependency/quota, W3, or Netlify files were changed. No tests were run because this was a documentation-only design step.
- D1 remains closed with the previously recorded owner-run focused test and MCP suite 224/224.
- Decision: D2 design prepared for owner review. Implementation remains **not started and not authorized** until the owner confirms the explicit review decisions in section 12 of the design document.


## D2 — protocol implementation (validation pending)

- Date: 2026-12-21.
- Owner approved all six D2 design decisions: 120-second request lifetime; 32-byte random/43-character base64url request IDs; fixed-order binary digest framing; reject every duplicate request ID; invalidate pending requests on reboot; and exact-once conversation append. Offline/test-only scope also confirmed.
- Preserved the existing v1 Node and Kotlin protocol files unchanged.
- Added Node v2 protocol implementation `integrations/mcp-server/src/ai-assistant-bridge-v2-protocol.js` with strict v2 operation schemas, random request-ID generation, UTF-8/code-point and aggregate byte limits, fixed-order binary proposal/response frames, SHA-256 digests, duplicate-key-aware raw JSON parsing, expiry/clock checks, and pure lifecycle transition validation.
- Added Android Kotlin implementation `applications/ali-qx-android/app/src/main/java/com/ali/qx/AssistantBridgeV2Protocol.kt` with matching schema checks, secure request-ID generation, binary frames/digests, duplicate-key-aware raw JSON validation, expiry/clock checks, and lifecycle transition validation.
- Added one shared golden fixture at `applications/ali-qx-android/app/src/test/resources/assistant-bridge-v2-fixtures.json`; Node and Android tests both reference this same fixture.
- Added Node tests `integrations/mcp-server/test/ai-assistant-bridge-v2-protocol.test.js` and Android tests `applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantBridgeV2ProtocolTest.kt`.
- Exported the Node module as `@ali-qx/mcp-bridge/ai-assistant-bridge-v2-protocol`.
- Implementation commits so far: Node protocol `2d350b49e754287ff5e49b4a386534a9676d7496`; Kotlin protocol `df35c16f051237272e345551948619e100f73606`; shared fixture `04cef6d6ac809fc16925cf02f87a14425d5e3f89`; Node tests `be973f1fb1c3b080d0f6367d78c9ea3fb21db6c4`; Kotlin secure request ID `d14caf7b17d614f938a4d356db4f2dd4d9156aaa`; Android tests `85df278c5cd780750ca330c0f421c4f32736bc71`; package export `9147c4ebd2c07e394351fc6b994204387ec58ef5`; approved design update `75104859376dfc397e843e69cb0f792932530d86`.
- Validation is pending. Android Workbench run #443 (ID `50766266128`) was queued on an earlier implementation commit; Web Persistence #857 (ID `50766313014`) was queued. No Node or Android test pass is claimed yet.
- D2 does not implement a durable pending-request store, duplicate-ID persistence, reboot marker, atomic chat append, runtime routing, or provider transport; these remain D3 or later as designed. The D2 transition helper is pure validation only.
- No provider registration/selection/activation, credentials, HTTPS transport, external request, Android INTERNET permission, paid dependency/quota, APK build/sign/install, W3 or Netlify change.
- Next: inspect the latest Android and Web Persistence workflow outcomes, run the focused Node test and full MCP suite in the existing validation worktree if no automatic MCP test run is available, fix only evidenced failures, and then record final validation before closing D2.
- Follow-up validation on 2026-12-21: owner-run focused Node v2 protocol tests passed (12/12) and full MCP package suite passed (236/236, 0 failures/cancellations/skips).
- Android Workbench run #445 (ID 50766535798) completed with source compilation and QX/browser checks successful, but Android unit-test compilation failed because the duplicate-request-ID test had been placed outside AssistantBridgeV2ProtocolTest, leaving its fixture and helper references out of scope.
- Corrected the Kotlin test class boundary; the duplicate-request-ID replay/conflict test is now inside the class. Correction commit: c8fa0e2e08898500ee2cf96c58accc8ce21f8915.
- Android CI validation for the correction is still pending. D2 remains open; do not claim Android tests passed or begin D3 until a successful Android test run and final worklog closeout.


## D2 — Android validation and offline protocol closeout (2026-12-21)

- Android Workbench run ID `50767604446`, source commit `c8fa0e2e08898500ee2cf96c58accc8ce21f8915`: **SUCCESS**. All workflow steps passed, including QX Core synchronization, browser-compatible runtime verification, embedded JavaScript syntax, Android host compilation, and `:app:testDebugUnitTest`.
- Inspected the workflow job log and JUnit summary: **163 Android tests passed, 0 failures, 0 errors, 0 skipped**. `AssistantBridgeV2ProtocolTest` passed 10/10, including shared golden proposal/response frames and digests, duplicate JSON-key rejection, duplicate request-ID replay/conflict rejection, expiry/clock rollback, and lifecycle checks.
- Android test report artifact: `ALI-QX-Android-Unit-Test-Reports`, artifact ID `17423610887`; retained through 2026-12-28.
- Web Persistence run `50767604770` on the same corrected source commit `c8fa0e2e...`: **SUCCESS**.
- Together with the owner-run Node v2 focused tests 12/12 and full MCP package suite 236/236 recorded above, D2 offline protocol implementation and validation are **closed**.
- Scope remains offline/test-only. No provider registration/selection/activation, credential entry, HTTPS transport, external request, Android INTERNET permission, paid dependency/quota, APK build/sign/install, W3 or Netlify change. No device retest was performed or required for this CI closeout.
- D3 is a separate phase and is **not started**. It requires its own review/approval before implementation. Commits are sequential on `main`; no merge is required.


## D3 — detailed Android broker-to-conversation design (2026-12-21)

- Owner requested execution of the next approved step: finalize the D3 design document and record it on `main`; no source implementation was authorized.
- Reviewed the current D3 baseline on `main`: `AssistantConversationStore.kt` v1 single-file conversation persistence and its existing 8 KiB/message, 128 KiB conversation, and 100-message limits; current `MainActivity` V1 conversation route; V1-only `AndroidProviderBridgeDispatcher`; existing injected broker/consent composition; V2 protocol validator; and D1 isolated text-only runtime.
- Created `docs/QX-NEUTRAL-AI-D3-ANDROID-WIRING-DESIGN.md`, commit `61b5cefd3245e5d1e9320c783aafff0f10a9b003`.
- Updated `docs/QX-NEUTRAL-AI-RESPONSE-FLOW-DESIGN.md` with the current D1/D2/D3 status and D3 design summary, commit `efdf89943a141b104cd7d5c9d4f74d776b4c76b6`.
- D3 design decisions recorded:
  - V2-only request/response path; no V1 downgrade or mixed envelope fields.
  - Dedicated Termux text-only entry point importing only V2 validation and D1 text runtime; no MCP server, tool catalogue, workspace/project providers, Mwmbl, or tool loop.
  - One authoritative Android snapshot for conversation, pending request, and completion receipt; validated v1-to-new-format migration preserves message IDs, roles, exact content, and timestamps.
  - Atomic same-directory replacement only; no non-atomic fallback. If atomic durability cannot be guaranteed, preserve the original file and fail closed.
  - Exactly-once append by atomically committing the assistant message, terminal completed state, and durable request receipt; 256-entry replay ledger, refusing new D3 requests when full.
  - Preserve existing conversation limits (100 messages, 8 KiB/message, 128 KiB total); cap D3 response at 8 KiB despite the higher V2 protocol ceiling.
  - Existing consent/broker composition with an injected in-memory fake transport in tests only; no production transport/default, real credential, provider activation, or network.
  - Explicit cancellation/expiry/Activity teardown/process restart/device reboot handling; no automatic recovery of an active request after Android process death.
  - V2 response correlation plus D1 plain-text validation before final atomic append.
- Implementation boundary: documentation only. No source file changed, no test run, no dependency/permission/tool installation, no provider/credential/network activity, no APK build/sign/install, no W3 or Netlify change.
- Current phase state: D1 closed; D2 closed (MCP 236/236, Android 163/163 as previously recorded); D3 detailed design documented and awaiting owner review. **D3 implementation has not started.**
- Next step: owner reviews `docs/QX-NEUTRAL-AI-D3-ANDROID-WIRING-DESIGN.md` and explicitly approves or requests revisions. Do not begin D3 code until that review/approval.


## D3 — technical review amendments (2026-12-21)

- Per owner instruction, continued the D3 design review; no source implementation was authorized.
- Reviewed the Android assistant UI, Termux client/pending-result registry, current conversation storage, V2 protocol, text-only runtime, and broker session composition.
- Amended `docs/QX-NEUTRAL-AI-D3-ANDROID-WIRING-DESIGN.md`, commit `b5c6065b13654d0a4c818f76e442d196e320a5ff`.
- Resolved the six review findings at design level:
  1. Text-only assistant composer must not depend on MCP tool discovery, MCP connection readiness, or MCP tool-call busy state. Explicit MCP tools and Mwmbl retain their own gates.
  2. Android durable storage uses the platform AtomicFile base/backup/recovery abstraction, with transaction IDs and reopen/validate reconciliation. Ambiguous post-rename outcomes are explicitly classified as `commit_outcome_unknown`; writes stop until recovery proves the committed state. No unsupported directory-fsync guarantee and no non-atomic fallback are claimed.
  3. Enforce a single-process, application-scoped store/coordinator and shared process-wide mutex. Multi-process access requires a separate locking design.
  4. Added hard limits: 512 KiB complete snapshot, 160 KiB pending request/response candidate, 256 durable receipts, while preserving 100 messages, 8 KiB/message, and 128 KiB conversation content. Preflight a turn before broker invocation.
  5. Clarified that Android verifies the complete V2 provider_response digest and correlation. V2 resume only receives proposalDigest/responseDigest/text; the Node acknowledgement is text-validation receipt, not independent provider authentication. The already-validated V2 protocol is not changed.
  6. Added request-scoped Termux cancellation handle requirements while explicitly distinguishing cancellation of the Android waiter from best-effort termination of an already launched Termux child. Broker tests inject fake consent, fake credential loader, and fake transport directly, avoiding real Keystore/credential access.
- Also clarified that known JSON tool-call pattern rejection is only a heuristic; the actual boundary is that the dedicated text entry point has no MCP/tool dispatcher or host-action execution path.
- Validation state: documentation fetched and updated on `main`; no source files changed and no tests/CI were run for this documentation-only amendment.
- No provider registration/activation, real credentials, network/INTERNET permission, dependencies, APK build/sign/install, W3, Netlify, or unrelated project changes.
- D3 remains **design amended; awaiting owner approval**. Implementation has not started.
- Next: owner reviews the amended D3 design and approves or requests revisions. Do not start implementation until explicit approval.


- Follow-up precision correction: clarified the exact AtomicFile migration/write sequence using startWrite(), stream flush/sync, finishWrite(), and reopen/validate; explicitly prohibits a separate hand-written rename and avoids blindly calling failWrite() after an ambiguous finishWrite() outcome. D3 design correction commit: `8782e604846b0002dee862b1cba4b7f1ddf25018`. Documentation only; no source changes or tests.

## D3 — approved offline implementation and Android validation (2026-12-21)

- Owner approval: the user explicitly approved both the revised D3 design and implementation. Work proceeded on `main`, directly and sequentially; no merge was required.
- Isolated Node text host: added `integrations/mcp-server/src/assistant-text-stdio.js`, focused tests, and package export. It accepts one bounded V2 envelope, rejects malformed UTF-8, uses only the V2 protocol and D1 text runtime, and contains no MCP/tool/workspace/project/Mwmbl/host-action/provider/network path. Relevant commits include `c73b109467879989a0480fc14dc34fc4cf174f8d`, `6a346e9d9639e13aa2ed34a0fe22f45f5a901021`, `4dc9eea59a739be8a5373a254aae6d607b603772`, `b0b4b1d7f31c7eaf7fbc34c975e5d71bbe818a7f`, and `783e1d3e34b1dfcd1030ce5068614d83e29823fd`.
- Android persistence: replaced the prior conversation file write path with a versioned authoritative snapshot backed by Android `AtomicFile`; added a test seam, process-wide lock, v1 message-preserving migration, 512 KiB total snapshot cap, 160 KiB pending cap, 256 non-evicting completion receipts, and user-turn preflight. Added durable request transitions, response candidate, source request ID on assistant messages, exactly-once completion receipt, startup invalidation, and clear-history behavior that retains replay receipts. Key commits: `750397eaaa8bf7f33522a291ca0179b26295ab0b`, `a647f53904f517280c2b0e69208c15c66c81dd32`, `8f158e88707be33c2bf717017240f6e77cc78e1f`, `906472cb75189067c71035acb5df07156ec5c8a6`, `96e0ed195adc1eb79aff9ce0bb7a692526dfdcfe`.
- Android broker/coordinator: added V2 proposal handling, durable state orchestration, V2 response correlation and resume, fake-injected consent/credential/transport tests, request cancellation callbacks, and late Termux result suppression. Key commits: `4392c91e289b7450c0514ca6e9a680a41aa05206`, `e4ad56e20dfef529ad415401ec81f797662769f8`, `64d1c6cf96e224b38fe8940ebc2c6a960283d81e`, `a4e4ebaafb72a31eab5edd97a680d95450a1c520`, `b2975c033b82e1fb2999e9d2bf31a8d17507ee1f`, `8d371b8d35cd208a0e4f010e6ad55efc1fe79afd`, `ceb363dadc3b2c0fb5995e2ffab33c61d4239126`.
- Android UI: `MainActivity` text-only preparation no longer requires MCP discovery/readiness or MCP tool-call busy state. Explicit MCP operations retain their existing gates. With no provider configured, the UI only reports local preparation; it does not fabricate a model response. Commits `9b2609a2dc577691a1fff93dcda0928e29bdc728` and `6d5fc2b9961f0a1e36a24bbea363768009ef099c`.
- Tests added for migration, exactly-once append, receipt preservation, startup invalidation, denied-consent credential isolation, fake broker response, cancellation race/no late append, and cancellation callback ordering. Test commits include `318ac30b590beaad985e60e93099feea7f82de16`, `1e1ccea184814841c28445f7600de4b2a219f294`, and `88909d0ad98490e423a3a90bec9bd962f062430c`.
- Validation: Android Workbench run `50774365544` on implementation commit `ceb363dadc3b2c0fb5995e2ffab33c61d4239126` succeeded. Android host compile succeeded without APK packaging; **170 tests passed, 0 failures, 0 errors, 0 skipped**. Web Persistence run `50774365412` also succeeded.
- Test correction history: an earlier Android run exposed terminal-state snapshot validation failures; the state validator was corrected and the later 170/170 run passed. A later compile run exposed an unsupported default parameter on a Kotlin SAM abstract method; this was corrected in `ceb363d...` and the final Android run passed.
- Outstanding validation: the Node test file `integrations/mcp-server/test/assistant-text-stdio.test.js` has been authored and expanded, but the MCP package Node tests have **not** been executed in this pass. Do not mark D3 fully validated/closed until those tests run and pass.
- Not done: no provider registration/selection/activation, real credential entry/read, production HTTPS transport, external request, INTERNET permission, CSP change, paid dependency/quota, APK build/sign/install, physical-device retest, W3, Netlify, or unrelated project change.
- Current state: D3 code committed on `main`; Android CI green (170/170); Web Persistence green; Node test execution pending. Production model responses remain unavailable because no provider or production transport is configured. D4–D5 remain unstarted and unapproved.

### D3 Node test syntax correction (2026-12-21)

- Owner-run validation attempt reached `assistant-text-stdio.test.js` but Node failed while parsing a malformed regular-expression literal in the import/network-boundary test; no test cases ran in that attempt.
- Corrected only the test expression to use `new RegExp("fetch\\\\s*\\\\(|https?://")`; production source was not changed.
- Commit: `70abfd656ef7ddfe1a251ca583689c9414ba02e5`.
- Re-fetched `main` and verified the corrected expression is present. No local test result is claimed yet; owner rerun is pending.

### D3 Node import-boundary test correction (2026-12-21)

- Owner reran the focused Node tests after the first regex correction: 8/9 passed; the import/network-boundary test still failed because the dynamic `RegExp` string had an unterminated group. The failure was confined to test construction; no production code was implicated.
- Replaced the dynamic expression with two simple assertions: a regex check for `fetch(` and literal checks for `http://` / `https://`. This retains the intended no-network boundary assertion without escaping ambiguity.
- Test file commit: `02d57a813abe573736ab9e3088659e785ffda1db`.
- Tests have not yet been rerun against this correction; D3 Node validation remains pending.

### D3 Node validation completed (2026-12-21)

- Owner reran the approved sequential command after commit `02d57a813abe573736ab9e3088659e785ffda1db`: focused `node --test test/assistant-text-stdio.test.js` completed successfully (9/9). This is confirmed by the subsequent `npm test` command executing through the `&&` chain.
- Full MCP package suite: **245/245 passed**, 0 failures, 0 cancelled, 0 skipped; duration 12108.672145 ms (owner-provided terminal output).
- Combined with Android Workbench run `50774365544` (170/170) and Web Persistence run `50774365412` (success), the D3 validation gates are now green.
- D3 implementation and offline/test-only validation are closed. No provider registration/selection/activation, real credential, production transport, external request, INTERNET permission, paid dependency/quota, APK build/sign/install, W3, Netlify, or unrelated changes.
- D4–D5 and production provider/network phases remain unapproved and unstarted. No merge required; commits are sequential on `main`.

## D4 — approved offline security/regression hardening (2026-12-21)

- Owner approved D4 with offline/test-only boundaries: no real network, provider activation, real credentials, INTERNET permission, CSP changes, paid services/dependencies, APK build/sign/install, W3, Netlify, or unrelated work.
- Reviewed the existing OpenAI-compatible provider adapter and its fake-fetch tests. Found that successful responses were read fully using response.text() before enforcing the 1 MiB cap; redirect handling and successful-response content-type validation were also missing.
- Hardened integrations/mcp-server/src/ai-provider.js: request uses redirect:error; redirected responses are rejected; successful responses require application/json or +json; Content-Length is validated/prechecked; body is consumed incrementally with a 1 MiB cumulative byte ceiling and stream cancellation on overflow; malformed UTF-8 and invalid JSON fail closed.
- Existing provider registry remains empty by default. No provider registration/selection/activation or credential entry occurred. Tests use injected fake fetch and in-memory streams only.
- Commits: provider hardening d726f82c04e248e9e37be9d2f32c7688f1f21090; header-validator correction 9fb3edc4a011ef3b3820652d11cb4c633ee5880b; response boundary tests aada1ac82fb70a5cfe29d48e02b669da1d281eec; caller cancellation test 0ba245a8bed5d99c90d0b1441ed125bac7ef0030; D4 design status 909b8a169093cbb6a855588818a7a680d618f695.
- Tests not yet run against D4 commits. Focused ai-provider.test.js and full MCP package suite are pending owner-run validation; Android and Web Persistence D4 validation are also pending. D4 is open, not closed.
- No production transport, external request, INTERNET permission, CSP change, paid dependency/quota, APK build/sign/install, physical-device change, W3, Netlify, or unrelated change.
- Next: owner-run focused ai-provider tests and full MCP package suite in the existing validation worktree; diagnose any failures before D4 closeout.

### D4 validation and closeout (2026-12-21)

- Owner-run focused provider adapter suite: `node --test test/ai-provider.test.js` passed **12/12**. The following `npm test` command ran in the same `&&` chain, confirming the focused command exited successfully.
- Owner-run full MCP package suite: **250/250 passed**, 0 failures, 0 cancelled, 0 skipped; duration **13963.110952 ms**.
- Web Persistence workflow run `50779684753` completed successfully on the D4 source revision. Its job log confirms QX Core **762/762** and Web Persistence **55/55**, with zero failures, cancellations, or skips.
- The Android source files were not changed during D4. The latest Android Workbench evidence remains D3 run `50774365544`: Android host compilation succeeded and **170/170** unit tests passed. No separate Android Workbench run was triggered for D4; this is explicitly recorded rather than described as a D4 rerun.
- D4 review confirmed the existing Node/Android regression coverage for V2 protocol integrity, replay/expiry/lifecycle, persistence and exactly-once completion, cancellation races, tool-shaped text remaining inert, and provider-independent behavior, alongside the new provider adapter response-stream tests.
- D4 offline/test-only work is closed. No live provider, credentials, production transport, external network request, INTERNET permission, CSP change, paid dependency/quota, APK build/sign/install, W3, Netlify, or unrelated change.
- D5 and any production provider/network phase remain unstarted and require separate explicit approval. All commits remain sequential on `main`; no merge was needed.

## D5 — free provider evaluation (research only, 2026-12-21)

- Owner approved proceeding to D5 after D4 closeout. This pass is limited to provider evaluation and public policy/pricing research; it does not authorize provider selection, credential entry, registration, activation, network calls from QX, Android INTERNET permission, or production transport.
- Confirmed the existing adapter `integrations/mcp-server/src/ai-provider.js` is an OpenAI-compatible chat-completions adapter accepting a configurable HTTPS base URL. Its current source blob at review time was `e9d8c5a67128baf2a8f950ebc40e22a106b0f257`. This suggests direct OpenAI-compatible candidates can fit without changing QX authority or core runtime, subject to a later compatibility review.
- **Groq direct API — viable candidate for further evaluation, not selected.** Official rate-limit documentation currently lists Free Plan limits for `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, and `qwen/qwen3.8-27b` at 10 RPM, 100 RPD, 8K TPM, and 200K TPD (organization/model-specific limits may differ). Groq says inference inputs/outputs are not retained by default, but may be temporarily logged for reliability or abuse investigations for up to 30 days unless the organization opts into Zero Data Retention. Official pages: https://console.groq.com/docs/rate-limits and https://console.groq.com/docs/your-data.
- **OpenRouter free models — viable secondary candidate, not selected.** Official pricing/FAQ list 25+ free models and a free allowance of 50 requests/day (20 RPM); buying at least USD 10 credits raises the daily cap, so that increase is excluded by the project's zero-cost rule. OpenRouter says prompt/completion logging is off by default at its layer, but requests are forwarded to selected model providers and those providers' own data practices still apply; provider policies must be checked and restricted per request/account. Official pages: https://openrouter.ai/pricing, https://openrouter.ai/docs/faq, and https://openrouter.ai/privacy.
- **Gemini API free quota — not recommended for QX private conversation content at this point.** Google's current Additional Terms say unpaid-service content and responses may be used to improve products and may be reviewed by humans; they explicitly warn against sending sensitive, confidential, or personal information to unpaid services. The same terms state special EEA/UK/Switzerland treatment and restrictions for API clients; account/region eligibility and billing terms would need exact review before any use. Official terms: https://ai.google.dev/gemini-api/terms.
- **Mistral Free mode — excluded for API integration.** Official documentation states Free mode includes Vibe/Studio allowance but no API usage; API calls return HTTP 402 until prepaid pay-as-you-go or a paid plan is enabled. Official page: https://docs.mistral.ai/admin/billing-usage/usage-limits.
- **Cerebras — excluded under zero-cost requirement.** Its official pricing describes a one-time USD 5 promotional credit that requires a valid payment method, expires after 30 days, and does not provide a permanently free tier. Official pages: https://www.cerebras.ai/pricing and https://inference-docs.cerebras.ai/support/rate-limits.
- Preliminary ranking for a future, separately approved compatibility review: (1) Groq direct API, because the free tier is ongoing and the current adapter is OpenAI-compatible; (2) OpenRouter free models, only if provider-specific privacy controls can be enforced and a stable free model is chosen. This is a research shortlist, not a provider choice or activation decision.
- No live API request, account signup, key creation, credential handling, source code change, permission change, dependency install, APK build/install, or device configuration change occurred. No tests were run because this was research/documentation only.
- D5 evaluation is **in progress, not closed**: exact current quotas/eligibility and provider-specific privacy routing remain to be verified before a recommendation can be finalized. Provider selection, credential entry, activation, and first live request each require separate explicit owner approval.

### D5 evaluation findings and architecture gate (2026-12-21)

- Added `docs/QX-NEUTRAL-AI-D5-PROVIDER-EVALUATION.md`, commit `b9c19df188306dae86be1f081c00e095fb394c35`. The document records current official free-tier limits, retention controls, API compatibility, and the conditional recommendation.
- Groq is the preferred *candidate only*: official Free Plan limits currently list GPT-OSS 120B/20B at 10 RPM, 100 RPD, 8K TPM, and 200K TPD. Groq states inference data is not retained by default, but reliability/abuse logs may include prompts/outputs for up to 30 days; all customers may enable ZDR. Usage metadata remains retained. If data is retained, Groq documents US GCP storage. Account-specific limits and ZDR state were not inspected because no account was accessed.
- Groq GPT-OSS 120B vendor model page states 131,072 context and multilingual support across 81+ languages; this is not an independent Arabic quality result. Any future test must use synthetic, non-sensitive prompts.
- OpenRouter free variants are limited to 20 RPM/50 RPD; the 1,000/day ceiling requires a USD 10 credit purchase and is prohibited. Its Free plan excludes data-policy-based routing and EU in-region routing. Requests are forwarded to downstream providers with their own policies, so the Free plan is not recommended for QX private conversation content.
- Critical architecture review: current Node `ai-provider.js` performs network fetch and accepts an API key, while the approved bridge specification requires Android Provider Broker to be the sole owner of credentials and outbound HTTPS; keys must never cross Android→Termux. Directly wiring the Node adapter with a real key would violate the spec. Any future live integration needs a separate design: Android-native transport with credential custody in Android, or a credential-free shared formatter plus Android transport.
- Research only. No account creation/access, key creation, credential, network request, code change, provider registration/selection/activation, permission, dependency, APK, installation, or test run.
- D5 public research is complete and documented; Groq is a conditional first candidate, not selected/default. OpenRouter is secondary and privacy-limited. Await a separate owner decision before any provider selection or transport implementation.


## D5 — Android-native provider transport design (2026-12-21)

- Owner response: approved proceeding with the Android-safe transport direction using synthetic, non-personal test data. This was interpreted narrowly as approval to prepare the detailed transport design first; it does not authorize implementation, provider selection, credentials, network permission, or a live request.
- Inspected current `main` files and blob SHAs:
  - `AndroidProviderBroker.kt`: `b14b2120d41b56bdb07c329ad40f14f35150190c`
  - `AndroidProviderBrokerSession.kt`: `d5c6152f4c8b9824b1095d764ed563d79fe0a1b4`
  - `AndroidProviderBrokerFactory.kt`: `67bcae647a44a38cb6a77749f02fe3585a575d91`
  - `AndroidProviderCredentialStore.kt`: `d6103518ec97e1993a14f8482367e2e1a317f470`
  - `AndroidManifest.xml`: `331c0438e016ac95d5eed7f35accd8b1a7b36432`
  - `ai-provider.js`: `e9d8c5a67128baf2a8f950ebc40e22a106b0f257`
- Confirmed the Android broker already enforces consent before credential loading and injects a transport; no production transport is present. The manifest has no Android INTERNET permission and disallows cleartext traffic. The Node adapter performs its own fetch and must not receive a live credential in this architecture.
- Added `docs/QX-NEUTRAL-AI-ANDROID-TRANSPORT-DESIGN.md`, commit `2270b723f46e77ae6d654369e282b4c297dae03c`.
- Design defines a provider-neutral native `HttpsURLConnection` transport, trusted exact-origin/path descriptors, HTTPS/TLS and redirect rejection, native request construction, post-consent credential access, monotonic deadlines, cancellation via disconnect, streaming response byte limits, strict UTF-8/JSON/text-only validation, redacted errors, and fake-connection-only offline tests.
- Groq remains a conditional candidate only; no provider descriptor is registered or selected. The document explicitly separates offline fake-connection implementation from a later live-network approval gate requiring account Free-tier/ZDR verification, exact model/endpoint approval, and separate review of INTERNET permission.
- No source code, manifest, dependency, provider registry, credential, network setting, or APK was changed. No tests or CI were run; this was design/documentation only. No account was accessed and no request was sent.
- Current decision: transport design is ready for owner review. Offline implementation has not started; provider selection, credential entry, activation, INTERNET permission, first live request, and APK build/sign/install remain unauthorized.


## D5-A — Android-native provider transport offline implementation (2026-12-21)

- Owner approved the Android-native transport design and offline/test-only implementation using synthetic fixtures and fake HTTPS connections.
- Added `AndroidProviderHttpTransport.kt` with an injected `HttpsURLConnection` factory, fixed trusted endpoint descriptor/model allow-list, HTTPS/443 enforcement, redirect rejection, native bounded request serialization, fixed-length request streaming, bearer header only inside native transport, monotonic deadline, cancellation disconnect, strict response media/encoding/length checks, incremental response cap, strict UTF-8/JSON parsing, assistant-text-only response and model identity validation, and redacted transport errors.
- Added `AndroidProviderHttpTransportTest.kt` with fake-connection tests: successful request construction; unapproved model/endpoint rejection; redirects; non-JSON media type; declared and streamed oversize; malformed UTF-8; tool-call payload rejection; model mismatch; cancellation; compressed response rejection; request size bounds; and broker denial causing zero connection opens and zero credential reads.
- Commits: transport initial `4a9d756bf96a8ac58f10852f7b8ab470aaf2c18a`; request/response bound hardening `d33d90b1ab883e85fe32bfbdb52724e30a1e353a`; tests `f79ac75badde6c7b49bb33c991bb55709eb0cb9d` and `8540f7bbaf1f02b4c23b5454293fc3b81a906113`; fixed-length streaming `cbecde9db75eed51413872b3fab8e213d2edf51a`.
- Android Workbench run `50782033270` was queued for the latest source commit at time of writing; earlier intermediate runs were cancelled by later commits and are not validation evidence. Test outcome remains pending.
- No production endpoint descriptor registered or wired into UI/session creation; no account access, credential, provider registration/selection/activation, network request, INTERNET permission, dependency, APK build/sign/install, W3, or Netlify change.
- Next: wait for the latest Android Workbench and Web Persistence runs, inspect job logs and Android XML test report, fix any issues without expanding scope, then update this record with exact results.


### D5-A transport hardening follow-up (2026-12-21)

- Added platform HTTPS connection factory (not registered or wired into UI) and a post-factory exact URL equality check so an injected connection cannot substitute another origin/path.
- Added request message UTF-8 aggregate and per-message limits, rejects non-identity response content encoding, and uses fixed-length streaming mode rather than manually setting the Content-Length request header.
- Added fake-connection tests for substituted origin and expanded coverage to 12 tests total.
- Commits: platform factory/origin pin 96e84c261737b882d896f70559506c805f7025e5; substituted-origin tests 3b1fe953bdff2aca54eb1d73dbde62688026456a and assertion correction ce7814b3fff2c86fed6d1fb421719ed1218d4e09.
- Latest Android Workbench run for ce7814b is pending; no test result is claimed yet. No real network, provider, credentials, INTERNET permission, APK, or installation.


### D5-A transport CI closeout (2026-12-21)

- Latest Android Workbench run for source/test commit `ce7814b3fff2c86fed6d1fb421719ed1218d4e09`: run `50782220212`, completed **success**.
- Android host compile succeeded without APK packaging. `:app:testDebugUnitTest` succeeded; report summary: **182 tests, 0 failures, 0 errors, 0 skipped**.
- The 12 `AndroidProviderHttpTransportTest` cases all passed, including synthetic request construction, model/endpoint allow-listing, substituted-origin rejection, redirect/content-type/encoding rejection, declared and streamed byte limits, malformed UTF-8, tool-call rejection, model mismatch, cancellation, and consent denial with zero HTTPS opens and zero credential reads.
- QX Core asset synchronization and Android host Kotlin compilation succeeded. The workflow did not package an APK.
- Web Persistence run `50782289362`: **success**, including QX Core and Web Persistence test jobs. This run used the subsequent documentation-only main commit; Android source validation is the Android Workbench run above.
- D5-A offline transport implementation and CI validation are **closed**. All changes are committed directly and sequentially on `main`; no merge was required.
- Scope remained offline/test-only: no provider descriptor registered or selected, no real credential/account access, no outbound request, no Android INTERNET permission, no paid dependency/quota, no APK build/sign/install, no W3 or Netlify changes.
- Next gate: owner review of D5-A results and a separate explicit decision before any provider selection, credential entry, INTERNET permission, or live request. No live phase starts automatically.


## Owner decision — Groq as a removable optional candidate (2026-12-21)

- Owner approved Groq as the first candidate for a future synthetic-data-only trial; OpenRouter remains a possible replacement. This is a design/selection decision only, not permission to activate a provider or send data.
- Required structure: provider-neutral broker and Android-native transport remain shared; provider-specific details stay at the edge in a small trusted endpoint/model descriptor and provider-scoped credential. No Groq SDK, no Groq-specific branch in QX Core or the local assistant runtime, no provider-specific conversation storage, and no provider-specific state machine.
- Removal path: disable/remove the Groq descriptor and delete only its credential through the existing provider-scoped deletion method. Conversation history, QX Core, local MCP tools, common protocol, and shared transport remain untouched. Replacing Groq must not require broad refactoring.
- No automatic failover to OpenRouter or any other provider. Any provider switch requires explicit selection and fresh per-request consent showing the exact provider/model/messages.
- Current public Groq docs list base Free-plan limits of 10 RPM, 100 RPD, 8K TPM and 200K TPD for openai/gpt-oss-120b and openai/gpt-oss-20b; exact account limits and ZDR activation remain unverified. Developer tier requires a payment method and is excluded by the zero-cost rule. Sources: https://console.groq.com/docs/rate-limits, https://console.groq.com/docs/models, https://console.groq.com/docs/billing-faqs, https://console.groq.com/docs/your-data.
- Documentation-only commits recorded in the response-flow design, Android transport design, and provider evaluation. No source code, manifest, provider registry, account, credential, permission, dependency, APK, or network state changed. No tests were run; this was documentation/decision recording only.
- Next gate: inspect account-level Free quota and ZDR setting only if the owner separately authorizes account access; then present exact endpoint/model and privacy disclosure for approval. INTERNET permission and first live request remain separate approval gates.


## Groq account and model compatibility review (2026-12-21)

- Reviewed current official Groq public documentation for Free limits, GPT-OSS model cards, OpenAI-compatible chat endpoint, billing upgrade requirements, and Data Controls/ZDR. No account login was performed; account Free tier, exact organization quotas, payment state, and ZDR toggle remain unverified.
- Public Free base limits for `openai/gpt-oss-120b` and `openai/gpt-oss-20b`: 10 RPM, 100 RPD, 8K TPM, 200K TPD. Groq notes exact organization limits are visible only in the authenticated Console and may vary.
- First synthetic-data model candidate: `openai/gpt-oss-120b`, based only on vendor-published MMMLU average 81.3% vs 75.7% for 20B; this is not an independent Arabic quality test. Both have 131,072 context windows and same published Free limits.
- Endpoint: `https://api.groq.com/openai/v1/chat/completions`; base URL `https://api.groq.com/openai/v1`.
- Privacy: Groq says inference content is not retained by default, but reliability/abuse monitoring may retain customer data up to 30 days. ZDR can be enabled by all customers; actual account state is not verified. Usage metadata is still retained and excludes inputs/outputs. If retained, customer data is documented in US GCP buckets.
- Billing: Developer-tier upgrade requires a valid payment method and usage billing. Remain on Free; do not add a payment method or upgrade.
- Compatibility finding: GPT-OSS includes a separate `reasoning` response field by default. Current Android transport parser accepts exactly assistant `role` and `content`, so it would reject default GPT-OSS output. Before a synthetic request, add a small provider-edge mapping for `include_reasoning: false` and explicitly `tool_choice: "none"` with no tools array. Do not loosen parser, add Groq branches to QX Core, or alter the provider-neutral runtime.
- Documentation-only commits recorded in provider evaluation, Android transport design, and response-flow design. No code, manifest, provider descriptor, account, credential, permission, dependency, APK, or network state changed. No tests were run.
- Next gate: account-level Free quota and ZDR must be checked and shown to the owner; then a separate explicit decision is required for the small provider-edge compatibility change, INTERNET permission, and first synthetic live request.

## D5-A2 — GPT-OSS request compatibility mapping (2026-12-21)

- Owner approved a narrowly scoped offline-only change to the existing provider-neutral Android transport.
- Updated applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderHttpTransport.kt: trusted endpoint descriptors can optionally set includeReasoning=false and disableToolChoice=true. The shared request builder emits include_reasoning:false and tool_choice:"none" only when configured, and never sends a tools catalogue.
- Updated applications/ali-qx-android/app/src/test/java/com/ali/qx/AndroidProviderHttpTransportTest.kt to verify these exact fields with the fake HTTPS connection and synthetic request/response. Strict response parsing remains unchanged.
- Source commit: 082cff88c3f432e497003fb848823c63be7b4e56. Test commit: 57b846ff00cf2e8b46fbe102101b1e068a5417ea.
- Android CI validation has not yet been confirmed; do not mark this slice closed until the workflow result and test report are inspected.
- Owner-supplied Groq Data Controls capture shows Global ZDR and Inference APIs ZDR enabled, Batch and Fine-tuning/LoRA off. The authenticated Limits page returned “Access denied. Please check your network settings.” twice; exact account quota and billing tier remain unverified.
- No provider descriptor was registered or selected, no credential/API key was created or entered, no live request/network call, INTERNET permission, dependency, APK packaging/signing/install, or paid service/quota was used. Groq remains inactive.
- Next: inspect Android Workbench CI and XML test report; then update the record with exact test outcome. Live provider/network phase remains a separate approval gate.


## D5-A2 — GPT-OSS request compatibility mapping validation (2026-12-21)

- Android Workbench run 50789740684 completed SUCCESS on main commit 57b846ff00cf2e8b46fbe102101b1e068a5417ea.
- Android host compile completed successfully without APK packaging. Unit-test report: 182 tests, 0 failures, 0 errors, 0 skipped. The AndroidProviderHttpTransport suite passed 12/12.
- Inspected the exact test source at commit 57b846ff: the fake HTTPS request asserts include_reasoning:false, tool_choice:"none", and absence of a tools array. The corresponding test passed in the run.
- Web Persistence run 50789740654 for the same commit ended CANCELLED, not failed and not passed. The available GitHub connection exposes no workflow-dispatch action, so no rerun was triggered. Record this as pending validation; do not claim Web Persistence success for D5-A2.
- D5-A2 Android slice is validated. Documentation/commit closeout follows; no merge is needed because all changes are sequential commits directly on main.
- Integration boundary remains unchanged: AndroidProviderHttpTransport is not registered or instantiated by MainActivity, no provider descriptor is registered, Groq remains inactive, and no model response is generated through a live provider. No API key/credential, outbound request, INTERNET permission, dependency, payment, APK build/sign/install, W3, or Netlify change occurred.
- Account evidence: owner-provided Groq Data Controls capture showed Global ZDR and Inference APIs ZDR enabled, Batch and Fine-tuning/LoRA off. Organization Limits page remained inaccessible with “Access denied”; exact account tier and quota are unverified.
- Next gate: finish Web Persistence validation when a permitted workflow trigger is available, then separately review the actual app integration path and the live-network/INTERNET-permission gate. Do not activate Groq or send data without explicit approval.



## D5-A2 Web Persistence rerun closeout (2026-12-21)

- The first Web Persistence attempt for commit 57b846ff00cf2e8b46fbe102101b1e068a5417ea was cancelled. The cancelled job was explicitly rerun as attempt 2 of run 50789740654; replacement job 156743125217 completed SUCCESS.
- All Web Persistence steps passed: locked dependency install, QX Core tests, static web build, and ALI-QX Web Persistence tests. This supersedes the earlier pending-validation note above.

## D6 — MainActivity local coordinator integration (2026-12-21)

- Connected the assistant chat UI to AssistantConversationCoordinator instead of maintaining the V2 prepare/pending persistence sequence directly inside MainActivity.
- Added prepareLocalOnly: uses the isolated TermuxAssistantTextBridge, validates the V2 provider_request identity and exact message payload, persists a terminal failed pending record for the intentionally unconfigured provider, and returns the snapshot. It does not invoke broker consent, credential loading, provider transport, or create an assistant reply.
- Made broker and consent dependencies nullable only so the local-only coordinator can be constructed without any provider capability. The full execute method fails closed with QX_PROVIDER_DISABLED when those dependencies are absent.
- MainActivity.sendAssistantMessage now appends the user message, runs the coordinator on a worker thread, reloads the durable conversation snapshot, and updates UI status on the main thread. The UI continues to state that no provider is enabled and no answer is fabricated.
- Added localOnlyPreparationUsesCoordinatorWithoutBrokerConsentOrAssistantReply to AssistantConversationCoordinatorTest; suite now has 4 tests.
- Source/test commits on main: coordinator local-only path b45e8b2a057f63b784479bc28f567d4b243bb9b6; dependency-scope correction b5a5258cbb5e5d30a646fbc6af5489e0abd7f155; local-only test 5c2b2ecad2640fec9ce207c879f4c59ead8a48ed; MainActivity integration aea808f97de4501bb0c04e782bb1cf84b22296f1.
- An intermediate Android Workbench run on b45e8b2 failed compilation because provider-only local variables were initially placed in the local-only method. This was corrected in b5a5258; final validation below is on the complete aea808f source.
- Final Android Workbench run 50792139277, job 156745201407, on commit aea808f97de4501bb0c04e782bb1cf84b22296f1: SUCCESS. QX Core synchronization, browser runtime, embedded JS syntax, Android host compilation without APK packaging, and unit tests all passed. XML artifact 17433976463 inspected: 183 tests, 0 failures, 0 errors, 0 skipped. AssistantConversationCoordinatorTest passed 4/4.
- Web Persistence run 50792139412 on the same commit: SUCCESS. All steps passed, including QX Core tests, static web build and ALI-QX Web Persistence suite.
- All source/test commits were made directly and sequentially on main; no merge was required.
- Scope remained local-only: no provider descriptor registration/activation, no credential/API key, no HTTPS request, no Android INTERNET permission, no paid service/dependency, no APK packaging/signing/install, and no W3 or Netlify changes. Groq remains inactive; account-level Free quota remains unverified because the authenticated Limits page was inaccessible.
- Decision: D6 local coordinator integration is validated and closed. A live provider-response path still requires the separate account/quota and owner approval gates, INTERNET permission review, provider credential entry, and an explicitly approved first synthetic request. No such action is implied by D6.

 
## D6 UI status wording correction and D7 design preparation (2026-12-21)

- Updated MainActivity assistant status copy to accurately say the local coordinator path is ready and validates locally; it no longer claims the next local QX link is still missing. It also explicitly says no provider is enabled and no messages are sent to the internet.
- UI copy-only commit: 4fcbabffeb4aa439e782f288a43ae3d1b300e781.
- Added docs/QX-NEUTRAL-AI-D7-PROVIDER-APP-INTEGRATION-DESIGN.md, commit 6a4b9dfadee38db4484088418ddf1ff6bd7e965a. This is a design/review document only, not implementation authorization.
- D7 design records verified current wiring, mandatory provider-neutral architecture, Activity/consent lifecycle requirements, masked Keystore credential UX, exact free-tier/ZDR/quota and INTERNET-permission gates, and a fake-only validation sequence.
- Important review finding: current consent dialog waits on a worker thread and posts UI safely, but it does not explicitly observe Activity onStop/onDestroy to cancel immediately. MainActivity currently uses an ad-hoc worker Thread and has no provider execution cancellation lifecycle. D7 must address these before any production provider UI integration.
- Current Groq account state: owner-provided Global ZDR and Inference API ZDR shown enabled; Batch and Fine-tuning/LoRA off. Authenticated Limits page remains inaccessible, so exact account tier and model quota are unverified.
- No D7 source implementation, provider descriptor/activation, API key, credential, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change. No tests were run for this documentation/UI-copy-only follow-up.
- Decision: D6 remains closed. D7 detailed design is prepared for owner review; no D7 implementation or live network action has started.

 
## D7 offline implementation — initial slice (2026-12-21)

- Owner approved D7 design for implementation within the offline/fake-only boundary.
- Added Activity-owned single-flight AssistantExecutionController; it runs work on a dedicated worker, propagates ProviderRequestCancellation, suppresses late callbacks, rejects new work after close, and is closed from MainActivity.onDestroy.
- MainActivity local-only assistant path now uses the controller instead of an unmanaged Thread.
- AssistantConversationCoordinator.prepareLocalOnly now accepts and propagates cancellation to TermuxAssistantTextBridge; if cancellation occurs after durable pending creation but before local terminal state, it marks that pending request cancelled.
- AndroidProviderConsentDialog now registers Application.ActivityLifecycleCallbacks for the owning Activity. onActivityStopped/onActivityDestroyed and the 60-second timeout fail closed, dismiss the dialog, and release the worker. UI-thread blocking remains prohibited.
- Added AssistantExecutionControllerTest: worker execution/result delivery, cancellation suppresses late completion, and close cancels active work/rejects new work.
- Commits: e5484f64508418dd2a77dc3a65706f458168077c (controller); d114a187895cc88bafa885738f55cdf498dfdb43 (coordinator cancellation); bebb649833dd6e74bf5f6f4f85fcb16da78d0dfe (consent lifecycle); 0da0d2828dc97176e6b77a38241ef91211a7a29e (controller tests); 84e1e7c18b64dca17a12e5287c72b94cc0276bfb (MainActivity integration).
- Android Workbench run 50794036832 and Web Persistence run 50794036874 were created for commit 84e1e7c18b64dca17a12e5287c72b94cc0276bfb; results were pending at the time of this entry.
- No D7 closeout is claimed pending CI and further app-path validation.
- No provider descriptor/activation, credential/API key, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.

 
## D7 offline lifecycle/controller slice — validated closeout (2026-12-21)

- D7 implementation commit under test: f2c7d15248192130f6da1d2bea0d36370f86a427.
- Android Workbench run 50794156640 / job 156751738942 completed SUCCESS. QX Core synchronization, browser-compatible runtime, embedded UI JavaScript syntax, Android host compilation without APK packaging, and Android local unit tests passed.
- Android test report: **186 tests, 0 failures, 0 errors, 0 skipped**. New AssistantExecutionControllerTest passed 3/3: worker execution/result delivery; cancellation suppresses late callback; close cancels active work and rejects new work.
- Web Persistence run 50794156597 completed SUCCESS on the same source commit; locked dependencies, QX Core tests, static web build, and ALI-QX Web Persistence tests passed.
- D7 implementation in this slice: Activity-owned AssistantExecutionController replaces unmanaged Thread in MainActivity; controller is closed on Activity destruction; local-only coordinator propagates cancellation through TermuxAssistantTextBridge and persists terminal cancellation if cancellation wins; provider consent dialog fails closed on owner Activity stop/destroy and on 60-second timeout, dismissing dialog and releasing the worker.
- Related source commits: e5484f64508418dd2a77dc3a65706f458168077c; d114a187895cc88bafa885738f55cdf498dfdb43; bebb649833dd6e74bf5f6f4f85fcb16da78d0dfe; 0da0d2828dc97176e6b77a38241ef91211a7a29e; 84e1e7c18b64dca17a12e5287c72b94cc0276bfb; final UI status commit f2c7d15248192130f6da1d2bea0d36370f86a427.
- D7 design doc closeout commit: ba6fe591f3daec1456b110f198d65bae06b140f8.
- No APK build/sign/install. No provider descriptor/registration/activation, API key/credential, INTERNET permission, outbound request, paid service/dependency, W3 or Netlify change.
- Groq remains inactive and optional. Owner-provided console state showed Global ZDR and Inference API ZDR enabled; exact organization Free tier/model quota remains unverified because the authenticated Limits page returned Access denied.
- Decision: offline D7 lifecycle/controller slice closed and committed. Remaining D7 work is optional provider configuration UX and a fully composed fake-only Android app path; live-network permission and first synthetic external request remain separate approval gates.

 
## D7 offline app-path extension — final validation (2026-12-21)

- Exposed the Activity controller cancellation token through AssistantConversationCoordinator.execute to the broker/transport cancellation path (commit 71baacb529d92be343075cea15c3c05a51584d2f).
- Added end-to-end fake-only test lifecycleControllerCancellationReachesBrokerAndPreventsAssistantAppend. It cancels during fake transport, verifies transport exits, suppresses the controller callback, leaves only the user message, stores pending state cancelled, and writes no completion receipt (commit 556e499cd588b4c93d44a549a223e3c9812c3946).
- Added read-only provider activation status details to the assistant screen; it explains optional/inactive Groq, owner-provided ZDR state, unverified account quota, no saved API key, and no Internet permission. No credential entry or activation control was added (commit 656c7e17ae9e41a16206fcd252f8a542713cb528; line-break correction a95397dbd6b275b042ef5d0d9769af2c9b156fca).
- Corrected missing JUnit assertFalse import for the new regression (commit 7bf94cf2a1715ec58bbf3aede94a7e967f006193).
- Final Android Workbench run 50794824347 / job 156754335045 on commit 7bf94cf2a1715ec58bbf3aede94a7e967f006193: SUCCESS. Android host compilation succeeded without APK packaging; **187 tests, 0 failures, 0 errors, 0 skipped**. All three AssistantExecutionControllerTest cases and the new coordinator/controller/broker cancellation regression passed.
- Web Persistence run 50794824330 on the same commit: SUCCESS. QX Core tests, static web build and ALI-QX Web Persistence tests all passed.
- D7 design doc final offline validation commit: d77e06a62456b7a4a2875f1c54b5058308ddd971.
- No APK build/sign/install, provider descriptor/registration/activation, API key/credential, INTERNET permission, outbound request, paid service/dependency, W3 or Netlify change.
- Decision: D7 offline lifecycle, app-controller and fake-transport cancellation path validated. Real credential UI/provider activation remains deferred until the authenticated Free tier/model quota is verified and a separate live-network approval is given. Groq remains inactive and replaceable.

 
## D7 fake-only full callback success — validated (2026-12-21)

- Added `lifecycleControllerSuccessPathAppendsOneAssistantReplyExactlyOnce` in `applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantConversationCoordinatorTest.kt`, commit 3fe02623c10e3f5b72d90710a804333e65ed4e4e.
- This test exercises Activity-owned AssistantExecutionController → AssistantConversationCoordinator → V2 prepare/response handling → fake consent → fake in-memory credential loader → fake provider transport → durable conversation completion. Assertions prove one callback, one assistant reply, matching sourceRequestId, terminal completed state, and exactly one durable completion receipt.
- Android Workbench run 50796208629 / job 156758621141 completed SUCCESS on commit 3fe02623c10e3f5b72d90710a804333e65ed4e4e. Host compile succeeded without APK packaging. **188 tests, 0 failures, 0 errors, 0 skipped**; new full callback success test passed.
- Web Persistence run 50796208780 completed SUCCESS on the same commit; QX Core tests, static web build, and ALI-QX Web Persistence tests all passed.
- D7 fake-only full callback success path is now covered alongside denial, transport cancellation, Activity/controller cancellation, and exactly-once persistence regressions.
- Provider configuration/credential entry remains deferred: the authenticated Groq Limits page still returns Access denied, so exact account $0 tier and model quota cannot be confirmed. No real API key requested or stored.
- No provider descriptor/registration/activation, INTERNET permission, outbound request, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.
- D7 next gate: do not open credential entry until exact Free tier/model quota is verified; do not activate or send any request until separate explicit live-network approval.


## D8 — provider settings and local management (2026-12-21)

- Owner approval: the revised local-only provider settings design was approved after reviewing the existing Android credential store, provider broker/transport, assistant screen, and prior D5-D7 gates.
- Implemented strict atomic credential replacement in `AndroidProviderCredentialStore.kt`: removed the non-atomic fallback; an unsupported atomic move now fails closed. Added an injectable atomic-move seam and a focused regression test that preserves the previous encrypted credential and verifies temporary-file cleanup.
- Added `AndroidProviderSettingsStore.kt`: provider-neutral metadata model; persists only provider ID/model ID in app-private SharedPreferences; endpoint and model allow-lists come from the trusted in-app catalog; schema, duplicate IDs, unknown fields/providers/models, maximum provider count, and total metadata size are checked.
- Added `AndroidProviderSettingsDialog.kt` and linked it from the assistant screen in `MainActivity.kt`: local add/inspect/remove flow; removal is provider-scoped and removes only that provider's credential if present. The UI contains no API-key input, activation switch, test-connection action, or network action.
- Added tests:
  - `AndroidProviderCredentialAtomicMoveTest.kt`: unsupported atomic replacement fails closed, retains the prior credential, and cleans temporary files.
  - `AndroidProviderSettingsStoreTest.kt`: trusted provider/model allow-list, no secret metadata, idempotent add, provider-isolated removal, and corrupted/untrusted state rejection.
- Source commits: `1d92c6b9808b51c7148d99c4a4823f479c1fa157`, `0631b29789b37263d6ec8c162abe1de78f19b9b7`, `c498139d544f4df5db33426ea67c5e3f6c1b77d1`, `eb2c3d5e21dcef818a9e7a2c34753ad70d387967`, `6a5bb61c16f3c737897b1d0a1c6af76c25cc9658`.
- Test commits: `1c6796faf72a177f2f90a6139b1c62501fa0c979`, `506b4c00c57544a524b8107b5467b873fc0eb521`.
- Design document: `docs/QX-NEUTRAL-AI-PROVIDER-SETTINGS-DESIGN.md`, commit `847ed576781604b0bfbd07d564fbf9b03a675708`.
- Validation status at this entry: not yet run against the final source commit. GitHub commit status returned no checks for the direct-main commit; owner-run Android compile/unit tests are still required.
- No real API key entered or stored; no provider activated or connected to runtime; no Android INTERNET permission; no external request; no paid service/dependency/quota; no APK build/sign/install; no W3 or Netlify changes.
- Decision: local settings UI and metadata remain inactive and provider-neutral. Next step is compile/test the exact current `main` revision, fix any failures within this scope, then record final counts and CI evidence. Real credential entry, provider activation, and a live request remain separate approval gates.


## D8 — provider settings and local management: validation closeout (2026-12-21)

- Final source revision validated: `6a5bb61c16f3c737897b1d0a1c6af76c25cc9658` on `main`.
- Android Workbench run `50801985932` (run #515): **SUCCESS**. All substantive steps passed: Node/Java/Gradle/Android SDK setup, QX Core synchronization, browser-compatible runtime verification, embedded UI JavaScript syntax, Android host compilation without APK packaging, Android local unit tests, report publication, and XML artifact upload.
- Android JUnit XML artifact `17437024526` inspected directly: **194 tests, 0 failures, 0 errors, 0 skipped** across 18 suites. New D8 coverage: `AndroidProviderCredentialAtomicMoveTest` 1/1 and `AndroidProviderSettingsStoreTest` 5/5. Existing credential store 8/8 and provider broker 11/11 also passed.
- Web Persistence run `50801985997`: **SUCCESS** on the same source revision.
- D8 design status updated to validated/closed. All source and test commits remain sequential commits directly on `main`; no merge commit is needed.
- Files in D8 scope: `AndroidProviderCredentialStore.kt`, `AndroidProviderCredentialAtomicMoveTest.kt`, `AndroidProviderSettingsStore.kt`, `AndroidProviderSettingsStoreTest.kt`, `AndroidProviderSettingsDialog.kt`, `MainActivity.kt`, `docs/QX-NEUTRAL-AI-PROVIDER-SETTINGS-DESIGN.md`, and this work log.
- Validation is CI/JVM-only: no physical-device Keystore/TEE verification or device UI test was performed. No APK was packaged, signed, installed, or published.
- Security and cost boundaries unchanged: no real API key entered/stored; no provider runtime registration or activation; Groq remains optional/inactive; no Android INTERNET permission or external request; no paid service/dependency/quota; no W3 or Netlify changes.
- Decision: **D8 is closed for local-only provider settings and automated validation.** Credential entry, provider activation, live transport, INTERNET permission, and first external request remain separate approval gates. Next step is a separate design/review phase only if the owner asks to proceed.


## D9 — local provider credential management (2026-12-21)

- Owner approved D9 design for local-only credential entry and lifecycle; implementation remains strictly separate from provider activation and live network use.
- Extended `AndroidProviderCredentialStore.kt` with a consuming `CharArray` save API. It validates provider ID and input, encodes bounded UTF-8 bytes, encrypts with the existing Android Keystore AES-256-GCM key and provider-bound AAD, clears the mutable character buffer on every exit path, and clears plaintext bytes after encryption/failure. Added `hasCredential`, which checks only for a validly bounded encrypted file and never decrypts or returns the secret.
- Extended `AndroidProviderSettingsDialog.kt` with masked API-key entry, save/replace, provider-scoped delete, and metadata-only saved/not-saved status. The editor disables autofill, never displays the saved key, and clears its editable field on save/failure and dialog dismissal.
- Added tests in `AndroidProviderCredentialStoreTest.kt` for mutable buffer clearing, ciphertext-only persistence, bounded input rejection, and the save/status/delete lifecycle.
- Added design record `docs/QX-NEUTRAL-AI-D9-CREDENTIAL-MANAGEMENT-DESIGN.md`.
- Implementation commits to date: `c9882af6d672ffd96f9fa7ce586e04672c41fe5e`, `16f382cbe4422f9fcc4dfe10090e5929e39b75ac`, `e3a91aa999311b9d569898f7996cd943bfc18e5c`, `cf13a0a78a27464182c1db2b487950963fa58c82`, `2b4107a63bef5cbd068c089d5f507bdc9f76d3de`, `f2c121594d5e98ab5602b16bfcd3d219c5b783c7`, and `8bc7326b6964465e544b8873933650b5e323d590`. Design document commit: `14500857a23773ac67ff82a08c2d8c61e77be8b2`.
- Validation status: pending Android host compilation and unit-test workflow on the final source revision; D9 is not yet declared closed.
- No real API key was entered or stored; no provider was registered or activated; no transport, network request, INTERNET permission, DNS activity, Termux/MCP/QX Core change, paid service/dependency/quota, APK packaging/signing/install, W3, or Netlify change.
- Next step: run the existing Android Workbench and Web Persistence validation on the final D9 revision, inspect the Android JUnit XML report, fix any failures within D9 scope, and record final evidence before closeout.


### D9 validation correction — 2026-12-21

- First Android Workbench run `50807044567` failed at `:app:compileDebugKotlin`; Android unit tests were skipped because compilation did not complete.
- Exact compiler errors in `AndroidProviderSettingsDialog.kt`: unresolved `singleLine` and unresolved `getChars`.
- Corrected the Android APIs to `setSingleLine(true)` and `TextUtils.getChars(...)` in commit `10279b46594c4be0ee9f084daf4b5047bf771fda`.
- QX Core synchronization, browser runtime verification, embedded UI JavaScript syntax, and Web Persistence run `50807105358` passed. No Android unit-test result exists yet for D9.
- Next: validate the corrected final source in the Android Workbench; do not close D9 until compilation and all unit tests pass and the XML report is inspected.


### D9 Android validation result — 2026-12-21

- Corrected-source Android Workbench run `50807802612` completed **SUCCESS** on source commit `10279b46594c4be0ee9f084daf4b5047bf771fda`.
- QX Core synchronization, browser-compatible runtime verification, embedded UI JavaScript syntax, Android host compilation without APK packaging, Android local unit tests, report publication, and XML upload all passed.
- Downloaded and parsed artifact `ALI-QX-Android-Unit-Test-Reports` (artifact ID `17440407006`): **196 tests, 0 failures, 0 errors, 0 skipped** across 18 suites.
- D9-specific coverage: `AndroidProviderCredentialStoreTest` 10/10; existing `AndroidProviderCredentialAtomicMoveTest` 1/1; `AndroidProviderSettingsStoreTest` 5/5.
- The paired Web Persistence workflow run `50807802692` was **cancelled before checkout/test execution**; its tests did not run. A fresh Web Persistence validation is required before D9 closeout.
- Android CI/JVM verification does not establish physical-device Keystore/TEE or UI behavior. No APK was packaged or installed.


### D9 final validation and closeout — 2026-12-21

- Retried the previously cancelled Web Persistence job `156797920366` using GitHub Actions rerun; the same workflow run `50807802692` was queued and then completed **SUCCESS** as job `156799253535`.
- Web Persistence log evidence: QX Core **762/762 passed**, ALI-QX Web Persistence **55/55 passed**, 0 failures/cancellations/skips. Static web build step completed successfully.
- The web build emitted existing duplicate-object-key warnings in `applications/ali-qx-web/src/app.js`; this file is outside D9 scope and was not modified. These warnings did not fail the build or tests and are recorded for a separate, explicitly scoped cleanup if desired.
- Final D9 evidence: Android Workbench `50807802612` SUCCESS; Android host compile SUCCESS; Android tests **196/196 passed** (0 failures/errors/skips); Web Persistence `50807802692` SUCCESS; QX Core **762/762**; Web Persistence **55/55**.
- D9 is **CLOSED** for local credential management and automated CI validation. No real API key was entered, no provider was registered/activated, no network/INTERNET permission was added, and no APK was packaged or installed.
- Remaining limitation: CI/JVM evidence does not prove physical-device Android Keystore/TEE or UI behavior. Device verification is deferred; no device install is requested by this closeout.
- Next project step: D10 design/review only, if requested; no automatic progression into provider activation or live network work.


## D10 — provider runtime integration design (2026-12-21)

- Owner approved preparation of the detailed D10 design for review only; implementation was not authorized.
- Audited the current `main` baseline at `7e282e89024ee0606481110da011f0652be0bd9c`. Confirmed provider settings and encrypted credential storage exist, broker/consent/HTTPS transport primitives exist, but MainActivity still constructs the coordinator with `broker = null` and `consentAuthorizer = null` and calls `prepareLocalOnly`. Android INTERNET permission remains absent; no provider is registered or active.
- Added `docs/QX-NEUTRAL-AI-D10-PROVIDER-RUNTIME-INTEGRATION-DESIGN.md` as a draft for owner review. It specifies provider-neutral runtime composition, consent bound to immutable request/digest, credential access only after consent, no credential transfer to Termux/MCP/QX Core, bounded HTTPS transport, exactly-once response persistence, cancellation/lifecycle behavior, offline D10-A composition, fake-only D10-B tests, risks, acceptance criteria, and a separate later live-activation gate.
- Design commit: `961cfe25ae9f77d56cd22dba8870a9644fa83071`.
- No implementation files changed; no tests/builds run for D10 because this is a design-only change.
- No provider activation/registration, real credential validation, INTERNET permission, DNS/network activity, external request, account privacy/quota changes, paid service/dependency, APK packaging/signing/install, W3 or Netlify change.
- Status: **D10 design draft awaiting owner review and explicit approval/amendments.** Do not begin D10-A implementation until the owner approves the design.


## D10 — owner approval and offline implementation (2026-12-21)

- Owner approved `docs/QX-NEUTRAL-AI-D10-PROVIDER-RUNTIME-INTEGRATION-DESIGN.md` as written.
- Scope: D10-A production composition boundary and MainActivity wiring remain local-only; D10-B uses deterministic fake credentials, consent and transport for integration validation.
- Added `AssistantRuntimeComposition.kt`: provider-neutral composition, metadata-only readiness states (no candidate / candidate without credential / candidate with encrypted credential present), local-only availability, and a fail-closed test-injectable candidate execution path that requires an exact locally configured provider/model. Production factory intentionally injects no broker or transport.
- MainActivity now creates its local-only coordinator through the composition boundary. Provider status reads local metadata and no longer assumes no credential exists; it always reports that no provider is active.
- Added `AssistantRuntimeCompositionTest.kt`: readiness states, local-only availability, unknown provider/model rejection, missing credential, consent denial before credential load, fake successful response with exactly-once durable append, production fail-closed behavior, and removed-candidate rejection.
- Existing broker, transport, coordinator and lifecycle suites additionally cover digest-bound consent, changed payload, cancellation, response bounds/UTF-8/tool-call rejection, identity mismatch and replay protection.
- Follow-up hardening: the configured-candidate execution guard rechecks provider/model and credential-presence metadata before consent, before credential/transport access, and before response persistence. If the candidate is removed during an in-flight fake request, cancellation is raised and no late assistant message or completion receipt is written. Added explicit local-only no-credential-read and remove-during-request tests.
- Validation status at this entry: pending Android host compilation, Android unit-test XML inspection and Web Persistence on the final source commit.
- No INTERNET permission, real credential, provider activation, network/DNS/TLS request, external data transfer, paid service/dependency/quota, APK packaging/signing/install, W3 or Netlify change.


## D10 — final validation and closeout (2026-12-21)

- Final source commit on `main`: `3e03edd74ea45795b1cfb00198cb11d43b2af4bf`.
- Android Workbench run `50811084377`: **SUCCESS**. Embedded QX Core sync, browser runtime validation, app JavaScript syntax, Android host compile and Android local unit tests all passed.
- Downloaded and inspected Android JUnit XML artifact `17443060381`: **206 tests across 19 suites; 0 failures, 0 errors, 0 skipped**. D10 composition tests: 10/10. The added coverage proves local-only execution does not read credential metadata, configured provider/model allow-list enforcement, missing-credential and consent-denial short-circuiting, fake success with exactly-once append, and candidate removal during a pending request cancels without a late assistant append or completion receipt.
- Web Persistence run `50811084346`: **SUCCESS**. QX Core 762/762; static web build passed; ALI-QX Web Persistence 55/55; zero failures.
- Final manifest rechecked: no Android INTERNET permission. Production composition has no broker or transport injected; MainActivity remains local-only. No APK packaging or device installation.
- D10-A/B is **CLOSED** for the approved offline scope. No real API key, provider registration/activation, network/DNS/TLS request, external data transfer, account privacy/quota change, paid service/dependency/quota, W3 or Netlify change.
- Known limitation: JVM/CI tests do not validate physical Android Keystore/TEE, actual Activity UI lifecycle on a device, TLS against a real provider, or provider quality. Those remain outside D10 and require separate review/approval.
- Next gate: separate owner review for live activation; no activation work is authorized automatically.


## D11 — first synthetic live-request safety design (2026-12-21)

- Starting baseline inspected: `16190ef784a6b107cf14bf7d6d053fd8b10fef87` on `main`.
- Read-only review covered the D10 design/closeout, D5 provider evaluation, Android provider HTTPS transport, broker/consent/runtime composition, MainActivity and manifest. Confirmed production remains local-only, no INTERNET permission exists, no provider is active, and no credential or live request has been used.
- Transport review identified a deadline gap: the current `HttpsURLConnection` path checks a monotonic deadline around I/O and sets connect/read timeouts, but the blocking output-stream write/flush has no independent write-timeout API. Credential review confirmed the Authorization header is materialized as an immutable String, which cannot be reliably zeroized.
- Reviewed current official Android URLConnection/HttpsURLConnection documentation and Groq rate-limit documentation. Public Free base limits remain 10 RPM, 100 RPD, 8K TPM and 200K TPD for GPT-OSS 120B/20B; exact organization quota remains unverified. No provider account was accessed.
- Added `docs/QX-NEUTRAL-AI-D11-SYNTHETIC-LIVE-REQUEST-SAFETY-DESIGN.md`. It proposes offline-only transport/cancellation hardening, minimizing credential lifetime without false zeroization claims, an isolated one-shot synthetic test surface, strict data/cost limits, and a separate explicit live-request approval gate.
- Design commit: `cdfed672888b24dc726e46021d51963c8d44ace7` on `main`.
- Status: **D11 design approved for D11-A/B offline implementation only.** D11-C remains separately gated and unauthorized.
- Not performed: no source implementation, INTERNET permission, DNS/TLS/network activity, provider registration/activation, credential entry/use, account setting change, paid service/dependency/quota, build/test, APK packaging/signing/install, W3 or Netlify change.
- Next step at draft close: owner approved D11-A/B offline implementation; its implementation and validation closeout are recorded below. D11-C remains a separate approval gate.


## D11 — owner approval, offline implementation and validation closeout (2026-12-21)

- Owner approved D11-A/B only: offline transport/credential hardening and a fixed synthetic proposal gate with fake-only tests. D11-C, INTERNET permission and all live provider requests remain outside approval.
- Source implementation commits on `main`: `4e054089f7bc1dd68d885bb88056a12e04c8c970`, `91dfe6013686ee420f6d62957be48092801b2b78`, `c56a98d9a044953537c4ddf0ef8dd3c46ef5c67b`.
- Files changed: `AndroidProviderHttpTransport.kt`, `AndroidProviderBroker.kt`, `AndroidProviderCredentialStore.kt`, `AndroidProviderBrokerFactory.kt`, `AndroidProviderConsentDialog.kt`, associated provider broker/transport/credential tests, and new `AndroidSyntheticProviderTrialGate.kt` plus its tests.
- Transport hardening: one scheduled request watchdog triggers request cancellation and active-connection disconnect; request writes are chunked at 4 KiB and check the same monotonic deadline around writes and flush. Timeout remains distinguishable from ordinary cancellation and generic transport errors.
- Credential handling: broker factory now obtains mutable decrypted `CharArray` buffers; decrypted bytes/decoder backing arrays are cleared; broker clears credential characters in `finally`. `HttpsURLConnection` still requires an immutable Authorization header String, so guaranteed zeroization is not claimed.
- Consent review now shows endpoint identity when supplied and the proposal digest binds that identity. New internal synthetic gate fixes provider/model/endpoint and one Arabic synthetic prompt; 512-byte prompt maximum, 30-second timeout, 16 KiB response cap, random 43-character request ID, digest-bound preview and one-shot confirmation. It has no transport, credential, persistence, UI or network dependency and is not wired to MainActivity or normal chat.
- Validation correction record: Android Workbench runs `50837070063` and `50837327821` initially failed Kotlin compilation due missing watchdog imports. Corrected in `c56a98d9`; no assertions were weakened.
- Final Android Workbench run `50837510658`: **SUCCESS**; host compilation passed. Inspected JUnit artifact `17452469077`: **214 tests across 20 suites, 0 failures, 0 errors, 0 skipped**. Synthetic gate 5/5, HTTP transport 14/14, credential store 11/11.
- Web Persistence run `50837510755`: **SUCCESS**, 55/55.
- Post-implementation review confirmed `AndroidManifest.xml` remains unchanged with no INTERNET permission; `MainActivity.kt` and production composition remain unchanged/local-only. All commits are direct on `main`; no merge.
- Known limits: fake tests cannot prove physical Android TLS/socket blocked-write interruption; the Authorization header String cannot be reliably zeroized; no provider-specific output-token field was added; trial preview is not exposed as a production UI action. These are recorded as D11-C prerequisites/review items.
- Not performed: no provider registration/activation, real API key, account setting/quota/ZDR check or change, DNS/TLS/network request, external data transfer, paid service/dependency/quota, APK packaging/signing/install, physical-device test, W3 or Netlify change.
- Status: **D11-A/B offline implementation and CI validation CLOSED.** D11-C remains a separate owner-approval gate; no live provider request is authorized.


## D11-C — live-request readiness gate review (2026-12-21)

- Review performed read-only against current `main`: D11 design, Android transport, broker, credential store/factory, consent dialog, synthetic trial gate, production composition, MainActivity and AndroidManifest; current official Groq and Android documentation reviewed.
- **Decision: BLOCKED — not ready for live request or live app connection.**
- Current state reconfirmed: no INTERNET permission; MainActivity and production composition remain local-only; synthetic trial gate is internal and not wired to app UI; no provider activated and no live request performed.
- Blocking finding 1: the consented `proposal.endpointIdentity` is displayed and digested, but it is not carried through `ProviderTransportRequest` or checked against the separately injected `AndroidProviderEndpoint`. A misconfigured transport could contact a different host than the consent screen displayed. Bind descriptor identity end-to-end and test mismatch before credential read/connection.
- Blocking finding 2: request body does not set `max_completion_tokens`. The 16 KiB response cap is not an output-token or provider-usage cap. Groq API docs currently support `max_completion_tokens`; add a small fixed cap, include it in consent/digest, and test exact serialization.
- Blocking finding 3: fake watchdog tests do not establish blocked-write interruption on real Android TLS/socket implementation. Run controlled local-only physical-device timeout/cancellation tests before any external request. Android URLConnection docs specify connect/read timeout behavior but do not document a separate write timeout.
- Blocking finding 4: actual authenticated account Free tier, payment-method/paid-upgrade state, exact organization/model quota and current Global + Inference ZDR remain unverified. Public base Free limits for GPT-OSS 120B are 10 RPM / 100 RPD / 8K TPM / 200K TPD, but exact organization limits must be read from authenticated account. Historical ZDR screenshot is not current confirmation.
- Privacy: Groq says usage metadata is always collected; inference content may be temporarily logged up to 30 days for reliability/abuse unless ZDR applies. First request must be fixed synthetic text only, with no history, personal/project data, files or tool results.
- Remaining risk: immutable Authorization header String cannot be guaranteed zeroized. Preserve disclosure. No retries or provider fallback.
- D11-C exit criteria and app-integration/release sequence are recorded in `docs/QX-NEUTRAL-AI-D11-SYNTHETIC-LIVE-REQUEST-SAFETY-DESIGN.md` section 10.
- Official sources checked 2026-12-21: Groq API Reference (`max_completion_tokens`, `include_reasoning`, chat-completions endpoint); Groq Rate Limits (Free base limits and organization-specific Limits page); Groq Your Data (usage metadata, inference retention and ZDR); Groq Billing FAQs (Developer tier requires valid payment method and is usage-billed); Android URLConnection API (connect/read timeout behavior).
- No source code, app manifest or production UI changed in this review. No tests were run because this was a read-only readiness audit. No DNS/TLS/network activity, real credentials, external request, account setting change, paid service/quota, APK build/sign/install or physical-device test occurred.
- Documentation-only commits are direct on `main`; no merge is required. APK installation remains separately gated.
- **Status:** D11-C review documented as BLOCKED. Next technical step, if authorized, is offline remediation of endpoint binding and token cap plus physical-device local-only validation; live activation remains a separate explicit approval.


### D11-C offline remediation progress — 2026-12-21

- Implemented strict end-to-end binding between the consented endpoint identity and the immutable HTTPS transport descriptor. Broker validation runs before consent and credential loading; transport validates again before opening a connection.
- Added a fixed 256-token output ceiling through synthetic preview, proposal, digest, consent display and transport request; serialized as `max_completion_tokens` and validated in broker/transport.
- Added endpoint substitution, request serialization, and digest-tampering regression tests. Synthetic preview now explicitly carries the cap.
- Source/test commits: `c83ac56e6bd5d2ef652cf8c8e4c021dc7761c1da`, `00d2d6f8e144fd8ffa58cc9e51b8960a1ee4132a`, `9d1593792c88c72933f8fd6ddabcd05aeb64c071`, `8fa1b828c7620c3c4b24f6c3e149d544eda24e3a`, `53efa6f529ec034570cb6b83eae6ad44b3c9f348`, `6629e00f109ec5732e2c406b972f869bffe79836`, `8506477457f06cd5684aab4454dd5ce2c8a5ca66`, `cf09e78b84036463a6785cec1aaf17fe4ce8e385`, `9ee6d096ca1ba5a8a5bc7e51d6aa4cfd7dc34690`, `57f53831aec35827b2e8ed2ea78c722f2a89ee61`.
- Web Persistence run `50843512552` SUCCESS. Final Android Workbench run `50843601885` pending at time of record; Android XML/test results not yet available.
- No production UI wiring, INTERNET permission, provider activation, real credential, external request, account setting change, APK build/install or device test.
- D11-C remains BLOCKED until Android CI/XML passes, physical-device local-only cancellation test is completed, and authenticated provider account Free/payment/quota/ZDR state is verified. Live activation remains a separate explicit approval.


### D11-C protocol consistency correction — 2026-12-21

- Android Workbench run `50843601885` completed with **216 tests, 3 failures, 0 errors, 0 skipped**. Host Kotlin compilation succeeded. The three failures were two bridge-dispatch tests and one HTTP broker-denial test.
- Root cause: D11-C added the 256-token ceiling to the broker proposal digest, but the older local bridge v1 schema and dispatcher still omitted that field. The HTTP denial test also omitted the now-required exact endpoint identity, so endpoint validation correctly rejected before the consent-denial assertion.
- Corrected protocol parity in Node and Android: provider-request `limits` now carries and validates `maxCompletionTokens` in the range 1..256; dispatcher passes the validated value into the broker proposal; test envelopes/digests now bind the 256-token cap. The HTTP denial test now supplies the trusted descriptor endpoint identity.
- Fix commit on `main`: `9f5debaa8118d544558ceb5873dfbc24063eeeca` (seven source/test files). Direct commit on `main`; no merge.
- Revalidation for this commit is pending. No test success is claimed yet. If failures remain, inspect exact XML/logs and correct without weakening assertions.
- Scope remains offline-only: no production provider wiring, INTERNET permission, provider activation, real credential/request, external data transfer, account changes, paid services/quota, APK packaging/signing/install, physical-device test, W3 or Netlify changes.

### D11-C automated validation result — 2026-12-21

- Final offline remediation source commit: `9f5debaa8118d544558ceb5873dfbc24063eeeca`.
- Android Workbench run `50845278789`: **SUCCESS**. Host Android Kotlin compilation passed; no APK packaging task was run. Inspected uploaded JUnit XML artifact `17457810271`: **216 tests across 20 suites, 0 failures, 0 errors, 0 skipped**. Key suites: bridge protocol 4/4; bridge dispatcher 3/3; broker 12/12; HTTP transport 15/15; synthetic trial gate 5/5.
- Web Persistence run `50845278722`: **SUCCESS**. Inspected logs: QX Core **762/762**, static web output build succeeded, Web Persistence **55/55**.
- The three failures from Android run `50843601885` (216 tests, 3 failures) were resolved by carrying `maxCompletionTokens` through the local Node/Android bridge envelope and dispatcher, and by updating the broker-denial test to use the exact trusted endpoint identity. The corrected run above is green; no assertions were weakened.
- MCP package's dedicated `npm test` suite was **not run in this validation**: its workflow is configured for selected feature-branch pushes, pull requests, or manual dispatch; no GitHub workflow-dispatch action is available through the current connection. Do not treat Android/QX Core/Web Persistence runs as a substitute for that MCP suite.
- Current main contains source commit `9f5debaa8118d544558ceb5873dfbc24063eeeca`, worklog validation commit `e587b3e231f20161b32b7c93050477d6d56527d6`, and design status commit `203990a57030f0363778277acabe3fdfcda940a6`; all commits are direct on main, no merge.
- Remaining D11-C blockers: physical Android device validation of cancellation/blocked-write behavior (not run; no APK built/installed) and fresh authenticated Groq account Free/payment/quota/Global+Inference ZDR verification (not performed). No real provider request, activation, INTERNET permission, account change, paid service/quota, APK packaging/signing/install, W3 or Netlify change.
- **Status:** endpoint-binding/token-cap offline remediation and Android/QX Core/Web Persistence CI are validated. D11-C remains **BLOCKED** pending the two external/device evidence gates and the separately gated MCP package suite; live activation and app connection remain unauthorized.


### Mwmbl on-device search verification — 2026-12-21

- Owner supplied a screenshot from the installed ALI-QX Android app showing a successful search for `Github` through the Mwmbl source. The UI displayed one result ("GitHub: Let's build from here") with its HTTPS destination and snippet.
- The same screenshot showed the MCP environment check completing successfully via `qx_environment_list`.
- The previously reported Termux stdout truncation error was absent in this observed search result. This confirms the end-to-end Mwmbl search path on the tested device for this query.
- This is a user-provided on-device observation; it is not a substitute for the automated test results recorded above, nor does it validate every possible response size or query.
- No AI provider was activated, no API key was used, and no provider conversation data was sent externally. Mwmbl search occurred only after the user explicitly submitted the query.

### Mwmbl response-size and Termux transport correction — 2026-12-21

- Reduced the Mwmbl server default to one result, title length 80 and snippet length 100. The MCP response retains the complete bounded `structuredContent` object while its text content now contains only a short notice, avoiding duplicate serialization of the result payload. The existing 1 MiB streamed-body limit, content-length pre-check, strict UTF-8 decoding and cancellation protections remain intact.
- Android search rendering is independently bounded to at most three validated HTTPS results, title length 120, snippet length 180 and URL length 384. The search field now uses first-strong text direction and provides explicit **تحديد الكل** and **مسح** controls.
- Corrected Termux transport length validation: `stdout_original_length` is compared with Java `String.length()` (UTF-16 code units), while the independent 64 KiB UTF-8 byte ceiling remains enforced. Genuine truncation and oversized responses continue to fail closed.
- Validation performed in the detached build worktree: focused MCP tests **25/25 passed**; full MCP package suite **130/130 passed**; scoped `git diff --check` passed. Focused Android transport guard tests passed, followed by the full Android `:app:testDebugUnitTest` task (**BUILD SUCCESSFUL**).
- Android debug APK rebuild completed successfully. `apksigner verify --verbose` reported **Verifies**, v2 signature enabled and one signer. APK size **1.7 MB**; SHA-256: `6530b40e2d97a9e55940a41ad11433091f739c7a14ac640ca6d89b27e49b63ed`. Termux `zipalign` verification did not complete and is not claimed.
- Owner-provided device screenshot confirms a successful manually initiated Mwmbl search for `Github`, a displayed GitHub result, and a successful `qx_environment_list` MCP check; the prior truncation error was absent. The screenshot also shows the select-all and clear controls.
- No build-tool/Termux toolchain files or settings were changed; no tool was deleted or replaced. No provider activation, API key, Android INTERNET permission, external AI request, paid service/quota, auth/Netlify changes, W3 or unrelated project work was performed.
- D11-C remains **BLOCKED** for its separate physical provider-transport cancellation evidence and authenticated provider-account Free/payment/quota/ZDR verification. This Mwmbl device test does not close or authorize live AI-provider activation.


### Mwmbl / Termux Android response transport — phase closeout — 2026-12-21

- **Status: CLOSED — SUCCESS.** Pull request [#299](https://github.com/alisrm73/ALI-QX/pull/299) was merged into `main`.
- Merge commit: `c0838e539f1b6c9344e1d24085b2a560fc4bb173`. The merged change set contains 8 files (84 additions, 13 deletions).
- GitHub Android Workbench run `50891945349` (#540): **SUCCESS**. All job steps completed, including Android host compilation, Android local unit tests, detailed test report publication and XML report upload.
- The same pull-request head had successful MCP package tests (`50891945269`), QX Core QIR (`50891945266`), QX VM (`50891945257`), Browser validation (`50891945279`) and Web Persistence (`50891945271`).
- The owner-provided on-device Mwmbl search and `qx_environment_list` confirmation, local full MCP tests (130/130), Android unit-test task, APK build and signature verification are recorded in the preceding entries.
- Scope remained limited to Mwmbl response sizing/deduplication, Android search UI/result bounds, and correct Termux stdout length validation. No build tools/settings, auth/Netlify files, provider activation, API credentials, Android INTERNET permission, paid services/quota or unrelated project files were changed.
- **Decision:** close this Mwmbl/Termux transport correction as a successful completed phase. D11-C remains a separate blocked phase; this closeout does not clear its provider transport/device and authenticated provider-account verification gates.


### D11-C — physical Android local TLS cancellation and timeout validation — 2026-12-22

- Validation scope: physical-device test against a temporary HTTPS server bound only to `127.0.0.1:8443`. The app used a fixed synthetic message, a synthetic non-provider credential value, a pinned local test certificate, and the exact local endpoint. No conversation history, Groq credential, provider account, or user content was used.
- Device result 1 — cancellation: the installed Debug app displayed **"نجح اختبار الإلغاء: أوقف النقل اتصال TLS المحلي."** The local server log recorded the synthetic request and client disconnect.
- Device result 2 — deadline: the installed Debug app displayed **"نجح اختبار المهلة: أوقف النقل الطلب عند انتهاء الوقت."** The local server log recorded the synthetic request and client disconnect.
- The tests establish cancellation and deadline enforcement while the HTTPS request was awaiting the delayed local server response. They do **not** establish interruption of a socket write that is physically blocked; that separate blocked-write case remains unverified.
- During this temporary test only, INTERNET permission was added to the Debug source manifest; the Release manifest was confirmed to have no INTERNET permission. After testing, the temporary Debug manifest, probe UI/class, pinned test certificate resource, and local-endpoint exception were removed from app source. The temporary BuildConfig generation setting was also removed.
- Post-cleanup validation: Android `:app:assembleDebug` and `:app:processReleaseManifest` completed with **BUILD SUCCESSFUL**. Both merged Debug and Release manifests were checked and contained no `android.permission.INTERNET`. Source scans found no remaining temporary TLS probe references or INTERNET permission in app source.
- Android `:app:testDebugUnitTest` completed successfully after the local endpoint validation correction and before removal of the temporary test harness. A post-cleanup full unit-test rerun and post-cleanup APK signature/hash check are not claimed here.
- Local evidence retained in the detached Termux worktree under `local-tls-test/` (server log, local test certificate and keystore); these files were not added to the repository. Build caches/assets and pre-existing unrelated worktree items were preserved. Mwmbl/Termux transport changes were not modified by the TLS cleanup.
- No external DNS/TLS connection, Groq request, provider activation, real API key, account setting change, paid service/quota, or external data transfer occurred. No build tools or Termux packages were installed, upgraded, deleted or replaced.
- **Status:** physical-device local HTTPS cancellation and deadline-wait tests **PASSED**. Physical blocked-write cancellation remains **NOT VERIFIED**. Authenticated Groq Free/payment/quota/Global + Inference ZDR verification remains **PENDING**. Therefore D11-C remains **BLOCKED**; no live provider activation or app connection is authorized by these local tests.


### D11-C — physical Android blocked TLS write cancellation — correction and final local cleanup — 2026-12-22

- This entry supersedes the earlier statement above that physical blocked-write cancellation was unverified. A separate controlled test was completed on the installed Android Debug app using a temporary local HTTPS server bound only to `127.0.0.1:8443`.
- The server completed the TLS handshake, deliberately did **not** read the HTTP request body, and held the socket open. Its log explicitly recorded: `TLS handshake complete; HTTP body will NOT be read.`
- The Android app displayed the successful cancellation result: **4096 / 126275 bytes** written when cancellation stopped the transfer. The remaining request body was not written. This establishes physical-device cancellation during a blocked TLS socket write, not merely while waiting for the server response.
- Test inputs were synthetic only: fixed synthetic Arabic message, synthetic non-provider credential value, and pinned local test certificate. No chat history, personal/project content, Groq credential, provider account, external hostname or external provider was used.
- After the test, the temporary Debug INTERNET manifest, probe class/UI, local certificate resource, local endpoint exception, write-progress callback, and temporary BuildConfig setting were removed from application source. The local test server/evidence and backups under the owner's detached Termux worktree were retained and were not added to Git.
- Post-cleanup source inspection: no `INTERNET` permission in app source; no temporary localhost/probe/callback references; Debug source overlay contains no files. `git diff --check` passed. Mwmbl search UI changes remained present.
- Post-cleanup Android build: `:app:assembleDebug` and `:app:processReleaseManifest` completed with **BUILD SUCCESSFUL** (40 actionable tasks; 16 executed, 24 up-to-date). The owner inspected all four generated merged-manifest outputs for Debug and Release; none contained `android.permission.INTERNET`. Source manifest scan also returned no match.
- No toolchain binaries, packages, build caches, generated QX Core assets, unrelated worktree files, or original `~/ALI-QX` worktree contents were deleted or replaced. No dependency installation or paid service/quota was used.
- **Updated D11-C evidence status:** endpoint-binding/token-cap offline remediation and automated validation are green; dedicated MCP package suite 130/130 passed in the Mwmbl PR validation; physical Android blocked-write cancellation **PASSED**; temporary test permission was removed and both Debug/Release merged manifests are confirmed free of INTERNET permission. Authenticated Groq account Free/payment/quota/Global + Inference ZDR verification remains **PENDING**. Therefore D11-C remains **BLOCKED only on the account-specific verification gate**; no live provider request, provider activation, production app connection, or external data transfer is authorized.


### D11-C — authenticated Groq account review — 2026-12-22

- Owner-provided account-page evidence reviewed in this conversation; no account connector, API key, or live provider request was used.
- Billing page showed **Free** as the current plan at **$0**. Developer and Enterprise were not shown as active plans; the page stated Developer upgrades were temporarily unavailable. This confirms the displayed current plan, but does not establish whether a payment method is saved or whether any separate financial arrangement exists.
- Current Project Limits page showed the following for `openai/gpt-oss-120b` and `openai/gpt-oss-20b`: 10 requests/minute, 100 requests/day, 8K tokens/minute, and 200K tokens/day. These are account/project limits displayed by the owner, not a guarantee of uninterrupted service or future quota.
- Data Controls page showed Global ZDR **Enabled** (with API-specific settings overridden), Inference APIs ZDR **Enabled**, Batch **Off**, and Fine-tuning & LoRA Inference **Off**. No settings were changed.
- No API key was viewed, created, or used. No provider descriptor was activated; no network request was sent to Groq; no user conversation or project content was transmitted.
- Existing D11-C technical evidence remains: offline endpoint-binding/token-cap remediation and validation; MCP package suite 130/130; physical Android local TLS response-wait cancellation and deadline tests passed; physical blocked TLS write cancellation passed at 4096/126275 bytes against a local-only server that did not read the HTTP body; temporary Debug INTERNET permission and harness removed; post-cleanup Android build succeeded and Debug/Release merged manifests were confirmed without INTERNET permission.
- Cost gate: current plan is visibly Free at $0. Saved payment-method status was not shown in the supplied Billing content and remains **unverified**. No paid upgrade, purchase, or paid quota was initiated.
- **Updated status:** D11-C technical validation and owner-provided Groq plan/limits/ZDR review are complete. The only remaining account-financial uncertainty is whether a payment method or separate billing commitment exists; it is not evidence of a paid plan. Provider activation and any live request remain separately gated by explicit owner approval.
- **Decision:** record the account evidence without changing Groq settings or enabling the provider. Keep QX provider-neutral and local-only by default. No next implementation phase is authorized by this documentation update.

### D11-D — owner-authorized one-shot Groq synthetic trial wiring — 2026-12-22

- Owner explicitly approved adding Android INTERNET permission and using it only for the fixed synthetic Groq trial described in the in-app preview and final per-request consent. This approval does not enable Groq for ordinary assistant chat.
- Implementation branch: feat/groq-synthetic-trial-activation, based on main e1ff1b1f4ca16488b6fce289f9d2717ec7fec9bc.
- Added AndroidGroqSyntheticTrial.kt, which uses the existing one-use AndroidSyntheticProviderTrialGate, the encrypted provider credential store, native AndroidProviderHttpTransport, and the broker's exact consent dialog. Trusted endpoint is fixed to https://api.groq.com/openai/v1/chat/completions; only openai/gpt-oss-120b is allowed for this trial.
- The request is one fixed synthetic Arabic user message, one attempt, 30-second deadline, 16 KiB response cap, 256 completion-token cap, include_reasoning:false, tool_choice:none, no tools, no retries, and no streaming. No conversation history, files, project data, clipboard, or tool results are read or sent. The result is displayed transiently and is not appended to chat history.
- UI has a first synthetic preview and a second exact broker consent dialog. The broker reads/decrypts the API credential only after the second consent. Activity stop/destroy cancels the request. Credential remains encrypted with Android Keystore and is never sent to Termux, MCP or QX Core.
- Main manifest now declares android.permission.INTERNET; cleartext traffic remains disabled. No WebView URL policy, Termux/MCP transport, QX Core, Netlify, or provider-neutral shared protocol changes were made.
- Groq disclosure was refreshed from owner-provided account evidence (2026-12-22): Free $0, displayed GPT-OSS limits 10 RPM / 100 RPD / 8K TPM / 200K TPD, Global ZDR and Inference APIs ZDR enabled; saved payment method status not visible. No billing settings changed and no upgrade or purchase initiated.
- Source implementation commits: manifest 52203523e53d89d7e1e6cada8bb86e846ef90480; gate disclosure 2c0c1330e9393a4968325998a9f593f90e5c9231; disclosure test 483d5fdde0e1dc3b73822d913e366665106bfcaf; trial runner a3b3fa10c2b104752c4c01beedfd8bddefbe782d; settings copy d4759521375b17a0785b3ca589ac580640bfa51d; MainActivity 57a602132b46c7df40f5368eb9c65b7104cd2e27; Kotlin literal correction commits 6f3b9a7d9f34c02ed0df70e35547a156e03438e8 and 09d096c5f80dde3266a8eb9c9c4ba0f83fe29442.
- Validation status at documentation time: Android CI and build validation pending. No API key entered, no real Groq request sent, no APK built/installed, and no merge to main. The trial is not yet operational until validation, app installation, owner-entered credential, and final in-app consent.
- Decision: keep ordinary assistant local-only. Proceed only with validation of this isolated one-shot trial; do not activate automatic or normal-chat provider routing.

### D11-D validation and one-attempt hardening — 2026-12-22

- Added AndroidSyntheticProviderTrialUseStore with an app-private durable one-attempt latch. It is claimed only after the final exact broker consent and before credential decryption; a denied/cancelled consent does not consume the attempt. A later manual retry is blocked after the single attempt is claimed.
- Added a visible cancel action during the in-flight trial. Activity onStop/onDestroy also cancels; transport cancellation disconnects the active HTTPS connection.
- First Android validation run 50980225059 failed 1 of 217 tests because AndroidSyntheticProviderTrialGateTest still expected the obsolete disclosure phrase “غير متحقق منها” after the account disclosure was updated. Kotlin host compilation succeeded. The stale assertion was corrected to assert the current Free/unknown-payment disclosure; no production assertion was weakened.
- Final Android Workbench run 50980589229 on source head eedbf20085fb032aceb1a5b52252ec78ff58e208: SUCCESS. QX Core assets synchronized, browser runtime and embedded UI syntax checks passed, Kotlin host compilation passed, and Android local unit tests passed **219/219 (0 failures, 0 errors, 0 skipped)**. The two durable one-attempt store tests and updated consent-denial test passed.
- Web Persistence run 50980589627: SUCCESS, 55/55 tests passed. QIR run 50980589434, VM run 50980589343, and browser validation run 50980589308 also succeeded on the same head.
- PR #302 remains open for owner review. The INTERNET permission exists only on this PR branch, not main. CI did not package an APK. No API key was entered, no real Groq request was sent, and no APK was built or installed.
- Decision: source validation is green. Do not merge without owner approval; after merge, build/install and key entry still require the appropriate separate authorization. The only approved live action remains the one fixed synthetic request after the user enters the key and confirms both in-app screens.
