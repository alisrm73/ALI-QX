> **متقاعد بقرار المالك بتاريخ 2026-12-16 — مرجع تاريخي فقط.** أُزيل تطبيق QX Studio Flutter الذي كانت هذه الوثيقة تصفه، وأُزيلت سير عمله ومدخل Runtime المحمول. لا تنفّذ أوامر Flutter أو خطوات البناء الواردة أدناه، ولا تعتبر هذا المستند مواصفة نشطة. حُفظ النص لأغراض تتبع القرارات والأدلة التاريخية. المرجع الحالي للواجهة هو `docs/ALI-QX-WEB-ENGINEERING-BLUEPRINT.md`؛ محرك QX وAndroid Backend وMCP مستقلة ومحفوظة.

---

# ALI-QX — Private MCP Tunnel and Release Completion Plan

**Record date:** 2026-12-10  
**Repository:** `alisrm73/ALI-QX`  
**Baseline:** `main` at `c35a332b431110aa9781e01537858859c03f9155`  
**Decision authority:** Project owner  
**Status:** APPROVED DIRECTION — IMPLEMENTATION NOT YET VERIFIED

## 1. Owner decision

The owner approved the following direction:

- MCP connectivity will use a **private tunnel**. Do not expose the Termux MCP process through a directly reachable public listener.
- The execution scope includes all six completion areas listed below, including release signing, publishing, and distribution.
- Work must be implemented in reviewed branches/PRs, with tests and evidence. No claim of completion is valid without verifiable evidence.

This decision supersedes the earlier Phase 8 closeout wording that excluded private tunnelling/remote connectivity and treated Release as outside the active scope. It does not retroactively make those capabilities implemented.

## 2. Baseline facts and constraints

At the baseline commit:

- The MCP server exposes 13 core tools over local STDIO.
- Optional Workspace integration adds four tools through a loopback bridge.
- The STDIO transport has per-process concurrency and rate limits, metadata-only audit callbacks, and cooperative cancellation only for `qx_smart_test`.
- Default audit output is STDERR and is not durable or tamper-evident.
- The current STDIO actor label (`stdio-client`) is not proof of a human identity.
- Android/Termux live Workspace and protected-repair field validation is not established by the available evidence.
- Release signing and publishing are not established as completed.

Existing MCP V1 acceptance evidence remains valid only for the exact commits and CI runs recorded in the existing closeout documentation. This plan does not widen those claims.

## 3. Six implementation workstreams

### W1 — Private MCP tunnel

**Goal:** Enable authenticated private access to the MCP service without opening a public inbound listener on the Android/Termux device.

Required design controls:
- Keep the MCP process bound to local STDIO/loopback; tunnel access must terminate at a controlled gateway/agent boundary.
- Explicit peer/device identity, short-lived credentials, revocation, least-privilege tool policy, TLS-protected transport, and deny-by-default routing.
- No secrets, tokens, private keys, or enrollment codes in Git, logs, build artifacts, or documentation.
- Document the selected tunnel provider and deployment target before provider-specific implementation. The owner selected the private-tunnel model, not a particular vendor.
- Negative tests: unauthorized peer, expired/revoked credential, replay, wrong audience, route escape, and attempted access to unapproved tools.

**Acceptance:** authenticated private client can perform an explicitly permitted MCP operation; unauthorized and revoked clients are rejected; no public Termux listener exists; logs contain no credentials.

### W2 — Durable, tamper-evident audit

**Goal:** Persist security-relevant MCP events in a durable audit store with integrity verification.

Required controls:
- Structured, versioned, metadata-only event schema; never record secrets, raw arguments, file contents, or tokens.
- Append-only persistence, cryptographic hash chaining or equivalent tamper-evidence, key separation, retention/rotation policy, and export/verification tooling.
- Explicit failure policy: sensitive operations fail closed if required audit persistence cannot be confirmed; non-sensitive read operations must follow a documented policy.
- Tests for restart durability, truncation, deletion/reordering/tampering detection, disk-full/write failure, and concurrent writers.

**Acceptance:** persisted records survive restart and integrity verification detects deliberate modification. A STDERR line or in-memory callback alone does not satisfy this workstream.

### W3 — Human actor identity and authorization

**Goal:** Bind each remote/local operation to a verifiable authenticated principal and an explicit authorization decision.

Required controls:
- Separate client/device identity from human identity.
- Use authenticated identity claims from a trusted issuer or explicit local user-presence approval; never trust a caller-supplied actor string.
- Bind actor, session, device, tool, project, authorization scope, and approval reference to audit events.
- Define session expiry, revocation, step-up approval for sensitive repair/release actions, and replay protection.
- Do not infer identity from IP address, device name, or possession of an unbound token.

**Acceptance:** positive and negative identity/authorization tests prove the recorded actor is derived from a trusted verification path and revoked principals cannot continue.

### W4 — General deadlines, cancellation, and resource bounds

**Goal:** Provide bounded execution and cooperative cancellation across every tool/provider boundary where cancellation is meaningful.

Required controls:
- One request-scoped AbortSignal/deadline propagated through transport, tool dispatch, providers, Workspace calls, and executors.
- Per-tool timeout budgets and a bounded overall request deadline; validate client-supplied limits against server maxima.
- Deterministic cleanup and audit outcomes for completed, timed-out, cancelled, and failed requests.
- Clearly identify non-interruptible operations; isolate them in bounded workers/processes where safe termination is required.
- Prevent cancellation of one request from affecting another.

**Acceptance:** tests cover all tool classes, timeout races, cancellation races, cleanup, non-cooperative providers, and isolation between concurrent requests. Do not claim universal cancellation where an underlying operation cannot be interrupted.

### W5 — Android/Termux and Workspace field validation

**Goal:** Validate the actual local registry, Workspace bridge, protected repair approval, and MCP interaction on supported Android/Termux environments.

Required controls:
- Reproducible test procedure and device/runtime compatibility record.
- Validate loopback binding, token lifecycle, origin/host checks, path handling, symlink rejection, registry locking, size limits, and error recovery.
- Validate Android user approval and Ed25519-bound repair change-set flow, including denial, changed content, replay, expiry, and process restart.
- Use a disposable test workspace and synthetic projects; do not modify real user projects without explicit project-specific approval.
- Capture test logs and hashes while excluding secrets and personal data.

**Acceptance:** field test evidence records device/Android/Termux/Node versions, commit SHA, exact commands, outcomes, and artifact hashes. Until run on a real supported device, status remains NOT RUN.

### W6 — Release signing, publishing, and distribution

**Goal:** Establish a reproducible, signed release pipeline and controlled distribution process for approved ALI-QX deliverables.

Required controls:
- Define release artifacts and supported channels/platforms before publishing.
- Reproducible build inputs, pinned toolchains, source commit, artifact SHA-256, provenance, SBOM, and signature verification.
- Release keys remain outside Git and CI logs; use protected secret/key management and documented rotation/revocation.
- Separate debug/test artifacts from release artifacts. No debug signature may be represented as a production release signature.
- Add staged release, approval gate, rollback/revocation plan, and post-publication verification.
- Publishing to any external store, registry, or hosting account requires the relevant account access and explicit publication authorization at execution time.

**Acceptance:** clean release build is signed with the approved release identity; signature, provenance, SBOM, checksums, installation/update path, and published artifact are independently verified. If credentials, account access, platform registration, or owner approvals are unavailable, record BLOCKED rather than simulate publication.

## 4. Execution order and gates

1. **G0 — Baseline and architecture:** confirm source paths, existing tests, threat model, supported deployment target, and release artifact inventory.
2. **G1 — Shared security contracts:** define identity, authorization, audit event schema, key boundaries, deadlines, and tunnel trust boundaries.
3. **G2 — Private tunnel vertical slice:** implement a provider-neutral interface and a private test deployment; select a concrete provider only after compatibility/security review.
4. **G3 — Audit and identity:** implement durable integrity-protected audit and trusted principal binding; integrate with the tunnel and local execution.
5. **G4 — Cancellation/deadlines:** propagate bounded cancellation through all supported execution paths and provider contracts.
6. **G5 — Android/Termux field validation:** run the documented tests on a real supported device using disposable data.
7. **G6 — Release engineering:** reproducible release builds, signing, provenance/SBOM, verification, staged publishing, and distribution evidence.
8. **G7 — Final acceptance:** rerun impacted CI and end-to-end tests, review evidence, update the master plan and closeout record. No automatic merge or publication.

Each gate requires: implementation diff, tests, CI evidence tied to the exact tested SHA, security review notes, known limitations, and an explicit status. Failed or unavailable evidence remains FAIL/BLOCKED/NOT RUN as appropriate.

## 5. Initial status register

| Workstream | Initial status | Evidence required to change status |
|---|---|---|
| W1 Private MCP tunnel | PARTIAL — local STDIO entrypoint and safe launcher added; tunnel not provisioned or connected | Official tunnel-client session, readiness, end-to-end discovery/call, and negative security tests |
| W2 Durable tamper-evident audit | PARTIAL — local HMAC chain/checkpoint and fail-closed transport added in PR #158; no independent anti-rollback anchor | Local restart/tamper tests plus an independent trust anchor and field evidence |
| W3 Human identity | NOT PROVEN | Trusted identity verification and authorization tests |
| W4 General cancellation/deadlines | PARTIAL | Cross-tool/provider propagation and coverage |
| W5 Android/Termux field validation | NOT RUN / UNVERIFIED | Real-device test report and artifacts |
| W6 Release signing/publishing/distribution | NOT VERIFIED | Signed release, provenance, publication and read-back evidence |

## 6. Safety and change-control boundaries

- Never commit secrets, signing keys, private tunnel credentials, access tokens, or production user data.
- Never expose the Termux MCP process through an unrestricted public listener.
- Do not run field tests against the owner's real projects or modify local device/account settings without a specific approval for that action.
- Do not publish, distribute, or revoke a release until the relevant target, account, artifact, and final action are confirmed.
- Keep implementation in dedicated branches and PRs. Do not push directly to `main`.
- Preserve historical evidence and distinguish it from newly generated evidence.
- This document records the approved direction and execution plan; it is not evidence that any of W1–W6 has passed.

## 7. Immediate next action

Complete G0 by mapping the existing tunnel-capable deployment surfaces, audit/storage abstractions, identity/session primitives, cancellation paths, Android field-test harness, and release build/signing workflows. Produce a path-by-path gap register before changing runtime code.


## 8. Implementation update — 2026-12-10

Initial W1 groundwork was added on the execution branch:
- `integrations/mcp-server/src/private-tunnel-stdio.js`: persistent STDIO entrypoint, private Termux registry preparation, symlink rejection, and an initial six-tool safe allowlist.
- `integrations/mcp-server/scripts/private-mcp-tunnel.mjs`: local `check/doctor/run` launcher. It requires the tunnel ID and runtime key from environment variables, passes only a minimal environment, and unsets tunnel/API/admin credentials before starting the MCP child process.
- `integrations/mcp-server/test/private-tunnel.test.js`: registry permission/symlink, safe tool exposure, configuration validation, and credential-isolation tests.

**Verified on source head `1959a8cf4a27ae3e23f4fb9ffbd0a09f4dbd5039`:**
- MCP package: **40/40 PASS**.
- Independent custom STDIO client smoke: discovery, 13-tool listing, and `qx_environment_list` call — PASS.
- QIR, VM, browser, and Flutter workflows: all completed successfully.
- Flutter test output: 97 tests passed.

This evidence validates the code at the stated source SHA only. It does **not** prove:
- An OpenAI Secure MCP Tunnel was provisioned or connected.
- The official `tunnel-client` was run against ALI-QX.
- Android/Termux binary compatibility or field behavior.
- Durable audit, human identity, general cancellation, or Release readiness.

The tunnel entrypoint deliberately exposes only the initial safe tool allowlist. Write/repair tools remain unavailable through this entrypoint until the durable audit and trusted identity gates are implemented and accepted.


## 9. Cross-workstream implementation status — 2026-12-10

### W1 — Private tunnel
- PR #157: https://github.com/alisrm73/ALI-QX/pull/157
- Source head tested: `a4cc9ebf1ecaacb5a9ce21bb81ce86245659162c`.
- MCP package: 41/41 PASS; independent STDIO smoke PASS.
- QIR, VM, browser, and Flutter workflows: success; Flutter reports 97 tests passed.
- A later commit `0d3d8da0...` adds the OAuth/HTTP-UDS architecture note only.
- No tunnel was provisioned or connected. The provisional launcher hard-disables remote `doctor` and `run` until W2 audit and W3 OAuth transport are integrated.

### W2 — Durable audit
- PR #158: https://github.com/alisrm73/ALI-QX/pull/158
- Source head tested: `abd0b0a8e15a482129c2b57c27dd6de0e36ce42f`.
- MCP package: 46/46 PASS; independent STDIO smoke PASS; post-smoke audit verification returned `valid=true`, `sequence=2`, `bytes=891`.
- QIR, VM, browser, and Flutter workflows: success; Flutter reports 97 tests passed.
- A later commit `79d4e3dc...` adds documentation only.
- W2 remains PARTIAL: local key + HMAC chain + authenticated checkpoint detects record modification and tail truncation while the checkpoint is intact, but does not protect against a privileged attacker who can replace the key and history or replay an older valid checkpoint. Remote/Keystore anchoring and rotation/retention tooling remain open.

### W3 — Human identity
- Design correction: the final remote path should use local Streamable HTTP over a Unix-domain socket (or loopback only) so OAuth bearer authorization can be validated by the MCP server. STDIO remains a local compatibility path, not the authenticated remote production binding.
- A trusted OIDC issuer, audience/client registration, and allowed subject policy are not yet selected/configured. The tunnel runtime key authenticates the tunnel process, not the human caller.
- No human identity is claimed as verified.

### W4–W6
- W4 general deadlines/cancellation: not yet implemented beyond existing partial smart-test cancellation.
- W5 Android/Termux Workspace and protected-repair field validation: NOT RUN.
- W6 release signing, publishing, and distribution: NOT IMPLEMENTED / NOT VERIFIED.

Both PRs #157 and #158 remain open and unmerged. No changes were made directly to `main`, no tunnel credentials were provisioned, and no release was published.


## 8. Implementation progress update — 2026-12-10

This section supersedes the initial status register in Section 5 where later branch evidence is available. It does not declare any workstream fully closed.

### W1 — Private MCP tunnel
**Branch implementation present; end-to-end tunnel NOT RUN.**
- Loopback-only Streamable HTTP MCP server using the official MCP SDK v2 adapter.
- OAuth Protected Resource Metadata and Bearer challenge.
- Initial four-tool remote allowlist.
- Termux SSH reverse-forward client script with pinned host-key verification and loopback-only remote bind.
- Linux relay tunnel-client launcher that accepts only the forwarded loopback MCP URL.
- CI tests cover local HTTP OAuth discovery, tool listing/call, allowlist rejection, request cancellation/deadline, launcher validation, and shell syntax.
- No Linux relay host, tunnel ID, runtime key, or official tunnel-client session has been provisioned or exercised.

### W2 — Durable tamper-evident audit
**Branch implementation and automated verification present; deployment/retention NOT RUN.**
- Append-only local audit log with integrity chain and verification support.
- Fail-closed start-audit behavior in the private HTTP tool dispatch path.
- Verified human actor and identity status can be stored in audit payloads.
- Automated tests verify integrity, serialization, and verified-actor handling.
- No external checkpoint/anchor, remote backup, or production retention/rotation configuration is deployed.

### W3 — Human identity and authorization
**Verifier and HTTP integration implemented; real identity provider NOT RUN.**
- JWT verification with exact issuer/audience, RS256/ES256 allowlist, expiry/issue/authentication-time checks, and trusted human-actor claim.
- Per-tool scopes and step-up requirement for approval/repair.
- Private HTTP path verifies Bearer access tokens before tool dispatch and records verified principal in durable audit.
- CI uses locally generated test keys. No real OIDC issuer, client registration, browser authorization flow, or production human account has been selected or tested.

### W4 — General deadlines and cancellation
**Cooperative request-wide behavior implemented and unit-tested; Android process cancellation NOT RUN.**
- Request-scoped deadlines and AbortSignal propagation across STDIO and private HTTP tool dispatch.
- Propagation through Termux provider, Workspace bridge, approval wait, and repair execution.
- Cancellation between file writes; an interrupted remote write is reported as outcome-unknown rather than falsely reported as rolled back.
- Synchronous bounded QX operations cannot be preempted mid-call.
- Physical Android/Termux process supervision and cancellation remain unverified.

### W5 — Android/Termux field validation
**NOT RUN.** Requires a supported physical device, disposable project, and the documented field-test procedure.

### W6 — Release signing, publishing, and distribution
**NOT IMPLEMENTED / NOT VERIFIED.** Existing manual release APK build is not a signed, provenance-backed, published release. Release identity, key custody, artifact matrix, SBOM/provenance, staged publishing, and read-back remain open.

### Current source-level CI evidence

At source head `dafe54bfca6f601f2cba497f7353f74b9f2d05c5`:
- MCP package: 66/66 passed, 0 failed.
- Private HTTP OAuth metadata, discovery, tool listing/call, allowlist, cancellation, and deadline tests passed.
- Independent custom STDIO client: discovery, 13-tool listing, and safe environment-list call passed.
- Durable audit verification: valid=true, sequence=2, bytes=891.
- QX Core: 690/690 passed.
- Group 6, Phase 6 Core, Phase 4 VM, and Phase 3 QIR workflows: success.
- Browser validation: success.
- Flutter: analyze completed and 97 tests passed; two deprecation info notices remain (not failures).

Later commits after this tested source head are package-script/documentation-only. The consolidated PR remains Draft and unmerged.

## 9. Next execution gate

1. Complete all CI checks on the latest consolidated PR head.
2. Select an owner-controlled Linux relay host and verify its SSH host key through a trusted channel.
3. Select an OIDC issuer that can issue the required audience, human actor, auth_time, amr, and scope claims.
4. Configure the relay and identity provider locally without sharing credentials in chat or committing them.
5. Run official tunnel-client doctor/health and end-to-end discovery/read-only call.
6. Only after W1 is proven, continue physical Android field validation and W6 release engineering.


## 10. W6 implementation update — 2026-12-10

**Status: release workflow and helper tests added; signed build and distribution remain NOT RUN.**

Added:
- `.github/workflows/qx-studio-signed-release.yml`: manual main-only pipeline for APK + AAB, Android signing verification, SPDX SBOM, release manifest, checksums, owner-managed Cosign signature, 90-day workflow artifact, and optional GitHub Release draft.
- `.github/workflows/qx-release-engineering-tests.yml`: Python helper tests and release-workflow YAML syntax validation.
- `applications/qx-studio/tool/configure_android_release_signing.py`: generated Gradle signing injection using environment variables only; passwords and keystore content are not written into Gradle files.
- `applications/qx-studio/tool/create_release_manifest.py`: SHA-256 and metadata manifest for APK, AAB, SBOM, and Flutter lockfile.
- Unit tests for Groovy/Kotlin Gradle signing configuration, missing secrets, symlink keystores, duplicate injection, artifact hashes, and invalid version codes.
- `docs/PHASE-9-W6-RELEASE-ENGINEERING.md`: artifact/channel scope, required owner-managed configuration, blockers, and acceptance procedure.

### Release gate constraints discovered

1. `applications/qx-studio/pubspec.lock` is absent from the current source tree. The workflow intentionally resolves it once, uploads it as a 7-day bootstrap artifact, and stops. It must be reviewed and committed before a signed release build can proceed.
2. No Android signing keystore, alias/password secrets, or approved certificate fingerprint have been configured.
3. No owner-controlled Cosign keypair/public key has been configured.
4. The repository is private. GitHub documentation states artifact attestations for private/internal repositories require GitHub Enterprise Cloud; Free/Pro/Team support them for public repositories. This workflow therefore does not claim GitHub Artifact Attestations or SLSA provenance. It uses a separate owner-managed Cosign signature over the release checksum list instead.
5. The existing Android preparation script sets `allowBackup=true`. The app-data backup policy must be reviewed before public distribution.
6. GitHub Releases is implemented as a draft-only candidate channel. Google Play publishing and staged rollout are not implemented; no Play Console account or app registration has been configured.

### Evidence boundary

The helper scripts and workflow have been added to the PR branch. Their CI run results must be checked against the exact latest PR head before claiming test PASS. No release build, real Android signing, AAB/APK certificate verification, Cosign signing, draft creation, public publication, store upload, installation/update test, or post-publication read-back has been performed.

W6 remains OPEN. It must not be marked complete until the owner-provided keys are configured, a signed APK/AAB is built and independently verified, the selected channel is published, and distributed assets pass read-back verification.
