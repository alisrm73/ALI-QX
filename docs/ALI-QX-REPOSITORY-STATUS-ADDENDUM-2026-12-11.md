# ALI-QX — Repository Status Addendum and Remaining Work
**Snapshot date:** 2026-12-11  
**Repository:** `alisrm73/ALI-QX`  
**Branch baseline:** `main`  
**Audited source commit:** `73a9335f46c2960a0a87273e85c5d275cbbca39e` (PR #188 merge)  
**Purpose:** Superseding status addendum for the inventory, compatibility matrix, master plan and evidence ledger listed below. Historical records are retained; this file corrects their status where later merged work changed the facts.

## 1. Authority and preservation

This addendum is the current status delta for:
- `docs/ALI-QX-FULL-PROJECT-INVENTORY-AND-INTEGRATION-AUDIT-2026-12-11.md`
- `docs/ALI-QX-INTEGRATION-COMPATIBILITY-MATRIX-2026-12-11.md`
- `docs/REPOSITORY-TEST-INVENTORY-AND-VERIFICATION.md`
- `QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md`
- `QX/spec/TEST-EVIDENCE-LEDGER-2026-12-11.md`

Those files contain historical baselines and evidence and are intentionally not rewritten or deleted here. Their older source SHAs and historical test totals remain valid only for the commits and environments they explicitly name. For current merged state and post-PR #188 CI, use this addendum.

This is a repository and CI evidence review, not a line-by-line security audit, physical-device acceptance, or production deployment. File counts below are direct directory-entry counts, not test-case totals.

## 2. Current repository inventory

Direct entries observed on the audited mainline:
| Path | Direct entries |
|---|---:|
| `engine/qx-core/src` | 54 |
| `engine/qx-core/test` | 66 |
| `integrations/mcp-server/src` | 12 |
| `integrations/mcp-server/test` | 12 |
| `applications/qx-studio/test` | 25 |
| `.github/workflows` | 18 |
| `applications/qx-studio/tool` | 8 Python test files |

The Flutter `lib` tree was not recursively counted in this inventory. These numbers must not be added together and described as total repository files or test cases.

The main architecture now includes QX language/Core (lexer, parser, semantic analysis, QIR and VM), Web and Android backends, Android Build Host, Flutter QX Studio with embedded QuickJS, Termux bridge/workspace, local MCP STDIO/Streamable HTTP, V2 Integration Broker, trusted MCP runtime/server, durable audit and CI/release-engineering validation.

## 3. Merged implementation after the older inventory baselines

The older inventory and compatibility matrix predate PRs #185–#188. The following is now on main:

### PR #185 — explicit MCP tool bindings to V2 broker
- Trusted tool bindings require `authorizationMode === "v2"` and a trusted resolver.
- OIDC scopes and V2 broker policy remain independent authorization gates.
- Broker denial/context errors fail closed; AbortSignal cancellation propagates.
- No wildcard or caller-selected connector routing was added.
- CLI remains unbound unless a trusted embedding host supplies dependencies.

### PR #186 — trusted MCP integration runtime
- Added `integrations/mcp-server/src/trusted-integration-runtime.js`.
- Composes the V2 broker, policy evaluator and trusted project context.
- Identity status is forwarded through the trusted resolver.
- This is a trusted host runtime, not automatic universal wiring of every runtime operation.

### PR #187 — trusted MCP server composition
- Added `createTrustedQXMCPServer` in `integrations/mcp-server/src/trusted-mcp-server.js`.
- Composes the trusted integration runtime with the MCP server.
- Requires authenticated policy manifest, connector registry, trusted identity-to-project resolver and explicit non-empty tool bindings.
- Does not choose an identity/provider, load environment configuration, open a listener or start a tunnel.
- Optional provider/approval dependencies remain explicit host-supplied inputs.

### PR #188 — real local Streamable HTTP lifecycle test
- Added `integrations/mcp-server/test/trusted-mcp-http-lifecycle.test.js`.
- Uses ephemeral local RSA/JWK test identity material and a signed human OIDC token.
- Starts an actual loopback Streamable HTTP server on `127.0.0.1` with an ephemeral port and sends a JSON-RPC MCP `tools/call` request with a Bearer token.
- Success coverage verifies trusted context resolution, broker dispatch, exactly one mock connector invocation and durable audit start/finish/success without source text or bearer token leakage.
- Denial coverage verifies tool error, no connector invocation, trusted resolver use and an audit denial without sensitive-content leakage.
- Uses a local test key and mock connector only. It does not prove a real identity provider, external connector, relay, remote client or ChatGPT connection.

### Shared runtime fixture coverage
PR #182 added a test that passes the nine shared compatibility fixtures through QuickJS in Flutter alongside the Node-side fixture coverage. This is a meaningful Node/QuickJS conformance baseline, not proof of full parity across Web, Android, Termux and all host APIs.

## 4. CI evidence at the audited main commit

PR #188 was merged after all seven PR checks passed. The subsequent push workflows for commit `73a9335f46c2960a0a87273e85c5d275cbbca39e` have now also completed successfully:

| Workflow | Run | Result | Relevant evidence |
|---|---:|---|---|
| QX Studio — Flutter checks | 48855639948 | **success** | QX Core, MCP bridge, Flutter Analyze and Flutter Test steps succeeded |
| QX Release Engineering — Helper Tests | 48855640024 | **success** | `android-gradle-lock-smoke`, strict Gradle lock verification, SPDX SBOM generation/coverage and release helper tests succeeded |

The Android lock/SBOM workflow did not build or sign an APK. These are GitHub Actions results tied to the audited commit; this addendum does not claim that local Termux tests or physical-device tests were run during this audit.

## 5. Updated compatibility and acceptance matrix

| Area | Current evidence | Remaining acceptance |
|---|---|---|
| Node QX Core ↔ embedded QuickJS | Nine shared fixtures are exercised through both paths; PR #182 merged | Expand and maintain the corpus; compare diagnostics and edge cases; add Web/Android target checks where their contracts apply |
| Web/Android target parity | Existing backend and workflow coverage | No claim of complete cross-target semantic parity; add explicit contract checks and record target-specific limitations |
| Trusted MCP/V2 integration | Explicit bindings, trusted runtime and trusted server composition are merged | Decide and test the required routing boundary for each privileged operation; CLI remains unbound absent trusted host dependencies |
| MCP HTTP lifecycle | Local loopback HTTP success and denial lifecycle tested with local OIDC test token and mock connector | Real supported MCP client acceptance, real issuer/client registration and remote relay are not done |
| Audit and authorization | Durable audit, independent OIDC scopes and V2 broker policy, fail-closed denial and sensitive-content exclusion covered by tests | Production retention/backup/rotation and independent anti-rollback anchor remain unproven; complete operational rate/concurrency/timeout limits where not already evidenced |
| Android Workspace and repair | Android approval/security foundations and CI compile checks exist | Physical-device read, approval-gated repair, audit verification and lifecycle/cancellation acceptance remain outstanding |
| Generated Android project | Compile-only backend gate and Kotlin compile checks exist | No claim that every generated project or every Android capability is complete |
| QX Studio app artifact | Flutter CI validates sources and tests | Latest app-release APK identity, metadata, signature and installability have not been diagnosed/accepted |
| Release evidence | Lockfile and SPDX SBOM smoke pass in CI | No signed release artifact, reproducibility record, provenance/attestation production run, install/update/read-back evidence or publication |

### Capability routing rule

Do not infer runtime authority from QX language metadata. Group 7 (Linking & Communication) and Group 8 (Security & Permissions) remain declaration/metadata boundaries at the language level. Enforce sensitive host operations through explicit trusted host/broker boundaries. PRs #185–#187 establish a trusted MCP composition path, but do not imply that every MCP entry point, QIR operation, CLI invocation or embedded QuickJS operation is automatically broker-protected.

## 6. MCP Product Item 15 / Phase 8 status correction

The older master plan's MCP status is historically stale. Replace its former broad “local foundations implemented; remote authenticated tunnel and field acceptance not complete” summary with this more precise state:

**Implemented and CI-verified on the audited mainline:**
1. V2 broker-backed explicit MCP tool bindings with independent OIDC scope and broker policy checks.
2. Trusted integration runtime with policy evaluator and trusted project context.
3. Trusted MCP server composition requiring explicit authenticated/trusted dependencies.
4. Actual local loopback Streamable HTTP JSON-RPC lifecycle test for both successful broker-backed dispatch and authorization denial.
5. Durable audit evidence that excludes source text and bearer credentials in the tested success/denial flows.
6. Cancellation signal propagation at the trusted binding boundary.

**Still open for Product Item 15 / Phase 8 acceptance:**
1. Review and close any remaining audit limits: bounded record size/retention, timeouts, concurrency, cancellation behavior, rate controls and operational failure modes. Keep sensitive source and credentials out of audit.
2. Complete real Android Workspace read plus approval-gated repair and audit verification on a supported device using disposable data.
3. Add a third provider test only if needed for the contract, or explicitly document why the current mock-based provider coverage is sufficient for V1. Do not configure a production provider by implication.
4. Connect an actual supported MCP client through a free, owner-approved route. A local HTTP test is not a remote connection. Do not claim ChatGPT connectivity without a real supported connection and successful tool call.
5. Keep writes/repairs delegated, approval-gated, scope/path/digest restricted and fail-closed.
6. Keep identity provider, relay, connector selection and secrets owner-controlled; no external service is activated by these merged PRs.

External production connectors remain explicitly excluded from V1 by owner decision. That is a deliberate scope boundary, not a missing V1 implementation.

## 7. Geometric symbol registry status

The `QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json` registry declares 72 symbols but its top-level status remains `DRAFT`. Nested status fields include `DRAFT`, `ARCHITECTURALLY_APPROVED` and `IMPLEMENTED`. Those are status values in the registry structure; do not interpret their raw occurrence count as a count of symbols implemented.

Remaining work is a controlled consistency reconciliation: map each of the 72 symbols to its constitution entry, registry contract, Grammar, AST adaptation, Semantic Analyzer, QIR, VM/backend behavior and test evidence. Update individual contract status only when the corresponding source and tests support it. This is a contract/evidence audit; the DRAFT top-level label alone does not establish that all 72 symbols are unimplemented.

## 8. Open pull requests and branch hygiene

At the inventory snapshot, six older PRs remained open: #167, #162, #159, #158, #157 and #156. Their branches were materially behind main and diverged from the current baseline. Previously observed ahead/behind counts were #167 (6 ahead/44 behind), #162 (59/46), #159 (26/54), #158 (17/54), #157 (15/54), and #156 (1/54).

These figures are the observed comparison snapshot, not a fresh comparison performed by this addendum. Do not merge or close them automatically. Review each branch's remaining unique diff against current main; preserve all branch work until its value is understood. Several older proposals overlap with functionality now merged, but only a current diff can establish whether unique work remains.

No open Issues were found in the prior inventory snapshot; this addendum does not claim a fresh issue search.

## 9. Remaining product gates — recommended sequence

1. **Documentation and contract reconciliation:** keep this addendum as the current delta; reconcile the 72-symbol registry with source evidence without promoting unsupported statuses.
2. **Runtime compatibility:** extend the nine-fixture Node/QuickJS corpus and add Web/Android target contract checks where required. Record host-only cases rather than forcing false parity.
3. **Operation-by-operation policy routing:** enumerate privileged host operations and verify that each required path reaches the trusted broker; explicitly test CLI, embedded, Termux and HTTP boundaries.
4. **Android field acceptance:** test QX Studio embedded execution, Termux process lifecycle/cancellation, Workspace read, approval-gated repair and audit using disposable data on a supported device.
5. **MCP client acceptance:** select only a free, owner-approved identity/relay/client route, then test a real supported client. No secrets in Git or chat.
6. **Diagnose the reported package-parse failure:** the earlier owner-reported `app-release.apk` (17.61 MB) failed Android package parsing. The exact artifact/workflow, package metadata, SDK compatibility and signature were not established here. Do not assume it is the Android Build Host demo APK or that CI compile checks resolve it.
7. **Release gate:** preserve the decision not to create a personal signing identity. No signing key, secret, release setting or publication route is approved by this addendum. Require a free, lawful, owner-approved install/update/signing route and complete source SHA, artifact digest, reproducibility, signature, SBOM/provenance, checksum, install/update and read-back evidence before release.
8. **APK/AAB remains HOLD:** no APK/AAB build, signing, distribution or publishing is authorized by this documentation update.

## 10. Change-control record

- This addendum is documentation only.
- It does not modify runtime source, workflows, secrets, repository settings, providers, relays or signing configuration.
- No file or branch was deleted; historical audit/evidence documents are retained.
- No paid service was selected or enabled.
- No APK/AAB was built.
- No physical device or Termux execution was performed as part of this documentation update.
