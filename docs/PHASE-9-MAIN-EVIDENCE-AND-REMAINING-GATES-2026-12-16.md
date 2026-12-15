# ALI-QX — MCP 9 Main Evidence and Remaining Gates

**Record date:** 2026-12-16  
**Repository:** `alisrm73/ALI-QX`  
**Verified main SHA:** `1416b9449dd70e2b710d716134096fb523ff3a31`  
**Scope:** W1–W6 implementation readiness and evidence reconciliation  
**Status:** LOCAL IMPLEMENTATION / CI EVIDENCE UPDATED — EXTERNAL AND DEVICE GATES REMAIN OPEN

## 1. Main baseline and current CI

The current `main` branch was read directly and confirmed at the SHA above. PR #241 is merged at this head; it fixes use of the configured audit directory in the private HTTP path.

GitHub Actions push runs for this exact main SHA:

| Workflow | Run | Result |
|---|---:|---|
| ALI-QX Web Persistence Tests | 49672947909 | success |
| QX Studio - Flutter checks | 49672947852 | success |
| QX Release Engineering - Helper Tests | 49672947961 | success |

The Release Engineering run completed both `release-helper-tests` and `android-gradle-lock-smoke` successfully. Its lock/SBOM checks do not build or sign an APK.

PR #241 validation evidence on its exact tested head:
- MCP package: 127/127 passed, zero failures or skipped tests.
- Independent STDIO client smoke: server/discover, tools/list (17 tools), and qx_environment_list call passed.
- Durable audit verification after the smoke: valid=true, sequence=2, bytes=892.
- The PR was merged to the verified main SHA above.

These are automated checks. They are not a physical Android field test or a live remote tunnel/identity-provider session.

## 2. Workstream register

### W1 — Private MCP tunnel

**Status: LOCAL FOUNDATION IMPLEMENTED; LIVE TUNNEL NOT PROVISIONED.**

Present on main:
- Private Streamable HTTP MCP service restricted to loopback.
- OAuth Protected Resource Metadata and Bearer challenge.
- Initial remote tool allowlist.
- Termux SSH reverse-forward launcher with pinned host key and loopback-only remote bind.
- Relay-side tunnel-client launcher with strict loopback MCP URL validation.
- Automated local HTTP, allowlist, launcher, and shell-syntax tests recorded in the implementation evidence.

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

Security boundary:
- Restoring an older valid copy of both the audit log and checkpoint, or replacing the local key/history with sufficient privilege, cannot be detected by this local design alone.
- No independent Android Keystore or remote append-only anchor is configured.
- No automatic rotation, deletion, export, or retention action is authorized or performed.

### W3 — Human identity and authorization

**Status: OIDC VERIFIER AND HTTP AUTHORIZATION IMPLEMENTED; REAL IDENTITY PROVIDER NOT CONFIGURED.**

Present on main:
- JWT signature verification with RS256/ES256 allowlist, exact issuer/audience, HTTPS JWKS, expiry/issue/authentication-time checks, trusted human-actor claim, per-tool scopes, and step-up checks for approval/repair.
- HTTP authorization runs before tool dispatch and records the verified issuer/subject in audit events.
- Local generated-key tests cover positive and negative identity, claims, scopes, and step-up cases.

Still open:
- No real issuer, client registration, browser authorization flow, production account, or live token has been selected or tested.
- Test keys are fixtures only and are not production identity evidence.

No account, OAuth application, secret, or paid identity service was created.

### W4 — Deadlines and cancellation

**Status: REQUEST-WIDE COOPERATIVE IMPLEMENTATION AND AUTOMATED TESTS PRESENT.**

Present on main:
- Request-scoped deadline and AbortSignal propagation through STDIO and private HTTP.
- Propagation through Termux provider operations, Workspace bridge calls, approval wait, repair execution, and Smart Test.
- Audit distinguishes cancelled, deadline-exceeded, and completed-after-abort outcomes.
- Interrupted remote writes are reported as outcome-unknown; the system does not falsely claim rollback.
- MCP package CI and HTTP/STDIO tests provide automated evidence.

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
- Release helper tests succeeded on main.
- Android Gradle lock generation/strict verification succeeded.
- SPDX SBOM generation and Gradle SBOM coverage smoke succeeded.

Not performed:
- No APK/AAB was built by these helper workflows.
- No release APK was signed or installed.
- No signing key was created or moved.
- No publishing or distribution was performed.

The next release work remains the separately ordered local build, signature verification, installation, and field test. External publishing is not implied.

## 3. Provider-neutral adapter coverage

The existing `test-provider` fixture is registered through the public provider interface and exercised by project-list/select tests. Additional mock-provider tests cover capability declaration, unavailable-capability rejection, digest binding, and Android build capability dispatch. Termux and Workspace have separate test coverage.

This establishes the V1 provider contract in tests; it does not mean a third production provider has been provisioned.

## 4. Decision and next execution order

The repository-side code and automated evidence that can be completed without external provisioning have been implemented and checked on the recorded source heads. The remaining blockers are not safe to simulate:

1. W1 needs an owner-approved, zero-cost supported relay/tunnel environment and real credentials.
2. W2's independent anti-rollback guarantee needs a separate trust anchor; local HMAC alone must not be overstated.
3. W3 needs an owner-selected real identity provider and client registration.
4. W4's remaining process-level proof belongs to the Android field test.
5. W5 remains deferred until the APK is built and installed.
6. W6 proceeds with the approved local APK build/sign/install sequence; the helper smoke is not an APK.

Next sequence:
- Review the full current `main` and preserve unrelated local web-login changes.
- Complete only any newly identified repository-local gaps with focused tests and reviewed PRs.
- Then build the APK, verify its signature and artifact hash, install it, and run the documented field trial.
- Keep W1/W3 live integrations blocked unless their required external resources are confirmed free and explicitly approved.

**No secrets, accounts, paid services, public listeners, APK builds, signing operations, installation, or field tests were created or performed by this record.**
