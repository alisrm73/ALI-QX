# ALI-QX Core Test Verification — 2026-12-14

## Scope

- Repository: `alisrm73/ALI-QX`
- Branch: `feat/ali-qx-web-app-foundation`
- Tested source commit: `2712570ed98a036ff0bd40717eeaac8d0d35dfeb`
- Command: `cd engine/qx-core && npm test`
- Test runner: Node.js built-in test runner (`node --test`)

## Result

| Metric | Result |
|---|---:|
| Tests | 737 |
| Passed | 737 |
| Failed | 0 |
| Skipped | 0 |
| Cancelled | 0 |
| Todo | 0 |
| Reported duration | 26,758.316 ms |

**Outcome: PASS — 100% of the 737 tests in this executed Core suite passed.**

## Covered areas evidenced by the test output

The executed suite includes tests for language parsing and semantic validation, QIR lowering and validation, VM and browser runtime behavior, deterministic Web asset generation, project planning and requirements mapping, Workspace safety and repair authorization, test/report integrity, delivery/export controls, integration broker and policy enforcement, Android backend/build-host lifecycle and APK verification gates, and Group 12 lifecycle integration.

## Evidence boundary

- This record captures the test output supplied for the local checkout at the exact source commit above.
- It proves the listed automated Core tests passed in that environment; it does not by itself prove every product feature is complete, a release is ready, an APK was built or installed, or deployment is approved.
- No source code, tests, dependencies, workflows, `main`, or deployment settings were changed as part of this test run.
- This record is documentation-only and is committed to the named feature branch; it is not a merge into `main`.
