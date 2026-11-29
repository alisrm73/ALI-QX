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

