# QIR Version Gate Compatibility Fix

Date: 2026-11-29

## Scope
Compatibility alignment between QIR validation, VM execution,
and the generated Web Backend.

## Changes
- Updated VM command version gates to include QIR 2.1 and 2.2.
- Updated Web Backend UI command version gates to include QIR 2.1 and 2.2.
- Restored QIR 1.9 in the Web Backend UI.TREE version gate.

## Verification
- Command: npm test
- Result: 557 passed, 0 failed.
- Duration: 8622.482839 ms.
- Runtime syntax checks and git diff --check were executed
  before the full test suite.

## Scope boundaries
- No merge to main.
- No deployment.
- No changes to Group 7 proposal.
- This compatibility fix does not constitute completion
  of Group 9 Input & Output.
