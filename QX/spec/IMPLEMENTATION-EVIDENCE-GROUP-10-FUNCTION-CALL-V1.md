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

- This evidence records successful regression tests; it does not claim that the entire Group 10 is complete.
- MODULE, COMPONENT, and EVENT remain pending implementation and their own validation/evidence commits.
- TRIGGER remains intentionally blocked and must be rejected before QIR under the approved contract.
- No merge to `main`, deployment, or publication was performed.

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

This evidence closes the MODULE semantic-validation slice only. It does not claim that COMPONENT or EVENT is implemented, that Group 10 is complete, or that the full QX Core regression suite has passed after these changes. TRIGGER remains intentionally deferred under the approved contract. No merge to `main`, deployment, or publication was performed.

## COMPONENT registry precondition audit — implementation blocked pending contract clarification

**Audited source HEAD:** `399c0afd214febd2f6b2d7006920a8edb4448d4b`  
**Scope:** Read-only inspection of the in-scope QX Core registry implementation, public exports, registry tests, and approved Group 10 COMPONENT contract. No source files were changed.

Confirmed existing registry model:
- `createUIComponentRegistry()` exposes read-only `resolve(type, contractVersion, registryRelease)`, `getRelease(registryRelease)`, `listReleases(type, registryRelease)`, and `createSnapshot(registryRelease)`.
- Exact resolution requires the three-part tuple `(type, contractVersion, registryRelease)`; an unavailable exact tuple throws `QXUIRegistryError` with `QX_UI_RELEASE_UNAVAILABLE`.
- Registry snapshots and resolved records are immutable; the tests verify exact version resolution, immutable snapshots, and no silent fallback.
- `getUIComponentRegistry()` is publicly exported and returns the host's immutable records, including `type`, `contractVersion`, `registryRelease`, and `schemaDigest`. It returns a list, not a resolver.
- The host currently has two registry releases. In particular, `UI.CONTAINER@1.0.0` exists in both `ui-registry-1.0.0` and `ui-registry-1.1.0`; therefore `(type, pinnedVersion)` alone is not a unique registry identity.

**Blocking contract mismatch:** the approved Group 10 signature `⌭(componentName, registryKey, pinnedVersion)` defines the second argument only as a StringLiteral identifying an existing registry entry, but it does not define a canonical `registryKey` schema or how that key supplies the required `registryRelease`. The current registry has no `registryKey` field or two-argument exact resolver. Inferring a composite key or silently selecting a registry release would invent semantics and could resolve a different immutable release.

**No COMPONENT source implementation was made.** This is the explicit stop condition in Section 7.3 of the approved contract, not an implementation failure.

Owner decision required before implementation. The contract must choose one exact mapping:
1. Define `registryKey` as a canonical composite that unambiguously contains both component `type` and `registryRelease`, with a specified parser/format; keep the three-argument declaration and resolve the tuple `(type, pinnedVersion, registryRelease)`; or
2. Amend the declaration to carry `type`, `pinnedVersion`, and `registryRelease` as distinct literal arguments (four arguments including the local alias).

Do not implement COMPONENT until one mapping is explicitly approved. This audit does not alter the approved contract, registry, lifecycle, versioning, or rollback behavior.

