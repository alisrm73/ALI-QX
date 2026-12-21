# QX Neutral AI — D3 Android Broker-to-Conversation Wiring Design

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`.
- Target branch: `main`.
- Status: **owner-approved; D3 implementation in progress; offline/test-only**.
- Prerequisites: D1 and D2 are closed and validated.
- Governing documents:
  - `docs/QX-NEUTRAL-AI-PROVIDER-BRIDGE-SPEC.md`
  - `docs/QX-NEUTRAL-AI-RESPONSE-FLOW-DESIGN.md`
  - `docs/QX-NEUTRAL-AI-BRIDGE-V2-PROTOCOL-DESIGN.md`
- Scope: offline/test-only Android wiring from the isolated text-only runtime through the existing consent/broker boundary to exactly-once local conversation append.

## 1. Owner-approved decisions carried into D3

The owner approved the following design constraints on 2026-12-21:

1. V2 is the only protocol used by the D3 request/response lifecycle. Do not mix V1 envelope fields or validation into this path. Preserve V1 unchanged for existing callers outside D3.
2. Persist the pending request and conversation state so completion and visible append are one durable transaction.
3. Preserve every existing conversation message and its identifiers during storage migration.
4. Keep the remote-facing text path isolated from MCP tools, tool results, workspace/project data, files, shell, build/repair operations, and Mwmbl.
5. Handle denial, timeout, cancellation, Activity destruction, Android process restart, device reboot, duplicate response, stale response, and transport failure fail-closed.
6. Use an injected fake transport in D3 tests only. No production transport or external request.

The owner explicitly approved this revised D3 design and implementation on 2026-12-21. Implementation may proceed only within the offline/test-only scope and the constraints below; this approval does not authorize provider activation, production transport, external network use, APK installation, D4, or D5.

## 2. Current baseline and verified constraints

The reviewed `main` source has these relevant properties:

- `AssistantConversationStore.kt` currently stores messages in one app-private `conversation.bin` file, format version 1. Writes use a temporary file, fsync, and atomic move when supported, but currently fall back to a non-atomic move if atomic move is unavailable.
- The current conversation store limits each message to 8 KiB UTF-8 and conversation content to 128 KiB. It stores at most 100 messages. These are conversation-content limits, not a bound on the complete future D3 snapshot.
- The reviewed Android assistant screen shares MCP state in parts of its UI, and the send path still uses the legacy V1 Termux assistant call. D3 must remove MCP discovery/readiness as a prerequisite for text-only conversation while keeping explicit MCP tool features (including Mwmbl) independently gated.
- `AndroidProviderBridgeDispatcher.kt` is V1-based and must not be reused by D3.
- `AndroidProviderBrokerSession` already composes the encrypted credential store, consent boundary, broker, and injected `ProviderTransport`; its transport has no default production implementation.
- `AssistantBridgeV2Protocol.kt` validates V2 envelopes and digests, but it does not persist requests or enforce durable state transitions.
- `ai-assistant-text-runtime.js` exposes a separate `createQXTextAssistantRuntime()` with bounded `prepare()` and plain-text `validateResponse()`. It accepts no MCP/provider/host-action dependencies.

These are source-review findings, not new test results. No code was changed and no new tests were run while preparing this design.

## 3. Mandatory architecture: a dedicated text-only Termux entry point

D3 must not route text-only preparation through the current tool-enabled `mobile-stdio.js` assistant server.

Add a dedicated, one-request Termux entry point (proposed path: `integrations/mcp-server/src/assistant-text-stdio.js`) with a deliberately minimal import graph:

- Import only the V2 protocol validator and `ai-assistant-text-runtime.js`, plus Node standard-library input/output facilities.
- Do not import `index.js`, `ai-assistant-mcp.js`, `ai-assistant-runtime.js`, workspace providers, project providers, Mwmbl, or any MCP server factory.
- Accept one bounded V2 envelope from stdin and emit one bounded JSON result.
- Do not create an MCP server, call `listTools()`, enumerate tools, parse tool calls, or expose host actions.
- Do not perform network I/O or load credentials.
- Do not echo conversation text, request messages, data summaries, or response text to stderr/logs.

The Android client uses a dedicated method for this entry point. It may reuse the already-approved Termux process-launch and stdin transport mechanics, but it must not send a V2 envelope through the existing V1 `assistant/run` or `assistant/bridge` JSON-RPC endpoints.

### Text-only request/response exchange

1. Android selects only the bounded conversation messages allowed by the local conversation policy and creates a cryptographically random V2 request ID.
2. Android sends a V2 `prepare` envelope to the dedicated text-only entry point.
3. Node validates the V2 envelope and passes only its explicit messages, provider/model identifiers, data summary, and limits to `createQXTextAssistantRuntime().prepare()`.
4. Node returns a V2 `provider_request` proposal with Android-originated request ID, creation/expiry timestamps, and the V2 proposal digest. It does not contact a provider.
5. Android validates the complete V2 proposal and compares all fields to the locally selected request before persisting it or showing consent.

No system prompt, tool catalogue, tool definition, tool result, workspace context, project file, shell command, or implicit historical message may be added by the Node entry point.

## 4. Durable Android state and exactly-once append

### 4.1 One authoritative snapshot

Use one app-private durable state file as the authority for:
- Existing conversation messages.
- At most one active D3 pending request (the UI already serializes assistant requests).
- A bounded ledger of completed request IDs and proposal digests, retained independently of conversation clearing.
- The current storage schema version and boot/process markers.

The conversation, pending request transition, assistant message append, and completion receipt must be committed as one state snapshot. Do not split these authoritative facts across separately committed files or SharedPreferences.

### 4.2 Versioned migration without losing messages

Upgrade the existing `conversation.bin` format from v1 to a new version while retaining the same canonical file path.

Migration requirements:
- Read and fully validate the v1 file before changing anything.
- Preserve all message IDs, roles, exact UTF-8 content, and timestamps.
- Enforce existing conversation limits; do not silently truncate or discard messages.
- Start the migration write with AtomicFile.startWrite(), serialize the complete v2 snapshot to the stream returned by AtomicFile, flush and sync that stream, then call finishWrite(). Reopen through openRead() and validate every migrated message and state field, including the migration transaction ID.
- Use Android android.util.AtomicFile and its base/backup/recovery protocol as the only canonical replacement mechanism; do not perform a separate hand-written rename or keep the current non-atomic fallback. Verify exact API behavior on the supported Android API range before implementation. Migration is complete only after finishWrite() succeeds and a fresh openRead() returns a fully validated v2 snapshot. Before finishWrite(), use failWrite() on a failed write where applicable. If finishWrite() has an ambiguous outcome, do not blindly call failWrite(); reconcile through openRead() and the transaction ID, preserve both recovery candidates, and do not declare migration complete until the committed state is proven.
- After migration, load and verify the new snapshot before declaring storage ready.
- Never delete the original canonical file before the verified atomic replacement succeeds.

No automatic cleanup of unrelated files or old project data is part of D3.

### 4.3 Transaction semantics

All state mutations go through one serialized store transaction API. Enforce one Android app process for this store and expose a single application-scoped store/coordinator instance. All store instances in that process must share one process-wide mutex keyed to the canonical file path; no caller may construct an independent writer. Verify the manifest does not declare a separate process for this feature before implementation. If multi-process access is introduced, stop and design a cross-process file-lock protocol before proceeding. The transaction:
1. Loads and validates the current snapshot.
2. Checks request identity, state, expiry, process/boot marker, and duplicate receipt conditions.
3. Applies the complete state transition and message change in memory.
4. Validates all resulting bounds and invariants.
5. Starts an AtomicFile write, serializes the full snapshot, flushes and syncs the provided stream.
6. Calls AtomicFile.finishWrite(), then reopens the canonical state through AtomicFile.openRead(); validate the committed transaction ID, schema, conversation, pending state, and receipt invariants.
7. Returns success only after the reopened snapshot proves whether the transaction committed.

Do not claim that a failed post-rename/directory-metadata operation necessarily left the previous snapshot authoritative. Model this as commit_outcome_unknown: stop further writes, reopen through AtomicFile recovery, and reconcile by transaction ID. If exactly one valid committed state cannot be established, keep the store unavailable/read-only and preserve the base and backup artifacts for recovery. Never overwrite or delete either candidate during an ambiguous outcome. Do not claim a separate hand-written directory-fsync guarantee unless the exact Android filesystem/API behavior is verified on the supported baseline.

### 4.4 Exactly-once visible append

The completed-request ledger entry and assistant message append are committed in the same snapshot transaction.

- Each assistant message generated by D3 carries its source V2 request ID.
- Before append, the store rejects any request ID already present in the completed ledger or on an assistant message.
- The transaction changes the pending request to terminal `completed`, appends exactly one assistant message, and adds the durable completion receipt atomically.
- A retry after a crash either sees the old pending snapshot (and can safely revalidate/retry) or the completed snapshot (and rejects the duplicate); it must never see a committed message without its receipt or a receipt without its message.
- Keep a bounded ledger of 256 completed request IDs. When full, refuse new D3 requests rather than silently evicting replay protection. Conversation clearing must not clear this ledger.
- A missing pending record, mismatched digest, already-consumed ID, or terminal state always rejects the response.

The existing 8 KiB per-message conversation limit remains authoritative. D3 must set maxResponseBytes to no more than 8 KiB (and may choose a lower UI-safe limit). V2's 1 MiB protocol ceiling is not permission to append a 1 MiB conversation message. Existing 128 KiB conversation-content and 100-message limits remain unchanged. Before accepting a new user turn, preflight room for the user message and its possible assistant reply; do not begin a provider request if the turn cannot fit without exceeding message-count/content limits. Never truncate existing conversation content to make room.

## 5. Pending request record and lifecycle

Persist at least:
- V2 protocol identifier and request ID.
- Provider ID and model ID.
- Exact bounded outbound messages and data summary needed to reproduce the consent review.
- Timeout and response byte limit.
- Proposal digest.
- Creation and expiry timestamps from Android.
- Lifecycle state.
- Android process-instance marker.
- Device boot marker.
- Optional bounded response candidate and response digest after transport returns, before final validation/append.

The state machine follows D2 exactly:
- `prepared` → `awaiting_consent`, `cancelled`, `expired`, or `failed`.
- `awaiting_consent` → `running`, `denied`, `cancelled`, `expired`, or `failed`.
- `running` → `completed`, `cancelled`, `expired`, or `failed`.
- Terminal states are immutable.

No Termux process-local map is authoritative. The Android snapshot is the only pending-request authority.

### 5.1 Process and Activity lifecycle policy

- A new Android process instance invalidates any request left active by the previous process. On startup, mark it failed/cancelled in a durable transaction and discard any uncommitted response candidate. Do not auto-resume a provider operation after Android process death.
- A fresh Termux child process within the same Android process is allowed; it receives all required bounded V2 data explicitly.
- Activity destruction, Activity finishing, explicit user cancellation, or loss of the consent UI cancels the request. Cancellation is persisted before returning control.
- The UI coordinator serializes cancellation and completion through the same store transaction boundary. If cancellation commits first, a late response cannot append. If completion commits first, later cancellation cannot undo it.
- Configuration changes are treated conservatively as Activity teardown in D3; the request is cancelled rather than silently continuing under a new Activity instance.
- App process restart and device reboot must not revive an old request.

### 5.2 Device reboot and time

- Store Android's boot marker with each pending request using a read-only system boot identity/count source available on the supported Android baseline.
- If the boot marker cannot be read, differs from the stored value, or is inconsistent, invalidate the pending request; fail closed rather than guessing.
- Re-check wall-clock expiry immediately before consent, immediately before transport, after transport, before response validation, and inside the final append transaction.
- Expiry is `nowEpochMs >= expiresAtEpochMs`; the D2 maximum pending lifetime remains 120 seconds.
- Process restart invalidation is separate from reboot invalidation; both are required.

## 6. Consent, broker, and fake transport

- Use the existing native consent UI and broker composition; do not create a second consent mechanism.
- Show the exact provider/model, request ID, selected messages, data summary, timeout, and response byte limit represented by the persisted proposal.
- The consent grant must remain bound to the exact request ID and proposal digest.
- Persist the `awaiting_consent` state before displaying the dialog; persist `running` only after a valid grant.
- The credential loader remains behind the consent check. D3 tests use a test-only in-memory credential fixture; no real credential is entered, loaded, or stored.
- Inject a fake `ProviderTransport` only in Android tests. The fake returns deterministic bounded text or controlled failures and never opens a socket.
- No fake transport implementation may be installed as a production default or exposed as a selectable provider in the shipped app.
- Production transport remains absent; the user-facing provider path remains disabled outside the test harness.
- Broker cancellation must be connected to the same request cancellation token and durable state owner. A late fake response after cancellation must be rejected before append.
- Tests construct AndroidProviderBroker directly with fake consent authorizer, fake credential loader, and fake provider transport. Do not use the production session/factory test path if it instantiates the real encrypted credential store. No real credential file or Keystore entry is created or read by D3 tests.
- The production session remains disabled without a separately approved production transport. A fake transport is never registered in production composition.

## 7. Response validation and append sequence

1. Receive the fake transport result through the existing broker.
2. Check request ID, provider ID, model ID, proposal digest, response size in UTF-8 bytes, expiry, and current durable state.
3. Construct and validate the V2 `provider_response` envelope, including its response digest.
4. Persist the bounded response candidate against the still-running pending request. This is not yet a conversation append.
5. After Android independently validates the complete provider_response envelope and its digest against the durable pending request, send the V2 resume envelope to the dedicated text-only Termux entry point. The entry point validates the V2 envelope shape and calls createQXTextAssistantRuntime().validateResponse() for bounded plain-text validation. Its acknowledgement is only a local processing receipt; it is not independent authentication of the provider response. The V2 resume payload carries only proposalDigest, responseDigest, and text, so Node cannot independently recompute the full provider_response digest from that payload. Android remains authoritative for provider/model/request identity, original proposal digest, received timestamp/expiry, response digest, and UTF-8 byte limit before resume and again before append.
6. Re-check the Android pending record, process/boot marker, expiry, cancellation, proposal digest, and response digest.
7. In one durable snapshot transaction, append one assistant message, add the completed request receipt, and transition the pending request to `completed`.
8. Update the UI only after the store reports durable commit success.

If the process dies before step 7, startup invalidates the active request and no assistant message is appended. If it dies after step 7, the completed receipt and message are already committed together. A repeated response cannot append again.

## 8. Proposed code and test boundaries

Implementation is not part of this document. Expected D3 changes, if separately approved:

- `integrations/mcp-server/src/assistant-text-stdio.js` — dedicated V2 text-only prepare/resume entry point.
- `integrations/mcp-server/test/assistant-text-stdio.test.js` — no-MCP import/behavior boundary, prepare/resume, bounds, no text echo, no network.
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/AssistantConversationStore.kt` — versioned durable snapshot, migration, pending state, receipts, atomic transaction.
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/AssistantConversationCoordinator.kt` — orchestration, V2-only client flow, lifecycle/cancellation, broker and append coordination.
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt` — dedicated text-only invocation method; existing V1 methods remain unchanged for compatibility.
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt` — delegate assistant conversation UI to the coordinator without introducing a production transport.
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantConversationStoreTest.kt` — v1 migration, exact preservation, atomic failure, request ledger, append transaction.
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantConversationCoordinatorTest.kt` — end-to-end fake transport and lifecycle/race cases.

No dependency addition is expected. If implementation reveals a requirement for a new dependency, tool, permission, service, or paid quota, stop and request separate approval before adding it.

## 9. D3 acceptance tests

All tests use local temporary storage, deterministic clocks/boot markers, fake consent, and an injected in-memory fake transport. No network sockets or real credentials.

Required positive cases:
- V1 conversation file migrates with all IDs, roles, exact text, and timestamps preserved.
- V2 prepare produces a valid proposal with the same request ID and exact selected messages.
- Exact consent approval reaches the fake transport only after durable pending state is committed.
- Valid fake response passes V2 and text-only validation, then appears once in the conversation.
- Crash simulation before final append leaves no assistant message; crash simulation after commit reloads one message plus one receipt.

Required negative/adversarial cases:
- Consent denial never loads a credential or invokes transport.
- Invalid/mismatched V2 proposal, request ID, provider/model, or digest is rejected.
- V1 envelope presented to D3 is rejected; no silent downgrade.
- Empty response, invalid Unicode, and response over 8 KiB are rejected. Known JSON tool/function-call-shaped outputs are rejected by the text validator; this is not a general classifier for arbitrary prose. The security boundary is structural: the dedicated entry point has no MCP/tool imports, no tool dispatcher, and no host-action execution path, so response text is always inert text.
- Duplicate identical response, duplicate conflicting response, stale response, expired response, unknown request, and response for a terminal request do not append.
- Cancellation before response and cancellation racing response produce no append when cancellation commits first. Durable Android state is authoritative even if Termux does not stop immediately.
- The current Termux pending-result registry has no request-scoped cancellation handle. D3 adds an execution handle keyed by V2 request ID that cancels the waiting future, unregisters/ignores its late result, interrupts local work where safe, and enforces a bounded execution timeout. Physical termination of an already launched Termux child process is best-effort only unless a supported Termux cancellation primitive is verified. Do not claim cancelling the Android future necessarily kills the Termux process. The durable cancelled/terminal state makes every late result unappendable.
- Activity destruction/finishing cancels; a late response cannot append.
- Android process restart invalidates active pending request; a new process cannot append its old response.
- Device reboot/boot-marker mismatch invalidates active pending request.
- AtomicFile write/finish/reopen failure is reconciled by transaction ID; ambiguous outcomes block further writes and preserve base/backup artifacts. Tests cover failure before commit, failure during finish, process death around commit, backup recovery, and unknown outcome without falsely claiming the old snapshot is authoritative.
- Migration failure leaves the original v1 file intact and readable.
- Completed request ledger survives conversation clear; duplicate IDs remain rejected.
- Store limits remain enforced: 100 messages, 8 KiB per message, 128 KiB conversation content, 160 KiB pending record, 512 KiB complete snapshot, and 256 completion receipts. Boundary tests prove refusal does not discard older messages or receipts.
- Existing local QX tool flow and existing V1 callers remain unchanged.
- The assistant text-only composer sends without MCP tool discovery or MCP connection readiness; explicit MCP tool actions and Mwmbl retain their existing readiness checks.

## 10. Security, privacy, and cost boundaries

D3 remains offline/test-only:
- No provider registration, selection, activation, or discovery.
- No real API key or credential entry/loading.
- No production HTTPS transport, socket, DNS lookup, or external request.
- No Android INTERNET permission or WebView CSP change.
- No credential passed to Termux, Node, MCP, QX Core, logs, or conversation storage.
- No tool catalogue, tool result, project/workspace context, files, shell, build/repair, or Mwmbl in the text-only request.
- No paid service, quota, dependency, upgrade, APK build/sign/install, W3, Netlify, or unrelated project change.
- QX remains provider-neutral; no provider becomes required or authoritative.

## 11. Review gates and implementation order

This D3 design must be reviewed before implementation. After explicit owner approval of this document:

1. Implement and test the dedicated text-only Termux entry point in isolation.
2. Implement the versioned Android store migration and transaction layer; prove v1 preservation and atomic failure behavior.
3. Implement the Android conversation coordinator with V2-only flow, existing consent/broker composition, and test-only fake transport.
4. Connect the Activity UI to the coordinator while keeping production provider transport absent. Remove MCP discovery/tool-list readiness and MCP busy-state coupling as prerequisites for the text-only assistant composer; keep MCP tool actions separately gated.
5. Run focused Node tests, full MCP tests, Android Workbench tests, and Web Persistence; inspect XML reports and record exact results.
6. Conduct a source-level security/data-flow review and close D3 only after every acceptance case passes.

Do not start D4 or production networking as a consequence of D3 approval. D4 remains a separate validation phase; any real provider/transport work requires a separate design and explicit approval.

## 12. Current state

- D1: closed and validated.
- D2: closed and validated; MCP 236/236 and Android 163/163 as recorded in the work log.
- D3: design revised after technical review; awaiting owner approval. **No D3 source implementation has started.**
- Tests during this design update: none.
- Files changed by this design update: documentation only.
- Provider/credentials/network/permissions: none.
- APK/install state: no APK built, signed, or installed for D3.
- Next step: owner reviews this amended document and explicitly approves or requests changes. Only then may D3 implementation begin.

## 13. Technical review amendments (2026-12-21)

The first design review identified six implementation-critical gaps. This amendment resolves them at the design level; it does not modify source code.

### 13.1 Remove MCP readiness coupling from the assistant composer

The reviewed Android UI path shares MCP state in the assistant screen. D3 must make the text-only assistant composer independent of MCP tools/list discovery, MCP connection-ready state, and MCP tool-call busy state. The dedicated text-only assistant operation has its own in-progress/cancellation state. Mwmbl and all explicit MCP tool operations retain their current readiness checks and behavior.

### 13.2 Android durable commit and ambiguous outcomes

Use android.util.AtomicFile as the Android-supported base/backup/recovery abstraction, after verifying exact supported API behavior during implementation. Do not claim a directory-fsync guarantee the app cannot demonstrate.

A snapshot includes a unique transaction ID. After finishWrite(), reopen using openRead() and validate the transaction ID and full snapshot. If failure occurs around the base/backup rename boundary, classify it as commit_outcome_unknown, stop writes, and reconcile through AtomicFile recovery. If the committed state cannot be proven, keep the store read-only/unavailable and preserve both base and backup candidates. Never overwrite a potentially committed snapshot merely because a write call threw.

Migration follows the same protocol and is complete only after the reopened v2 snapshot validates. A failed migration must leave a recoverable v1 source. The current non-atomic fallback is prohibited.

### 13.3 Single-writer invariant

D3 is single-process. Check the Android manifest to confirm this feature is not configured in a secondary process. The application exposes one application-scoped conversation store/coordinator, and all access shares a process-wide mutex keyed by canonical file path. Independent writers are forbidden. Any future multi-process requirement is a separate design gate requiring a cross-process lock protocol.

### 13.4 Explicit storage caps and turn preflight

- Complete serialized state snapshot: maximum 512 KiB.
- Pending request plus any response candidate: maximum 160 KiB.
- Completed request ledger: maximum 256 receipts, never silently evicted.
- Conversation: retain 100-message, 8 KiB/message, and 128 KiB total content limits.
- Before a user turn starts, preflight room for the user message and one possible assistant response. If the turn cannot fit, refuse before invoking the broker; never truncate prior messages.

All metadata and serialization overhead count toward the complete snapshot cap. A cap failure rejects the new operation and preserves the prior committed state.

### 13.5 V2 response verification versus text-only resume

Android is the trust authority for the full V2 provider response. It validates request ID, provider/model, proposal digest, response digest, timestamp/expiry, durable pending state, and UTF-8 byte cap against the stored proposal.

The V2 resume operation payload contains only proposal digest, response digest, and text. Therefore the Node text-only entry point cannot independently recompute the original full provider-response digest from resume. Its acknowledgement means only that bounded text passed the local text validator. It is not provider authentication or a substitute for Android verification. Do not change the already-validated V2 protocol as part of this documentation amendment.

The text runtime currently rejects empty/oversized output and known JSON tool-call shapes. That heuristic is not a general detector of all tool-like language. Safety comes from the entry point import/authority boundary: no MCP server, tool dispatcher, host actions, or execution path exists, so all accepted output remains inert conversation text.

### 13.6 Request-scoped cancellation and test dependency injection

The current Termux pending-result registry has no request-scoped cancellation handle. D3 adds a handle keyed to the V2 request ID to cancel the waiter, unregister/ignore late results, interrupt local work where safe, and enforce a bounded timeout. Killing an already launched Termux child is best-effort unless a supported Termux cancellation primitive is verified; durable Android cancellation remains authoritative and prevents any late append.

D3 broker tests construct the broker directly with fake consent, fake credential loader, and fake transport. They must not instantiate the production factory that creates the real encrypted credential store. No real Keystore/credential access occurs in tests.

### 13.7 Review and implementation state

The six review findings were incorporated into this design. The owner approved both the revised design and D3 code implementation on 2026-12-21. The implementation record and actual validation evidence are maintained in section 14 and `docs/QX-INTELLIGENCE-WORKLOG.md`.

D3 remains offline/test-only. The Android production composer may prepare and validate a local V2 request, but with no provider selected or transport configured it must clearly report that no model response was generated. The coordinator's broker path is exercised with injected fakes in tests only.

## 14. D3 implementation record (2026-12-21)

### 14.1 Implemented source boundaries

- Added `integrations/mcp-server/src/assistant-text-stdio.js`. It reads one bounded V2 envelope, strictly decodes UTF-8, uses only the V2 protocol and D1 text runtime, and returns bounded JSON. It has no MCP server, tool dispatcher, workspace/project provider, Mwmbl, host-action, credential, or network import.
- Added `integrations/mcp-server/test/assistant-text-stdio.test.js` and exported the entry point from the MCP package. Tests cover V2 prepare/resume, response size, tool-call-shaped output rejection, inert tool-like prose, bounded stdin, malformed UTF-8, and import-boundary inspection. **These Node tests have been authored but were not executed in this validation pass.**
- Reworked `AssistantConversationStore.kt` around one versioned snapshot and `android.util.AtomicFile`, with a process-wide path lock, v1 migration preserving IDs/roles/text/timestamps, 512 KiB snapshot cap, 160 KiB pending cap, 256 non-evicting completion receipts, and preflight for a user message plus a possible 8 KiB assistant response.
- Added `AssistantAtomicFile.kt` as a test seam; JVM tests inject a filesystem fake, while production uses Android `AtomicFile`. Ambiguous commit outcomes are reconciled by transaction ID; unresolved outcomes make the store read-only for the process.
- Added durable pending-request transitions, response-candidate persistence, source request ID on the assistant message, exactly-once completion receipt, conversation clear that preserves receipts, and startup invalidation that cancels an active pending request and discards any uncommitted response candidate.
- Added `AssistantConversationCoordinator.kt` and `TermuxAssistantTextBridge.kt`. The coordinator validates V2 proposal/response correlation, uses the existing consent/broker boundary, persists state transitions, and performs the final append transaction only after rechecking request, process, boot, and expiry markers. Its tests inject fake consent, credential loader, and provider transport; no real Keystore is used.
- Added request-scoped cancellation callbacks. `TermuxMcpClient` can cancel the pending-result waiter and ignore a late callback. Termux child-process termination remains best-effort; durable Android cancellation is authoritative and blocks late append.
- Updated `MainActivity` so text-only preparation no longer requires MCP discovery or MCP tool-call readiness. Explicit MCP features keep their own gates. Since no provider is configured, the production UI reports local preparation only and does not claim a model answer.

### 14.2 Validation evidence

- Android Workbench run `50774365544` on commit `ceb363dadc3b2c0fb5995e2ffab33c61d4239126`: Android host compilation succeeded without APK packaging; **170 tests passed, 0 failures, 0 errors, 0 skipped**.
- The 170 tests include V1 migration preservation, durable snapshot/replay behavior, restart invalidation, denied-consent credential isolation, fake broker response exactly-once append, cancellation during transport preventing late append, and cancellation callback ordering.
- Web Persistence run `50774365412` succeeded on the same implementation head.
- A prior Android run found three failures caused by terminal pending states being rejected during snapshot revalidation. The state validator was corrected; the subsequent 170-test run passed.
- Owner-run focused Node tests: **9/9 passed**. The full MCP package suite: **245/245 passed**, 0 failures/cancelled/skipped (duration 12108.672145 ms).

### 14.3 Explicitly not done

- No provider registration, selection, activation, real credential entry/read, production HTTPS transport, or external request.
- No Android INTERNET permission or CSP change.
- No new dependency, paid service, or quota use.
- No APK build, signing, or installation; no physical-device retest.
- No W3, Netlify, or unrelated project changes.
- No changes outside the approved D3 scope.

D3 implementation and offline/test-only validation are closed on `main`: Android 170/170, focused Node 9/9, full MCP package 245/245, and Web Persistence successful. Production model responses remain unavailable until a separate provider/transport phase is approved.
