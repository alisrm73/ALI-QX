# ALI-QX — Full Repository Inventory and Integration Readiness Audit

**Audit date:** 2026-12-11  
**Repository:** alisrm73/ALI-QX  
**Audited branch:** main  
**Audit baseline:** 6b0216300d5309db36b741faf3411d5b04a3a881  
**Method:** GitHub repository, source, specification, workflow, PR, and recorded CI evidence inspection. This is a repository-wide architecture/status inventory, not a line-by-line security audit. No source implementation was changed by the audit. No APK/AAB build, signing, deployment, external account, credential, or device operation was performed.

## 1. Executive decision

**APK/AAB HOLD — DO NOT BUILD YET.**

The repository contains substantial, merged implementation across QX Core, Web/Android backends, QX Studio, MCP, project planning/delivery, and security foundations. However, the system is not yet proven as one integrated product across all supported execution paths. Some capabilities are intentionally metadata-only or deferred; some branches are stale and overlap with work already merged; and several integration/release gates remain unverified in a real environment.

The next goal is integration compatibility and end-to-end evidence, not another APK.

## 2. Repository inventory

Current source layout on the audit baseline:

| Area | Observed inventory | Role |
|---|---:|---|
| engine/qx-core/src | 54 source files | QX lexer/parser, AST/semantic analysis, QIR, VM, Web/Android backends, project lifecycle, workspace, diagnostics/repair, delivery, policy and integration host APIs |
| engine/qx-core/test | 64 test files | Core, language groups, QIR/VM, Web/Android, project lifecycle, workspace, repair, policy and integration-broker tests |
| integrations/mcp-server/src | 10 source files | MCP tools, local STDIO, Termux provider, Workspace bridge, durable audit, OIDC, private HTTP transport |
| integrations/mcp-server/test | 8 test files | MCP, audit, OIDC, HTTP/tunnel client, provider and Workspace coverage |
| applications/qx-studio/lib | Flutter application | UI, embedded QX runtime, Termux/MCP route, Workspace and other app services |
| applications/qx-studio/test | 24 test files | Flutter application/service/runtime tests |
| QX/spec | 50 specification/evidence files | Master plan, language contracts, QIR, backend and test evidence |
| .github/workflows | 17 workflow files | Core, language, MCP, Flutter, browser, Android build-host and release validation |

There is no single root-level command that runs every package's tests. The main test entry points are:
- QX Core: npm test --prefix engine/qx-core
- MCP: npm test --prefix integrations/mcp-server
- QX Studio: flutter test from applications/qx-studio, plus flutter analyze.

File counts are inventory counts, not test-case pass counts.

## 3. What is implemented and merged

### 3.1 QX language and Core

- The language constitution defines 72 symbols in 12 groups.
- The core path exists: Lexer → Parser → AST → Semantic Analyzer → QIR → VM/target backend.
- The repository contains Unicode 18 data, geometric symbol registry, language contracts, QIR version gates, VM, Web backend, Android backend, and extensive tests.
- Product planning/build services exist: idea analysis, project model/review/approval, blueprint/build plan, source generation, workspace, smart tests, diagnostics, repair proposal/execution/verification, delivery/export and artifact hashing.
- Group 11 (errors/diagnostics) and Group 12 (project build/runtime lifecycle) are merged within their documented boundaries.
- Phase 6 local delivery/export has recorded successful Web and Debug APK artifact verification on its historical source SHA.

**Language boundaries that must remain explicit:**
- Groups 1–6 and 9–12 have implementation at varying levels, subject to each symbol's contract and evidence.
- Group 7 (Linking & Communication) and Group 8 (Security & Permissions) remain metadata/declaration-oriented at the language level. Their symbol names do not mean general runtime module loading, network access, authentication, authorization, encryption, or permission enforcement.
- Group 10 is mixed: CALL/FUNCTION have typed execution; MODULE/COMPONENT/EVENT remain declaration/metadata boundaries; TRIGGER uses explicit trusted-host dispatch.
- Group 12 DEPLOY remains partial and fail-closed without a trusted deployment adapter and authorization.
- The 72-symbol JSON contract registry still has a top-level DRAFT status for unresolved contract fields; this must not be confused with every symbol being unimplemented.

### 3.2 Web and Android backends

- Web backend and browser validation exist, including real Chromium smoke evidence on recorded commits.
- Android backend and Android Build Host exist. The production host generates a fresh Android project, checks Java 21 / Gradle 9.9.2 / AGP 9.5.1 compatibility, writes files create-only, invokes Gradle without a shell, verifies the expected APK path and computes SHA-256 from the actual APK.
- The Android Build Host workflow has a successful historical run (48672357747) with real Gradle Debug APK creation and uploaded artifacts. The owner-reported device smoke for that demonstration showed the ALI-QX Android Host Verification screen and execution of three QIR instructions.
- This is a limited demonstration path, not proof that every generated ALI-QX project or every Android capability is complete.
- The Android Build Host workflow is manual (workflow_dispatch) and its push trigger watches only the workflow YAML path; source changes to the host do not automatically trigger that workflow.

### 3.3 QX Studio — separate application layer

- QX Studio is a Flutter Android application in this repository, distinct from the generated Android applications produced by ALI-QX's Android Build Host.
- PR #164 embedded QX Core parsing, semantic analysis, QIR lowering and VM execution inside QX Studio using QuickJS via Dart FFI. Embedded execution is the default; Termux remains an explicit optional route.
- PR #164 merged with four successful CI checks. No APK was built by that PR.
- The embedded mobile bundle is deliberately generated from a fixed list of 18 modules. It contains the language execution path and selected UI/runtime modules; it is not the full Node QX Core host. It does not currently bundle the project build orchestrator, Android Build Host, MCP server, or the new policy evaluator/integration broker APIs.
- The embedded runtime explicitly reports that local execution does not write files or use external providers. Full project build, workspace, MCP and privileged operations therefore remain host/Termux/server capabilities, not capabilities proven by the embedded language execution screen.

### 3.4 MCP and security foundations

- Local MCP STDIO exposes 13 core QX tools; optional providers include the Termux project registry and QX Studio Workspace tools through a loopback-only bridge.
- Protected repair is separate from general shell/file access and uses a user-visible Android approval flow and Ed25519 challenge signing.
- Main contains the durable local audit store, private Streamable HTTP transport, OIDC token verifier, request deadlines/cancellation, and a private tunnel-client/SSH reverse-forward foundation.
- The HTTP service is constrained to loopback, uses a remote tool allowlist, requires durable audit, and verifies OIDC before tool dispatch.
- PR #169 added the deny-by-default V2 policy evaluator; PR #170 connected it to the host-owned integration broker. Both are merged. PR #170's eight GitHub Actions workflows succeeded on its exact tested head.
- The V2 broker integration is a host-side API boundary. Its own documentation explicitly says it does not yet connect a QX language construct or QIR instruction to the broker. The MCP server dispatch also remains a separate integration path; do not claim that every MCP tool or QX language operation is already governed by this broker.

## 4. Product roadmap status

The master integrated plan separates the 12 language groups from 16 product items.

| Product area | Current recorded state |
|---|---|
| Baseline, scope and core contracts | Established; contract reconciliation remains an ongoing maintenance concern |
| Language/UI/DATA/PROCESS foundations | Implemented within per-symbol boundaries |
| Idea analyzer and build planner | Recorded closed within their documented scope |
| Project source generation | Closed for supported static Web UI scope; not equivalent to Android generation |
| Safe workspace/build execution | Recorded closed within documented filesystem and concurrency limits |
| Smart test runner | Recorded closed with historical focused/full-suite evidence |
| Diagnostics and repair | Recorded closed with approval, digest, path and re-verification boundaries |
| Delivery/export (Product Item 14) | Recorded closed for local Web and Debug APK export; not signed release or publication |
| External production connectors (Product Item 7) | Explicitly excluded from V1 and deferred post-V1 |
| MCP (Product Item 15) | Local foundations implemented; remote authenticated tunnel and field acceptance not complete |
| Final release gate (Product Item 16) | Not complete; end-to-end compatibility, security, artifact and release evidence still required |

## 5. Phase 9 workstreams — what is done versus what is still blocked

| Workstream | Source/CI state | Remaining proof or blocker |
|---|---|---|
| W1 Private MCP tunnel | Private HTTP, loopback-only binding, SSH reverse-forward and tunnel-client launchers exist | No owner-controlled relay host provisioned; no official tunnel-client session or authenticated end-to-end remote call |
| W2 Durable audit | Local HMAC-SHA-256 chain, authenticated checkpoint, bounded metadata-only records and fail-closed dispatch implemented/tested | No independent anti-rollback anchor, production backup/retention schedule, or approved rotation/export operations |
| W3 Human identity | OIDC/JWT verifier, issuer/audience checks, trusted human-actor claim and per-tool scopes implemented/tested | No real issuer/client registration or production human identity tested |
| W4 Deadlines/cancellation | Request-scoped deadlines and cooperative AbortSignal propagation implemented/tested | No physical Android/Termux process-level cancellation proof; synchronous bounded calls cannot be preempted mid-call |
| W5 Android/Termux field validation | Test procedures and automated unit/CI coverage exist | Real supported-device Workspace, repair, tunnel and cancellation field validation not completed |
| W6 Release engineering | Gated main-only APK/AAB workflow, dependency locking, SBOM, manifest/checksum and attestation steps are implemented as a candidate | No approved release signing arrangement, no signed production APK/AAB, no release attestation/SBOM production run, no publication or distribution/read-back. Owner personal signing identity was explicitly cancelled; do not create one |

The W1–W6 implementation is not equivalent to completion of W1–W6 acceptance. Source code and unit tests cannot substitute for relay, identity-provider, device, signing or distribution evidence.

## 6. Open pull requests and branch hygiene

At the audit snapshot, these PRs were open:

| PR | Topic | Audit disposition |
|---:|---|---|
| #167 | Runtime V2 scope documentation for Groups 7/8/12 | Documentation/workflow proposal on an older base; overlaps conceptually with the now-merged V2 evaluator and broker. Reconcile the proposal with current main before any merge. |
| #162 | AI assistant, compatible provider API and Mwmbl search | Feature branch based on an older main snapshot. Mock tests do not prove a live provider connection. Rebase/reconcile against current QX Studio embedded runtime and current main; do not select a provider or configure credentials automatically. |
| #159 | OIDC identity and MCP tool authorization | Older branch includes W2/W3 work already represented in the consolidated merged Phase 9 implementation. Treat as duplicate/stale until a diff proves otherwise. |
| #158 | Durable MCP audit | Older standalone W2 branch; functionality is present on main through the consolidated implementation. Do not merge the duplicate branch. |
| #157 | Provisional private MCP tunnel entrypoint | Older STDIO tunnel approach was superseded by the private Streamable HTTP path now present on main. Do not merge without a deliberate architecture reconciliation. |
| #156 | Phase 8 MCP V1 closeout documentation | Historical documentation-only PR on an older base; lower priority than current integration and release gates. Reconcile only if a current-main documentation gap remains. |

The old PR bases are not the current main baseline: #162 is based on 3db4aa5, #159/#158/#157/#156 on c35a332, and #167 on 4be54ad; audit main is 6b02163. These branches must not be treated as ready-to-merge simply because they are open. Check exact diffs and current-head CI after rebasing/reconciliation.

## 7. Known integration gaps and compatibility risks

1. **Embedded versus host capability boundary:** QX Studio's embedded QuickJS bundle is a bounded local language runtime, not the full QX Core project/build/MCP host. The UI must not imply that embedded execution can perform workspace writes, Android project builds, external integrations or privileged repair.
2. **Runtime parity:** No repository-wide evidence currently proves identical behavior for a shared conformance corpus across Node VM, embedded QuickJS and Web/Android target backends. Establish one shared fixture corpus and compare outputs/diagnostics before treating the paths as interchangeable.
3. **Policy wiring:** V2 policy evaluation is implemented in the host integration broker, but QX language/QIR and MCP dispatch are not yet universally routed through that broker. Keep this explicit and decide which host operations require V2 policy before enabling broader connectors.
4. **Mobile module graph:** The embedded runtime uses a fixed 18-module allowlist. Any new Core dependency must be deliberately added and checked by the mobile module-graph preparation step; do not assume new Node-side modules automatically become available in Flutter.
5. **MCP deployment:** Code for HTTP/OIDC/audit/tunnel is present, but there is no real relay, real OIDC issuer, official tunnel-client session or end-to-end remote call.
6. **Field validation:** Android/Termux Workspace and protected-repair behavior, cancellation, app lifecycle and tunnel behavior have not been proven together on a physical supported device.
7. **Android artifact identity:** ALI-QX Android Build Host Debug APK and QX Studio Flutter APK are different products and workflows. A successful build of one is not evidence for the other.
8. **Recent APK installation report:** The most recent reported app-release.apk (17.61 MB) failed Android package parsing. The artifact's exact workflow, application ID, manifest, SDK constraints and signing state have not been diagnosed in this audit. Do not treat the older Android Build Host demonstration APK as proof that this separate APK issue is resolved.
9. **Release readiness:** The release workflow is manual and gated. No production signing identity is approved; the owner's personal signing route is cancelled. Do not generate keys, set secrets, publish or distribute artifacts.
10. **CI trigger coverage:** The Android Build Host workflow is manual plus a workflow-file-only push trigger. Source edits to its implementation need an explicit manual workflow run or a future path-filter correction.

## 8. Current CI snapshot

For audit baseline commit 6b0216300d5309db36b741faf3411d5b04a3a881:
- QX Studio Flutter checks run 48786999340: **success**.
- QX Release Engineering helper run 48786999341: release-helper-tests succeeded; android-gradle-lock-smoke was still running its strict Gradle lock verification and SBOM steps when inspected.

For PR #170 head 98e8a5ce9d3fc849a9d619fb08b9b69880de31c8, all eight required GitHub Actions workflows completed successfully.

This audit did not execute local Node/Flutter/Gradle tests. CI statuses above are GitHub evidence only and are tied to the stated commits.

## 9. Recommended integration order before any APK

1. **Reconcile the mainline:** classify the six open PRs as current, duplicate, superseded or deferred; rebase only work that remains necessary. Do not merge stale branches wholesale.
2. **Publish a capability/compatibility matrix:** for each feature, identify whether it runs in Node Core, embedded QuickJS, Web, generated Android, QX Studio UI, Termux MCP or private HTTP; identify unsupported boundaries and required host capabilities.
3. **Prove runtime parity:** run the same approved QX conformance fixtures through Node and embedded QuickJS; add Web/Android target checks where the contract requires them. Keep host-only APIs out of the embedded runtime unless intentionally designed and tested.
4. **Complete policy routing decisions:** decide which host/MCP operations must pass through V2 policy evaluation; implement and test the selected wiring without changing V1 grants or enabling production connectors by implication.
5. **Complete MCP deployment gates:** only after selecting a free, compatible, owner-controlled relay and identity provider, perform configuration locally and run the official tunnel-client and authenticated read-only acceptance. Do not put credentials in Git or chat.
6. **Complete physical field validation:** test QX Studio embedded execution, optional Termux MCP, Workspace read/approval/repair boundaries, lifecycle and cancellation on a supported device using disposable data.
7. **Resolve the reported APK parse failure:** identify the exact artifact and build workflow, inspect package metadata/signature/SDK compatibility, and correct the root cause. Do not build a replacement until the source and artifact route are agreed.
8. **Release gate:** preserve the cancelled personal-signing decision. Select a lawful, free and owner-approved installation/update/signing route before any signed production artifact. Verify source SHA, reproducibility, signature, SBOM, provenance, checksum, install/update and read-back.
9. **Only then consider APK/AAB:** build once from the agreed mainline after compatibility and end-to-end acceptance gates pass.

## 10. Explicit hold and change-control record

- No APK or AAB was built during this audit.
- No source implementation was changed by this audit.
- No signing key, secret, external account, tunnel, provider or release setting was created or modified.
- No paid service was selected or enabled.
- Existing files, historical evidence and project state were preserved.
- The next work is integration reconciliation and compatibility evidence, not packaging.
