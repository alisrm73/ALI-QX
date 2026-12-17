# ALI-QX — Unified Engineering Workbench Architecture

**Document date:** 2026-12-16  
**Repository:** `alisrm73/ALI-QX`  
**Target branch:** `main`  
**Baseline inspected before this document:** `cabe00ab14cece4b59813613b2892423964052e5`  
**Document status:** Architecture and integration plan; not an implementation-completion certificate.

## 1. Mission

ALI-QX is a software engineering workbench, not a chat application. It must give the owner one coherent place to create and manage projects, edit source, inspect language structure, compile/build, run supported previews, test, diagnose, review proposed repairs, manage integrations, and export deliverables.

The workbench must expose existing repository capabilities through explicit, tested adapters. It must not duplicate QX Core logic in the browser, invent fake controls, or mark a capability ready because a source file or workflow exists.

## 2. Governing rules

1. Free-first. No paid service, subscription, quota-consuming setup, external account, or upgrade without explicit approval.
2. Preserve existing source, evidence, artifacts, and successful tests. Inspect before changing.
3. Work on `main` in small, reviewable, documented increments, consistent with the owner's current direction.
4. No deletion, force-push, release publication, APK installation, public listener, or security-setting change without separate explicit approval.
5. Keep the retired Flutter application retired. Do not revive the closed Ali-App builder route.
6. Treat every test result as tied to its exact commit and workflow run. Historical success is not proof for the current HEAD.
7. Fail closed when a provider, permission, authentication context, approval, or runtime capability is missing.
8. Distinguish these states everywhere: **implemented**, **automated-test verified**, **connected end-to-end**, **field verified**, **blocked**, and **planned**.
9. Never expose secrets in browser storage, source, logs, project exports, or Git.
10. A project is not private merely because it is shown in a project list. Ownership and server-side authorization must be enforced before private storage is offered.

## 3. User-facing workbench map

The application shell should use a light, RTL-first design with the approved ALI-QX palette. On phones, tools open as focused pages or collapsible panels; on wide screens, the same workbench expands into a multi-panel IDE layout.

| Workbench area | Its dedicated responsibility | Repository capability family |
|---|---|---|
| Dashboard | Project health, recent operations, build/test summaries, actionable blockers | Project model, workspace, delivery metadata |
| Projects | Create/open/select/rename/archive/delete projects with explicit confirmation and ownership checks | Project model, lifecycle, persistence |
| Workspace | File tree, editor tabs, dirty state, save/reload, revision history | Project workspace, Web persistence client |
| Language Lab | Lexing, parsing, syntax tree, semantic analysis, language contracts and Unicode | Lexer, parser, AST adapter, semantic analyzer, symbols, Unicode |
| QIR & Runtime | Inspect QIR, compatibility gates, VM execution and runtime diagnostics | QIR, VM, runtime conformance |
| Build Center | Build plans, requirement coverage, target selection, build progress and artifacts | Idea analyzer, build blueprint/plan/orchestrator, project build workflow |
| Web Target | Web compilation, generated files, safe preview and export | Web backend, Web build adapter, preview sandbox |
| Android Target | Toolchain inspection, Android build host, asynchronous debug-build jobs and verified APK metadata | Android backend, Android build adapter/host/runtime/toolchain, MCP Termux provider |
| Tests | Unit/contract/project tests, selected suites, result history and evidence | Project test suite, smart test runner, package test suites, CI workflows |
| Diagnostics & Repair | Structured diagnostics, explainable repair proposals, owner approval, constrained execution, post-repair verification | Project diagnostics, repair authorization/execution/verification |
| Delivery | Export formats, artifact manifest, hashes, validation and handoff | Project delivery and export |
| Integrations | Provider discovery, capability state, permissions, connection and revocation | Integration definitions, broker, policy evaluator, trusted integration runtime |
| MCP & Local Tools | Local MCP discovery, tool capability status, authenticated local provider bridge and job tracking | MCP server, STDIO, optional HTTP, Termux provider, Workspace tools |
| Security | Identity state, authorization scopes, approvals, audit integrity and session controls | Security definitions, policy evaluator, OIDC verifier, audit store, trusted MCP |
| Settings | Language, appearance, editor behavior, project defaults and diagnostics preferences | Existing UI settings and persisted preferences |

A tool belongs to one primary area. Other areas may link to its result, but must not implement a second copy of its logic.

## 4. Layered architecture

### 4.1 Presentation layer

`applications/ali-qx-web/` owns routing, accessible controls, editor/workbench layout, translations, and presentation state. It may request operations through application adapters; it must not import internal engine modules into UI components or execute arbitrary shell commands.

### 4.2 Application/use-case layer

Introduce a small application service layer between UI and providers. It coordinates user journeys such as:

- open project → load manifest/files → select active file;
- edit → validate local editor state → save snapshot with expected revision;
- analyze → invoke QX Core → normalize diagnostics for the UI;
- build → validate target and permissions → submit job → poll status → validate artifact;
- repair → display proposal/diff → request explicit approval → execute exact approved patch → verify result;
- export → validate project state → create manifest and hashes → return downloadable artifact.

Each use case must define input schema, output schema, error codes, timeout/cancellation behavior, and permission requirements.

### 4.3 Capability registry and adapter boundary

The workbench needs one authoritative runtime capability registry. Each capability record should include:

- stable capability ID and version;
- owning module/provider;
- supported operations;
- input/output schema version;
- availability state and reason;
- target/platform constraints;
- permission scopes and approval requirement;
- timeout/cancellation support;
- evidence reference and last verified commit;
- whether the operation is read-only or mutating.

The registry is a truthful description of the connected runtime, not a hard-coded list of aspirational buttons. A capability is enabled only after provider discovery and contract validation. Missing providers return a structured `CAPABILITY_UNAVAILABLE` result.

Adapters should be provider-neutral. QX Core remains the source of language/build semantics. MCP is a transport and optional-environment bridge, not a second implementation of QX.

### 4.4 Engine layer

`engine/qx-core/src/` remains responsible for language processing, QIR/VM, project planning, build orchestration, target backends, diagnostics, repair lifecycle, tests, and delivery. The UI must call stable public entry points and use normalized results.

### 4.5 Provider/transport layer

- Browser-to-server requests use the existing same-origin API boundary.
- Local MCP/Termux capabilities require an explicit, authenticated local connector and capability handshake.
- STDIO MCP is not directly callable from a browser. Do not pretend a browser fetch is an MCP STDIO connection.
- Private HTTP/OIDC/tunnel code remains optional until a real, approved identity and relay environment is configured and field-tested.
- Do not create a public listener or introduce a hosted relay as a shortcut.

### 4.6 Data and security layer

Project storage, identity, ownership, authorization, audit, and secrets handling are server/provider responsibilities. UI hiding is not authorization. The current public shared workspace must remain clearly labeled as shared and non-private until owner-scoped authentication and authorization are implemented and tested.

## 5. Existing capability inventory and intended connection

The following is a source-level mapping based on the repository tree and files inspected at the baseline above. It is not a claim that all paths have been executed end-to-end.

| Capability family | Existing source evidence | Intended workbench connection | Current integration classification |
|---|---|---|---|
| Language front end | `lexer.js`, `parser.js`, `semantic-analyzer.js`, `geometric-symbols.js`, `unicode.js` | Language Lab; diagnostics and syntax/semantic views | Core modules and tests exist; UI adapter to be verified |
| QIR and VM | `qir.js`, `geometric-ast-adapter.js`, `vm.js` | QIR inspector and controlled runtime panel | Core modules and tests exist; UI adapter to be verified |
| Project planning | `idea-analyzer.js`, review session/package, `requirement-build-map.js`, `requirement-coverage.js` | Project intake and Build Center planning | Modules exist; user journey connection to be verified |
| Source generation/workspace | `project-source-generator.js`, `project-model.js`, `project-workspace.js` | Projects and Workspace | Modules exist; web persistence and UI boundaries need reconciliation |
| Build orchestration | `build-blueprint.js`, `build-plan.js`, `build-orchestrator.js`, `project-build-workflow.js` | Build Center job lifecycle | Modules and tests exist; end-to-end adapter to be verified |
| Web target | `web-backend.js`, `web-build-adapter.js`, local `server.mjs`, `preview.js` | Web build, preview and export | Existing server build route calls Web backend; browser journey needs runtime verification |
| Android target | `android-backend.js`, `android-build-adapter.js`, `android-build-host.js`, `android-build-runtime.js`, `android-toolchain.js` | Android Target and build-job panel | Engine and MCP job paths exist; local environment/device path remains separately gated |
| Project tests | `project-test-suite.js`, `project-smart-test-runner.js` | Tests area and project validation | Modules/tests exist; supported runner adapter and UI reporting to verify |
| Diagnostics | `project-diagnostics.js` | Diagnostics panel and build/test issue links | Core module exists; UI integration to verify |
| Repair lifecycle | `project-repair.js`, authorization/execution/verification modules | Reviewable, approval-bound repair workflow | Constrained core path exists; do not expose generic file-write or shell tools |
| Delivery/export | `project-delivery.js`, `project-export.js` | Delivery area with manifest/hash/status | Modules and tests exist; browser download journey to verify |
| Integrations/policy | `integration-definitions.js`, `integration-broker.js`, `policy-evaluator.js` | Integrations and Security | Broker/policy foundations exist; provider-specific live connections are separate |
| MCP | `integrations/mcp-server/src/` including STDIO, trusted server, audit, OIDC, Termux provider and Workspace tools | MCP & Local Tools | Package and tests exist; real local/browser and external identity/tunnel trials remain distinct |
| Web projects/persistence | `src/persistence/client.js`, local provider, local server persistence handler | Projects and Workspace | Local API connected and 57/57 Web tests passed at `b13b0d4`; hosted persistence provider retired |
| CI evidence | `.github/workflows/` | Evidence links and verified status indicators | Multiple workflow definitions exist; exact current-HEAD run status must be reconciled before release claims |

## 6. Important boundaries and blockers

### 6.1 Current owner-only phone phase — no login

The owner's current target is a personal application installed and used on his own phone. Login, accounts, public signup, and public deployment are explicitly deferred; they are not prerequisites for completing the personal build.

The local `server.mjs` now connects `/api/projects` to the local provider through the existing persistence-handler contract. The default data directory is `~/.ali-qx/data` (overridable with `ALI_QX_DATA_DIR`); project snapshots are written through a temporary file and atomic replacement, with optimistic revision checks and bounded history. The server reports local owner-device storage and is configured to reject non-loopback bind addresses. The hosted persistence path has been retired; the local provider is the only active project-storage path.

Current personal-phase implementation status:

- **Implemented:** local provider, same-origin project API, create/list/read/update/delete, file save/read, revision list/restore, project export, bounded storage, and server-side path validation.
- **Automated-test verified:** API lifecycle create/save/reload/export/restore/delete, revision conflict handling, unsafe relative path rejection, cross-origin mutation rejection, and local health reporting. GitHub Actions run `49839926982` on commit `b13b0d4e` passed all 57 Web tests.
- **Implemented, awaiting latest CI confirmation:** loopback-only bind enforcement; dedicated module pages; editor file creation and tabs.
- **Not yet verified:** symlink and concurrent-process races, crash/power-loss recovery on Android storage, browser/device interaction, and actual APK sandbox storage.
- **Not yet implemented:** embedding the Node local service into the Android application host. The current service is a local Node process, not an installed APK.

The personal UI does not require login or accounts. Keep personal project data exclusively in the local owner-device store. Local-only access reduces exposure but is not a substitute for device encryption or a verified Android application sandbox.

### 6.2 Later public-release phase — authentication deferred

Only when the owner explicitly approves public distribution should the project add accounts, login, owner-scoped cloud storage, server-side authorization, session expiry/revocation, CSRF/origin protections, rate limits, and audit coverage. The current personal phone milestone must not wait for this later phase.

### 6.2 Web server routes

The inspected Node server exposes health and QX Web build routes. Persistence is implemented by the local server handler and local provider; no hosted function routing is part of the application.

### 6.3 Android build

The repository contains Android backend/build-host code and MCP asynchronous job handling. This does not prove that the current browser workbench can invoke a local Android toolchain. The old Flutter host app was retired; its bridge must not be assumed to exist. A supported local connector must be designed and tested without reviving that app.

### 6.4 MCP and remote access

MCP STDIO, optional authenticated HTTP, OIDC verification, durable audit, cancellation, and tunnel launchers have separate evidence and deployment prerequisites. Automated tests with fixtures do not constitute a live identity-provider, relay, remote tunnel, or Android-device test. No live remote tunnel or paid relay is assumed.

### 6.5 Language capability boundaries

Language symbols and declarations do not automatically imply general network access, module loading, authentication, encryption, deployment, or unrestricted permissions. The UI must reflect the exact contract and runtime capability for each symbol/group.

## 7. Connection sequence

Work proceeds in vertical slices. A slice is not complete until its UI, adapter, engine/provider call, result display, failure path, tests, and evidence record agree.

### Slice 0 — Baseline and evidence reconciliation

- Re-read the current `main` HEAD before every write.
- Reconcile workflow runs and test evidence against that exact HEAD.
- Identify current web routes, API contracts, and test commands.
- Record pre-existing limitations; do not rerun unrelated successful suites without a reason.

**Acceptance:** a current-HEAD evidence matrix with exact SHAs/run IDs and explicit not-run/blocked states.

### Slice 1 — Local phone workspace foundation (implemented; Android host pending)

- Add a local persistence provider/API behind the existing persistence client contract.
- Store project manifests, files, and revision snapshots in an app-controlled local data directory.
- Use atomic, bounded, validated writes and safe path handling; keep personal project data in the local owner-device store.
- Keep the local service loopback-only and keep authentication out of the personal application.
- Verify create/list/open/edit/save/reload/export/restore/delete and recovery behavior.

**Acceptance status:** create/list/read/save/reload/export/restore/delete, unsafe path rejection and revision conflicts are covered by passing server tests. Symlink/concurrent-process/crash-recovery tests and Android app-sandbox verification remain open.

### Slice 2 — Capability registry and application adapters (next integration priority)

- Define typed capability descriptors and normalized operation results.
- Add provider discovery and explicit unavailable states.
- Add cancellation, timeout, and permission metadata.
- Prevent UI controls from activating when no provider is connected.

**Acceptance:** contract tests for available, unavailable, malformed, denied, timed-out, cancelled, and provider-error cases.

### Slice 3 — Project and Workspace vertical slice

- Connect project selection, file tree, active file, editor state, dirty state, save and revision conflict handling.
- Preserve the existing persistence API; do not silently change its security model.
- Add clear unsaved-change and save-failure states.

**Acceptance:** browser tests create/open/edit/save/reload a disposable test project and prove revision conflict handling; no private-data claim.

### Slice 4 — Language Lab and QIR

- Connect editor source to QX Core lexer/parser/semantic analysis.
- Display structured diagnostics with source positions where available.
- Add QIR inspection and VM execution only through bounded, supported APIs.

**Acceptance:** representative valid/invalid fixtures produce expected syntax, semantic and QIR results; no arbitrary code execution claim.

### Slice 5 — Web Build and Preview

- Connect Build Center to the existing Web backend/build adapter.
- Normalize generated files, metadata, diagnostics and errors.
- Render preview in the existing sandboxed preview boundary.
- Verify export contents and hashes.

**Acceptance:** a disposable QX project builds, previews, and exports; negative fixtures display useful diagnostics; preview cannot access network or parent application context.

### Slice 6 — Tests, Diagnostics and approved Repair

- Connect supported project test suites and smart test runner.
- Present test result summaries with exact suite and commit evidence.
- Link diagnostics to source locations.
- Present repair proposal/diff before requesting explicit approval.
- Execute only the exact approved change and verify the resulting project.

**Acceptance:** test failures are visible; repair cancellation/denial performs no write; approved repair is constrained and post-verified. No generic shell or unrestricted file-write surface.

### Slice 7 — Android Build Target

- Connect toolchain probe and capability readiness first.
- Connect asynchronous start/status/latest job lifecycle.
- Display build stages, cancellation, failure reason, artifact size and SHA-256.
- Keep Debug build separate from Release signing, installation and publication.

**Acceptance:** a supported, owner-approved environment produces a verified Debug APK on an exact source SHA; no install or release action is implicit.

### Slice 8 — MCP and local integrations

- Add local connector discovery and provider handshake.
- Show each provider's actual capabilities and permission requirements.
- Route only allowlisted operations through authenticated transports.
- Display audit/job references and disconnect state.
- Keep remote OIDC/tunnel path disabled until separately configured and field-tested.

**Acceptance:** local discovery and a safe read-only operation pass against a real supported local provider; denial, expiry, disconnect and audit failure fail closed.

### Slice 9 — Personal Android application packaging

- Package the completed local-first workbench as an Android application using the approved, available local build toolchain.
- Keep the application host distinct from the Android backend that builds the owner's generated Android projects.
- Ensure app data stays in the application sandbox, the local service cannot be reached from the LAN, and the app has no unnecessary permissions.
- Verify start/stop lifecycle, process recovery, storage persistence, backup/export, and offline behavior.
- Do not install the APK or begin field trials until the owner approves that gate.

**Acceptance:** a debug APK is produced from a recorded source SHA, artifact hash is verified, and static/runtime checks confirm loopback-only access and local data persistence.

### Slice 10 — Public-release identity and cloud ownership (deferred)

- Start only after the owner explicitly approves public distribution.
- Select a zero-cost-compatible identity approach only after compatibility and sustainability review.
- Enforce owner scoping on every server query and mutation.
- Add session expiry/revocation, CSRF/origin protections, rate limits and audit coverage as applicable.
- Migrate or preserve existing shared data without destructive action.

**Acceptance:** cross-owner access tests prove isolation for list/read/write/export/delete/revisions; no public/private-cloud mode before all tests pass.

### Slice 11 — Release readiness

- Reconcile every package/workflow against current source.
- Run only relevant suites for changed areas, then the agreed integration matrix.
- Verify browser/device behavior and artifact integrity.
- Keep field trial, APK installation, signing, publication and external integrations as separately approved gates.

**Acceptance:** all required gates have exact evidence, and every remaining limitation is explicit. “Ready” is not declared while a mandatory gate is blocked or untested.



### 12.1 Personal local workbench implementation — 2026-12-16

**Baseline before this implementation slice:** `af57ef83ae9323010296e14aa77a3e126ef61e96`.

**Commits on `main`:**
- `ff9e385` — initial local persistence provider.
- `cc2321b` — connect local project persistence API to the server.
- `65e90ab` — add end-to-end API lifecycle tests.
- `983df4f`, `16d3538`, `9426b9d`, `5178c98`, `3ec472f`, `4c9aa98` — personal-mode UI labels, dashboard status, and localization/test alignment.
- `fd3536d`, `b13b0d4` — file creation, editor tabs, and styling.
- `8094ca3`, `faa1468`, `243a114` — dedicated engineering capability pages and styling.
- `10857fb`, `83f961d` — loopback-only bind enforcement and tests.
- `ce9d42d` — local-workspace README and operating limits.

**Files changed:**
- `applications/ali-qx-web/src/persistence/local-provider.mjs`
- `applications/ali-qx-web/server.mjs`
- `applications/ali-qx-web/tests/server.test.mjs`
- `applications/ali-qx-web/src/app.js`
- `applications/ali-qx-web/index.html`
- `applications/ali-qx-web/styles.css`
- `applications/ali-qx-web/README.md`
- `applications/ali-qx-web/tests/architecture.test.mjs`
- this architecture document

**Verified:** GitHub Actions Web suite passed 57/57 on `b13b0d4e7ad0ea9c3240716a44d10f1474997cd9` (run `49839926982`). Earlier intermediate runs failed only on outdated UI assertions/localization and were corrected; do not count those as final passing evidence. A newer run for the latest loopback/module-page changes is pending and must be checked before claiming current-HEAD CI success.

**Implemented after the initial slice:** QX source analysis endpoint (lexer/parser, semantic analysis, QIR lowering and validation) and workspace UI action with structured diagnostics; editor tabs, file creation, line-number gutter, cursor position, character count and unsaved-state indicator; dedicated core/quality module pages now link to the live analyzer. Current-HEAD Web CI run `49840526287` passed before these latest editor changes.

**Not verified:** browser visual QA, Android APK packaging, local Node host embedded in APK, Android sandbox data path, symlink/concurrent process/power-loss tests, QX syntax highlighting/autocomplete/LSP, Android target live build, smart test runner/repair UI adapters, or live MCP local connector.

**Cost and approval:** no paid services, accounts, public deployment, or APK installation were used. Login/public release remain deferred by owner decision.

**Next step:** verify current-HEAD Web CI, then connect one real QX Core analysis/diagnostic use case end-to-end; keep all other capability cards explicitly pending until connected and tested.

## 8. Standard capability lifecycle

Every operation shown in the workbench follows this lifecycle:

1. **Discover** — identify provider and version.
2. **Validate** — validate input schema, project state, target and compatibility.
3. **Authorize** — evaluate user scope, project ownership and any required human approval.
4. **Execute** — call the owning engine/provider with deadline and cancellation.
5. **Normalize** — map output/errors to a stable result contract.
6. **Present** — show progress, result, diagnostics, artifact and evidence.
7. **Audit** — record the required event without exposing secrets.
8. **Verify** — run the operation-specific postcondition check.

A missing step is a blocker, not a cosmetic warning.

## 9. Standard result contract

The application layer should normalize operation results to a versioned structure with:

- `operationId`, `capabilityId`, `contractVersion`;
- `status`: queued, running, succeeded, failed, cancelled, timed_out, denied, unavailable;
- `startedAt`, `finishedAt`, `durationMs` when available;
- `projectId` and approved project digest when applicable;
- structured `diagnostics[]` with code, severity, message, file and source range where available;
- `outputs[]` with type, safe display name, size and digest;
- `evidence[]` containing exact commit, test/workflow reference, or provider job ID;
- a safe user-facing failure message and a non-sensitive technical detail.

Secrets, bearer tokens, raw environment variables and private key material must never appear in this contract.

## 10. Quality gates and existing commands

The inspected repository defines these package-level test entry points:

- Root web build and tests: `npm run build:web`, `npm run test:web`.
- QX Core: `npm test --prefix engine/qx-core`.
- MCP: `npm test --prefix integrations/mcp-server`.

The web root test script builds static output before running `applications/ali-qx-web/tests/*.test.mjs`. QX Core and MCP each have their own Node test suite. GitHub workflows also cover QIR, core phases, browser validation, web persistence, Android backend/build host, MCP package tests, and release helper/Gradle lock/SBOM checks.

Do not assume one command covers every package. Select tests from the changed dependency path and record exact command, commit, run ID, pass/fail/skip counts, and logs. No current-HEAD test result is implied by this architecture document.

## 11. UI truthfulness and interaction rules

- Every button must call a real use case or be visibly disabled with a reason.
- Show provider status and target compatibility before enabling actions.
- Show build/test progress from actual job state, not a simulated spinner.
- Keep source code and file paths LTR inside the Arabic RTL interface.
- Use separate panels for files, editor, diagnostics/output and project operations.
- On mobile, prioritize the editor and make secondary panels collapsible.
- Never make a chat interface the primary work surface.
- Never display an APK download/install control before an actual verified artifact exists.
- Mutating actions require clear scope and confirmation; deletion, repair, release and external operations need stronger confirmation as appropriate.

## 12. Work log — 2026-12-16

**Phase:** Unified engineering architecture and integration mapping  
**Action performed:** Read-only inspection of GitHub repository metadata, current `main` ref, recursive source tree, web package scripts, web server, persistence client/provider, QX Core package metadata, MCP package metadata, existing engineering blueprint, and Phase 8/9 readiness records. Added this architecture document as a new file.  
**Baseline observed before document creation:** `cabe00ab14cece4b59813613b2892423964052e5`.  
**Files inspected:** `package.json`; `applications/ali-qx-web/README.md`; `applications/ali-qx-web/server.mjs`; `applications/ali-qx-web/src/persistence/client.js`; `applications/ali-qx-web/src/persistence/provider.mjs`; `applications/ali-qx-web/src/preview.js`; `engine/qx-core/package.json`; `integrations/mcp-server/README.md`; `integrations/mcp-server/package.json`; `docs/ALI-QX-WEB-ENGINEERING-BLUEPRINT.md`; `docs/PHASE-8-IMPLEMENTATION-READINESS-2026-12-16.md`; `docs/PHASE-9-MAIN-EVIDENCE-AND-REMAINING-GATES-2026-12-16.md`; repository recursive tree.  
**Validation performed:** source/tree and contract inspection only. No package test, browser test, Android build, APK installation, field trial, external identity-provider test, or live tunnel test was run as part of this document creation.  
**Cost/security:** no paid service, external account, credential, public listener, or deployment change was created.  
**Decision:** use this document as the integration map; implement vertical slices with evidence and security gates, rather than exposing every source module at once.  
**Owner decision recorded:** personal phone application first; no login, accounts, or public distribution in the current phase. Public identity/cloud ownership is deferred until explicit approval.

**Next step:** implement and test the missing loopback-only local project persistence API, then connect the existing project UI to it. Only after local project operations are proven should the workbench proceed to capability registry and the remaining engine adapters.


## 13. Work log — 2026-12-16

### Capability registry slice — implementation committed, CI verification pending

- Added a read-only local `GET /api/capabilities` endpoint with versioned capability records.
- Connected the Build and Tests cards to live registry states instead of relying only on static labels.
- Classified QX analysis, diagnostics, and Web build as available because their same-origin API routes exist.
- Kept build orchestration, smart tests, and approved repair as engine-only until their application adapters are connected; kept Android build unavailable until a local Android host is connected.
- Added server contract coverage for every registry state and rejection of unsupported methods.
- No login, public listener, hosted service, paid dependency, APK build, or device installation was introduced.
- **Verification:** implementation and tests are on `main`; the new commit's GitHub Actions result is pending. Do not mark this slice automated-test verified until that run passes.


### Project lifecycle UI slice — 2026-12-16

- Added inline project rename in the Projects page using the existing same-origin `PATCH /api/projects/:id` contract.
- Rename submits the project's expected revision; stale revisions return the existing conflict error instead of overwriting a newer change.
- Added a server integration test proving rename increments the revision, rejects stale rename attempts, and preserves project description and source files.
- Added compact responsive styling and Arabic/English labels; no new dependency or hosted service.
- **Verification:** GitHub Actions run `49851742039` on commit `3e1c948fc93681532bb287a61bbfea0ccd0ffbe0` completed successfully: **62 tests passed, 0 failed**. Static Web build also passed.
- **Scope:** rename only. Project archive, duplicate, import and full manifest lifecycle are not claimed as implemented.


### Project archive lifecycle slice — 2026-12-16

- Added reversible archive/restore controls to the local Projects page using the existing revision-checked project update API.
- Project cards now display active/archived state; archiving never deletes project files or revision history.
- Added integration coverage for archive, stale-revision rejection, restore, and file preservation.
- No new dependency, account flow, hosted storage, or destructive operation.
- **Verification:** pending GitHub Actions for the new commit.


- **Archive verification:** GitHub Actions run `49852070866` on commit `5ca8700dab149898a1544728e3bf67f2369ae19c` completed its Web build and test steps successfully: **63 tests passed, 0 failed**. Archive/restore, stale-revision rejection and source-file preservation are covered.


### Local MCP integration audit — 2026-12-16

- **Inspected current main:** `c6230a9fece06246a6bf64f6b416d1aef4a52d0e`. The Web Persistence workflow run `49852179172` completed successfully: static Web build passed; **63 tests passed, 0 failed**.
- Read `integrations/mcp-server/src/termux-provider.js`, `src/mobile-stdio.js`, `src/android-build-jobs.js`, `src/index.js`, `engine/qx-core/src/project-smart-test-runner.js`, `engine/qx-core/src/project-test-suite.js`, and the MCP README.
- Confirmed Termux provider currently declares only project list/open, Android toolchain inspect, Android Debug build start/status, and optional Workspace write. It does **not** declare or implement smart-test capability.
- Confirmed `openProject()` returns only the approved project manifest (and a Workspace handle when the optional Workspace bridge is configured). It does not supply `buildPlan`, `testCases`, `testCapabilities`, or `testExecutors`; therefore the existing `qx_smart_test` tool cannot run against this provider as currently configured.
- Confirmed MCP smart-test execution deliberately requires host-provided test cases and trusted executors. The engine runner validates executor level, timeout/cancellation, project digest, build-plan digest, file digests, and report integrity. A placeholder executor would create misleading test evidence and is rejected as an implementation approach.
- Confirmed the Android build-job path is already present in the Termux provider, but it is a separate backend capability and does not itself embed the local Node/MCP process in the personal Android application.
- **Files changed in this audit:** this document only. No source code, provider registry, Android build settings, dependencies, or app files were changed.
- **Tests:** no new package tests run for this documentation-only audit. Existing evidence remains the exact current-main Web run above; it does not verify MCP or Android runtime behavior.
- **Next implementation gate:** define a trusted, local test-adapter contract that derives test cases from an approved project/build plan and supplies only real QX Core/host test executors; add provider capability negotiation and contract tests for unavailable/malformed/timeout/cancelled outcomes. Separately design the no-login Android host lifecycle for the local Node/MCP process. Do not expose smart tests or Android build controls in the Web UI until those paths are connected and tested.
- **Cost/install state:** no paid service, new dependency, tool installation, APK build, APK installation, public deployment, or field trial.
- **Decision:** keep the current capability cards truthful; keep login/public release deferred; keep APK installation and field testing behind the owner's later approval gate.

## 14. Work log — 2026-12-16 — Web navigation refinement and Android-path reconciliation

**Phase:** Personal Web workbench polish; current-main scope reconciliation.

**Repository state reviewed:**
- The current main source contains the personal local Web workbench at applications/ali-qx-web; its README documents Node.js local operation, loopback-only binding, local persistence, and no login/public distribution.
- The previous Flutter host paths applications/qx-studio/tool/android/MainActivity.kt, applications/qx-studio/lib/services/termux_mcp_bridge.dart, and applications/qx-studio/pubspec.yaml are absent from current main (GitHub returned 404). The retained QX/spec/TERMUX-LOCAL-ANDROID-BUILD-PROVIDER.md is explicitly marked retired/historical by the owner decision. Do not revive that Flutter application or treat its old build instructions as active.
- The branch work/mcp-w4-termux-process-cancellation still exists, but comparison against current main reports 0 commits ahead / 57 behind. It currently contains no unique implementation to review or merge. The historical W4 review notes must not be interpreted as an available code change.
- integrations/mcp-server/src/mobile-stdio.js remains in the repository, but the retired Flutter Android host files are not present on main; this is not proof of a connected personal Android application.

**Implementation performed on main:**
- Replaced the ten navigation text glyphs in applications/ali-qx-web/index.html with consistent inline SVG line icons. Each icon is decorative and marked aria-hidden=true; no external icon library or dependency was added.
- Refined applications/ali-qx-web/styles.css so icon sizing is independent of navigation labels, labels can use the available row width, and hover/active icon colors follow the navigation state.
- Added a regression test in applications/ali-qx-web/tests/architecture.test.mjs requiring all ten accessible SVG icons and rejecting the old glyph-only navigation pattern.

**Files changed:**
- applications/ali-qx-web/index.html
- applications/ali-qx-web/styles.css
- applications/ali-qx-web/tests/architecture.test.mjs
- this work log

**Validation:** GitHub Actions Web Persistence run 49853878060 on implementation commit e63c998032ada61811c3b4b8ffc15ef323a29a77 completed successfully. Static Web build passed; test output: 64 tests, 64 passed, 0 failed, 0 cancelled, 0 skipped.

**Errors:** none reported by this CI run.

**Install/build state:** no APK/AAB build, signing, installation, device test, field trial, deployment, paid service, or dependency installation was performed.

**Decision:** continue the active personal Web workbench on main. Keep login/public release deferred. Keep smart tests unavailable until a real trusted local test contract exists. Do not reopen the retired Flutter route; Android packaging remains gated by a separately approved zero-cost route and owner authorization.

**Next step:** continue with a real, bounded QX Core testing use case in the active local Web host; expose it only after deriving genuine test cases and using actual engine checks, with focused server/UI regression tests. Do not represent the existing generic Smart Test Runner as connected merely because its engine module exists.

## 15. Work log — 2026-12-16 — Web build provenance and main-branch core verification

**Phase:** Personal Web build integrity and CI coverage.

**Implementation on main:**
- `engine/qx-core/src/web-backend.js`: `buildWebProject()` now includes `metadata.sourceDigest`, a SHA-256 digest of the exact UTF-8 QX source string supplied to the build. This is provenance metadata; it does not claim that the output is signed or that the build is reproducible across different runtime versions.
- `applications/ali-qx-web/src/app.js`: the successful build panel displays the source SHA-256 beside the three generated Web artifacts so the owner can identify which exact source buffer produced the output.
- `engine/qx-core/test/web-backend.test.js`: added a test that checks the digest against Node crypto, verifies identical source yields the same digest, and verifies changed source yields a different digest.
- `applications/ali-qx-web/tests/server.test.mjs`: build API response test requires a valid SHA-256 digest.
- `.github/workflows/ali-qx-web-persistence-tests.yml`: added the QX Core test suite (`npm test --prefix engine/qx-core`) to main-branch CI before the static Web build and Web persistence suite. This closes the previous gap where the Web workflow did not execute the changed Core test.
- `applications/ali-qx-web/README.md`: documents the provenance digest and the Core + Web test commands.

**Files changed:**
- `engine/qx-core/src/web-backend.js`
- `engine/qx-core/test/web-backend.test.js`
- `applications/ali-qx-web/tests/server.test.mjs`
- `applications/ali-qx-web/src/app.js`
- `.github/workflows/ali-qx-web-persistence-tests.yml`
- `applications/ali-qx-web/README.md`
- this work log

**Validation:** GitHub Actions runs triggered during the rapid sequence of commits were cancelled by the workflow concurrency policy before final verification. A fresh final run for the completed main state is required; do not count cancelled runs as test evidence.

**Known export limitation retained:** project export currently downloads a JSON snapshot, but there is no import/restore-from-export workflow. In-app revision restore is separate and does not import a backup file. This remains an identified product gap; no import capability is claimed.

**Install/build state:** no dependency added, no paid service, no APK/AAB build, signing, installation, device test, public deployment, or field trial.

**Next step:** obtain a completed CI run on the final main commit, then continue closing the export/import gap with a validated, atomic local import contract before presenting project backup as a complete round-trip workflow.

### Verification follow-up — 2026-12-17 — build digest regression corrected

- First main CI run after adding the SHA-256 digest test exposed a test-fixture escaping error: the changed-source case passed a literal backslash instead of an actual newline to the QX parser. The run reported 738/739 Core tests passing; the new test alone failed with `QX1001`.
- Corrected the fixture to append an actual newline. The next run exposed a separate syntax error in the Arabic/English translation map for the digest label; the 739 Core tests had passed, but static Web preparation stopped at the malformed map.
- Corrected the translation-map entry. Final GitHub Actions run `50048177928` (run 200) completed successfully: QX Core **739/739**, static Web build passed, Web persistence suite **67/67**, 0 failures. All job steps completed successfully.
- The separate QX Phase 6 validation workflow run `50047728133` (run 486) also completed successfully.
- Final verified source commit for the successful Web workflow: `60894a79af709f649b59f2eb0e801427e17b7c62`. The earlier failures are retained here as corrected failures, not represented as passes.
- No APK build, signing, installation, device testing, deployment, paid service, or field trial.

## 16. Work log — 2026-12-17 — local project backup import

**Phase:** Personal Web workbench — portable project backup round trip.

**Implementation on main:**
- Added a local-only `POST /api/local/import` endpoint and connected it to the existing project page backup-file picker.
- The importer accepts only `ALI_QX_PROJECT_EXPORT_V1` with the exact expected metadata shape. It validates the source UUID, project metadata, revision metadata, file count, UTF-8 file size, duplicate paths, and relative file paths; absolute paths, backslashes, NUL bytes, dot segments, and parent traversal are rejected.
- Import creates a fresh project UUID and a new local revision 1. It never replaces a project by ID. A case-insensitive project-name collision is rejected with HTTP 409 so the owner can rename either project before retrying.
- The provider appends the new project to the in-memory store and commits through the existing bounded temporary-file + fsync + atomic-rename write path. A storage-limit failure occurs before replacement of the existing store.
- The endpoint accepts JSON up to 64 MiB, while preserving the existing 1 MiB request limit for other server operations. Existing file constraints remain: at most 100 files and 1 MiB per file; total local store cap remains 64 MiB.
- The UI clearly confirms that an import creates a new project and does not overwrite existing projects. It also discloses that historical revision contents are not imported. Export V1 contains current files and revision numbers/timestamps only, not historical file snapshots; imported projects therefore start at revision 1.

**Files changed:**
- `applications/ali-qx-web/src/persistence/local-provider.mjs`
- `applications/ali-qx-web/server.mjs`
- `applications/ali-qx-web/src/persistence/client.js`
- `applications/ali-qx-web/src/app.js`
- `applications/ali-qx-web/tests/server.test.mjs`
- `applications/ali-qx-web/README.md`
- this architecture/work log document

**Tests added (automated execution pending):**
- Valid import creates a new project ID, preserves current file contents, starts at revision 1, and leaves the source project unchanged.
- Duplicate project name is rejected.
- Unsupported export format, parent-directory traversal, and duplicate file paths are rejected without creating extra projects.
- Malformed JSON and unsupported HTTP methods are rejected.
- The existing Web workflow run 208 was cancelled by subsequent commits in the rapid update sequence. The latest code/documentation commit's CI run must be checked before marking this work verified.

**Repository safety incident and recovery:**
- An initial Git tree assembly omitted the original base tree and produced a commit whose tree contained only the six intended files. A compare immediately exposed unintended removals of unrelated repository files, including workflow definitions.
- The main ref was restored to the exact prior verified commit `768a2909bca0679f9170e78882d1907cf9018cd3` using an expected-SHA lease. The workflow file and architecture document were then fetched successfully from main, confirming restoration. The malformed attempt commit remains unreferenced and is not on main.
- The six intended source/documentation files were re-applied individually through the contents API, which preserves all unrelated repository paths. A fresh compare against the restored baseline reports only the six intended paths (plus this work-log document after this entry is committed).

**Install/build state:** no dependency or paid service added; no APK/AAB build, signing, installation, device test, public deployment, or field trial.

**Decision:** keep import local to the personal owner-device provider; keep import local to the personal owner-device provider. Do not claim backup round-trip verification until the final CI run passes.



## 17. Work log — 2026-12-17 — retire hosted deployment and persistence integration

**Phase:** ALI-QX Web local-only architecture cleanup.

**Owner direction:** remove Netlify deployment and Neon hosted-persistence integration from the repository. Preserve the personal local application, local project store, QX Core, MCP, and durable audit.

**Implementation prepared on branch `chore/remove-netlify-neon`:**
- Move the reusable HTTP persistence handler into `applications/ali-qx-web/src/server/persistence-handler.mjs`.
- Keep `server.mjs` and the persistence API tests connected to that local handler; the local provider remains the only project storage provider.
- Remove hosting functions/configuration, the hosted PostgreSQL provider and SQL migration, the hosted database dependency and lock entry, hosting-specific tests, and hosting-only documentation.
- Update the application README and engineering architecture documents to state the local-only storage and execution model.

**Preservation:** no QX Core implementation, local provider data format, MCP/OIDC/audit code, or user-device project data is intentionally changed by this cleanup.

**External-resource boundary:** repository cleanup does not delete a hosted account/site, database project, backups, or hosted records. Those resources have not been accessed or deleted and require a separate verified owner action.

**Validation state:** CI and local runtime tests are pending for the cleanup commit. No success is claimed yet.

**Cost/install state:** no paid service or new dependency; one hosted database dependency is removed. No package installation, APK build, deployment, or device modification performed.

**Next gate:** inspect the complete diff, run Web build and tests plus QX Core tests, and review CI before merging.
