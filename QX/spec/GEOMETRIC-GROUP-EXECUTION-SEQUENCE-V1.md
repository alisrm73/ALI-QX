# ALI-QX — Geometric Groups Execution Sequence V1

**Date:** 2026-11-29  
**Repository:** `alisrm73/ALI-QX`  
**Working branch:** `audit/geometric-language-alignment`  
**Audit HEAD:** `e3a635080de3f4817e378eef20f87a9be2b7e65b`  
**Status:** Group 9 and Group 1 verification checkpoints are closed on owner-supplied Termux test evidence; tested commit SHA and Node.js version were not included in the pasted test summaries.

## 1. Purpose and boundaries

This sequence organizes completion of the 12 geometric-language groups. It is separate from the architectural 16-item ALI-QX product plan and separate from the four core libraries (UI, DATA, PROCESS, INTEGRATION).

The current branch and its existing work are preserved. No change to the geometric grammar, glyph inventory, Unicode spellings, approved semantics, QIR compatibility policy, or runtime authority is implied by this plan. No runtime capability is authorized merely by listing a group.

## 2. Audit findings that determine the order

1. The working branch currently points to `e3a635080de3f4817e378eef20f87a9be2b7e65b` (`fix(qx): sort Group 1 form metadata deterministically`).
2. The owner subsequently supplied a full `qx-core` test result for Group 9 verification: 568 tests, 568 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo; duration 10075.463185 ms. The run includes the Group 9 regression tests. The pasted output did not include Node.js version, exact command line, or tested commit SHA, and no CI result is claimed. The result is recorded in `GEOMETRIC-GROUP-9-INPUT-OUTPUT-IMPLEMENTATION.md`.
3. Group 1 Creation & Definition implementation is present across the semantic analyzer, QIR metadata, and validators. A deterministic FORM metadata ordering defect was fixed in `e3a635080de3f4817e378eef20f87a9be2b7e65b`, with a regression test for multiple FORM declarations. The owner supplied a full `qx-core` result of 569/569 passing tests, zero failures/cancellations/skips/todos, duration 9035.86884 ms. The pasted test summary omitted the tested commit SHA and Node.js version; neither is inferred.
4. The coverage matrix records Group 8 as unsupported, while recent branch work records a metadata-only implementation. Its exact current coverage and limits must be reconciled against source and tests before the matrix is changed.
5. The coverage matrix records Group 6 as implemented pending verification. Historical focused and full-suite results exist, but the tested commit SHA is not fully captured for the focused run. Do not silently upgrade this status.
6. The 16-item product plan was last updated on 2026-11-22 and records items 14–16 as not started. That plan remains the authority for product-level item sequencing; this document does not rewrite it or imply that geometric groups replace product-plan items.

## 3. Execution order

Only one numbered work package may be active at a time. Each package must pass its own acceptance gate before the next package starts.

| Order | Work package | Scope | Entry condition | Exit / acceptance gate |
|---:|---|---|---|---|
| 0 | Group 9 — regression verification | Full qx-core suite supplied by owner: 568/568 passed. | Owner-supplied full-suite output. | CLOSED — PASS; evidence recorded in Group 9 implementation record. |
| 1 | Evidence reconciliation — Groups 1, 6, 8, 9 | Compare current implementation, semantic/QIR/VM/backend tests, contract JSON, coverage matrix, and relevant commits. Resolve stale or contradictory status labels using evidence only. | Work package 0 is closed, or the owner explicitly reprioritizes. | One consistent status per group, with tested SHA and limits recorded where evidence exists. No semantic or runtime changes in this documentation/evidence pass unless separately authorized. |
| 2 | Group 1 — Creation & Definition | Confirm the six approved declarations (ORIGIN, FORM, CORE, SEED, ROOT, IDENTITY) across parser/AST, semantic analyzer, QIR, and validators. Preserve compile-time declaration boundaries; do not add runtime execution. | Work package 1 confirms the remaining gap and approved contracts. | Positive and negative tests for each approved contract; QIR validation evidence; explicit proof that declarations do not gain unauthorized runtime behavior. |
| 3 | Group 6 — Loops & Flow Control | Close the verification gap for LOOP, REPEAT, BREAK, CONTINUE, RETURN, EXIT; fix only reproducible regressions. | Work package 1 confirms the exact tested source and remaining verification gap. | Focused Group 6 tests and required regression suite pass on a recorded SHA; unsupported cases remain explicitly rejected. |
| 4 | Group 3 — Interface Design | Complete only the currently unsupported symbols WINDOW, BUTTON, LAYOUT after their contracts are approved; preserve existing SCREEN, PANEL, BLOCK behavior. | Contracts and compatibility impact are approved before implementation. | Per-symbol semantic, QIR, VM/backend tests and regression tests; no weakening of existing UI behavior. |
| 5 | Group 7 — Linking & Communication | Define and implement CONNECT, LINK, BIND, IMPORT, EXPORT, API only against approved contracts and explicit host capability boundaries. | Group 3 closed; Group 7 contracts and security/host boundaries approved. | Contract, rejection, permission-boundary, QIR/runtime/backend tests appropriate to the approved scope. No production connector claim without a real tested connector. |
| 6 | Group 10 — Calls & Components | Define and implement CALL, MODULE, COMPONENT, FUNCTION, EVENT, TRIGGER. | Group 7 closed; call, module, lifecycle, and event semantics approved. | Scope, typing, resolution, lifecycle, and execution tests pass across the layers actually supported. |
| 7 | Group 11 — Errors & Diagnostics | Define and implement WARNING, ERROR, RECOVER, DEBUG, EXCEPTION, LOG. | Group 10 closed; diagnostic propagation and recovery boundaries approved. | Tests prove source locations, severity, propagation, recovery limits, and safe logging behavior. |
| 8 | Group 12 — Build & Runtime | Define and implement BUILD, COMPILE, PACKAGE, RUN, DEPLOY, VERSION within the approved web-project V1 boundary. | Group 11 closed; build/runtime authority and delivery boundaries approved. | Tests prove deterministic build/package/version behavior and reject unsupported deployment or host actions. |
| 9 | Final geometric conformance | Verify all 72 registered glyphs and their Unicode sequences against contracts, grammar, AST, semantic analysis, QIR, VM, and Web Backend. | All applicable groups above are closed, or unsupported symbols have explicit approved dispositions. | A complete per-symbol conformance matrix, end-to-end tests, and explicit supported/unsupported boundaries. |

## 4. Rules for every work package

1. Perform one scoped inspection at the start of that package; do not repeatedly re-audit unchanged successful areas.
2. Define acceptance tests before implementation.
3. Preserve existing files, architecture, public contracts, and working behavior. No deletion, moves, or broad refactors.
4. Keep each group isolated. Do not combine unrelated group changes into one implementation commit.
5. Run focused tests after source changes, then the required regression suite. Do not rerun successful unchanged tests without a source, commit, environment, or explicit-request reason.
6. Record exact commands, Node version, tested commit SHA, counts, failures, skips, and exit status only when observed.
7. Update the coverage matrix and relevant evidence documentation after verification, not before.
8. Keep implementation and documentation in separate commits when both change.
9. Do not merge to `main`, publish, or release without explicit owner approval.
10. Keep `Mathematics/` outside this workstream.

## 5. Current execution pointer

**Order 0 — Group 9 regression verification: CLOSED — PASS (owner-supplied test evidence).**

The supplied full `qx-core` run reports 568/568 passing tests, including Group 9 regression cases, with zero failures, cancellations, skips, or todos. The tested commit SHA and Node.js version were absent from the pasted summary and are not inferred.

**Order 1 — Group 1 Creation & Definition: CLOSED — PASS (owner-supplied Termux test evidence).**

The owner supplied the full `qx-core` test summary: 569 tests, 569 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo; duration 9035.86884 ms. This includes the regression test added with the deterministic FORM metadata ordering fix at branch commit `e3a635080de3f4817e378eef20f87a9be2b7e65b`. The pasted test summary did not include its tested SHA or Node.js version, so those details remain unverified. No successful tests were rerun for this documentation update. Group 1 remains compile-time metadata/declarations only; no runtime execution is implied.

Continue only with work already started and still open, in the owner's established sequence. Do not open a new group or work package.

## 6. Explicit non-goals

- This sequence does not authorize implementation of unapproved symbol semantics.
- This sequence does not authorize runtime execution for compile-time declarations.
- This sequence does not activate unsupported host I/O, network, filesystem, security, or deployment behavior.
- This sequence does not change the 16-item product roadmap or the deferred Windows decision.
- This sequence does not authorize merge to `main` or deployment.
