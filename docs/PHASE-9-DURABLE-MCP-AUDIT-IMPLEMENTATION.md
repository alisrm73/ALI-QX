# ALI-QX — Durable MCP Audit Design and Implementation Record

**Record date:** 2026-12-16  
**Scope:** W2 — durable, tamper-evident MCP audit  
**Status:** IMPLEMENTED ON MAIN AND CI-VERIFIED; INDEPENDENT ANTI-ROLLBACK REMAINS OPEN

## 1. Implemented behavior

- `integrations/mcp-server/src/audit-store.js` stores versioned JSONL metadata events under:
  `$HOME/.local/share/ali-qx/audit/`
- The directory is mode `0700`; key and log files are mode `0600`.
- A random 256-bit HMAC-SHA-256 key is created once. If history exists and the key is missing or malformed, startup fails closed; the key is never silently rotated.
- Each event is chained to the previous MAC and has a monotonically increasing sequence.
- A separately written authenticated head checkpoint detects a shorter/truncated log when the checkpoint remains intact.
- Append operations are serialized with an exclusive lock file; writes are flushed with `fsync` before the checkpoint is updated.
- Events use a strict metadata allowlist. Raw tool arguments, content, credentials, tokens, and arbitrary extra fields are not persisted.
- The verifier checks JSON structure, sequence, previous-MAC linkage, event MACs, and checkpoint integrity.
- Log size is bounded at 64 MiB. No automatic deletion or truncation occurs; when full, audit append fails and required-audit MCP calls are rejected.

## 2. Transport integration and fail-closed behavior

- `stdio-transport.js` supports asynchronous audit sinks and an explicit `requireAudit` mode.
- In required mode, a durable `phase=start` record must be persisted before the tool executes. If it cannot be persisted, the tool is not invoked.
- After execution, a `phase=finish` record must be persisted before a successful result is returned.
- If finalization fails after the tool ran, the caller receives `QX_MCP_AUDIT_UNAVAILABLE` with `operationMayHaveCompleted=true`; the caller must not blindly retry a potentially non-idempotent operation.
- Rate-limit and concurrency rejections are also finalized in the audit stream.
- Standard `stdio.js` initializes the durable sink at process startup and sets `requireAudit=true`. Android `mobile-stdio.js` sets `requireAudit=true` but lazily initializes the durable sink on the first `tools/call` audit event; `server/discover` and `tools/list` do not create audit storage.
- Direct users of `createQXStdioTransport` retain the prior best-effort behavior unless they explicitly set `requireAudit=true`.

## 3. Integrity model and limitations

This is **tamper-evident local audit**, not an immutable or independently witnessed ledger.

It detects:
- Changes to existing records without the HMAC key.
- Reordering, insertion, and removal from the middle of the chain.
- Tail truncation when the authenticated head checkpoint remains intact.
- Missing/invalid keys, malformed checkpoints, unsafe symlink paths, and invalid chain structure.

It does not prove:
- Protection against an attacker with sufficient privilege to read/replace the local key and rewrite the audit directory.
- Protection against rollback if an attacker can restore an older valid copy of both the log and checkpoint.
- Independent time attestation or remote retention.
- Human identity by itself. Human identity is supplied only by the separate verified OIDC HTTP authorization path; ordinary STDIO audit events remain unverified.

**Anti-rollback clarification:** a signing key protected by Android Keystore can make private-key extraction harder, but signing checkpoints alone does not prevent replay of an older, previously valid signed checkpoint. A genuine anti-rollback guarantee needs independently protected, non-replayable monotonic state or an external append-only witness. No such counter or witness is currently configured. The existing Android Keystore Ed25519 key in QX Studio is for repair approval; it is not an audit anchor.

The local HMAC chain must therefore not be described as immutable, externally witnessed, or rollback-proof.

## 4. Operational recovery and retention

- Do not delete the key to reset the log.
- Do not truncate or edit the JSONL file.
- Before any owner-approved backup/export, run the verifier and preserve the key/checkpoint relationship with the audit log under the owner's protected backup policy.
- At the 64 MiB limit, required-audit calls fail closed. A non-destructive export helper is under review; automatic rotation, deletion, and retention scheduling remain unimplemented.
- A stale lock that cannot be safely attributed to a dead process causes append to fail closed after the bounded wait. Manual recovery must first verify the log and confirm no writer is active.

## 5. Tests

Coverage includes:
- Restart durability and HMAC-chain verification.
- Metadata-only field allowlist and exclusion of raw arguments/secrets.
- Detection of record tampering, reordered records, interior deletion, and tail truncation with a retained checkpoint.
- Fail-closed behavior when the audit key or checkpoint is missing.
- Symlink path rejection, file permissions, and concurrent writer serialization.
- Transport-level audit-before-execution, successful start/finish, and finalization-failure behavior.
- Independent STDIO client audit verification.

## 6. Status boundaries

The W2 implementation is present on `main` and has passed the latest MCP package CI regression suite. It does not close W3 real identity-provider configuration, W4 Android process-level cancellation proof, W5 device field validation, W1 live tunnel operation, or W6 APK build/sign/install.

## 7. Latest CI evidence — PR #243 tested source

Tested PR head: `2a3bddbe89651410ba3378536958e30c5f1a2d8e`  
MCP workflow run: `49674829101` (checked out merge ref `803d93305dd14708749ca9e03304649bc3c8fd2b`) — **success**.

- MCP package: **129/129 passed**, zero failures, zero cancelled, zero skipped.
- Independent custom STDIO client: PASS — discovery, 17-tool listing, and `qx_environment_list`.
- Durable audit verification after the independent client: `{"valid":true,"empty":false,"sequence":2,"bytes":891}`.
- The two records correspond to the required start and finish events for the smoke tool call.
- QIR, VM, browser, web persistence, Flutter, and Release Engineering workflows for the same PR validation completed successfully.
- Gradle lock generation/strict verification, SPDX SBOM generation, and SBOM coverage verification succeeded on the Release Engineering retry.

PR #243 was merged to `main`. The current main evidence register is maintained in `docs/PHASE-9-MAIN-EVIDENCE-AND-REMAINING-GATES-2026-12-16.md`.

## 8. Remaining security decision

A stronger anti-rollback design must identify and validate a truly independent monotonic trust source before implementation. A Keystore signing key by itself is insufficient because a previously signed checkpoint can be replayed. Any external append-only service, hosted dependency, account, or paid component requires the owner's explicit approval and a zero-cost/compatibility review first.

## 9. Non-destructive verified export — review branch

A first owner-review implementation is available on branch `work/mcp-w2-safe-audit-export`:

- Command: `npm run audit:export`.
- Requires `QX_AUDIT_EXPORT_DIR` to name a new absolute destination directory whose parent already exists.
- Acquires the same exclusive lock used by append operations, verifies the source while holding that lock, copies the key/log/checkpoint before releasing it, and independently verifies the copied chain, sequence, and byte count afterward. Concurrent appends wait until the snapshot callback completes.
- Refuses an existing destination; it does not overwrite, rotate, truncate, or delete source history.
- Creates the destination directory with mode `0700` and copied files with mode `0600`.
- Exports the HMAC key together with the JSONL log and authenticated head because a restorable/verifiable snapshot must preserve their relationship. The destination is therefore sensitive and must remain in owner-controlled protected storage. Never place it in a repository, shared folder, or untrusted cloud location.
- A failed export removes only the new destination directory created by that invocation; an existing destination is never touched.
- Follow-up hardening on the current review head validates every destination-parent path component with `lstat`, rejecting symbolic-link ancestors; the dedicated regression test passed in MCP workflow run `50081694977`.

This is a verified snapshot export, not encryption, remote backup, automatic retention, or log rotation. Rotation and retention remain deliberately unimplemented until a safe multi-segment chain/restore design is specified and tested. The anti-rollback limitation in section 3 is unchanged.

**Review status (2026-12-17):** implementation and regression tests are on review branch `work/mcp-w2-safe-audit-export` at source head `3aa90fff33fae39f22c9dd1e7df3cb5a5a892ec2`; PR #254 remains open and draft, not merged. The latest MCP package workflow run `50081694977` completed successfully: **145/145 tests passed**, zero failures, zero cancellations, and zero skips. This includes the locked-snapshot concurrency and symlink-ancestor rejection regressions. The independent child-process STDIO smoke passed (`server/discover`, `tools/list` with 17 tools, and `qx_environment_list`); `npm run audit:verify` returned `valid=true`, `empty=false`, `sequence=2`, `bytes=891`. The latest five PR checks visible on this head all completed successfully: MCP package, Web Persistence, QIR, VM, and browser validation. The latest MCP log contains a non-blocking Node.js 20 deprecation warning from third-party GitHub Actions; the job itself succeeded. No APK, signing, install, live tunnel, or real identity-provider test was performed. The branch remains unmerged pending owner review. W2 is still not 100% complete: the independent anti-rollback trust anchor is unresolved and cannot be claimed from the local HMAC chain or this export helper.

## 10. Main reconciliation — PRs #254 and #257 merged (2026-12-17)

This section supersedes the historical review-branch status in Section 9.

- **PR #254** (verified non-destructive audit snapshot export) was merged to `main` as `95cda2485092d151a9534c66adc41d04b22d9317`. The owner approved the merge. Its PR-head MCP workflow reported **145/145 tests passed**; QIR, browser, QX VM, and Web Persistence checks also succeeded.
- **PR #257** (durable audit storage and export hardening) was merged to `main` as `1f1af03a8605f34487698468ea3a201941370320`, based on the PR #254 merge.
- PR #257 pins the audit directory through an open directory descriptor on Linux/Android, uses no-follow directory traversal, keeps append/verification/export bound to that directory, rejects source symlinks and non-regular files, and creates export files exclusively with restrictive permissions and fsync.
- Regression coverage includes source-file symlinks, symlinked source ancestors, and replacing the audit directory's parent path while a sink remains active.
- PR #257 validation on its source head completed successfully: MCP package tests and independent STDIO client/audit smoke, Android host Kotlin compilation, Native Debug APK build/verification/artifact upload, QIR, VM, browser runtime/JavaScript syntax, and Web Persistence. Main-push runs after merge also succeeded: Web Persistence run `50100169351`, Native Phone APK run `50100169587`, Android Workbench run `50100169322`.
- **Platform boundary:** code explicitly supports Linux/Android (including native Termux) and fails closed where required no-follow primitives are unavailable. Physical Android/Termux field validation remains outstanding.
- **Export safety:** the snapshot contains the HMAC key as well as log/checkpoint. Keep it only in owner-controlled protected storage. Export is non-destructive; it does not implement encryption, remote backup, automatic rotation, or retention scheduling.

**Current W2 status:** local durable HMAC audit, verified non-destructive snapshot export, and descriptor-anchored path hardening are merged on `main` and CI-validated. Independent anti-rollback remains unresolved and unimplemented. The local HMAC chain still cannot detect restoration of an older valid key/log/checkpoint set. No TPM/counter provisioning or Android field test is claimed.


## 11. Crash-consistency implementation — PR #260 merged (2026-12-17)

PR #260 was merged to `main` as merge commit `abef03131d147c8ffb4a229d8af22143e39a9cde`:
https://github.com/alisrm73/ALI-QX/pull/260

- The source change was tested at commit `a43b567cf2145cafb9610083176b744960df73bf`; later PR commits updated only evidence documentation. The merged PR head was `0e313b1ed060c050808720e221f2b5cba73e7095`.
- The first append now starts only after an authenticated sequence-0 checkpoint has been durably written, closing the initial checkpoint gap.
- Five subprocess SIGKILL boundaries are tested: log opened before write; write completed before fsync; log fsync completed before checkpoint update; temporary checkpoint fsynced before rename; checkpoint renamed before parent-directory fsync.
- Test-only kill injection requires both `NODE_ENV=test` and the explicit `QX_AUDIT_TEST_CRASH_POINT` variable. Stale-lock aging is confined to isolated temporary test directories.
- Current PR-head CI on `0e313b1...`: MCP package **153/153 passed** (run `50134017294`), QIR `50134017497`, VM `50134017397`, browser `50134017434`, and Web Persistence `50134017488` all succeeded.

**Evidence boundary:** SIGKILL/restart tests verify process-crash consistency on CI; they do not simulate sudden power loss, storage-controller cache loss, or actual Android/Termux field behavior. No physical device crash test was run. Independent anti-rollback remains unimplemented; no TPM or external witness is configured.

## 12. Owner correction — W2 remains in progress (2026-12-17)

A prior administrative-closure note was added after misunderstanding the owner's instruction. The owner has clarified that W2 must continue until its required security and device-validation work is complete. That closure note is superseded and must not be treated as authorization to stop W2.

**Current status: IN PROGRESS — implementation and CI evidence are merged; full W2 acceptance is not yet achieved.**

Remaining completion gates:
1. Independent anti-rollback anchor: select a technically supported, zero-cost trust source for the actual supported deployment. The TPM 2.0 NV-counter design in `docs/TPM-ANTI-ROLLBACK-ANCHOR-SPECIFICATION.md` is a design only; no TPM provider, enrollment manifest, or hardware counter is implemented/provisioned. Android StrongBox key protection alone is not evidence of a monotonic counter.
2. Actual Android/Termux validation: verify the installed runtime and storage behavior on the target device, including restart and crash recovery. CI SIGKILL tests are not a physical-device or sudden-power-loss test.
3. Integrate the selected anchor with the audit commit protocol, fail-closed behavior, recovery semantics, and fault-injection tests; measure actual hardware performance/endurance before making an anti-rollback claim.
4. Re-run the complete MCP regression and independent client/audit verification after implementation; merge only reviewed, passing changes.

No TPM provisioning, destructive hardware operation, external witness, paid service, or device-side change is authorized by this correction. Any hardware provisioning or irreversible trust-state change requires a separately presented exact plan and explicit approval. W2 remains the only active workstream; do not begin W3.


## 13. Owner scope decision — anti-rollback removed from W2 acceptance (2026-12-17)

The owner has explicitly directed that W2 must not be blocked by an independent anti-rollback anchor. This decision supersedes the anti-rollback completion gates in Sections 3, 8, and 12 as W2 acceptance requirements.

**Revised W2 scope:** deliver and validate the existing durable, tamper-evident local MCP audit implementation, including its HMAC chain, authenticated checkpoint, safe export, descriptor-anchored storage, crash-consistency behavior, fail-closed transport integration, and regression coverage. An independent monotonic counter, TPM provider, remote witness, GitHub witness, second device, and anti-rollback integration are out of scope and are not required to complete W2.

**Accepted limitation:** restoring an older internally valid copy of the local audit key, log, and checkpoint can roll the local history back. W2 makes no anti-rollback, immutable-ledger, or independently witnessed-history claim. Existing local integrity and durability controls remain in place; this decision does not remove or weaken implemented controls.

**Remaining W2 work:** perform the focused Android/Termux field validation of the existing audit implementation and record actual results. Then rerun the MCP regression and independent STDIO audit verification if the field validation requires or introduces any code change. No TPM provisioning, external service, second device, paid dependency, or new trust infrastructure is to be pursued for W2.

This is an owner-approved scope reduction, not evidence that anti-rollback has been implemented. W2 remains the only active workstream; do not begin W3.


## 14. Owner-approved W2 field evidence and closeout (2026-12-17)

The owner approved stopping further device-side test iterations, recording the observed results, and closing W2 without opening W3.

**Observed Android/Termux results (Samsung SM-G988B, Android 13 / API 33):**
- The installed local audit module was exercised on-device. Its local checkout did not honor the optional exact-directory argument used by the initial isolated-test attempt; the sink therefore used its default live audit directory at `~/.local/share/ali-qx/audit`.
- Two field-validation records and one path-diagnostic record were appended to that existing audit history. They were intentionally left in place; no audit history was deleted or rewritten.
- The sink was closed and reopened in a separate operation, and verification succeeded. Final observed verification: `valid=true`, sequence **3**, bytes **1376**, non-empty.
- File modes observed on the actual key, JSONL log, and checkpoint: **0600** for all three.
- The focused on-device storage-integrity, process close/reopen, verifier, and restrictive-permission checks therefore passed.

**Evidence limits retained:** this session did not reboot the phone, induce an actual device process crash, or simulate sudden power loss/storage-controller cache loss. The CI SIGKILL tests remain process-crash tests on CI only. No claim is made that physical reboot or power-loss behavior was tested.

**Closeout decision:** W2 is **CLOSED by owner-approved scope and evidence acceptance**, with the above validation limits explicitly retained. The accepted local rollback limitation remains: restoring an older internally valid key/log/checkpoint set can restore older history. No anti-rollback, immutable-ledger, or independent-witness claim is made. No further W2 implementation, hardware provisioning, paid service, external witness, or new dependency is authorized by this closeout. W3 has not started.
