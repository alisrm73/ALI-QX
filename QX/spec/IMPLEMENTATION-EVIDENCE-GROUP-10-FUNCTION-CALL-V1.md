# Group 10 — FUNCTION/CALL Validation Evidence

**Status:** Full QX Core regression suite passed for the FUNCTION/CALL implementation state recorded below.  
**Repository:** `alisrm73/ALI-QX`  
**Branch:** `audit/geometric-language-alignment`  
**Validated source HEAD:** `f32dc2f8bc2f440972556a88d0b29528c03d4072`  
**Date:** 2026-11-30

## Confirmed test result

The owner supplied the terminal summary from the full QX Core test run:

- Tests: 574
- Passed: 574
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Duration: 9089.366879 ms

This is evidence for the full suite only. The supplied excerpt does not include the focused Group 10 test summary or the Node.js version; neither is asserted here.

## CALL standalone-statement correction

The validated source HEAD includes the correction that adapts a geometric CALL statement into an expression statement marked `GeometricCallStatement`, routing it through the semantic expression validator so the expression-only restriction can emit the stable rejection diagnostic.

Relevant implementation commit:
- `f32dc2f8bc2f440972556a88d0b29528c03d4072` — `fix(qx): route geometric CALL through expression validation`

## Scope and remaining gates

- Historical staged checkpoint: at this point only FUNCTION/CALL had its initial regression record; MODULE, COMPONENT, EVENT, and TRIGGER were not yet complete. These interim statuses were superseded by the integrated Group 10 verification in the final section (633/633 at source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`). The original no-merge/deployment statement describes that checkpoint only.

## MODULE declaration validation evidence

**Validated source HEAD:** `12ee0da513fcd33ad2247dc509995f7e90ce93fd`  
**Date:** 2026-11-30  
**Environment:** Termux on Android; Node.js version was not included in the supplied test output.

The owner supplied the focused test output for `node --test test/group-10-module.test.js`:

- Tests: 6
- Passed: 6
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Duration: 586.968538 ms

The six passing cases cover parser-AST preservation, valid top-level MODULE metadata, malformed signatures/body forms, duplicate declarations, malformed-first declaration cardinality, and rejection of MODULE nested inside FUNCTION.

The nested-declaration test exposed an ordering issue: specialized `ModuleDeclaration` nodes retain `syntaxType: "GeometricStatement"` and were intercepted by the generic geometric-statement rejection before the declaration-specific diagnostic path. The correction checks MODULE in that dispatch path and emits `QX3183` before generic rejection.

Relevant repair commits:
- `79b20e42c81f11a228ef6bdc2eaa8024d3e1fde7` — initial nested MODULE diagnostic handling.
- `12ee0da513fcd33ad2247dc509995f7e90ce93fd` — correct dispatch-order handling; focused test passed against this source HEAD.

Historical MODULE-stage disposition only: this checkpoint closed the MODULE semantic slice before COMPONENT, EVENT, and TRIGGER were completed. The later integrated 633/633 verification in the final section supersedes this interim group-status statement. The no-merge/deployment statement records the state at that historical checkpoint.

## COMPONENT registry precondition audit — historical blocker, resolved by the approved four-argument contract

**Audited source HEAD:** `399c0afd214febd2f6b2d7006920a8edb4448d4b`  
**Scope:** Read-only inspection of the in-scope QX Core registry implementation, public exports, registry tests, and approved Group 10 COMPONENT contract. No source files were changed.

Confirmed existing registry model:
- `createUIComponentRegistry()` exposes read-only `resolve(type, contractVersion, registryRelease)`, `getRelease(registryRelease)`, `listReleases(type, registryRelease)`, and `createSnapshot(registryRelease)`.
- Exact resolution requires the three-part tuple `(type, contractVersion, registryRelease)`; an unavailable exact tuple throws `QXUIRegistryError` with `QX_UI_RELEASE_UNAVAILABLE`.
- Registry snapshots and resolved records are immutable; the tests verify exact version resolution, immutable snapshots, and no silent fallback.
- `getUIComponentRegistry()` is publicly exported and returns the host's immutable records, including `type`, `contractVersion`, `registryRelease`, and `schemaDigest`. It returns a list, not a resolver.
- The host currently has two registry releases. In particular, `UI.CONTAINER@1.0.0` exists in both `ui-registry-1.0.0` and `ui-registry-1.1.0`; therefore `(type, pinnedVersion)` alone is not a unique registry identity.

**Historical blocking contract mismatch at this audit stage:** the then-current three-argument draft `⌭(componentName, registryKey, pinnedVersion)` did not define how to identify an exact `registryRelease`. This was resolved later when the owner approved the four-argument signature `⌭(alias, componentType, pinnedVersion, registryRelease)` and exact read-only registry lookup.

**No COMPONENT source implementation was made at that historical checkpoint.** The later approved four-argument mapping and implementation evidence are recorded below.

At that historical audit stage, an owner decision was required before COMPONENT implementation. The contract had to choose one exact mapping:
1. Define `registryKey` as a canonical composite that unambiguously contains both component `type` and `registryRelease`, with a specified parser/format; keep the three-argument declaration and resolve the tuple `(type, pinnedVersion, registryRelease)`; or
2. Amend the declaration to carry `type`, `pinnedVersion`, and `registryRelease` as distinct literal arguments (four arguments including the local alias).

At that historical checkpoint, COMPONENT implementation was correctly paused until the registry mapping was approved. The subsequent four-argument mapping resolved the blocker; this note does not authorize registry or lifecycle changes.



## COMPONENT exact registry resolution — implementation and regression evidence

**Owner-approved signature:** `⌭(componentName, componentType, pinnedVersion, registryRelease)`  
**Validated source HEAD:** `19a2291fefbd5124e82a1f37d8033d9b6d329cee`  
**Evidence date:** 2026-11-30  
**Environment:** Termux on Android; Node.js version was not included in the supplied output.

The owner selected the explicit four-argument mapping so the declaration supplies the exact registry identity required by the existing read-only resolver: `(type, contractVersion, registryRelease)`. This supersedes the earlier open mapping question in the registry audit above.

The implementation:
- Adapts COMPONENT declarations while preserving the parser AST and original geometric source metadata.
- Resolves the exact component type, pinned contract version, and registry release through the existing registry model.
- Records compile-time metadata only; it does not instantiate, mutate, upgrade, or replace registry components.
- Rejects malformed declarations, unavailable exact tuples, duplicate aliases, and nested declarations.

### Focused test result

The owner supplied the successful rerun of `node --test test/group-10-components.test.js`:

- Tests: 6
- Passed: 6
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Duration: 574.134077 ms

An earlier focused run had 5 passes and 1 failure: the valid COMPONENT case received Group 1 ORIGIN diagnostics (`QX3130` and `QX3131`). The subsequent supplied rerun passed all six cases. No claim is made here about a specific intervening source change because none was included in the supplied evidence.

### Full QX Core regression result

After the successful focused rerun, the owner supplied the full `npm test` summary:

- Tests: 586
- Passed: 586
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Duration: 8999.121685 ms

This records a successful full-suite run against the local source state pulled at `19a2291fefbd5124e82a1f37d8033d9b6d329cee`. The branch subsequently advanced independently; the test result is not attributed to later commits.

Historical COMPONENT-stage disposition only: EVENT and TRIGGER were not yet complete at this checkpoint. The later EVENT/TRIGGER implementation and integrated 633/633 full-suite result in the final section supersede this interim group-status statement.

## EVENT declaration-only implementation — full regression evidence

**Implementation source commit:** `1b14863266db81eb0954b7845a4ce851cb3dc32d`  
**Validated source state:** EVENT implementation at `1b14863266db81eb0954b7845a4ce851cb3dc32d`, included in branch HEAD `6570806ae5f51986eaf963e36cfdb3ef84efd5bb)  
**Evidence date:** 2026-11-30  
**Environment:** Termux on Android; Node.js version was not included in the supplied terminal summary.

The owner supplied the full `npm test` summary after the EVENT implementation was present on the working branch:

- Tests: 595
- Passed: 595
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Duration: 10422.291031 ms

This is full QX Core regression evidence. The supplied summary does not identify a separately run focused EVENT test, so no focused-test result or focused duration is claimed.

The full suite includes the Group 10 EVENT implementation and its nine added test cases. The implementation is declaration-only: it preserves geometric AST/source metadata, validates top-level event declarations and payload schemas against the existing shared type vocabulary, records compile-time event metadata, and does not add dispatch, subscriptions, listeners, or runtime execution.

Historical EVENT-stage disposition: FUNCTION/CALL, MODULE, COMPONENT, and EVENT implementation slices were recorded at this checkpoint; TRIGGER validation was still pending then. The later integrated 633/633 full-suite result in the final section supersedes that interim status.



## TRIGGER semantic binding slice — historical implementation checkpoint (tests pending at that stage)

**Implementation branch:** `audit/geometric-language-alignment`  
**Scope:** AST specialization, same-module EVENT/FUNCTION binding validation, QIR lowering gate, and focused regression tests.

Commits:
- `523708be2da6be91325d568d0f399618141cf045` — adapt geometric TRIGGER declarations to a specialized AST node.
- `a6e80725856f9e9b3b49f589806af134d02b414c` — validate TRIGGER signature, EVENT/FUNCTION resolution, duplicate bindings, and payload field-name/type correspondence.
- `4c9873387ebba6dd4e23fd28256325f720deb75d` — match handler parameters by field name rather than positional coincidence.
- `99897557cff2f2b9b601a8ca958fa4e9f7265199` — reject TRIGGER before QIR and reject unsupported EVENT/TRIGGER QIR metadata.
- `6f0cfdd88f36f9d0c0d56d7a21394b071a7a98bf` — extend the QIR gate to nested TRIGGER declarations.
- `012bb9c5dbb4506ad471ade7c6c1d59469c59a4a` — add focused Group 10 TRIGGER tests.
- `2549f5e3c3edbb67f9a3d225e9c0f5da2303eb9c` — simplify the malformed-body test fixture.

Documentation:
- `06641ae6db015c3b9c54655a10cdb18bca4a8d0a` — record the current TRIGGER implementation boundary in the approved contract document.

Test status:
- Added `engine/qx-core/test/group-10-triggers.test.js`.
- At this historical stage the focused TRIGGER tests had not yet been executed. The later integrated full qx-core run recorded in the final section includes `group-10-triggers.test.js`; no separate focused-only pass count is asserted.
- A GitHub Actions run was not available for the test commit.
- Local network access to GitHub from the execution container was unavailable; this is not evidence of a source or test failure.

Remaining implementation gates at that historical checkpoint were:
- Dedicated versioned QIR schema and deterministic serialization.
- Explicit VM runtime session with synchronous `dispatchEvent`, exact payload validation, re-entrancy rejection, and existing execution limits.
- Matching Web host-dispatch boundary or explicit rejection until parity is proven.
- Focused and full QX Core test execution, followed by verified evidence and a separate completion commit.

These gates were subsequently covered by the final integrated 633/633 full-suite evidence below. No merge to `main`, deployment, or publication had occurred at that checkpoint.


## TRIGGER QIR 2.4, VM, and Web implementation — initial validation checkpoint (superseded by final full-suite verification)

**Implementation branch:** `audit/geometric-language-alignment`  
**Scope:** Group 10 TRIGGER from geometric AST adaptation through semantic binding, versioned QIR metadata, VM dispatch session, and static Web host-dispatch boundary.  
**Latest source implementation commit before this documentation update:** `a64f385de6bf695d621cc825c89eaf4eadd5d707`  
**Contract status records:** `04c3f237f91d732dbe607e0181b4ca00f9a2b8ba`, `c1dc43b7077f6558e90040e562472255d27cdc12`

Implemented commits include:
- `79f82de6daa66e5604c1fd961321e9a69e4c6fe2` — introduce QIR 2.4 EVENT/TRIGGER metadata.
- `093f577ad3fd2cd338b07f2763aa348e9b8dd78c` — add explicit VM event dispatch sessions.
- `499201bc7c8467fc7c814abad0a702d3166bcc92` — expose explicit Web EVENT dispatch API.
- `94f461f35586065eab6ff8d41df81c6ca2e90fa2` — harden QIR event handler metadata validation.
- `f4f0a2e94aee0495d7f18bb3b480a21e6f0fb890` — enable TRIGGER lowering through QIR 2.4.
- `305081758e2db88a90940119baa689b8f13d7ee9` — add malformed payload and asynchronous-handler validator tests.

Additional compatibility corrections cover QIR 2.4 IO/UI/action version gates, VM runtime export syntax, stale Web runtime cleanup, and contract-aligned EVENT payload types.

Implementation properties:
- `⌰` is adapted to a specialized AST declaration while preserving the original glyph and source node.
- Semantic validation binds one same-module EVENT to one same-module geometric FUNCTION. Handler parameters match payload fields by exact name and type, independent of order.
- QIR 2.4 stores `event_metadata_v1` and `trigger_metadata_v1`; canonical serialization remains through the existing QIR serializer.
- QIR validation rejects unversioned metadata, duplicate event/field/parameter identifiers, unsupported payload types, malformed bindings, and handler call paths that can yield through asynchronous host operations.
- VM `createQIRRuntime` exposes synchronous `dispatchEvent(eventName, payload)`; it validates exact plain-RECORD payloads, safely bounds and clones nested LIST/RECORD values, rejects cycles/accessors and same-event re-entrancy, and uses the existing call-depth and instruction budgets.
- Static Web builds expose `host.qxRuntime.dispatchEvent` after the program's Run action, with matching payload bounds and validation. No autonomous EVENT source or TRIGGER listener is registered.
- Focused test file: `engine/qx-core/test/group-10-triggers.test.js` — 19 test cases are present in the final integrated source.

Validation status:
- No separate focused-only TRIGGER run summary is recorded. The later full qx-core suite 633/633 includes this test file.
- A V8 syntax-parse check was performed on the seven changed JavaScript source/test files after stripping module import/export declarations: all seven parsed successfully; no trailing-whitespace lines were found.
- At this historical checkpoint the full `npm test` suite had not yet been executed; the later full run 633/633 at source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30` supersedes this statement.
- At that historical checkpoint no Node.js version, Termux output, test count passed, or test duration was asserted.
- The local GitHub network check from the execution container failed at DNS resolution at that time; this was not evidence of a source-test failure.
- No GitHub Actions result was obtained for those intermediate commits; the final 633/633 result below is Termux evidence, not CI.

Historical validation disposition at this checkpoint only. It was superseded by the final integrated full qx-core regression result 633/633 recorded below. The final result is evidence of the tested source state, not a claim of deployment or production release.

## Group 10 — full implementation regression verification

**Verification date:** 2026-11-30
**Branch:** `audit/geometric-language-alignment`
**Validated source HEAD:** `73e3fee7b21d7727385f83b3fc34e23326e3da30`
**Environment:** Termux on Android
**Node.js:** `v24.22.3`
**Command:** `cd engine/qx-core && npm test`

The owner supplied the successful full QX Core test summary:

- Tests: 633
- Passed: 633
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Duration: 10951.135146 ms

The test discovery scope contains the five Group 10 test files:

- `group-10-functions-calls.test.js`
- `group-10-module.test.js`
- `group-10-components.test.js`
- `group-10-events.test.js`
- `group-10-triggers.test.js`

The 633-test full-suite result is the verification evidence for the integrated Group 10 source state, including the discovered Group 10 tests. A separate focused-only execution summary was not supplied and is not claimed.

This full-suite result supersedes earlier pending full-regression statements in this document, including the pending TRIGGER full-suite status. It records test success at the exact source HEAD stated above; it does not claim a GitHub Actions result.

**Group 10 validation outcome:** the integrated QX Core implementation passed the supplied full regression suite with zero failures. This evidence does not authorize merging, deployment, publication, or release.

No merge to `main`, deployment, or publication was performed.
