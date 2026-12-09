# Phase 6 — Delivery and Export: Entry Audit

**Repository:** `alisrm73/ALI-QX`  
**Audit baseline:** `ec1cc7f4f08963b81ae67f5e953ccc9d4f2556d7`  
**Status:** IN PROGRESS — PH6-GAP-01 FIXED AND MERGED; PH6-GAP-02 WEB REAL-DESTINATION EXPORT VERIFIED; ANDROID/APK END-TO-END EXIT GATE OPEN  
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

## 3. Android artifact path and separation gap

- `engine/qx-core/src/android-build-adapter.js` generates the approved project's QX source, compiles it, builds the Android project, runs QIR, invokes the host-provided APK build callback, and returns APK SHA-256 plus a package digest/version record.
- `engine/qx-core/src/android-backend.js` generates the Android project and its embedded Web assets.
- The generic `project-delivery.js` package schema currently records project/build/test metadata and a generic `files` array; it does not declare a first-class artifact type or artifact version for each deliverable.
- `project-export.js` exports an already-created generic delivery package and explicitly does not create an APK. The reviewed implementation does not yet establish one unified, verified export contract for distinct Web and APK artifact types.

**PH6-GAP-01: CLOSED — PR #148.** Delivery package schema 1.1.0 now carries explicit artifact descriptors with unique ID, type (`web`, `android-apk`, `android-project`, `generic`), version, source SHA-256, and assigned file paths. Every packaged file carries `artifactId`; validation rejects missing, duplicate, malformed, or conflicting ownership. The default artifact is derived from the approved project target, while APK identity must be declared explicitly. The format is documented in `QX/spec/ITEM-14-PROJECT-EXPORT-FORMAT.md`.

Verification: PR #148 merged at `8483de776b8a98a7626be628ef994a74c63bf179`. GitHub Actions on head `52c52bbf56d58770a21cf044a8e14a5801aed4fb`: Phase 6 core 689/689 passed (0 failed, 0 skipped); QIR, VM, Group 6, browser, and Flutter checks all completed successfully. Regression tests cover distinct Web/APK manifest identities, file-to-artifact binding, and rejection of conflicting or malformed provenance. This is automated contract coverage; it does not claim that a real APK was staged into a user's delivery workspace or exported to a local destination.

## 4. Real-destination evidence boundary

The current export tests use temporary directories created by test fixtures. They prove the exporter behavior under those fixtures, not a successful export to a user-designated destination.

**PH6-GAP-02 — WEB LOCAL EXPORT/READ-BACK: CLOSED.** On 2026-12-09, the user executed the approved Web demonstration workflow in Termux and exported its ready delivery package to the explicitly designated create-only destination. The script reopened the exported JSON, parsed it, compared the embedded package digest, and independently recomputed the file SHA-256; all checks passed. Full receipt, digests, destination, size, execution statuses, and evidence boundaries are recorded in `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`.

**Remaining boundary:** This closes the real-destination Web export evidence item only. It does not establish a real Android/APK artifact staged, delivered, and exported through the same end-to-end path.

The format specification also documents that the destination parent must already exist and that direct exclusive creation is not atomic publication; a concurrent reader may observe a partially written file before write/sync completes. These limitations must remain visible unless a separately approved implementation change resolves them.

## 5. Phase 6 work plan and exit criteria

1. [COMPLETED — PR #148] Reconcile the package/export schema with separate Web and APK artifact types, artifact versions, source digests, and file ownership.
2. [COMPLETED — user-executed evidence, recorded in `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`] Trace the Web artifact from approved manifest through generation, build, tests, delivery, export, and read-back.
3. Trace the APK artifact from approved manifest through Android compile/build/run/package/version, then define how the APK bytes are safely incorporated into a separately typed delivery artifact and exported without confusing it with Web output.
4. Add focused regression tests for artifact typing, version/provenance binding, digest validation, tamper detection, wrong-artifact rejection, create-only permissions, and no-overwrite behavior.
5. Run the exact focused and full test commands; record commit SHA, Node version, counts, failures/skips, and exit codes.
6. [COMPLETED FOR WEB ONLY — `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`] Perform the real local Web export to the explicitly designated destination, reread it, and record file identity, size, content digest, and package digest. Android/APK export evidence remains outstanding.

**Phase 6 exit gate:** successful local export whose content and hashes can be independently reverified, with Web and APK preserved as distinct artifact types and no unauthorized overwrite.

## 6. Explicit exclusions

- No ZIP, cloud upload, external publication, or deployment is included.
- No release signing or APK re-build is implied by this audit.
- No pre-existing user files were overwritten or modified. The explicitly designated destination was checked for non-existence and then created by the authorized create-only Web export.
- No source code or test files were changed by the entry audit or the later Web demonstration.
- The bounded Web demonstration did execute project generation/build workflow, its ordinary and smart smoke tests, delivery-package creation, export, and read-back verification. No repository-wide test suite, CI workflow, browser test, Gradle build, APK field test, release signing, external publication, or deployment is claimed.


## 7. Real Web export verification — 2026-12-09

The user executed a bounded Web demo through the local Termux checkout. The workflow reported `requires_requirement_review`; the ordinary test and smart test both reported `passed`; the delivery report reported `ready`. The workflow status is preserved without upgrading it to `ready`, because no requirement-coverage input was supplied.

The exporter returned `status: exported` for:

`/data/data/com.termux/files/home/ALI-QX-Delivery/package.json`

- Size: 82,115 bytes.
- Package digest: `sha256:561f980fe593e66c8c0e240fa8218a5c883b4ce92e123d3fd2cdd0e6cd75fec0`.
- File digest: `sha256:b99bcce2bdeb39cc36c082f30de99bf2d2d37deb97c314531119a4fca16ada86`.
- Read-back: `PASSED`; JSON parsed successfully, embedded package digest matched the in-memory package, and independently recomputed file SHA-256 matched the export receipt.

Detailed evidence and all associated report digests are recorded in `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`.

**Updated gap decision:** PH6-GAP-02 is closed for the real Web export/read-back requirement. Phase 6 overall remains **IN PROGRESS** because this execution did not stage, deliver, and export a real Android/APK artifact, and the complete Phase 6 exit gate must not be inferred from Web-only evidence.
