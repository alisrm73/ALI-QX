# QX Agent Engine — Implementation Plan

**Status:** Proposed sequence for owner review; no runtime implementation is claimed.  
**Branch:** `feat/qx-agent-engine-foundation`  
**Base:** `main`

## 1. Delivery rules

- Free/open-source dependencies and services only. No paid service, subscription, or usage charge without explicit approval.
- Preserve all existing files, tests, language symbols, and completed work.
- Work on a development branch. Do not merge to `main` without explicit review and approval.
- Do not build an APK unless the owner explicitly approves a build request.
- Do not change the canonical QX glyphs, meanings, Grammar V1, or Mathematics reference as part of this work.
- No deployment, publishing, account mutation, destructive repair, or external write without an explicit action-specific approval.
- Report only tests actually executed and evidence actually observed.
- Stop after each review boundary; do not silently advance into the next stage.

## 2. Current baseline

Repository inspection confirms useful primitives already exist: Idea Analyzer, project draft/approval workflows, project diagnostics and repair, Smart Test Runner, Integration Broker, MCP tools, QX geometric Lexer/Parser/AST adaptation, QIR/VM, and build backends.

The missing component is the coordinating Agent Engine. This plan adds orchestration incrementally and reuses the existing services. It does not duplicate compiler, VM, build, or repair logic.

The canonical language is 12 groups and 72 glyphs. These are language groups, not project phases. The separate engineering phases below describe delivery order only.

## 3. Proposed implementation stages

### Stage A — Contracts and capability catalog

**Goal:** Give the orchestrator an accurate view of what it can do.

- Define a versioned Agent task, plan, step, capability, approval, execution, observation, and audit record.
- Build the capability catalog from host-registered QX Core/MCP tools and Integration Broker connectors.
- Record each capability's input/output schema, permissions, side effects, timeout, cancellation, version, and supported targets.
- Link geometric-language capability entries to exact symbol IDs and per-symbol contract status.
- Deny unknown tools and unknown glyph capabilities.

**Acceptance:** deterministic catalog tests; duplicate/invalid capability rejection; no capability appears executable without an available implementation and permission contract.

### Stage B — Intent and plan engine

**Goal:** Convert natural-language intent into a reviewable plan.

- Use the existing trusted host-provided AI analyzer interface where model reasoning is needed.
- Keep provider selection optional and replaceable.
- Produce structured plans with goal, assumptions, dependencies, preconditions, outputs, risk, and required approvals.
- Ask for clarification only when a missing fact changes safe or correct execution.
- Separate a draft from an approved executable plan.

**Acceptance:** fixture-based plan tests; malformed or unsupported plans rejected; no side effects during planning.

### Stage C — QX-native project drafting

**Goal:** Generate valid QX artifacts rather than generic code-shaped text.

- Emit the approved QX geometric language with exact glyphs.
- Consult Grammar V1 and per-symbol contracts before generation.
- Validate through the real Lexer, Parser, AST adapter, Semantic Analyzer, and QIR validator.
- Preserve source locations and diagnostics.
- Mark unimplemented/partial symbols as blockers; do not fabricate runtime behavior.

**Acceptance:** positive and negative fixtures for each enabled capability; exact glyph/Unicode preservation; unsupported operations fail before execution.

### Stage D — Controlled execution loop

**Goal:** Execute approved plan steps through existing QX Core and MCP interfaces.

- Use typed adapters around existing project draft, approval, environment/project inspection, diagnosis, smart test, repair proposal, and repair execution tools.
- Execute one bounded step at a time with timeout, cancellation, output limits, and explicit state transitions.
- Require the trusted approval host for repair execution and other consequential operations.
- Persist an append-only audit trail of decisions and observed results.

**Acceptance:** mock-host tests for success, timeout, cancellation, denial, tool failure, malformed output, and approval mismatch; no execution when approval is absent.

### Stage E — Verification and bounded repair

**Goal:** Make completion claims evidence-based.

- Run only the tests applicable to the changed project and target.
- Collect diagnostics and exact test outcomes.
- Ask the existing repair subsystem for a proposal; do not directly mutate source from model text.
- Bind approval to the exact proposed change set.
- Re-run relevant tests after an approved repair.
- Enforce a small configurable retry budget and stop on repeated failure.

**Acceptance:** the agent never reports success when a required test failed, was skipped, or was not run; repairs cannot exceed the approved diff or retry budget.

### Stage F — External app/service connectors

**Goal:** Connect to outside systems safely.

- Start with explicitly registered, versioned Integration Broker connectors.
- Add a connector only when its API contract, authentication model, permission scopes, and tests are known.
- Keep credentials and destination restrictions inside trusted host adapters.
- Treat app discovery as catalog/documentation discovery, not permission to log in or act.
- Consider Android UI automation only as a separate optional adapter with narrow capabilities and explicit user approval.

**Acceptance:** deny-by-default permission tests; no arbitrary URL, shell, filesystem, or device access; connector timeout and payload limits enforced.

### Stage G — User-facing Agent experience

**Goal:** Present a clear task lifecycle.

- Show intent summary, plan, approval request, active step, test progress, and evidence-backed result.
- Distinguish planned, awaiting approval, running, succeeded, failed, and blocked states.
- Show which actions are read-only and which have side effects.
- Provide a stop/cancel control where execution supports cancellation.
- Keep AI chat and deterministic QX tools available independently.

**Acceptance:** UI state tests; errors and approval prompts are accessible and understandable; no false success state.

### Stage H — Hardening and release review

**Goal:** Establish readiness before release.

- Run QX Core tests, MCP tests, Flutter analysis/tests if affected, security tests, and target-specific integration tests.
- Review permission boundaries, secret handling, audit completeness, provider neutrality, and dependency licenses/cost.
- Update documentation with actual test run IDs and commits.
- Present a reviewable change set to the owner.

**Acceptance:** all required checks pass; no unapproved paid dependency, APK, deployment, or main-branch merge.

## 4. Initial vertical slice recommendation

After approval of this design, implement one narrow end-to-end slice first:

1. User asks for a small QX project.
2. Agent creates a structured plan without side effects.
3. Agent drafts a project using only currently supported QX contracts.
4. QX Core validates the draft through the real pipeline.
5. Agent presents the plan and validated draft for approval.
6. Only after approval does it invoke the existing project workflow.
7. Smart Test Runner executes the relevant tests.
8. Agent reports the exact result and evidence.

Do not begin with universal app control, arbitrary shell access, auto-deployment, or unrestricted self-repair.

## 5. Review gates

| Gate | Review deliverable | Must remain stopped until approval |
|---|---|---|
| 0 — Foundation | This architecture, language contract, and staged plan | Runtime implementation |
| 1 — Contracts | Capability/task/plan schemas and threat model | Agent execution loop |
| 2 — Vertical slice | QX project draft → validation → approval → test | External connectors and device control |
| 3 — Connectors | One reviewed connector with permissions and tests | Additional connectors |
| 4 — UI | Agent lifecycle UI and cancellation/approval flow | Release packaging |
| 5 — Release | Full test evidence and release review | APK build, deployment, or merge to main |

## 6. Explicitly excluded until separate approval

- APK generation or signing.
- Merge to `main`.
- Paid AI APIs or paid external services.
- Automatic deployment or publishing.
- Destructive file/project operations.
- Unrestricted shell execution or arbitrary code execution.
- Unrestricted Android accessibility/UI control.
- Credential collection in chat or source files.
- Changing QX glyphs, symbol meanings, Grammar V1, or QX project-language identity.

## 7. Current implementation status

Only this planning document and the companion architecture/language documents are intended in the current foundation change. The Agent Engine runtime, capability catalog, plan executor, and UI are not implemented by this documentation change.

**Next owner decision:** review Gate 0. If approved, proceed only to Stage A contracts and threat model; do not skip directly to autonomous execution.
