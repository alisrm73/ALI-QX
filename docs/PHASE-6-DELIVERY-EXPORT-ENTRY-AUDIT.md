# Phase 6 — Delivery and Export: Entry Audit

**Repository:** `alisrm73/ALI-QX`  
**Audit baseline:** `ec1cc7f4f08963b81ae67f5e953ccc9d4f2556d7`  
**Status:** IN PROGRESS — PH6-GAP-01 FIXED AND MERGED; PH6-GAP-02 WEB AND ANDROID REAL-DESTINATION EXPORTS VERIFIED; REMAINING PHASE 6 EXIT CHECKS OPEN  
**Scope source:** `QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md`, Phase 6 and Product Item 14  
**Technical references:** `QX/spec/ITEM-14-PROJECT-EXPORT-FORMAT.md`, source and test files listed below

## 1. Entry prerequisite review

The owner-approved Product Item 14 deferral required the real generator to create a small project through the approved path and a successful generate/run trial before resuming delivery/export work. The current repository contains the following engineering evidence:

1. `engine/qx-core/test/project-source-generator.test.js` creates an approved project fixture, generates QX source, parses and semantically analyzes it, lowers and validates QIR, executes QIR in the VM with the generated UI lock, and builds static Web assets with `buildWebProject`.
2. `engine/qx-core/test/project-build-workflow.test.js` exercises the approved-manifest-to-static-Web workflow through protected workspace writes, test execution against written-file digests, and delivery-package creation.
3. `QX/spec/PHASE-7.8-INTEGRATED-PROJECT-WORKFLOW.md` records the integrated workflow acceptance and historical CI evidence (258 tests passed, 0 failed on its documented historical head).

**Entry decision:** The bounded static-Web generator and generate/run prerequisite is supported by merged automated evidence, so Phase 6 engineering audit may proceed. This is a test-fixture/engineering acceptance, not proof of a user's production project or an export to a user-selected real destination. The static generator's unmapped requirements remain explicit; it does not claim arbitrary project behavior.

## 2. Existing local export implementation

### Web delivery package

- `engine/qx-core/src/project-delivery.js` creates a deterministic JSON delivery package containing project/revision and project/build-plan/test-report digests plus file entries with normalized relative paths, byte sizes, SHA-256 content digests, and Base64 content.
- It rejects unsafe paths, stale/mismatched project or test evidence, unverified/changed files, failed tests, and package size/count violations.
- `engine/qx-core/src/project-export.js` writes a verified package to one caller-selected absolute path.
- Export requires exact permission matching the destination, approved project digest, package digest, operation `export`, and create-only mode.
- Export creates the file exclusively with mode `0600`; an existing destination is never overwritten. The parent directory must already exist and must not be a symbolic link.
- After write and sync, the exporter reopens the file, checks identity/size/bytes/hash, parses JSON, and validates the package and embedded file digests.
- The format is canonical UTF-8 JSON with Base64 payloads, not ZIP. The documented implementation is local-only and does not upload or publish.

### Existing export regression coverage

`engine/qx-core/test/project-export.test.js` contains five tests covering:
- Successful temporary-directory export and read-back/digest verification.
- Missing or mismatched permission rejection without file creation.
- Existing destination refusal without overwrite.
- Blocked delivery and unsafe/symbolic-link path rejection.
- Declared create-only limits.

These are repository test definitions. No test command or export operation was executed during this entry audit.

## 3. Android artifact path and artifact separation

- `engine/qx-core/src/android-build-adapter.js` generates the approved project's QX source, compiles it, generates the Android project, runs QIR, invokes the host-provided APK build callback, and records the APK SHA-256 with package/version metadata.
- `engine/qx-core/src/android-backend.js` generates the Android project and its embedded Web assets.
- Delivery package schema 1.1.0 supports distinct artifact descriptors: `web`, `android-apk`, `android-project`, and `generic`. Each descriptor has an ID, type, version, source digest, and file mapping; each packaged file is assigned to an artifact ID.
- The APK is not inferred from an Android project or a path. It must be explicitly declared as an `android-apk` artifact and its bytes must be included in the delivery workspace with matching test-report file digest evidence.

**PH6-GAP-01: CLOSED — PR #148.** The artifact identity/type/version contract was implemented and merged at `8483de776b8a98a7626be628ef994a74c63bf179`. GitHub Actions on head `52c52bbf56d58770a21cf044a8e14a5801aed4fb`: Phase 6 core 689/689 passed (0 failed, 0 skipped); QIR, VM, Group 6, browser, and Flutter checks completed successfully. Regression coverage includes distinct Web/APK identities, file-to-artifact mapping, and malformed/conflicting provenance rejection. This CI evidence is historical and specific to that PR head; it is not a claim that the local exports documented here were executed by GitHub Actions.

The local Android demonstration documented below used the real host adapter and Gradle `assembleDebug` build, then staged the resulting APK as a separately typed `android-apk` artifact for test, delivery, export, and read-back verification.

## 4. Real-destination evidence boundary

The repository export regression tests use temporary directories. The two local demonstrations below add user-executed evidence for the explicitly designated real Termux destinations. Each destination was checked as absent before its create-only export; neither export was permitted to overwrite an existing file.

**PH6-GAP-02 — WEB AND ANDROID/APK LOCAL EXPORT/READ-BACK: VERIFIED.** On 2026-12-09, the user executed both approved demonstration paths in Termux:

- Web: approved project, Web generation/build workflow, ordinary and smart smoke tests, ready delivery package, create-only export, and independent read-back/hash verification. Full evidence: `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`.
- Android/APK: approved Android project, adapter compile/build/run/package/version phases, real Gradle Debug APK build, APK signature/archive/manifest checks, generated-source comparison, APK-focused test, separately typed delivery artifact, create-only export, and independent read-back/hash verification. Full evidence: `docs/PHASE-6-REAL-ANDROID-APK-EXPORT-VERIFICATION.md`.

**Gap decision:** PH6-GAP-02 is closed for the real-destination Web and Android/APK export/read-back evidence demonstrated here. This does not close Phase 6 overall: the remaining focused/full repository test execution and any other applicable exit-gate checks must still be completed and recorded.

The format specification also documents that the destination parent must already exist and that direct exclusive creation is not atomic publication; a concurrent reader may observe a partially written file before write/sync completes. These implementation limitations remain visible and are not changed by the successful local exports.

## 5. Phase 6 work plan and exit criteria

1. [COMPLETED — PR #148] Reconcile the package/export schema with separate Web and APK artifact types, artifact versions, source digests, and file ownership.
2. [COMPLETED — local Web evidence] Trace the Web artifact from approved manifest through generation, build, tests, delivery, export, and read-back. See `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`.
3. [COMPLETED — local Android/APK evidence] Trace the approved Android project through compile/build/run/package/version, build and verify a real Debug APK, stage its bytes as a separately typed `android-apk` artifact, then test, deliver, export, and read back the package. See `docs/PHASE-6-REAL-ANDROID-APK-EXPORT-VERIFICATION.md`.
4. [PARTIALLY COVERED — PR #148] Artifact typing, file ownership, malformed/conflicting provenance, and distinct Web/APK identity have merged regression coverage. Additional coverage and review for tamper detection, wrong-artifact rejection, create-only permissions, and no-overwrite behavior must be checked against the complete acceptance matrix before marking this item fully closed.
5. [OPEN] Run the exact focused and full repository test commands on the selected current commit; record commit SHA, Node version, counts, failures/skips, and exit codes. The local demonstrations are not substitutes for this full test evidence.
6. [COMPLETED — Web and Android/APK local evidence] Perform both real local exports to the explicitly designated destinations, reread the JSON packages, and record file identity, size, content digest, package digest, and test/delivery statuses.

**Phase 6 exit gate:** Real local exports for Web and Android/APK are now evidenced with separate artifact identities and independently checked read-back hashes. Phase 6 remains **IN PROGRESS** until the remaining test-matrix review, focused/full test execution, and any other applicable exit checks are completed and documented.

## 6. Explicit exclusions

- No ZIP conversion, cloud upload, external publication, or deployment is included.
- The Android APK was signed with a Debug signing configuration (APK Signature Scheme v2); this is not release signing.
- No new Android device installation or field/runtime test was performed during the Android export demonstration.
- No pre-existing user files were overwritten. The designated Web and Android package destinations were each checked for non-existence and created through authorized create-only export.
- No repository source or test files were changed by the local Web/Android demonstrations or by this documentation update.
- The Web demonstration did execute its project generation/build workflow, ordinary and smart smoke tests, delivery-package creation, export, and read-back. The Android demonstration did execute the Android adapter phases and a real Gradle `assembleDebug` build, APK verification, a focused APK test, delivery-package creation, export, and read-back.
- No repository-wide test suite, new GitHub Actions run, browser interaction test, Android device field test, release signing, external publication, or deployment is claimed by these local demonstrations.

## 7. Real Web export verification — 2026-12-09

The user executed a bounded Web demo through the local Termux checkout. The workflow reported `requires_requirement_review`; the ordinary test and smart test both reported `passed`; the delivery report reported `ready`. The workflow status is preserved without upgrading it to `ready`, because no requirement-coverage input was supplied.

The exporter returned `status: exported` for:

`/data/data/com.termux/files/home/ALI-QX-Delivery/package.json`

- Size: 82,115 bytes.
- Package digest: `sha256:561f980fe593e66c8c0e240fa8218a5c883b4ce92e123d3fd2cdd0e6cd75fec0`.
- File digest: `sha256:b99bcce2bdeb39cc36c082f30de99bf2d2d37deb97c314531119a4fca16ada86`.
- Read-back: `PASSED`; JSON parsed successfully, embedded package digest matched the in-memory package, and independently recomputed file SHA-256 matched the export receipt.

Detailed evidence and all associated report digests are recorded in `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`.

**Updated gap decision:** PH6-GAP-02 is closed for both demonstrated real-destination paths: Web and Android/APK. The Android/APK export evidence is recorded in `docs/PHASE-6-REAL-ANDROID-APK-EXPORT-VERIFICATION.md`. Phase 6 overall remains **IN PROGRESS** pending the remaining acceptance-matrix review, focused/full repository test execution, and any other applicable exit-gate checks.


## 8. Real Android/APK export verification — 2026-12-09

The user executed the Android build and export continuation in Termux using the local repository checkout. The approved Android project was recreated and its project digest was checked against the digest used for the retained build:

- Project ID: `phase6-android-real-demo`
- Project revision: `1`
- Project digest: `sha256:4e7b270d35cad3ec4a160eeca0ddefa10bf9343bcd37bbfbcdbb394331c3449e`
- Android adapter phases: `compile`, `build`, `run`, `package`, `version` completed.
- Gradle: `9.9.2`; Java runtime: OpenJDK 21.
- Gradle `assembleDebug`: `BUILD SUCCESSFUL` (the retained APK came from the successful local build).

### Generated Android source comparison

A separate comparison regenerated the approved Android project files and compared them with the retained build project directory. All nine generated files matched (9 passed, 0 failed):

- `settings.gradle.kts`
- `build.gradle.kts`
- `gradle.properties`
- `app/build.gradle.kts`
- `app/src/main/AndroidManifest.xml`
- `app/src/main/java/com/aliqx/generated/p17249444b7/MainActivity.kt`
- `app/src/main/assets/www/index.html`
- `app/src/main/assets/www/styles.css`
- `app/src/main/assets/www/app.js`

This establishes that the retained generated project files matched the recreated approved generator output. It does not claim a separate cryptographic proof of every byte-to-APK build input beyond the recorded build directory, APK digest, and verification outputs.

### APK verification

- APK size: 1,371,340 bytes.
- APK SHA-256: `sha256:e47c3f855ec68005d5ef5aed3770de6da21115e28a7840900f7d2e71ba28e0c2`.
- `apksigner verify --verbose`: PASSED; V2 scheme true; one signer.
- `unzip -t`: no compressed-data errors.
- `AndroidManifest.xml`: present in the APK archive.

### Focused test and delivery

The existing APK was staged in a temporary delivery workspace as `app-debug.apk`, with explicit artifact descriptor:

- Artifact ID: `android-apk`
- Type: `android-apk`
- Version: `1.0.0`
- Source digest: the APK SHA-256 above.

The focused `ANDROID-APK-VERIFY` test reported `passed`; the delivery report reported `ready`. The package was exported in create-only mode to:

`/data/data/com.termux/files/home/ALI-QX-Delivery/android-apk-package.json`

| Receipt field | Value |
|---|---|
| Receipt status | `exported` |
| Project digest | `sha256:4e7b270d35cad3ec4a160eeca0ddefa10bf9343bcd37bbfbcdbb394331c3449e` |
| Build plan digest | `sha256:101c275eaa56d46a0428736edab5430e89a2e18ee23dc7cc1a2d890460123ce7` |
| Test report digest | `sha256:97062be1f7ec907bf3172bdb5b30d9b74ad006e0322c0ce843bdb0cfcdd63cd3` |
| Delivery report digest | `sha256:3177ea5e62bc3a48fb02edd931fc5fceadb790b591219e91dfba0e39c2d677d3` |
| Package digest | `sha256:1f6b8ab0b3a2baf08f44088c956d355dfaefe884574fd38b2b5dbbf660300a7f` |
| Export size | `1,829,273` bytes |
| Export file digest | `sha256:dd048a4bddea51af48ae798f208859e69856779248b7bf13e1196bfe83cb6f2d` |

After export, the script reopened and parsed the package JSON and checked the receipt file digest, package digest, project digest, artifact type, file count, and embedded APK content digest. **Read-back: PASSED.** The temporary continuation workspace was cleaned.

### Android evidence boundaries

This is a real local Debug APK build and local delivery export, not a release build. It does not establish release signing, installation or launch on a device during this run, browser/device field testing, publication, or deployment. The focused APK verification is not a repository-wide test run.


## Final status check — 2026-12-09

Phase 6 exit gate: PASS — 34/34 focused tests passed on source SHA `3330321412b3a4339de92f2ee43ba46f22cabbdd`; 817 full-suite test cases had already passed on that same source SHA. GitHub Actions run: https://github.com/alisrm73/ALI-QX/actions/runs/48406380724. Both real local Web and Android/APK exports and read-back checks are documented above. Product Item 14 local delivery/export scope is complete; Release signing, external publication, ZIP, cloud upload, and deployment remain out of scope.