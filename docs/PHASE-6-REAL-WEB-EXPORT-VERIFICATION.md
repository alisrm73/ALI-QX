# Phase 6 — Real Web Delivery Export Verification

**Date:** 2026-12-09  
**Repository:** `alisrm73/ALI-QX`  
**Scope:** PH6-GAP-02 real-destination Web delivery export and read-back evidence  
**Evidence source:** User-executed Termux run of the repository's `engine/qx-core` modules

## 1. Result

**Web local export: VERIFIED.** An independent demonstration Web project was created through the approved project model, built through `runProjectBuildWorkflow`, tested, packaged, exported to the user-designated create-only destination, and read back for verification.

This closes the real-destination Web export evidence item. It does **not** by itself establish the complete Phase 6 exit gate for every artifact type or close the Android/APK end-to-end path.

## 2. Execution context

- Runtime reported by the user: Node.js `v24.22.3`.
- Repository source was imported from the local checkout at `$HOME/ALI-QX`.
- The demonstration workspace was created separately under a temporary directory in the Termux home directory and removed by the script's `finally` block.
- No repository source or test files were changed by the demonstration.
- No GitHub source changes were part of the local export operation.

## 3. Demonstration project and workflow

- Project ID: `phase6-web-demo`
- Target: `web`
- Title: `ALI-QX Phase 6 Demo`
- Project revision: `1`
- Project digest: `sha256:ff630331e91a598571b4410cea2c3530b6dd552d887b330ed2e4beed285afc4b`
- Build plan digest: `sha256:dcb9a0d03dee48863a3dd0853e00422f4291959ec53381279a5d9f2ab5c1c5fa`
- Generated output files: `dist/index.html`, `dist/styles.css`, `dist/app.js`
- The test executor checked that all three generated files existed and that each had a recorded file digest.

### Reported execution statuses

| Stage | Reported result |
|---|---|
| Workflow overall | `requires_requirement_review` |
| Test report | `passed` |
| Smart test report | `passed` |
| Delivery report | `ready` |
| Export | `exported` |
| Read-back verification | `PASSED` |

The workflow's `requires_requirement_review` status is preserved as reported. No requirement-coverage input was supplied to this demonstration; therefore the overall workflow is not represented as `ready`. The delivery report itself was `ready`, and the export gate accepted that report and the matching package.

This was a bounded generated-file smoke test. It is not represented as a browser interaction test, production-project acceptance, Android/APK build, or release validation.

## 4. Real destination and export receipt

**Destination:**

`/data/data/com.termux/files/home/ALI-QX-Delivery/package.json`

The user-executed script confirmed that the destination did not already exist before export. The export used the exact create-only permission contract and the exporter returned an `exported` receipt.

| Receipt field | Value |
|---|---|
| Receipt schema version | `1.0.0` |
| Receipt status | `exported` |
| Project ID | `phase6-web-demo` |
| Project revision | `1` |
| Test report digest | `sha256:55a7f0b153fe6b2a6dd522cbdbbe2cc375e391bbad75f4a5bbf53aedd183c8b6` |
| Delivery report digest | `sha256:8e48604273437e83a0a4094203d8072f7e2ae4042f0b15c5c2644374f71c432c` |
| Package digest | `sha256:561f980fe593e66c8c0e240fa8218a5c883b4ce92e123d3fd2cdd0e6cd75fec0` |
| Exported size | `82115` bytes |
| File digest | `sha256:b99bcce2bdeb39cc36c082f30de99bf2d2d37deb97c314531119a4fca16ada86` |

After export, the script reopened the destination using `fs.readFile`, parsed the JSON, compared the embedded package digest with the in-memory package digest, and compared the independently computed SHA-256 of the file bytes with the export receipt's `fileDigest`. Both comparisons passed.

## 5. Evidence boundaries and remaining Phase 6 work

- **PH6-GAP-02 Web local export/read-back evidence: CLOSED.**
- This Web-only demonstration does not itself prove the Android APK path; the separate Android/APK real-build, artifact typing, delivery, export, and read-back evidence is recorded in `docs/PHASE-6-REAL-ANDROID-APK-EXPORT-VERIFICATION.md`.
- The Web and APK artifact identity contract introduced for PH6-GAP-01 is covered by its merged implementation and CI evidence.
- No repository test suite, CI workflow, browser test, Gradle build, APK field test, release signing, external publication, or deployment was run as part of this demonstration.
- The exported package is a canonical JSON delivery package with Base64 file payloads, not a ZIP archive.

**Phase 6 exit gate: CLOSED — PASS (2026-12-09).** The Android/APK evidence was completed separately, the acceptance-matrix review passed, the focused Phase 6 tests passed 34/34, and the full repository test evidence on the same pinned source SHA is 817/817. See `docs/PHASE-6-DELIVERY-EXPORT-ENTRY-AUDIT.md`, Section 9. This closes Product Item 14's local delivery/export gate; it does not claim Release signing, publication, or deployment.

## 6. Source evidence

The user supplied the complete Termux console result for the run, including:
- `Workflow: requires_requirement_review`
- `Test: passed`
- `Smart test: passed`
- `Delivery: ready`
- `=== EXPORT VERIFIED ===`
- the full export receipt and the `readBack: PASSED` result.

This record intentionally distinguishes user-executed local evidence from GitHub CI evidence and does not claim that GitHub ran the local export.
