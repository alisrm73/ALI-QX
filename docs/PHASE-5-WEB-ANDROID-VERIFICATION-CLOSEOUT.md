# Phase 5 — Web + Android Backends: Verification Closeout

**Repository:** `alisrm73/ALI-QX`  
**Base branch:** `main`  
**Audit baseline:** `22a7e86d108dc49e4cd487a3bef6a8253a55196e`  
**Status:** VERIFIED CLOSED (documentary verification; no new build or test execution in this closeout)

## Scope and evidence

### Android backend and APK

- Owner acceptance was recorded in merged PR #114: the Android project and APK were built, downloaded, installed, and launched successfully on the owner's device repeatedly.
- PR #114 explicitly closes the Android APK acceptance item. It does not claim release signing, external publication, or deployment; those remain separate and require separate authorization.
- No APK rebuild or repeat field test was performed for this closeout.

Reference: https://github.com/alisrm73/ALI-QX/pull/114  
Recorded merge commit: `96d5f7837be0dff286cda527d06055634b152baa`

### Web backend

- The real Chromium browser test is recorded as successful on source commit `1aa2779b06eabe846b8e678b51f2edda34490052`.
- The recorded browser coverage includes user-triggered execution, repeat execution without duplicated output, runtime error display, and UI.TREE display without scripts.
- The commit's GitHub Actions check-runs were inspected during the audit: `validate`, `browser`, and `qir` completed successfully. The commit status endpoint reported no aggregate status contexts; this closeout relies on the explicit check-run records, not an aggregate status claim.

### Build/test artifact digest linkage

Merged PR #115 records the Web workspace-to-test-to-delivery linkage:
- Workspace records SHA-256 per generated file and passes file paths/digests into the test report.
- Delivery rereads files and compares content digests with the test evidence; changed files are unverified and block a ready package.
- Delivery package records each file's path, size, SHA-256, and content, and links the package to project/build-plan/test-report digests.
- Package validation recomputes content hashes before accepting the package.
- Regression coverage is present in:
  - `engine/qx-core/test/project-build-workflow.test.js`
  - `engine/qx-core/test/project-delivery.test.js`

References: https://github.com/alisrm73/ALI-QX/pull/115  
Recorded merge commit: `8cde9eb81c508a3a27d0dd8955ee2df4816b01c7`

## Exit-gate decision

**Phase 5 exit gate: PASSED — VERIFIED CLOSED.**

The three required areas are accounted for: Android owner acceptance, successful real-browser Web evidence, and file digest linkage covered by regression tests. No open Phase 5 item was identified in the reviewed scope.

## Evidence boundaries and exclusions

- This closeout records already merged implementation, owner acceptance, and historical CI/test evidence. It does not claim that tests, Chromium, Gradle, or APK installation were rerun during this audit.
- Release signing, external publication, external deployment, and `DEPLOY` authorization are not included.
- Local export and delivery-manifest verification are Phase 6 work, not Phase 5 work.

## Transition to Phase 6

The master plan's Product Item 14 records an owner-approved deferral: do not require delivery/export execution or evidence until the actual ALI-QX generator can create a small real project through the approved path and a generate-and-run trial succeeds. Only after that condition is met should local export and package/manifest verification be resumed. This deferral remains in force and is not changed by this closeout.

Phase 6 scope in the master plan:
- Export files to an explicitly designated and authorized local destination.
- Provide a package manifest with files, sizes, digests, and versions.
- Reread the package and verify contents after writing.
- Keep Web and APK as separate artifact types.
- Never overwrite existing files without authorization.
- No ZIP, external upload, or publication without explicit approval and testing.

**Phase 6 exit gate:** successful local export whose content and hashes can be independently reverified.
