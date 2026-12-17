> **تحديث 2026-12-16 بعد قرار التقاعد:** إشارات Flutter ونتائج CI أدناه تاريخية على SHAهاتها. تطبيق Flutter وسير عمله أُزيلا من main؛ لا تُعد تلك النتائج بوابة قبول حالية ولا تعِد تشغيلها. فحوص QX Core وMCP وAndroid Backend تبقى مستقلة.

# ALI-QX — MCP 9 Main Evidence and Remaining Gates

**Record date:** 2026-12-16  
**Repository:** `alisrm73/ALI-QX`  
**Verified main SHA at this update:** `095fbc9be71ec79c765247c46b38635dbc864979`  
**Scope:** W1–W6 implementation readiness and evidence reconciliation  
**Status:** LOCAL IMPLEMENTATION / CI EVIDENCE UPDATED — EXTERNAL AND DEVICE GATES REMAIN OPEN

## 1. Main baseline and latest CI

The verified source baseline for the latest main-push validation was `4ceba78f33b2108224b93e13c562dacb82c9d57b`. PR #243 fixed the Bash variable expansion in the private reverse SSH tunnel launcher and added process-level tests using a fake SSH executable. PR #244 refreshed the cross-workstream evidence register. PR #245 corrected the W2 security record: a Keystore signing key alone cannot prevent replay of an older signed checkpoint; an independent monotonic trust source or external witness is still absent. PR #246 then merged documentation-only updates; current `main` is `51cfee5e7e32f5f8aa897d74f6b2b6dc833e25c4`, with no runtime code changes after the tested source baseline.

Latest PR #243 validation runs for tested source head `2a3bddbe89651410ba3378536958e30c5f1a2d8e` (the MCP workflow checked out the PR merge ref `803d93305dd14708749ca9e03304649bc3c8fd2b`):

| Workflow | Run | Result |
|---|---:|---|
| MCP package tests | 49674829101 | success |
| QX phase 4 VM validation | 49674829150 | success |
| QX phase 3 QIR validation | 49674829138 | success |
| ALI-QX Web Persistence Tests | 49674829187 | success |
| QX phase 5 browser validation | 49674829076 | success |
| QX Studio - Flutter checks | 49674829067 | success |
| QX Release Engineering - Helper Tests | 49674829199 | success |

MCP package evidence from run `49674829101`:
- **129/129 tests passed**, zero failures, zero cancelled, zero skipped.
- Syntax checks passed for private HTTP entrypoint, Streamable HTTP server, tunnel client, and reverse-tunnel shell launcher.
- The reverse-tunnel launcher tests exercise validated variable expansion, loopback-only reverse forwarding, strict host-key verification, and host-injection rejection using a fake SSH process. No real SSH connection was attempted.
- Independent child-process STDIO smoke passed: server/discover, tools/list (17 tools), and qx_environment_list.
- Durable audit verification after the independent client returned: `valid=true, empty=false, sequence=2, bytes=891`.

The Release Engineering run completed both `release-helper-tests` and `android-gradle-lock-smoke` successfully. Strict Gradle lock verification, SPDX SBOM generation, and SBOM coverage verification all passed on the retry. The first attempt had encountered Maven Central HTTP 429 while downloading Kotlin artifacts; the retry completed successfully. These checks do not build or sign an APK.

Additional main-push CI after PR #245 (source baseline `4ceba78f33b2108224b93e13c562dacb82c9d57b`):

| Workflow | Run | Result |
|---|---:|---|
| ALI-QX Web Persistence Tests | 49742350341 | success |
| QX Studio - Flutter checks | 49742350299 | success |
| QX Release Engineering - Helper Tests | 49742350398 | success |

Run `49742350299` completed the Flutter checks successfully. Run `49742350398` completed both `release-helper-tests` and `android-gradle-lock-smoke` successfully. The Gradle job completed Flutter lock enforcement, strict Gradle lock generation/verification, SPDX SBOM generation, and SBOM coverage verification. It did not build or sign an APK.

These are automated CI checks. They are not a physical Android field test, a live remote tunnel session, or a live identity-provider session.

## 2. Workstream register

### W1 — Private MCP tunnel

**Status: LOCAL FOUNDATION IMPLEMENTED AND CI-VERIFIED; LIVE TUNNEL NOT PROVISIONED.**

Present on main:
- Private Streamable HTTP MCP service restricted to loopback.
- OAuth Protected Resource Metadata and Bearer challenge.
- Initial remote tool allowlist.
- Termux SSH reverse-forward launcher with pinned host key and loopback-only remote bind.
- Relay-side tunnel-client launcher with strict loopback MCP URL validation.
- PR #243 fixed broken Bash parameter expansion in the reverse-tunnel launcher and added process-level fake-SSH tests.
- Latest MCP package workflow passed, including launcher syntax and the new reverse-tunnel tests.

Still open:
- No owner-controlled Linux relay host, tunnel ID, runtime key, or real tunnel-client session exists.
- No end-to-end remote discovery/call has been performed.
- No public listener is approved.

No relay, subscription, paid service, or external account was provisioned.

### W2 — Durable MCP audit

**Status: LOCAL TAMPER-EVIDENT AUDIT IMPLEMENTED AND CI-VERIFIED; INDEPENDENT ANTI-ROLLBACK NOT AVAILABLE.**

Present on main:
- Local append-only JSONL audit, HMAC-SHA-256 chain, authenticated head checkpoint, strict metadata allowlist, serialized writes, fsync, restrictive permissions, and bounded size.
- Required-audit start-before-dispatch and finish-before-success behavior in the private HTTP path.
- Missing/corrupt state and audit write failures fail closed.
- Tests cover restart, tampering, ordering/deletion, tail truncation with retained checkpoint, permissions, symlink rejection, concurrent writers, and transport integration.
- PR #241 corrected and tested the configured HTTP audit-directory handling.
- Latest MCP package CI passed all 129 tests; the independent STDIO smoke wrote and verified a two-event audit chain (`valid=true`, sequence 2).

Security boundary:
- Restoring an older valid copy of both the audit log and checkpoint, or replacing the local key/history with sufficient privilege, cannot be detected by this local design alone.
- No independently protected monotonic counter or remote append-only witness is configured. The existing Android Keystore repair-approval key is not an audit anchor.
- No automatic rotation, deletion, export, or retention action is authorized or performed.

### W3 — Human identity and authorization

**Status: OIDC VERIFIER AND HTTP AUTHORIZATION IMPLEMENTED; REAL IDENTITY PROVIDER NOT CONFIGURED.**

Present on main:
- JWT signature verification with RS256/ES256 allowlist, exact issuer/audience, HTTPS JWKS, expiry/issue/authentication-time checks, trusted human-actor claim, per-tool scopes, and step-up checks for approval/repair.
- HTTP authorization runs before tool dispatch and records the verified issuer/subject in audit events.
- Local generated-key tests cover positive and negative identity, claims, scopes, and step-up cases.
- Latest MCP package CI passed, including private HTTP authentication, allowlist, and fail-closed configuration tests.

Still open:
- No real issuer, client registration, browser authorization flow, production account, or live token has been selected or tested.
- Test keys are fixtures only and are not production identity evidence.

No account, OAuth application, secret, or paid identity service was created.

### W4 — Deadlines and cancellation

**Status: REQUEST-WIDE COOPERATIVE IMPLEMENTATION AND CHILD-PROCESS STDIO TEST VERIFIED; ANDROID OS-LEVEL FIELD PROOF DEFERRED.**

Present on main:
- Request-scoped deadline and AbortSignal propagation through STDIO and private HTTP.
- Propagation through Termux provider operations, Workspace bridge calls, approval wait, repair execution, and Smart Test.
- Audit distinguishes cancelled, deadline-exceeded, and completed-after-abort outcomes.
- Interrupted remote writes are reported as outcome-unknown; the system does not falsely claim rollback.
- Latest MCP package CI passed the generic STDIO cancellation/deadline tests, Workspace signal propagation test, and private HTTP cancellation/deadline tests.
- PR #250 added a separate Node child-process test: the client sends a long-running tool request, sends `notifications/cancelled` through the child STDIN, verifies the cancelled result and durable audit event, and confirms the same child remains responsive to `tools/list`.

Limitations:
- Synchronous bounded operations cannot be forcibly interrupted mid-call.
- Non-cooperative providers cannot be forcibly terminated by AbortSignal.
- Android/Termux process-level cancellation and cleanup still require the device field trial.
- Real tunnel-client deadline interoperability has not been exercised.

### W5 — Android / Termux field validation

**Status: NOT RUN — CORRECTLY DEFERRED.**

The physical-device test is scheduled only after repository work, main review, APK build, and signing. QX Studio is not yet installed as the release APK required for the full Workspace/approval test.

No field success is claimed. No ADB pairing or physical test is represented as newly completed in this record.

### W6 — Release engineering

**Status: HELPERS AND LOCK/SBOM SMOKE COMPLETE; RELEASE APK BUILD, SIGNING, INSTALLATION NOT YET DONE.**

Verified:
- Release helper tests succeeded in main-push run `49742350398`.
- Android Gradle lock generation/strict verification succeeded in run `49742350398`.
- SPDX SBOM generation and Gradle SBOM coverage verification succeeded in run `49742350398`.

Not performed:
- No APK/AAB was built by these helper workflows.
- No release APK was signed or installed.
- No signing key was created or moved.
- No publishing or distribution was performed.

The next release work remains the separately ordered local build, signature verification, installation, and field trial. External publishing is not implied.

## 3. Provider-neutral adapter coverage

The existing `test-provider` fixture is registered through the public provider interface and exercised by project-list/select tests. Additional mock-provider tests cover capability declaration, unavailable-capability rejection, digest binding, and Android build capability dispatch. Termux and Workspace have separate test coverage.

This establishes the V1 provider contract in tests; it does not mean a third production provider has been provisioned.

## 4. Decision and next execution order

The repository-local implementation and automated checks that can be completed without external provisioning have been implemented and checked on the latest tested PR source head, then merged to the verified `main`. The remaining blockers are not safe to simulate:

1. W1 needs an owner-approved, zero-cost supported relay/tunnel environment and real credentials.
2. W2's independent anti-rollback guarantee needs a separate trust anchor; local HMAC alone must not be overstated.
3. W3 needs an owner-selected real identity provider and client registration.
4. W4's remaining OS-level process supervision and cleanup proof belongs to the Android field test; the Node child-process STDIO boundary is now CI-tested.
5. W5 remains deferred until the APK is built and installed.
6. W6 release execution is blocked: the owner cancelled the personal persistent-signing route, and no alternative signing/installation route has been approved. Helper smoke is not an APK.

Next sequence:
- Review the full current `main` and preserve unrelated local web-login changes.
- Complete only any newly identified repository-local gaps with focused tests and reviewed PRs.
- Do not build, sign, or install an APK until the owner explicitly selects an allowed signing and installation route consistent with the W6 owner-direction record. After that decision, perform the APK build, independent signature/hash verification, installation, and documented field trial.
- Keep W1/W3 live integrations blocked unless their required external resources are confirmed free and explicitly approved.

**No secrets, accounts, paid services, public listeners, APK builds, signing operations, installation, or field tests were created or performed by this record.**


## 5. Update — PR #248 reverse-tunnel credential path boundary (2026-12-16)

PR #248 was merged to `main` as `7fdf8f73ab2c53d8248bb7adf311de111d194ad1`.

The Termux reverse SSH launcher now:
- Requires `$HOME/.ssh` itself to be a real directory, not a symbolic link.
- Requires the SSH private key and pinned `known_hosts` file to be direct regular-file children of that directory.
- Rejects traversal such as `$HOME/.ssh/../outside-key`, nested credential paths, missing files, and symbolic-link files before invoking SSH.

Three process-level regression tests cover key-path traversal, known_hosts-path traversal, and a symbolic-link `.ssh` directory. The tests use fake SSH and do not read or modify real credentials or establish a network connection.

PR #248 CI for source head `751cf839552e5080de7abda4924a8e01572d278b` completed successfully:
- MCP package: **132/132 passed**, 0 failed.
- QIR, VM, Web Persistence, browser, and Flutter checks: success.
- Release helper tests: success.
- Android Gradle lock strict verification: success on retry after the first attempt encountered Maven Central HTTP 429.
- SPDX SBOM generation and Android Gradle SBOM coverage: success.

The PR checks did not build or sign an APK. No relay, tunnel ID, runtime key, real SSH session, identity provider, account, or paid service was provisioned. W1 live relay validation remains NOT RUN.

Main-push validation triggered by merge commit `7fdf8f73ab2c53d8248bb7adf311de111d194ad1`:
- Flutter checks: run `49744031792` — success.
- Release Engineering helpers: run `49744031784` — success, including strict Gradle lock verification and SPDX SBOM coverage.
- Web Persistence: run `49744031822` — success.

All three post-merge main-push workflows completed successfully. No APK was built or signed by these workflows.


## 6. Update — PR #250 child-process STDIO cancellation (2026-12-16)

PR #250 was merged to `main` as `e165e4863df9e35a371c4ac5944099673ba689a8`.

The new test `integrations/mcp-server/test/stdio-transport-process.test.js` starts a separate Node process running the MCP STDIO transport and a deliberately waiting test tool. The parent sends the tool request, waits until execution begins, then sends `notifications/cancelled` over the child's STDIN. The test verifies:
- The child process returns a cancelled tool result with `QX_MCP_REQUEST_CANCELLED`.
- The cancelled request is written to the audit callback with outcome `cancelled`.
- The same child process remains alive and successfully answers a subsequent `tools/list` request.

PR #250 CI on the final source head `0255397f9d7fe64c50f4f5626dd9d36f83392e29`:
- MCP package: **133/133 passed**, 0 failed.
- QIR, VM, browser, Web Persistence, and Flutter checks: success.
- Release helper tests: success.
- Gradle lock/SBOM smoke: PR validation run `49744473877` passed on the preceding PR head. The post-merge `main` run `49745381998` initially hit Maven Central HTTP 429, then attempt 2 completed successfully: strict Gradle lock generation/verification, SPDX SBOM generation, and Android Gradle SBOM coverage all passed. Release helper tests also passed. No APK/AAB build or signing occurred.

Main-push workflows triggered by merge commit `e165e4863df9e35a371c4ac5944099673ba689a8`:
- Release Engineering helpers and Gradle lock/SBOM: run `49745381998` — success on attempt 2; both jobs succeeded.
- Flutter checks: run `49745381983` — success.
- Web Persistence: run `49745381880` — success.

This process-level test is not Android/Termux OS process-supervision proof. W4 field validation remains NOT RUN. No APK was built or signed, no app was installed, and no physical field test was performed.


### Post-merge Gradle lock retry closure

On 2026-12-16, main-push Release Engineering run `49745381998` attempt 1 failed only because Maven Central returned HTTP 429 while resolving Kotlin Gradle plugin artifacts. The Android Gradle lock smoke job was rerun independently (attempt 2) and completed successfully. Confirmed successful steps:
- Prepare generated Android platform.
- Enforce Flutter lockfile.
- Generate and strictly verify Gradle locks without building or signing.
- Generate SPDX SBOM from verified Gradle dependency locks.
- Verify Android Gradle SBOM coverage.

The companion `release-helper-tests` job also succeeded. Main-push Flutter run `49745381983` and Web Persistence run `49745381880` succeeded. Current `main` remained `e165e4863df9e35a371c4ac5944099673ba689a8`; this validation did not build/sign an APK or modify runtime source.


## 7. Reconciliation update — main-push CI and W6 owner direction (2026-12-16)

Verified current main: `25de4b5bbe90fdda193660b7bb47f110008acf11`. The commit is GitHub-verified and contains the documentation-only merge of PR #251. No runtime MCP code changed in that merge.

Post-merge main-push workflows for this exact main head:
- Release Engineering run `49746818078`: **success**. Both release-helper-tests and android-gradle-lock-smoke completed successfully, including strict Gradle lock generation/verification, SPDX SBOM generation, and Android Gradle SBOM coverage.
- QX Studio Flutter checks run `49746817962`: **success**. Flutter lockfile enforcement, analysis, Linux QuickJS native-library build, and remaining test steps completed successfully.
- ALI-QX Web Persistence run `49746818075`: **success**.
- These workflows did not build or sign an APK/AAB.

W6 owner-direction reconciliation:
- `docs/PHASE-9-W6-OWNER-DIRECTION-2026-12-10.md` explicitly cancels the personal persistent Android signing identity and prohibits generating an owner keystore/password or running the withdrawn personal build scripts.
- The hosted signed-release workflow remains inactive and requires a separately selected and explicitly approved signing arrangement and owner-controlled signing material.
- Therefore, the older sequence text in this evidence record must not be read as authorization to build/sign/install now. APK build, signing, installation, and field trial remain blocked until an installation/signing route is explicitly selected by the owner. No credentials, secrets, accounts, release artifacts, or publication were created.

The W4 line-break formatting error is corrected in this update. The Node child-process STDIO cancellation test remains distinct from Android OS-level process supervision, which remains deferred to the later device field trial.


## 8. Merge record — PR #252 (2026-12-16)

PR #252 (`docs(mcp): reconcile phase 9 evidence and release gate`) was merged to `main` after all required PR checks completed successfully. The squash merge commit is `095fbc9be71ec79c765247c46b38635dbc864979`, GitHub-verified, with parent `25de4b5bbe90fdda193660b7bb47f110008acf11`.

The PR changed only `docs/PHASE-9-MAIN-EVIDENCE-AND-REMAINING-GATES-2026-12-16.md` (23 additions, 4 deletions). It corrected W4 evidence formatting, recorded the successful main-push CI runs, and reconciled W6 with the owner's cancellation of the personal persistent-signing route. No runtime source, credentials, signing material, APK, installation, or field-test state changed.

PR branch checks verified before merge:
- Release Engineering run `49753789055`: `release-helper-tests` and `android-gradle-lock-smoke` — success.
- QX Studio Flutter checks run `49753788474` — success.
- QX Core run `49753788584` — success.
- QIR run `49753788470` — success.
- Web Persistence run `49753788338` — success.
- Browser smoke run `49753788537` — success.

Post-merge verification confirmed `refs/heads/main` points to `095fbc9be71ec79c765247c46b38635dbc864979`. The merge did not authorize or perform APK build/sign/install. Those steps remain gated by the owner selecting an approved signing and installation route; the field trial remains deferred until after APK installation.


## 7. W4 Android/Termux process cancellation — implementation branch review (2026-12-16)

A focused implementation is under review on branch `work/mcp-w4-termux-process-cancellation`; it is not merged to `main`.

The previous Android bridge timeout only stopped waiting for the result and unregistered its receiver. That did not itself terminate the Termux Node process. The Termux `RUN_COMMAND` entrypoint forwards work to `TermuxService`; its global stop-service action kills all Termux sessions/tasks, so it is not safe for cancelling one QX request. The implementation therefore uses a request-scoped process-control wrapper rather than a global Termux stop.

The review branch adds:
- A 130-second Android-side hard timeout, leaving a 10-second window after the MCP transport's 120-second cooperative deadline to persist cancellation/audit results before process-level escalation.
- AbortSignal propagation into the Android toolchain probe; active Java/Gradle version child processes receive SIGTERM on request cancellation and SIGKILL after a bounded one-second grace period if needed. A focused QX Core regression test was added for this path (pending CI execution).
- A per-request cryptographically random 128-bit token.
- A Termux runner that records PID, Linux process start time, MCP entrypoint, and runner identity in a private state directory (directory mode 0700; record mode 0600).
- A cancellation command that serializes start/cancel with a per-token lock, writes a cancellation tombstone to prevent a late start, validates PID plus process start time and exact command identity, then sends SIGTERM and escalates to SIGKILL only to that one process after a bounded grace period.
- A Node SIGTERM handler that closes the MCP transport, allowing the existing AbortSignal path to cancel cooperative tool work; a bounded forced-exit fallback prevents a non-cooperative request from running indefinitely.
- Android timeout and Activity-destruction hooks that request cancellation of the active request only. The UI wording says a cancellation request was sent, not that termination was confirmed.

Focused host-side process-control tests: **7/7 passed** on the review implementation, covering exact-process termination, cancel-before-start, cancellation during runner startup, stale/reused PID rejection, symlinked state paths and state records, and malformed-token rejection.

**Not yet proven:** the host-side tests do not substitute for running the scripts through the installed Termux `RunCommandService` on the target Android device. Kotlin/Flutter CI for this branch has not yet been run. W5 remains deferred until the approved APK is available. No APK was built, signed, or installed, and no global Termux service stop was used.

## 9. W2 reconciliation — PRs #254 and #257 (2026-12-17)

The earlier W2 register above is superseded by this update:

- PR #254, verified non-destructive audit snapshot export, merged to `main` as `95cda2485092d151a9534c66adc41d04b22d9317`.
- PR #257, descriptor-anchored durable audit storage and export hardening, merged to `main` as `1f1af03a8605f34487698468ea3a201941370320`.
- PR #257 CI source-head validation succeeded for MCP package tests and independent STDIO/audit smoke, Android host Kotlin compilation, Native Debug APK build/verification/artifact upload, QIR, VM, browser runtime/JavaScript syntax, and Web Persistence. Post-merge main runs succeeded: Web Persistence `50100169351`, Native Phone APK `50100169587`, Android Workbench `50100169322`.
- The export path is non-destructive and refuses an existing destination. It exports the HMAC key with the log and checkpoint; the destination must remain in owner-controlled protected storage. Automatic rotation, retention scheduling, and remote backup are not implemented.
- Storage/export path hardening is explicitly Linux/Android; physical Android/Termux field validation remains outstanding.

**Revised W2 status:** local tamper-evident audit, safe snapshot export, and path/descriptor hardening are merged and CI-validated. Independent anti-rollback is still not implemented or proven. A restored older valid copy of the key, log, and checkpoint remains outside the protection provided by local HMAC alone. No TPM provisioning or W2-to-W3 transition is authorized by this documentation update.


## 10. W2 crash-consistency implementation — PR #260 merged (2026-12-17)

PR #260 was merged to `main` as `abef03131d147c8ffb4a229d8af22143e39a9cde`; the merge was verified after GitHub reported the PR closed and merged.

- Adds five child-process SIGKILL/restart scenarios around audit append and checkpoint publication.
- Adds an authenticated sequence-0 checkpoint before the first log append.
- Tested PR head: `0e313b1ed060c050808720e221f2b5cba73e7095`; source code under test: `a43b567cf2145cafb9610083176b744960df73bf`. Later PR commits were documentation-only.
- MCP package run `50134017294`: **153/153 passed**, zero failures. QIR `50134017497`, VM `50134017397`, browser `50134017434`, and Web Persistence `50134017488`: all **success**.
- These tests establish process-crash recovery on CI, not power-loss/storage-controller cache-loss durability or physical Android/Termux behavior. No physical device crash test was run.
- Independent anti-rollback remains unimplemented. No TPM, external witness, paid service, or W3 transition was performed or authorized by this merge.

## 11. Owner correction — W2 remains in progress (2026-12-17)

A prior administrative-closure note was added after misunderstanding the owner's instruction. The owner has clarified that W2 must continue until its required security and device-validation work is complete. The previous closure wording is superseded.

**W2 status: IN PROGRESS — merged repository implementation and CI evidence are accepted as completed sub-work, but W2 is not 100% complete.**

Remaining W2 gates:
- Implement and validate an independent anti-rollback trust anchor compatible with the actual supported deployment. The TPM 2.0 NV-counter specification is design-only; no provider, authenticated enrollment manifest, or hardware counter has been implemented or provisioned. Android StrongBox key-protection status alone does not prove monotonic state.
- Perform actual Android/Termux validation of the audit store, restart behavior, and crash recovery. CI SIGKILL tests do not prove physical-device or sudden-power-loss durability.
- Integrate the approved trust anchor with fail-closed commit/recovery semantics and fault-injection coverage, then run the full MCP suite and independent audit smoke again.

No TPM provisioning, destructive hardware operation, external witness, paid service, or device-side change is authorized by this correction. Any irreversible hardware enrollment requires a separately reviewed exact plan and explicit approval. W2 remains the sole active workstream; no W3 transition is authorized.


## 12. Owner scope decision — simplify W2 and remove anti-rollback gate (2026-12-17)

The owner explicitly directed that the independent anti-rollback condition be removed from W2. This supersedes the prior W2 remaining-gate wording above wherever it requires a TPM, monotonic counter, remote witness, GitHub witness, second device, or anti-rollback integration.

**Revised W2 acceptance:** the durable local MCP audit implementation already merged to `main` is the target. Its existing HMAC chain, authenticated checkpoint, safe export, descriptor-anchored storage, crash-consistency tests, fail-closed transport behavior, and CI regression evidence remain in scope. No independent anti-rollback anchor is required.

**Explicit accepted limitation:** restoring an older valid local key/log/checkpoint set can roll history back. W2 will not claim anti-rollback, immutable history, or independent witnessing. This does not remove the implemented local tamper-evidence and durability protections.

**Only remaining W2 field gate:** validate the existing audit runtime on the actual Android/Termux device (restart and recovery behavior) and document the observed results. Do not add TPM support, a second device, remote witness, GitHub witness, paid service, or new dependencies. Do not start W3.

This is a scope decision, not a claim that the removed anti-rollback capability exists.


## 13. W2 owner-approved field evidence and closeout (2026-12-17)

The owner approved stopping additional device-side test iterations, recording the observed evidence, and closing W2 without starting W3.

**Actual Android/Termux observations (Samsung SM-G988B, Android 13 / API 33):**
- Local audit verification returned `valid=true`, sequence **3**, bytes **1376**, non-empty.
- The actual `mcp-audit.key`, `mcp-audit.jsonl`, and `mcp-audit.head` each had mode **0600**.
- The sink was closed and reopened in a separate operation before verification. The on-device process close/reopen check passed.
- The initial isolated-directory attempt exposed that the installed local checkout ignored the optional exact-directory argument and used the real default audit path. Two field-validation records and one diagnostic record were appended to the live audit history and were deliberately retained; no history was removed or rewritten.

**Not tested / not claimed:** physical phone reboot, device-level crash injection, sudden power loss, or storage-controller cache-loss behavior. Existing CI SIGKILL evidence is limited to process-crash recovery in CI.

**Owner closeout:** W2 is **CLOSED by explicit owner acceptance of the implemented scope and the evidence above**, with all untested limits disclosed. The accepted rollback limitation remains: restoration of an older valid local key/log/checkpoint set can roll back local history. No anti-rollback, immutable-history, or independent-witness claim is made. W3 has not started.
