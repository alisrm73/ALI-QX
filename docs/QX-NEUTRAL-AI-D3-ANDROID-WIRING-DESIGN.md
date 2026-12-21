# QX Neutral AI — D3 Android Broker-to-Conversation Wiring Design

- Date: 2026-12-21.
- Repository: `alisrm73/ALI-QX`.
- Target branch: `main`.
- Status: **design prepared from owner-approved decisions; awaiting owner review before implementation**.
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

This document freezes the proposed D3 design for review. It does not authorize implementation by itself.

## 2. Current baseline and verified constraints

The reviewed `main` source has these relevant properties:

- `AssistantConversationStore.kt` currently stores messages in one app-private `conversation.bin` file, format version 1. Writes use a temporary file, fsync, and atomic move when supported, but currently fall back to a non-atomic move if atomic move is unavailable.
- The current conversation store limits each message to 8 KiB UTF-8 and conversation content to 128 KiB. It stores at most 100 messages.
- `MainActivity.sendAssistantMessage()` currently appends the user message, invokes the V1 `TermuxMcpClient.runAssistantConversation()` path, and displays the provider-disabled status. It does not invoke `AndroidProviderBrokerSession.dispatch()` or append a provider response.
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
- Build the complete new-format snapshot in a separate temporary file.
- Enforce existing conversation limits; do not silently truncate or discard messages.
- Flush and fsync the temporary file, read it back, and validate every migrated message and state field.
- Replace the canonical file only with an atomic same-directory move.
- If atomic replacement or required durability checks are unavailable, fail closed and leave the original v1 file untouched. Do not use the current non-atomic fallback for D3 state commits.
- After migration, load and verify the new snapshot before declaring storage ready.
- Never delete the original canonical file before the verified atomic replacement succeeds.

No automatic cleanup of unrelated files or old project data is part of D3.

### 4.3 Transaction semantics

All state mutations go through one serialized store transaction API. The transaction:
1. Loads and validates the current snapshot.
2. Checks request identity, state, expiry, process/boot marker, and duplicate receipt conditions.
3. Applies the complete state transition and message change in memory.
4. Validates all resulting bounds and invariants.
5. Writes and fsyncs a temporary snapshot.
6. Reads back and validates the temporary snapshot.
7. Atomically replaces the canonical snapshot and confirms directory metadata durability where supported by the Android filesystem.
8. Returns success only after the durable commit completes.

If any step fails, the previous canonical snapshot remains authoritative and no success is reported. Do not fall back to a non-atomic replacement.

### 4.4 Exactly-once visible append

The completed-request ledger entry and assistant message append are committed in the same snapshot transaction.

- Each assistant message generated by D3 carries its source V2 request ID.
- Before append, the store rejects any request ID already present in the completed ledger or on an assistant message.
- The transaction changes the pending request to terminal `completed`, appends exactly one assistant message, and adds the durable completion receipt atomically.
- A retry after a crash either sees the old pending snapshot (and can safely revalidate/retry) or the completed snapshot (and rejects the duplicate); it must never see a committed message without its receipt or a receipt without its message.
- Keep a bounded ledger of 256 completed request IDs. When full, refuse new D3 requests rather than silently evicting replay protection. Conversation clearing must not clear this ledger.
- A missing pending record, mismatched digest, already-consumed ID, or terminal state always rejects the response.

The existing 8 KiB per-message conversation limit remains authoritative. D3 must set `maxResponseBytes` to no more than 8 KiB (and may choose a lower UI-safe limit). V2's 1 MiB protocol ceiling is not permission to append a 1 MiB conversation message. Existing 128 KiB conversation-content and 100-message limits remain unchanged.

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

## 7. Response validation and append sequence

1. Receive the fake transport result through the existing broker.
2. Check request ID, provider ID, model ID, proposal digest, response size in UTF-8 bytes, expiry, and current durable state.
3. Construct and validate the V2 `provider_response` envelope, including its response digest.
4. Persist the bounded response candidate against the still-running pending request. This is not yet a conversation append.
5. Send a V2 `resume` envelope to the dedicated text-only Termux entry point. The entry point validates V2 and uses `createQXTextAssistantRuntime().validateResponse()` to reject empty, oversized, malformed, or tool-call-shaped output. It returns acknowledgement metadata only; it does not echo the response text.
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
- Tool-call/function-call-shaped response, empty response, malformed Unicode, and response over 8 KiB are rejected.
- Duplicate identical response, duplicate conflicting response, stale response, expired response, unknown request, and response for a terminal request do not append.
- Cancellation before response and cancellation racing response produce no append when cancellation commits first.
- Activity destruction/finishing cancels; a late response cannot append.
- Android process restart invalidates active pending request; a new process cannot append its old response.
- Device reboot/boot-marker mismatch invalidates active pending request.
- Atomic move/directory durability failure leaves the prior canonical snapshot intact and reports failure.
- Migration failure leaves the original v1 file intact and readable.
- Completed request ledger survives conversation clear; duplicate IDs remain rejected.
- Store limits remain enforced: 100 messages, 8 KiB per message, 128 KiB conversation content, bounded pending record, and 256 completion receipts.
- Existing local QX tool flow and existing V1 callers remain unchanged.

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
4. Connect the Activity UI to the coordinator while keeping production provider transport absent.
5. Run focused Node tests, full MCP tests, Android Workbench tests, and Web Persistence; inspect XML reports and record exact results.
6. Conduct a source-level security/data-flow review and close D3 only after every acceptance case passes.

Do not start D4 or production networking as a consequence of D3 approval. D4 remains a separate validation phase; any real provider/transport work requires a separate design and explicit approval.

## 12. Current state

- D1: closed and validated.
- D2: closed and validated; MCP 236/236 and Android 163/163 as recorded in the work log.
- D3: design prepared; awaiting owner review. **No D3 source implementation has started.**
- Tests during this design update: none.
- Files changed by this design update: documentation only.
- Provider/credentials/network/permissions: none.
- APK/install state: no APK built, signed, or installed for D3.
- Next step: owner reviews this document and approves or requests changes. Only then may D3 implementation begin.
