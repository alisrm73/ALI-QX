> **تحديث الحالة — 2026-12-16:** هذا جرد تاريخي للـSHA المذكور أدناه. حزمة QX Studio Flutter (23 ملف اختبار) وسير عملها أُزيلا لاحقاً بقرار المالك. نتائج Flutter الـ97/97 و817 الإجمالية تظل أدلة تاريخية على SHA القديم، وليست اختبارات نشطة في main الحالي. مجموعتا الاختبار النشطتان في المستودع هما QX Core وMCP Server؛ لا تعِد تشغيل نتائج Flutter ولا تعتبرها قبولاً للتطبيق البديل.

# ALI-QX — Repository Test Inventory and Verification

**Repository:** `alisrm73/ALI-QX`  
**Verification target commit:** `3330321412b3a4339de92f2ee43ba46f22cabbdd`  
**Verification date:** 2026-12-09  
**Scope:** Read-only inventory of test files and workflows, plus review of GitHub Actions job logs associated with the target commit.  
**Overall status:** PARTIALLY VERIFIED — executed suites passed; several manual or path-filtered workflows were not independently run.

## 1. Test-file inventory at the target commit

The recursive Git tree for the target commit was complete (`truncated=false`; 274 repository files). The following test files were identified:

| Area | Test files | Test command |
|---|---:|---|
| QX Core | 62 | `cd engine/qx-core && npm test` |
| MCP Server | 4 | `cd integrations/mcp-server && npm test` |
| QX Studio Flutter | 23 | `cd applications/qx-studio && flutter test` |
| **Total** | **89** | No single repository-wide command found |

Supporting package scripts:
- `engine/qx-core/package.json`: `"test": "node --test"`
- `integrations/mcp-server/package.json`: `"test": "node --test"`
- `applications/qx-studio/pubspec.yaml`: Flutter test dependency is `flutter_test`; CI runs `flutter test` and `flutter analyze --no-fatal-infos`.

Browser acceptance scripts found:
- `engine/qx-core/scripts/phase5-browser-smoke.mjs`
- `engine/qx-core/scripts/phase7-project-browser-smoke.mjs`

No root-level package manifest or single root command that runs all three test areas was found in the repository tree at this commit.

## 2. GitHub Actions evidence on the target commit

The following four completed GitHub Actions runs were associated with the exact target commit:

| Workflow | Run number | Result | Verified log result |
|---|---:|---|---|
| QX phase 4 VM validation | #412 | SUCCESS | QX Core: 689 passed, 0 failed, 0 skipped |
| QX phase 3 QIR validation | #415 | SUCCESS | QX Core: 689 passed, 0 failed, 0 skipped |
| QX phase 5 browser validation | #389 | SUCCESS | Chromium interaction smoke passed; UI.TREE smoke passed |
| QX Studio - Flutter checks | #172 | SUCCESS | MCP: 31 passed, 0 failed, 0 skipped; Flutter: 97 passed; Analyze step completed successfully |

The Phase 3 and Phase 4 jobs ran the same QX Core command against the same target commit. Their 689 test cases are therefore counted once, not twice.

**Unique automated test totals evidenced by logs:** 689 QX Core + 31 MCP + 97 Flutter = **817 passed**, with no failures or skipped tests in those reported suites. Browser smoke checks also passed; they are not included in the numeric total because the logs do not report them as a comparable test-case count.

## 3. Workflows not independently run on this commit

| Workflow | Trigger/configuration | Status on target commit | Notes |
|---|---|---|---|
| Phase 6 Core validation | PR/push with specified engine or Phase 6 spec path changes | NOT TRIGGERED | PR #151 changes documentation under `docs/`; its path filter did not match. Its `npm test` command is covered by the successful Phase 3/4 runs above, but this dedicated workflow did not run. |
| Group 6 validation | PR/push with `engine/qx-core/**` path changes | NOT TRIGGERED | Same core command; no independent run evidenced. |
| Phase 2 validation | Push to `feature/phase2-function-analysis` or manual dispatch | NOT RUN | Not evidenced for this target commit. |
| Geometric language validation | Push to `audit/geometric-language-alignment` with path filters or manual dispatch | NOT RUN | Not evidenced for this target commit. |
| Phase 7 project workflow validation | Manual dispatch only | NOT RUN | Includes `phase7-project-browser-smoke.mjs`; this additional integrated browser acceptance remains unverified. |
| QX verification and source archive | Push to `feature/unicode-18-lexer` or manual dispatch | NOT RUN | Includes core tests and source ZIP packaging; not evidenced for this target commit. |
| QX Studio Android APK build | Manual dispatch only | NOT RUN | Includes MCP tests, Flutter analyze/test, and `flutter build apk --release`; no GitHub run evidenced for this target commit. |

The dedicated Phase 6 workflow not triggering does **not** mean its core test command failed. The same `npm test` command passed in the Phase 3 and Phase 4 runs on this exact commit.

## 4. Correct interpretation

- **PASS:** the three numeric suites above and the Phase 5 browser smoke checks, based on GitHub job logs for the target commit.
- **NOT RUN / NOT TRIGGERED:** the separate workflows listed in section 3.
- **NOT PROVEN:** a single end-to-end repository-wide run covering every test area and every manual acceptance workflow.
- No failed test suite was identified in the four reviewed runs.
- The 817 passed count is not a claim that every possible project acceptance test has run.

## 5. Execution commands for a complete local verification pass

From the repository root, the available test commands are:

```bash
cd engine/qx-core
npm test

cd ../../integrations/mcp-server
npm test

cd ../../applications/qx-studio
flutter pub get
flutter analyze --no-fatal-infos
flutter test
```

Browser smoke tests require Playwright and Chromium. The Phase 5 script is run by its workflow after installing those dependencies; Phase 7 uses the additional script `node scripts/phase7-project-browser-smoke.mjs`.

The Android Release build is a separate workflow operation and is not equivalent to the locally evidenced Android Debug APK export for a generated demo project. The QX Studio Release APK build remains independently unverified here.

## 6. Changes and limitations

- This inventory is based on the complete Git tree and workflow files at the target commit.
- GitHub Actions logs were inspected for the four runs listed above.
- No source code or test files were changed as part of this verification.
- No workflow was manually dispatched in this verification session; the available GitHub integration exposed read/log operations but no workflow-dispatch action.
- This document records evidence for commit `3330321412b3a4339de92f2ee43ba46f22cabbdd`. Adding this document creates a later documentation commit; it does not retroactively change the commit against which the tests above ran.


## 7. Phase 6 focused export acceptance — 2026-12-09

A dedicated workflow was added to the Phase 6 evidence PR. It checked out the pinned source commit `3330321412b3a4339de92f2ee43ba46f22cabbdd` and verified that exact SHA before running the focused tests specified by `QX/spec/ITEM-14-PROJECT-EXPORT-FORMAT.md`.

Command:

```sh
node --test test/project-export.test.js test/project-delivery.test.js test/project-workspace.test.js
```

| Evidence | Result |
|---|---|
| Workflow | QX Phase 6 export focused acceptance |
| Run ID | `48406380724` |
| Run result | `completed / success` |
| Node.js | `v22.16.0` |
| Source SHA | `3330321412b3a4339de92f2ee43ba46f22cabbdd` (checked out and asserted) |
| Tests | 34 |
| Passed / failed / cancelled / skipped | 34 / 0 / 0 / 0 |
| Artifact ID | `16335287421` |
| Artifact SHA-256 | `3b2849286305413aae943edb0655d60d6a8542c1e3d77ba709889d4598607e96` |

The 34 focused cases exercise project delivery, artifact provenance, report/package integrity, create-only export, no-overwrite behavior, path and symlink rejection, and protected workspace operations.

The previously recorded 817 unique full-suite test cases remain the full-repository numeric total on the same source SHA: QX Core 689 + MCP 31 + Flutter 97. The 34 focused tests are a separate focused execution of tests already included in the QX Core suite; they are **not added** to 817 as new unique test cases.

Run: https://github.com/alisrm73/ALI-QX/actions/runs/48406380724

The Phase 6 local Web and Android/APK export/read-back evidence is recorded separately in the Phase 6 delivery/export audit. This focused CI run verifies the regression-test gate; it does not claim that GitHub Actions performed the user's local Termux exports.
