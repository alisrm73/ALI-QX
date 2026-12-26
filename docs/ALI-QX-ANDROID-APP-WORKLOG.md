# ALI-QX Android Phone App — Work Log

**Date:** 2026-12-17  
**Repository:** alisrm73/ALI-QX  
**Branch:** main  
**Baseline before this slice:** cebd3b1444f9922722414079d693057029de54b0

## Owner direction and gates

- Owner decision (2026-12-17): Android-first. The native Kotlin Android phone app is the active product target. The standalone Web edition is postponed, not retired; preserve its source, tests, design, documentation and Web Backend as a future resumption path.
- Retired Flutter QX Studio and closed Ali-App route remain retired.
- Preserve QX Core, Android backend, MCP, Web source, historical evidence and existing app foundation.
- No W1–W6 reruns until the accepted new app has built and the owner has downloaded it.
- No login/accounts, public release, paid service, public listener, install, or field test.
- Do not package or deliver the incomplete app shell as the product.

## Prior shell review

The earlier native Kotlin Activity was only a local project shell with a single-file editor and status cards. It did not connect the real language runtime. Its APK workflow was paused; the old shell files were preserved.

## Slice B — Embedded QX language runtime and local workbench UI

**Commits:**
- c196a95a15aa79df8140f9e84c1da08d21d56d02 — add browser-compatible runtime asset synchronization and smoke test.
- 5e98b58474026c80b9a3b4c155c54041bc8458ca — add local engineering workbench UI.

**Implemented in source:**
- Added a deterministic allowlist-based synchronizer that packages the exact QX Core modules required by Lexer, Parser, Semantic Analyzer, QIR, and VM from engine/qx-core/src into Android app assets at build time.
- The synchronizer records the exact source commit in engine-manifest.json and fails closed if an unexpected Node-only import appears in the embedded module set.
- Added a browser-compatible synchronous SHA-256 adapter for the UI component registry's existing node:crypto dependency. The canonical QX Core source is not forked or edited.
- Added a runtime smoke test that compares the adapter's SHA-256 output to Node crypto and executes a QX arithmetic fixture through Lexer → Parser → Semantic Analyzer → QIR Validator → VM.
- Added an Arabic RTL light engineering workbench UI with the approved ALI-QX palette and phone-first navigation.
- Added actual UI actions for creating/listing/opening/saving a local project and analyzing/running its main.qx source through the real embedded QX Core modules.
- Added explicit host-only/unconnected states for Android Build Host, project smart tests, diagnostics/repair host workflows, delivery, MCP and Termux. No fake buttons or success states are shown for these.

**Files added:**
- applications/ali-qx-android/engine-compat/browser-crypto.js
- applications/ali-qx-android/scripts/sync-qx-core-assets.mjs
- applications/ali-qx-android/scripts/test-browser-runtime.mjs
- applications/ali-qx-android/app/src/main/assets/index.html
- applications/ali-qx-android/app/src/main/assets/styles.css
- applications/ali-qx-android/app/src/main/assets/app.js
- .github/workflows/ali-qx-android-workbench-checks.yml

**Files changed:**
- applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt
- applications/ali-qx-android/app/build.gradle.kts
- this work log

**Security/compatibility design:**
- Android WebView loads only bundled assets from the fixed https://appassets.androidplatform.net/assets/ origin through an allowlisting WebViewClient.
- External navigation and non-local requests are blocked; WebView file/content access, DOM storage, mixed content, popups and multiple windows are disabled.
- The Android app manifest still has no INTERNET permission.
- A narrow JavaScript bridge exposes only project list/create/read/save methods backed by the existing private app-sandbox ProjectStore.
- QX VM runs without host filesystem or network adapters.
- The Android app UI is a bundled local native-app surface; it does not modify or resume the separate Web edition.

**Not yet implemented/connected:**
- Multi-file project tree, tabs, rename/archive/delete, backup import/export and full revision browser.
- QX syntax highlighting/autocomplete.
- Project model/workspace and smart test runner integration (Node host-only APIs).
- Diagnostics, repair proposal/approval/execution lifecycle.
- Build planning/orchestration and Android Build Host / Termux provider lifecycle.
- MCP local discovery/handshake and provider operations.
- Artifact delivery and full end-to-end test evidence.
- APK packaging, signature/zipalign verification, download, install or device testing.

**Tests at time of writing:**
- Runtime smoke test is authored but not yet executed.
- Android Kotlin compilation is configured in the new checks workflow but has not yet run.
- No APK has been produced.
- W1–W6 remain unrun by design.

**Next step:** run the new focused workflow. Fix only concrete runtime/compile failures, then extend the local workspace to multiple files and implement the remaining capability adapters in vertical slices. Do not re-enable the APK packaging workflow until the approved feature set and UI integration are complete.


## Build portability correction — 2026-12-17

The Android app must not require Node.js as an installed build tool. The canonical Gradle task now copies the allowlisted QX Core ES modules directly from the repository into Android assets and applies only the reviewed crypto-import adapter. It records GITHUB_SHA in CI, or the local Git HEAD when building locally. Node.js remains used only by the CI smoke-test scripts, not by the APK build itself.

The first focused CI attempt on commit 2c3c668a47f6e43d3d7460088e9eb53c46e0155d stopped at Android SDK setup because the unpinned setup-android action attempted to install a removed legacy tools package. No runtime or Kotlin compile test ran in that attempt. The workflow now uses the same pinned Android SDK setup action and SDK package versions already used by the repository's established Android Build Host workflow.

No APK was packaged. The new workflow remains compile/runtime validation only.


## Native presentation boundary correction — 2026-12-17

The installed application presentation remains native Android Views in Kotlin. The bundled WebView is now a hidden, 1×1 local JavaScript runtime host only; it does not render the workbench UI and is not a wrapper around the postponed Web edition. The new runtime page exposes only QX analyze/run calls to the native Activity. The previously authored HTML/CSS workbench preview files remain preserved as inert assets; the native Activity does not load or render them. The hidden runtime loads only runtime.html and runtime.js.

The visible native Activity now uses the agreed light ALI-QX palette, Arabic RTL layout, project navigation, local editor, analysis/run controls, and dedicated status pages. QX Core operations are invoked from the hidden local runtime and their actual results are displayed in native Android views.

This is still an implementation slice, not a complete product or APK release. Multi-file workspace, host-only services, project tests/repair/delivery, MCP/Termux, and end-to-end evidence remain open.


## Gradle asset-source compatibility fix — 2026-12-17

The focused workbench check on commit `c574be1618e03cc755b8be83d1313ca7942070a2` reached the Gradle asset synchronization task and failed during Kotlin DSL configuration: `sourceSets["main"].assets.exclude(...)` is not supported by the active Android Gradle Plugin API. The failure occurred before the runtime smoke test and Kotlin compilation, so neither test result is available from that run.

Removed only the unsupported exclusion call in commit `71004e5b8f2e027cf2062538c1409662562e140e`. Preview HTML/CSS/JS files remain preserved and are not loaded by the native Activity; the runtime host explicitly loads `runtime.html`. A fresh focused workflow run is expected from this commit. No APK was packaged.


## Android Workbench verification result — 2026-12-17

Focused workflow run **50060286422** completed successfully on source commit `71004e5b8f2e027cf2062538c1409662562e140e` (workflow: `ALI-QX Android Workbench Checks`).

Verified steps:
- Java 21, Gradle 9.9.4 and Android SDK setup.
- Pinned SDK platform/build-tools installation.
- Gradle synchronization of all 17 declared QX Core browser-runtime modules.
- Browser runtime smoke assertions: SHA-256 adapter parity, Lexer, Parser, semantic analysis, QIR validation, VM arithmetic execution, and UI registry bootstrap.
- Embedded UI JavaScript syntax check.
- Android host Kotlin compilation (`:app:compileDebugKotlin`).

Result: **all workflow steps passed**. Kotlin compilation emitted deprecation warnings for `statusBarColor`, `navigationBarColor`, and WebView `databaseEnabled`; Gradle also reported deprecated features that may be incompatible with Gradle 10. These are warnings, not test failures, and remain follow-up cleanup items.

No APK was packaged by this workflow; artifact list is empty. The dedicated Android Build Host APK workflow and generated-project backend compile workflow have definitions in the repository, but no runs for them were present in the recent Actions history inspected. No device install or field test occurred.

The run tested source commit `71004e5...`; the subsequent work-log-only commit does not change app source. Do not infer APK readiness from this compile-only success.

## Native runtime bridge API coverage — 2026-12-17

Added focused assertions to `applications/ali-qx-android/scripts/test-browser-runtime.mjs` for the exact JavaScript bridge consumed by the native Android Activity:
- Runtime bridge initialization and `QXEngineReady`.
- Presence of `analyze()` and `run()`.
- Valid analysis status and expected global count.
- End-to-end execution through the bridge with expected result `9`.
- Rejection of non-text input and source exceeding 100,000 characters.

**Commit:** `54757aab2936c50b56e481b4a7871e1cedb0604d`.

**Verification:** Android Workbench Checks run **50063368920** completed successfully on this commit. Logs explicitly show:
- `syncQxCoreAssets` succeeded.
- Browser-compatible runtime test passed, including the new native bridge assertions.
- Embedded UI JavaScript syntax check passed.
- `:app:compileDebugKotlin` completed with `BUILD SUCCESSFUL`.

The same push also triggered Web Persistence Tests run **50063368681**, which completed successfully.

**Warnings unchanged:** deprecated Android status/navigation bar color setters and WebView `databaseEnabled`; Gradle reports deprecated features that may be incompatible with Gradle 10.

**Boundary:** this remains runtime + Kotlin compile validation only. No APK packaging, signing, zipalign, download, install, or device/field test was performed. The W1–W6 device-validation gate remains closed until the accepted APK is downloaded by the owner.

## Local project revision browser — 2026-12-17

**Implementation on `main`:**
- Added a typed local revision record and read-only `ProjectStore.listRevisions()` / `readRevision()` operations for the existing per-project `revisions/` snapshots.
- Revision enumeration accepts only timestamp + UUID `.qx` filenames, regular files, and direct children of the project revisions directory.
- Revision reads validate the project UUID, reject a symbolic-link revisions directory and symbolic-link revision file before canonical-path checks, and enforce the existing 2 MiB source-file bound.
- Added an editor entry to open the revision history and preview a selected prior `main.qx` snapshot. Preview is read-only and is truncated to 20,000 characters for UI safety. No restore/overwrite action was added.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- this work log

**Verification:** Android Workbench Checks run **50064142534** completed successfully on commit `a9f3eaeaa4c1477e6738f5dde64033ac74c332c4`:
- QX Core asset synchronization passed.
- Browser-compatible QX runtime smoke passed.
- Native runtime bridge API assertions passed.
- Embedded UI JavaScript syntax check passed.
- Android host Kotlin compilation passed (`BUILD SUCCESSFUL`).
Web Persistence Tests run **50064143268** also completed successfully. These workflows verify compilation and existing runtime checks; they do not execute Android UI/device interactions or directly exercise revision storage behavior on a device.

**Warnings:** existing Android API deprecations and Gradle 10 compatibility warnings remain; no new failure was reported.

**Install/build state:** no APK packaging, signing, zipalign, download, installation, device interaction, or field testing. W1–W6 remain deferred until the owner downloads the accepted APK. No paid dependency/service or new external permission was introduced.

## Local project rename — 2026-12-17

**Implementation on `main`:**
- Added `ProjectStore.renameProject()`, validating the trimmed project title (1–80 characters) and updating only the existing manifest through the established temporary-file + fsync + atomic-move write path.
- Added a project-card rename action with the current title prefilled. The confirmation action updates the active project reference when applicable.
- Rename preserves the project UUID, source file, and revision directory. No project deletion or archive behavior was introduced.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- this work log

**Verification status:** Android Workbench Checks run **50064528099** was created for commit `11bc082908997cd6f01492e6425f00d88efa6c50` and was still pending at the time of this entry. Do not mark rename compilation verified until that run completes. The prior successful run 50064142534 covered the revision-browser implementation, not this later rename change.

**Install/build state:** no APK packaging, signing, installation, device interaction, or field testing.

## Native multi-file QX workspace — 2026-12-17

**Implementation on `main`:**
- Extended the private Android project store with a bounded multi-file workspace for root-level `.qx` files (maximum 100 files; maximum 2,000,000 UTF-8 bytes per file).
- Added safe file listing, create-without-overwrite, bounded read, and atomic save operations. File names are restricted to a simple ASCII `.qx` name; path separators and nested paths are not accepted in this slice.
- Additional files receive per-file timestamped snapshots under their own revision directory. The existing `main.qx` revision format and behavior remain unchanged.
- Connected the native editor to list, create, open, save and preview revisions for project files.
- Added an explicit unsaved-change decision before switching files or creating another file: save and continue, discard changes, or cancel.
- No file delete, rename, move, import/export, nested folder, or revision restore action was introduced.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/README.md`
- this work log

**Commits:**
- `d20f3cd12f6059121927418dad03ba94083bdae3` — multi-file storage APIs.
- `99105c687e72756eab9c47a5420791299b9d4c84` — native editor integration.
- `fe968a19c4b1c8b6def495b08e04dfeea6f6ed55` — README update.

**Verification status:** no workflow run was returned for source commit `99105c687e72756eab9c47a5420791299b9d4c84` when queried. Therefore Kotlin compilation and runtime checks for this slice are **pending / not verified**. No local-device UI test was run.

**Install/build state:** no APK packaging, signing, zipalign, download, install, or field test. No dependency, permission, paid service, or external host was added.

**Next within the same application scope:** obtain compile/runtime verification for this workspace slice, correct any concrete failures, then continue integrating the next existing app capability. Do not start APK packaging or W1–W6 here.

## Native editor tab strip — 2026-12-17

**Implementation on `main`:**
- Replaced the full-width vertical file list in the native QX editor with a horizontally scrollable RTL tab strip.
- The active file is visually distinguished; selecting another file continues to use the existing unsaved-change confirmation and safe file-open path.
- This is a presentation improvement to the already implemented root-level multi-file workspace; it adds no new file permissions, dependencies, or external services.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/README.md`
- this work log

**Commits:**
- `ee9c32f4f80ad439cdee4390ad4911b54ec1bb24` — native editor tabs.
- `f303b5fca7183ea18c9559705031245a5f294c3f` — README update.

**Verification:** Android Workbench compile/runtime workflow for the tab-strip change has not yet returned a run at the time of this entry. Earlier multi-file storage/editor integration passed on `99105c687e72756eab9c47a5420791299b9d4c84`, run `50066576649`; that result does not substitute for checking this newer presentation commit.

**APK/device state:** no APK packaging or device installation; no on-device UI test.

**Next action within application scope:** verify the tab-strip commit on CI, then continue improving the native Workspace and editor integration only.

## Native structured diagnostics integration — 2026-12-17

**Implementation on `main`:**
- Replaced the diagnostics placeholder with a native view backed by the actual `lastAnalysis` result returned by the embedded QX runtime.
- Displays compilation/runtime status, token count, semantic diagnostic count, QIR diagnostic count, error code/message, and line/column when supplied by the engine.
- Displays semantic and QIR diagnostics individually, plus QIR summary metadata when available.
- Added a direct diagnostics action beside Analyze and Run in the editor.
- The view explicitly shows an empty state when no analysis has been run; it does not fabricate results or run hidden tests.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/README.md`
- this work log

**Commits:**
- `029134b6de6fba4ca796a3231cdc99abd6b6344e` — structured diagnostics view.
- `dc0be88cf8db2699d6a8d4ee5b53c78597dec345` — editor diagnostics shortcut.
- `cf119e5cbaac01198905c4a1409386a555ac0db1` — README update.

**Verification status:** the latest commits have not yet returned an Android Workbench run at the time of this entry. Compilation and runtime checks are pending; no success is claimed for this diagnostics change.

**APK/device state:** no APK packaging, signing, download, installation, or field test.

**Next action within the same app scope:** verify this native diagnostics integration, resolve any concrete compile/runtime failures, then continue wiring the remaining existing ALI-QX app capabilities.

## Live Language Lab and QIR result views — 2026-12-17

**Implementation on `main`:**
- Reworked Language Lab to consume the latest real `lastAnalysis` result rather than showing static connected labels alone.
- Displays the actual token count, semantic diagnostic count, QIR diagnostic count, compilation status, and summary metadata when available.
- Reworked QIR & Runtime to reflect whether a QIR unit actually exists, whether its validator reported diagnostics, and whether VM execution has completed.
- Shows the real QIR unit only when returned by the engine; empty states direct the owner to analyze a source file first.
- Added direct navigation between Language Lab, QIR, diagnostics, and the editor.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/README.md`
- this work log

**Commits:**
- `95197a4b8b48eb3e936a00f3a44ece9b09a64d44` — live Language Lab and QIR views.
- `5e2d66cd4d1bca8e296e36390f1eec32c8bcc5a6` — README update.

**Verification status:** Android Workbench verification for this new UI change is pending; no success is claimed yet.

**APK/device state:** no APK packaging, signing, download, installation, or field test.

**Next action within the same app scope:** verify the Language Lab/QIR UI compilation, correct any concrete failure, then continue connecting existing native app capabilities.


## Native editor live status — 2026-12-17

**Implementation on `main`:**
- Added a live saved/unsaved indicator below the QX editor.
- Displays current line and column at the latest text edit, plus live line and character counts.
- Marks the previous analysis as stale when the source changes, so the UI does not imply that old diagnostics describe the edited source.
- Refreshes the saved state after a successful save or save-before-switch operation.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/README.md`
- this work log

**Commit:** `d950a501fa750df0688292113a2f3258733c6c65` — native editor live status.

**Verification:** Android Workbench compile/runtime check has been requested by the push-triggered workflow; its final result is pending. No APK packaging or device test.

**Install/build state:** no APK packaged, signed, downloaded, or installed. No dependencies, permissions, paid services, or external hosts added.

**Next step:** verify the exact commit in Android Workbench, then continue within the native application scope.

## Owner-directed first native phone APK — 2026-12-17

**Decision clarified by owner:** build a first installable APK from the current native app on `main` now, use it as the phone baseline, then continue connecting and activating the remaining existing features in later app updates. Do not wait for every planned capability before producing this first APK.

**Implemented:**
- Added `.github/workflows/ali-qx-native-phone-apk.yml` at commit `6c944e08f2c77f2135f60ac4b162505b0d0cc2c6`.
- Workflow builds `:app:assembleDebug` from `applications/ali-qx-android`, synchronizes QX Core via the existing Gradle preBuild task, verifies the APK with `apksigner` and `zipalign`, and uploads the APK plus SHA-256 record as GitHub Actions artifacts (7-day retention).
- No release signing secrets, paid services, publication, or automatic device installation are used.
- Package is the debug variant `com.ali.qx.debug`, version `1.1.0-debug`, versionCode 2. It is a first install/test build, not a production-signed release.
- README updated to document this workflow in commit `942eb2601f61eda7b93a8d70a82e16299a8bbbda`.

**Verification status:** the preceding native Android Workbench compile check passed on the current editor source. The new APK packaging workflow has been added; its build result and artifacts are pending. No APK is claimed as built or downloadable until the workflow succeeds and its artifact is confirmed.

**Device state:** not installed on the owner's phone. Installation/launch requires the APK artifact to be downloaded and transferred/opened on the phone; no connected ADB path to the owner's handset is available in this session.

**Next step:** confirm the packaging workflow run, inspect signature/alignment results and artifact availability, then provide the APK artifact for phone installation. Continue feature activation after the owner confirms the app is installed and launches.

## Native APK packaging gate added to active Workbench checks — 2026-12-17

- Extended the existing, active `.github/workflows/ali-qx-android-workbench-checks.yml` to run `:app:assembleDebug` after the runtime and Kotlin compile gates.
- Added mandatory APK existence, Android debug-signature verification, ZIP alignment verification, SHA-256 recording, and 7-day GitHub artifact upload.
- Workflow definition commit: `4801e7791de3ffceb47194787291ee0a0286bd1f`.
- README clarification commit: `e3c6d37b375d4c13f6427411cf92d36b387b4888`.
- Existing run `50072291071` was created from the earlier workflow definition before this packaging step was added; it is still compiling Kotlin and does **not** package the APK. No APK artifact is available from that run.
- The updated packaging workflow has not yet returned a run ID. Therefore build, signature verification, artifact upload and phone installation remain pending—not claimed complete.
- No release signing, public release, paid service, or phone-side installation was performed.

## Native syntax highlighting and APK verification — 2026-12-17

**Implemented on `main`:**
- Exposed the real QX Core lexer through a bounded native runtime tokenization API; source over 100,000 characters is rejected with a structured limit error.
- Connected native editor syntax colors to actual lexer token types and exact source offsets; text and cursor position are preserved.
- Added an initial highlighting request when the editor opens, including when QX runtime was already ready before navigation to the editor.
- Fixed the dedicated native APK workflow artifact paths to use the GitHub runner temporary-directory expression. The first workflow run had built and verified the APK but failed only at artifact upload because its path was passed literally.

**Commits:**
- `61fe796f114d32547e53aac1d0e6d5a3fd1a2504` — bounded QX runtime tokenization API.
- `050237f524157e01a140007ce10aa74be0e68229` — native lexer-driven highlighting.
- `f08a282c76d61fb7a11c5ed5afb749c49284a59e` — runtime tokenization smoke coverage.
- `e9bb56a40296a95cf0eb6b539d5507b3a15b62e1` — README connected-feature update.
- `c1eb3759aedeef54fa6344fffaf56e19e3649e19` — initial editor highlighting on open.
- `04f316961a82b222777880362dc4c30462045002` — dedicated APK artifact upload path correction.

**Verification completed:**
- Android Workbench run `50075140066` on application-source commit `c1eb3759aedeef54fa6344fffaf56e19e3649e19`: SUCCESS. QX Core synchronization, browser runtime smoke, embedded JavaScript syntax, Kotlin compile, APK packaging, debug signature verification, ZIP alignment, and both artifact uploads passed.
- Web Persistence run `50075156818` on current workflow-fix commit `04f316961a82b222777880362dc4c30462045002`: SUCCESS.
- APK artifact `17127016474`, extracted and locally checksum-checked: 1,041,356 bytes; SHA-256 `80eebe2b4e7454af9f079efd17c8549cf324ac0ef088ad65fad90c6d5afc96b9`. Package `com.ali.qx.debug`, version `1.1.0-debug` (versionCode 2), Android debug certificate. This is a debug test build, not a production release.
- Dedicated workflow run `50075156956` on current `main` commit `04f316961a82b222777880362dc4c30462045002`: SUCCESS. Build, APK signature verification, ZIP alignment, APK artifact upload, and verification-record upload all passed. Artifact IDs: APK `17127670305`; verification `17126771839`.
- Current-main APK downloaded and checked against its verification record: 1,041,360 bytes; SHA-256 `809226494eb0430869f6a92426fdb10852ebfddd5c5af150173340cfc40af5b6`.

**Device/install state:** APK has been built and downloaded to the working session; it has not been installed or launched on the owner's phone.

**Remaining native-app scope:** smart completion, nested folders and file operations, full revision restore, Workspace/Project Model APIs, project test runner, diagnostics/repair, local Build Host lifecycle, MCP provider operations, and full import/export remain unconnected. No fake-success states were added.

**Next action:** confirm the dedicated current-main APK workflow completes with artifact upload, then continue with the next real native-app capability without entering W1–W6 or field testing.

## Native QX command completion — 2026-12-17

**Implementation on `main`:**
- Added `engine/qx-core/src/completion.js`: deterministic local suggestions based on the canonical QX command/domain registry, declared command signatures, executable status, and lexer keyword catalog.
- Suggestions respond to domain and command prefixes, replace only the active prefix, and place the cursor at the useful insertion point.
- Disabled, unsigned, and non-statement-executable commands are excluded. Comments and argument-expression positions do not receive unrelated statement suggestions.
- Exposed the API as `window.QXEngine.complete(source, cursor)` and added native editor suggestion chips. Selecting a suggestion inserts text at the cursor; no AI model, network request, external service, or paid dependency is used.
- Added runtime tests for domain/prefix/keyword suggestions, cursor ranges, expression/comment suppression, disabled commands, and input bounds.
- Added `completion.js` to both the standalone sync allowlist and the actual Gradle asset-sync allowlist.

**Files changed:** QX Core completion module and exports, lexer keyword catalog export, native runtime bridge, Android Gradle module allowlist, sync script allowlist, browser runtime tests, native `MainActivity.kt`, and Android app README.

**Verification history:**
- First Android Workbench run `50076725131` failed at the browser runtime smoke step because the Gradle task's separate embedded-module allowlist still contained 17 modules and omitted `completion.js`. The failure was inspected; no successful result was claimed.
- Corrected the actual `app/build.gradle.kts` allowlist to include `completion.js`; the script allowlist and expected manifest count are also 18.
- Android Workbench run `50077214571` on application commit `644731a2ca2a7876fd59161c3b47d021733744d7`: SUCCESS. QX asset synchronization (18 modules), browser runtime completion tests, embedded JavaScript syntax, Kotlin compile, Debug APK packaging, signature verification, ZIP alignment, and APK plus verification-record uploads all passed.
- Dedicated native APK run `50077214527`: SUCCESS; APK build, signature/alignment verification, and both artifact uploads passed. Web Persistence run `50077214568`: SUCCESS.
- Current completion APK artifact from the Workbench run: `17127188180`; verification artifact `17128227428`. Downloaded APK is 1,046,290 bytes and its SHA-256 was independently checked against the verification record: `929bcdfedac75373f2e1cfc67e51b059866878f0e573beaf2c3a866dc1ec0648`. Package `com.ali.qx.debug`, version `1.1.0-debug` (versionCode 2), Android debug certificate; ZIP alignment PASS.

**Remaining limitation:** suggestions currently cover enabled executable command/domain prefixes and lexer keywords. Parameter values, variable names, and full geometric-symbol/LSP suggestions remain pending.

**Next action:** wait for the exact current-main runtime smoke, Kotlin compile, APK packaging, signature/alignment checks and artifact upload before treating completion as active and verified.


## Current-main command completion and native APK verification — 2026-12-17

**Source commit:** `a016b17a57f723f8fff51ee224ea337c3004875c` on `main`.

**Verification completed:**
- Android Workbench run `50078240182`: SUCCESS. All job steps completed, including Gradle QX Core asset synchronization, browser-compatible runtime tests, embedded UI JavaScript syntax check, Kotlin compilation, Debug APK packaging, APK staging, and both artifact uploads.
- Dedicated native APK run `50078240174`: SUCCESS. Native Debug APK build, signature verification, ZIP alignment, and artifact uploads all completed.
- Workbench artifact `17127654193`; verification artifact `17127074224`.
- Dedicated APK artifact `17127947359`; verification artifact `17127429844`.
- APK log confirms `assets/qx-core/completion.js` is present in the packaged APK.
- APK package: `com.ali.qx.debug`; version `1.1.0-debug`, versionCode 2; Android Debug certificate. Signature verification: PASS. Zipalign: PASS.
- Downloaded Workbench artifact `17127654193` into the working session and extracted it. APK size: 1,047,586 bytes. Independently calculated SHA-256: `218e1a718c9fef7cd5dfaecb2ab78eefc2257ced5e0f5e79562c7a1c332a3da3`, matching the workflow verification log.
- The build is a debug/test APK, not a production-signed release.

**Completion feature status:** the deterministic local command/domain/keyword completion slice is now verified through runtime tests, Kotlin compilation, packaging, and APK contents on current `main`. Parameter/value, variable-name, and full geometric-symbol completion remain unimplemented.

**Device state:** APK is downloaded and verified in the working session; it has not been installed or launched on the owner's phone. No device or field test was performed.

**No-go boundaries respected:** no release signing, publishing, paid service, external network permission, automatic phone installation, or W1–W6 execution.

**Next step:** continue the next existing native ALI-QX capability in a separate bounded implementation slice; do not mark the entire application complete based on this APK.

## W2 StrongBox diagnostic and current-main APK verification — 2026-12-17

**Merged diagnostic clarification:**
- PR #258, `Clarify W2 StrongBox diagnostic result labels`, merged into `main`.
- Merge commit: `0573d586d11078207e784bd1ed14f0ee46e14a2d`.
- Scope: one Kotlin diagnostic file; clearer StrongBox success, TEE, and software labels. No key lifecycle, security policy, TPM, manifest, or dependency changes.

**Owner-reported physical-device result (after the updated diagnostic UI was shown):**
- Device context shown in the app: Android 13 / API 33.
- Ordinary Android Keystore key: `TEE — بيئة تنفيذ موثوقة`.
- StrongBox result displayed: `عتاد أمني مخصص`.
- This displayed result is recorded as an owner-provided device observation and indicates the diagnostic reported the StrongBox security level. It is not an independently captured device log.
- The app's warning remains applicable: this key-protection check does not prove a monotonic counter or anti-rollback protection.

**Post-merge current-main verification:**
- Source branch: `main`; source commit: `0573d586d11078207e784bd1ed14f0ee46e14a2d`.
- Native APK workflow run `50104432164` (#32): SUCCESS. Build, APK signature verification, ZIP alignment, APK upload, and verification-record upload all completed successfully.
- Android Workbench run `50104431669` (#65): SUCCESS. Android host compilation, Debug APK build, staging, and artifact uploads all completed successfully.
- Web Persistence run `50104431619` (#319): SUCCESS.
- APK artifact: `ALI-QX-Native-Phone-Debug-APK`, ID `17139257333`, size 1,041,030 bytes, SHA-256 `13536120583b7b709210bb6187da01bba1737513b2d2f9b8f3090cdf858a53df`.
- Verification artifact: `ALI-QX-Native-Phone-APK-Verification`, ID `17139297370`, SHA-256 `6fad53fec69b81b48dbeb1b8a3f6dd1f2ada1090a6a83b74817951ae71d2a242`.
- Both artifacts expire 2026-12-24. They are GitHub Actions ZIP artifacts; the APK must be extracted from the downloaded ZIP.

**Install state and limits:**
- Build and CI verification are complete. The current-main APK has not been confirmed installed or launched on the owner's phone in this session.
- The StrongBox text above is the owner's supplied screen result; no fresh independent device log was collected after this build.
- TPM / monotonic anti-rollback anchor remains **design-only, not implemented**. No TPM provisioning, counter, or rollback prevention is claimed.

**Decision / next step:**
- W2 diagnostic implementation and current-main CI/APK packaging gates are verified.
- Keep the physical-device install/launch confirmation separate from CI success. Do not proceed to TPM implementation or another phase without separate owner authorization.

## Owner-confirmed APK installation and launch — 2026-12-17

**Owner confirmation:** the owner explicitly confirmed in conversation that the application has been installed on the phone and is working ("ثبتنا التطبيق وشغال").

**Evidence classification and limits:**
- This is an owner-reported installation/working-state confirmation, not an independently collected ADB/device log.
- It confirms installation and that the app launches/works at the level reported by the owner; it does not claim a full functional acceptance test of every screen or capability.
- The CI build, debug-signature, ZIP-alignment, and artifact-upload results remain the separate automated evidence recorded in the W2 section above.
- The StrongBox/TEE screen observation remains separately classified as owner-provided device output. No new StrongBox test or anti-rollback test is implied by this installation confirmation.
- TPM / monotonic anti-rollback remains design-only and not implemented.

**Decision:** record the current-main debug APK as owner-confirmed installed and working. W2 implementation and CI gates remain verified; broader application completion and unimplemented capabilities are not inferred from this confirmation. No transition to W3 or TPM implementation is authorized by this entry.


## Phase 1 — Safe nested project storage foundation — 2026-12-17

**Owner authorization:** approved the first storage phase and JUnit 4.13.2 as the only new test dependency. Work is isolated on `feat/android-project-nested-storage-tests`, based on `main` commit `7a2ba605ad6ce14a285c5cea6f65db5696842681`. The `main` branch has not been changed.

**Implemented on the review branch:**
- Extended `ProjectStore` to accept safe relative `.qx` paths inside projects and recursively list project files.
- Added safe nested directory creation, rejecting absolute paths, traversal segments, backslashes, invalid names, and symbolic links in traversed path components.
- Preserved the existing project directory format, `main.qx`, and legacy revision layout for root-level files.
- Stored nested-file revisions under a path-specific revision namespace so files with the same basename in different folders cannot share history.
- Kept the existing 100-project-file and 2,000,000-byte limits; byte limits are checked using UTF-8 encoded size.
- Added JUnit 4.13.2 as the sole new dependency and authored eight local unit tests covering legacy project continuity, nested read/write/list, revision separation, path traversal, overwrite prevention, symbolic links, file/byte limits, and main-source revisions.
- Added the JUnit task to Android Workbench checks. APK packaging/signing/artifact steps are explicitly skipped for pull-request events; the existing main-branch APK workflow remains unchanged.

**Files changed:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/build.gradle.kts`
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/ProjectStoreTest.java` (new)
- `.github/workflows/ali-qx-android-workbench-checks.yml`

**Verification:** tests have been authored but have **not yet run**. No compile, unit-test, runtime, or CI success is claimed at this point. A pull request will run the compile and unit-test gates without packaging an APK.

**APK/device/install state:** no APK build, signing, artifact upload, installation, or device test was initiated by this phase. Existing installed application state was not changed.

**Decision / next step:** open a review-only PR from this branch, inspect Android Workbench compile and JUnit results, fix only evidenced failures, then present the full diff and test report for owner review. Do not merge or proceed to the next phase without explicit approval.


### Phase 1 verification follow-up — 2026-12-18

- Android Workbench run **50151865718** completed with failure. QX Core synchronization, browser-runtime verification, JavaScript syntax check, and Kotlin compilation passed. The JUnit task ran and reported **8 tests completed, 8 failed** with `RuntimeException`; APK packaging and artifact upload were skipped as intended for a pull request.
- The available Actions log exposed only the exception type and test source lines, not the nested exception message. The failure is therefore recorded without asserting a more specific root cause.
- Follow-up changes on the same review branch add a file-root constructor for isolated storage tests and remove the Android framework `JSONObject` dependency from project-manifest read/write, retaining the existing JSON field names and layout. JSON string escaping/unescaping is handled locally so plain JVM tests do not need an additional library.
- These follow-up changes have **not yet been verified by a subsequent CI run**. The branch remains unmerged; no APK was built or installed. Do not treat the initial failed run as a passing storage test result.


## Phase 1 hardening follow-up — 2026-12-18

**Owner authorization:** approved remediation of the review findings on PR #263 only. No merge, APK build/install, or Phase 2 work is authorized.

**Implemented on the review branch:**
- Replaced regex-based manifest field extraction with a strict dependency-free recursive JSON reader. It validates nested objects/arrays, handles escaped strings and unknown metadata, rejects duplicate keys, malformed structures/strings/escapes, invalid numbers, and trailing content. Existing manifest field names and schemaVersion remain unchanged.
- Prevented saving over a pre-existing oversized file from creating an oversized revision that could not later be restored; current content is checked before archival for both nested files and `main.qx`.
- Applied the 16-directory depth limit to file-path validation and recursive file listing, not only directory creation.
- Expanded JVM storage tests from 8 to 13: added a legacy-format manifest fixture with escaped text and a nested decoy key, malformed-manifest fail-closed behavior, depth-limit enforcement across file operations, nested revision restore preserving the pre-restore current content, and safe rejection of oversized pre-existing files.
- Added a CI summary and 7-day artifact upload for the JUnit XML reports so the exact test count, names, and pass/fail totals are visible for review runs.

**Changed files:** ProjectStore.kt; ProjectStoreTest.java; ali-qx-android-workbench-checks.yml; this work log.

**Verification status:** remediation commits are on the review branch. The updated Kotlin source, test suite, workflow syntax, and JUnit results still require a fresh CI run. No successful result is claimed until the new run completes and its detailed XML report is inspected.

**Repository/install state:** main remains unchanged; PR #263 remains review-only. No APK was built or installed by this follow-up.

**Next step:** inspect the exact branch diff, trigger/inspect Android Workbench CI, verify Kotlin compilation and all 13 JUnit cases plus the XML summary, then perform a final storage-safety review. Phase 2 remains blocked pending owner review and separate approval.


### Final acceptance review remediation — 2026-12-18

- Independent acceptance review found that `projectDirectory` canonicalized a project-ID path before checking whether the original path was a symbolic link. Because canonicalization follows links, a UUID-named alias could resolve to another project directory and bypass project isolation.
- Fixed the order of validation: reject a symbolic link on the unresolved project path first, then canonicalize and verify that the resolved directory is an immediate child of the projects root.
- Added a regression test that creates a UUID-named symbolic alias to a real project and verifies that reading, renaming, and directory creation through the alias are rejected; the real project content remains unchanged and the alias is not listed as a project.
- Test suite now contains 14 tests. Fresh CI verification is pending; no acceptance or merge is claimed until the new run passes and its JUnit report is inspected.
- Changes remain limited to PR #263's review branch. `main` is unchanged. No APK build/install and no Phase 2 work.


## Phase 2 — Nested project file tree UI — 2026-12-18

**Owner authorization:** approved implementation of Phase 2 on a separate branch. Work is isolated on `feat/android-project-file-tree-phase-2`, created from the current `main`. No changes were made to `main`.

**Implemented on the review branch:**
- Added a safe project-entry listing API that includes nested directories (including empty directories) and QX files while excluding the private revisions directory, symbolic links, invalid names, and paths deeper than the existing limit.
- Added a deterministic tree model that groups validated project-relative entries into directory and file nodes.
- Replaced the editor's horizontal file tabs with an expandable RTL tree. The active file is highlighted; opening a nested file expands its parent folders and selects its containing directory.
- Added folder-aware file creation and nested directory creation. Both actions use the existing storage validation and never overwrite an existing file or follow symbolic links.
- Kept the existing unsaved-change confirmation before opening another file or creating a file/folder. Save failure prevents the requested navigation or creation from continuing.
- Added a JVM test covering empty folders, nested files, and tree hierarchy.

**Changed files:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectTree.kt` (new)
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/ProjectStoreTest.java`

**Verification status:** implementation and test source are committed to the review branch. The expanded JVM suite is expected to contain 15 tests, but no fresh compile or test result has yet been received. CI verification is pending; no passing result is claimed.

**APK/device/install state:** no APK build, signing, artifact upload, installation, or device test was initiated for Phase 2.

**Scope boundaries:** file deletion, move, rename, paid dependencies, external services, W3, and APK installation remain out of scope. `main` remains unchanged. Do not merge until the owner reviews the complete diff and CI results.


## Phase 3 — Safe project file and folder management — 2026-12-18

**Owner authorization:** the owner approved the defined Phase 3 scope after Phase 2 was merged. Implementation is isolated on `feat/android-project-file-management-phase-3`, based on merged `main` commit `4d4718756e08f39a01058b5870acc567de6f4d3f`. No changes were made to `main`.

**Implemented on the review branch (CI verification pending):**
- Added storage operations to rename/move project files and directories within the private project root. Destination collisions are rejected; parent directories must already exist; absolute paths, traversal, symbolic links, invalid names and excessive path depth are rejected.
- Preserved per-file revision history when a file is renamed/moved, and moved a directory's entire nested revision subtree with it.
- Added recoverable trash for project files/directories. The item and its matching revision data are moved into the app-private project trash; restore returns them to the original path only if that path is free. No permanent-delete or bulk-cleanup action exists.
- Protected the canonical root `main.qx` from rename, move and trash operations.
- Added recursive preflight checks for directory moves/trash so symbolic links, unexpected file types, invalid descendants and paths that would exceed the allowed depth/length cause the operation to fail before the directory is moved.
- Added native tree-row actions for rename, move and recoverable trash, plus a trash restore dialog.
- Added a file-operation-specific unsaved-change gate: save successfully or cancel. These actions do not offer a discard path.
- Added nine JVM tests for file move/history preservation, directory move/nested history preservation, file and directory trash/restore, collision and main-file protection, traversal/descendant guards, symbolic-link descendants, revision-storage symlink redirection, and trash-root symlink rejection.

**Changed files:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/ProjectStoreTest.java`
- `applications/ali-qx-android/README.md`
- this work log

**Implementation commits on the review branch:**
- `de41e768f2a99f6742e1a06e81e2cc751de351ed` — safe file operations and recoverable trash.
- `625f921a309c6ba013de619fbc2f229199853088` — five storage regression tests.
- `af36461902a5ed67d6bc7f4f712e0dfd094354fc` — native tree management actions.
- `496854a26ab7dacd0df0c07d7ddc314dd241cc8c` and `218dd974bf25d98368bc594a30d31f8d301a5d3a` — revision-path symlink hardening and missing-path resolution correction.
- `6b6cc25292ae1945a9ad6ec42194dc23f9ad2863` — recursive descendant preflight for directory operations.
- `cb7bee8a398beeb2f6423e74e2c0768e40b64a35` — trash-root symlink validation.
- `26b169c74833392f747aa2d6bf43d9c6dec70910` — trash-root symlink regression test.
- `ddc1554ff45fdcd49170304f2b1c1cc7876e4097` — directory trash and descendant/revision symlink regression tests.
- `4b1f92fd026e3d4daedf1816497930feb7cc7cc3` — missing native UI handlers after the first compile failure.
- README and work-log documentation commits are separate.

**Verification status:** the new nine tests are authored, bringing the expected suite count from 15 to 24. First PR workflow run **50371082300** completed with failure at Kotlin compilation because the native UI action handlers had not been inserted; the exact unresolved references were `confirmEditorChangeForFileOperation`, `showProjectTrashDialog`, and `showProjectEntryActions`. QX Core synchronization and browser runtime/JavaScript checks passed. JUnit did not run because compilation failed; the report step consequently had no XML. The missing handlers were then added in commit `4b1f92fd026e3d4daedf1816497930feb7cc7cc3`. This is a confirmed code defect and correction, not a passing verification. PR workflow run **50371512983** passed Kotlin compilation, QX Core synchronization, browser-runtime checks, and JavaScript syntax validation. Its JUnit step could not resolve the already-approved `junit:junit:4.13.2` from Maven Central because the repository returned HTTP **429 Too Many Requests**; no JUnit tests ran and no XML report was produced. The failed Android job was explicitly re-queued for retry; its rerun is pending at this log update. This is an external dependency-fetch limit, not a test pass. The phase remains unaccepted until all 24 tests execute and pass. The PR workflow skips APK packaging and artifact delivery.

**APK/device/install state:** no APK build, signing, upload, download, installation, or device test was initiated by Phase 3. No new dependency, permission, paid service, or external provider was added.

**Decision / next step:** review the complete branch diff and CI results, correct only evidenced failures, then present the acceptance report. No merge to `main` without separate owner approval.


## Phase 4 — Safe per-file revision comparison — 2026-12-18

**Owner authorization:** the owner approved the Phase 4 scope and explicitly authorized implementation on a separate branch, based on main commit `46f132b9942f84cf664c02d6c3073cc8e115c5af`. Main remains unchanged.

**Implemented on the review branch:**
- Added a storage-level comparison read that validates both snapshot identifiers against the selected file's own revision history before returning either content. It rejects identical snapshots, foreign-file snapshots, invalid paths and unavailable revisions.
- Added a dependency-free line diff that reports additions and removals, normalizes CRLF/LF line endings, and enforces explicit input, line-count, matrix-size and rendered-output bounds. Oversized comparisons fail closed rather than allocating unbounded memory.
- Added native RTL history-dialog entry point to select two distinct snapshots and show their timestamps, byte sizes, added/removed counts and line-level changes. Comparison is read-only; existing preview and restore flows remain unchanged.
- Kept the existing unsaved-editor gate before opening comparison. No revision is modified or deleted by comparison.
- Added storage-isolation and diff regression tests, including foreign snapshot rejection, path traversal rejection, line changes, empty-file and line-ending semantics, safe-bound rejection and output-truncation reporting.

**Changed files:**
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/ProjectStore.kt`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/RevisionDiff.java` (new)
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/ProjectStoreTest.java`
- `applications/ali-qx-android/README.md`
- this work log

**Verification status:** all checks passed on the exact implementation/test head `8252f69fe1b5da1c5bc9de22a8f2d7b5f059610d`:
- Android Workbench run **50374388992** — QX Core synchronization, browser-compatible runtime, JavaScript syntax, Android Kotlin compilation and unit tests all succeeded.
- Android JUnit report: **31 tests; 0 failures; 0 errors; 0 skipped; 1 XML report**. The report includes all seven new Phase 4 regression tests.
- QX Phase 3 QIR run **50374389028**, Phase 4 VM run **50374389129**, Phase 5 browser run **50374389085**, and Web Persistence run **50374389514** — all succeeded.
- The PR workflow explicitly skipped APK assembly, signature/alignment verification and APK artifact upload. No APK was built, downloaded or installed.
- The successful checks apply to implementation/test head `8252f69...`; the following work-log-only commit records these results and does not change application code.

**APK/device/install state:** no APK build was requested separately, no APK was downloaded, and no installation or device test was performed for Phase 4.

**Cost/dependency/security:** no new dependency, paid service, permission, external service, or network access was added. No permanent deletion or bulk cleanup was introduced.

**Decision / next step:** implementation and verification are ready for owner review in draft PR #266. Keep `main` unchanged; no merge until the owner reviews the final diff and gives separate approval.


**Additional acceptance hardening — 2026-12-18:** before presenting Phase 4 for owner acceptance, two explicit regression cases were added: Arabic/Unicode text with interior blank lines, and read-only comparison of nested same-basename files proving the selected file's revision list and current content remain unchanged. The corresponding CI rerun is tracked separately below; do not treat these additions as verified until that run completes.


## Phase 4 post-merge acceptance remediation — 2026-12-18

**Owner authorization:** the owner approved a separate-branch repair of the Phase 4 acceptance findings only. This work is isolated on `fix/android-phase4-acceptance-and-apk-gates`, based on merged `main` commit `e72c9dd97e000fb0abd390a33382d15cdfdb0167`. No changes are made to `main`; no merge, APK download, or installation is authorized.

**Findings confirmed on main:**
- The empty/newline-terminated diff test passed a literal backslash-plus-`n` sequence instead of an actual newline, so its original name and assertion did not cover the claimed line-termination case.
- Both the Android Workbench workflow and the dedicated native APK workflow were configured to build and upload APKs automatically on pushes to `main`. The post-merge run confirmed that both workflows produced APK artifacts. This was contrary to the separate owner-approval gate.
- The Phase 4 section above still described PR #266 as draft/unmerged and did not record the successful merge commit.

**Remediation authored on the review branch:**
- Corrected the test input to a real newline-terminated string and strengthened the assertion to require the exact single added-line output, excluding a phantom trailing line.
- Removed APK assembly, signature/ZIP-alignment verification, and APK artifact upload from the routine Android Workbench verification workflow. It remains a compile/runtime/unit-test workflow.
- Changed the dedicated native APK workflow to manual `workflow_dispatch` only; ordinary pushes and pull requests cannot start APK packaging.
- Corrected the README to distinguish routine verification from the separately owner-approved manual APK workflow.
- Appended this work-log correction without rewriting the historical record above. Phase 4 was merged by PR #266 at `e72c9dd97e000fb0abd390a33382d15cdfdb0167`; its implementation/test head was `24130e5966ee647e53d50729660b694357dc340a`, with 31/31 Android JVM tests passing on the PR head.

**Post-merge Actions evidence:** push-triggered Workbench run `50378898461` and dedicated APK run `50378898520` both completed successfully and both executed APK packaging/verification/upload steps. This confirms artifacts were generated; it does not establish that they were downloaded or installed. No device action was performed in this remediation.

**Verification status:** the corrected test and workflow changes are authored on this branch. Fresh pull-request CI must confirm Kotlin compilation, all Android unit tests, workflow behavior, and the absence of APK packaging/artifact steps. No passing result is claimed until that run completes and is inspected.

**Files changed:** `ProjectStoreTest.java`, `ali-qx-android-workbench-checks.yml`, `ali-qx-native-phone-apk.yml`, `applications/ali-qx-android/README.md`, this work log.

**Decision / next step:** inspect the review diff and CI results. Keep `main` unchanged and do not merge or manually dispatch APK packaging without separate owner approval.


### APK workflow branch guard — 2026-12-18

**Owner authorization:** the owner approved only a branch restriction for manual APK packaging; no merge, APK build, download, or installation was authorized.

- Added a pre-check that fails unless the workflow dispatch ref is exactly `refs/heads/main`.
- Pinned the checkout step explicitly to `main`, so the packaging job cannot build the dispatcher's feature branch.
- Kept the workflow manual-only. This guard enforces the branch boundary; it does not technically enforce who is permitted to approve/dispatch the workflow. Owner approval remains a separate procedural gate; no GitHub environment/settings changes were made.
- Change committed on `fix/android-phase4-acceptance-and-apk-gates` at `996bb094a4edd6f195df6661a10b2ebca2ea4dce`. `main` remains unchanged.
- No CI run was created for this commit: the Android Workbench workflow's path filter does not include changes to the dedicated native APK workflow, and the changed files did not match its trigger paths. The updated YAML was fetched back from GitHub and inspected; no workflow dispatch or APK build was run.

**Decision / next step:** keep PR #267 in Draft. Review the final diff and CI evidence before any separate approval to mark Ready or merge.

## Post-merge record — PR #267 — 2026-12-18

- PR [#267](https://github.com/alisrm73/ALI-QX/pull/267) was approved and merged into `main`. Merge commit: `05c4e6298dbb4bc8bab248b8a06da9b3b3b2e725`.
- Post-merge Android Workbench run **50382716988** completed successfully. Kotlin compilation and all **33 Android JVM tests** passed (0 failures, 0 errors, 0 skipped); QX Core synchronization, browser runtime, and JavaScript checks also passed.
- Post-merge Web Persistence run **50382717066** completed successfully.
- The routine Android Workbench workflow contains no APK packaging, signing/alignment, or APK artifact-upload steps. The dedicated native APK workflow remains manual `workflow_dispatch` only and includes a guard requiring the `main` ref before checkout/build.
- No APK workflow dispatch, APK build, download, installation, or device test was performed after this merge. Earlier APK artifacts generated by pre-remediation runs remain part of the historical record above; this entry does not imply they were downloaded or installed.
- This is a documentation-only append. The historical review-branch notes above are retained unchanged. No application source, workflow, README, dependency, repository setting, or other file was changed by this record.
- **Current state:** PR #267 is merged; `main` is at `05c4e6298dbb4bc8bab248b8a06da9b3b3b2e725`; routine post-merge CI is successful. APK build/download/install and the next implementation phase remain separately gated by owner approval.


## Phase 5 — Project Model and Android Workspace adapter — 2026-12-19

**Owner authorization:** the owner approved implementation of the previously reviewed Phase 5 design. Work remains isolated on `feat/android-project-model-workspace-adapter-phase-5` / draft PR #268, based on current `main` commit `4c3e40c70c21157bb38e919b3a129cd6d39d8b0c`. The branch and draft PR already existed when this continuation began; they were reused rather than creating a duplicate PR.

**Implementation present on the review branch:**
- The canonical `project-model.js` remains Node-compatible in the repository. The Android Gradle asset-sync task adds it to the WebView bundle and rewrites only its `node:crypto` import to the existing bundled browser SHA-256 adapter.
- Each Android project stores a separate `project-model.json`, with bounded size, project-ID validation, canonical digest validation delegated to QX Core, optimistic expected-digest updates, atomic publication, and preservation of prior manifest snapshots.
- New Android projects receive a QX Core draft. Native specification editing supports requirement/page entry, review submission and diagnostics, and a separate explicit approval action bound to the exact reviewed digest.
- `AndroidProjectWorkspaceAdapter` gates file reads on the exact approved project digest. Writes require explicit owner confirmation, check the expected current file digest, and delegate path validation and revision preservation to `ProjectStore`.
- Approved-project editor reads and saves route through the adapter; unapproved drafts retain existing local editor behavior.
- The Node filesystem-backed `project-workspace.js` remains excluded from the WebView runtime; no false claim of Node filesystem availability on Android is made.

**Files in the Phase 5 review diff:** `engine/qx-core/src/project-model.js`; Android Gradle sync configuration; `AndroidProjectWorkspaceAdapter.kt`; `ProjectStore.kt`; `MainActivity.kt`; `runtime.js`; Android browser/runtime and JVM tests; Android README.

**Verification findings:** the first PR check attempt on the then-current head failed in several Node workflows because the canonical `project-model.js` import had been temporarily changed to a browser-only relative import, which is not present in the Node source tree. That was corrected by restoring the canonical `node:crypto` import; the Android Gradle sync remains responsible for the browser-only substitution. The prior failed run is not counted as a passing result. A fresh check on the corrected head is still required. Android Workbench was still running when the first attempt was inspected; its final outcome is not claimed here.

**Safety:** no APK was built, dispatched, downloaded or installed; no merge occurred; no dependency, paid service, network permission, or repository setting was added or changed. `main` remains unchanged.

**Decision / next step:** run and inspect fresh CI on the corrected branch head, then review any remaining failures. Keep PR #268 in Draft; no merge without separate owner approval.


### Phase 5 integrity correction — 2026-12-19

**Owner authorization:** the owner explicitly approved closing the canonical project-model digest gap on the existing Phase 5 branch. No merge, APK build, workflow dispatch, download, or installation was authorized.

- ProjectStore now reconstructs the exact QX Core projectContent fields and recomputes SHA-256 over canonical JSON before accepting a model for storage or returning it from storage.
- Canonicalization sorts object keys, preserves array order and explicit null values (including target: null), emits integer revisions in decimal form, enforces JavaScript's safe-integer revision range, and matches JSON string escaping including UTF-16 surrogate handling.
- The JSON reader now preserves top-level null-valued fields so the Android digest input matches QX Core's Object.hasOwn behavior for the optional target field.
- assertProjectModelApproved obtains the model through the integrity-checked read path, so the native workspace adapter rejects a tampered approved model before file access.
- JVM tests now use real canonical content digests rather than fabricated hex strings. Added regression coverage for changed content retaining the old digest on save/read, workspace rejection after on-disk tampering, and canonical handling of null target, Arabic/emoji Unicode, quotes, newline escaping, and safe/unsafe integer revision boundaries.
- No dependencies were added. The Node-side canonical project-model.js and its hashing contract were not changed.

**Verification status:** source files were fetched back from the branch after each write and inspected. GitHub reported no workflow runs or status checks attached to the latest correction commit at the time of inspection; no local Android compiler/test runner was available through the connected repository tools. Therefore Kotlin compilation and JVM test execution remain **unverified**. The earlier Maven HTTP 429 failure remains a separate historical CI result and is not treated as a test result for this correction.

**Safety / repository state:** changes are isolated to ProjectStore.kt, ProjectStoreTest.java, and this work-log entry on feat/android-project-model-workspace-adapter-phase-5. main remains at 4c3e40c70c21157bb38e919b3a129cd6d39d8b0c; PR #268 remains Draft and unmerged. No workflow was manually dispatched, and no APK operation was performed.

**Decision / next step:** review the final diff and obtain fresh Android Workbench compile/JVM test evidence when the owner authorizes the CI run. Keep PR #268 in Draft; do not merge or build an APK without separate approval.


## Phase A implementation — Android Termux MCP discovery channel — 2026-12-19

**Owner authorization:** approved source-code implementation only. APK/AAB packaging, signing, download, installation, device-side permission grants, and Termux configuration changes remain out of scope.

**Source changes prepared:**
- Add a Kotlin Termux RUN_COMMAND client using an explicit service component, fixed Node executable, fixed repository script path, and fixed working directory. No arbitrary shell command or caller-supplied executable path is accepted.
- Add a private one-shot broadcast receiver for Termux's result bundle. Request IDs are unique per invocation; pending results are bounded by a 120-second wait.
- Add MCP `server/discover` and `tools/list` requests using the server's declared protocol version. The client does not call `tools/call`; discovery cannot modify project data.
- Add Android manifest declarations for the specific Termux permission and package visibility. No INTERNET permission, network endpoint, dependency, helper app, or paid service is added.
- Update the Integrations screen to display discovery status and the server-advertised tool names. The action runs only when the user explicitly taps the discovery button.

**Limits:** request 128 KiB; response 64 KiB (below Termux's documented combined result cap); one in-flight request; timeout 120 seconds. Truncated responses and non-zero Termux/MCP outcomes are rejected.

**Verification status at entry:** GitHub source inspection only. No device invocation, Termux settings change, permission grant, APK build, or installation has been performed. Android compile/JVM tests must be inspected after the source commit; a successful CI compile will still not prove the real device channel.

**Next gate:** inspect the exact source diff and Android Workbench workflow. Only after source review and a separate owner decision may the device-side Termux setting/permission be enabled and the real handshake be tested. MCP tool execution, Workspace read/write, repair, and delete remain separate gates.


## Android MCP lazy audit initialization — 2026-12-19

**Owner authorization:** approved the source change to defer durable audit storage creation until the first actual MCP tool call. No merge, device permission grant, Termux configuration change, APK build, signing, download, or installation was authorized.

**Implemented on review branch** `fix/mobile-mcp-lazy-audit-init`, based on `main` commit `497e8187e256afdbfbda95b2633e89d90a78df82`:
- `mobile-stdio.js` now lazily creates the durable audit sink when the transport requests the first `tools/call` audit event.
- `server/discover` and `tools/list` do not invoke the audit sink and therefore do not create the audit directory, key, log, or checkpoint.
- `requireAudit=true` remains enabled. The first `phase=start` record must be durably written before the tool can execute; finalization remains required before a successful result is returned. Initialization or append failures continue to fail closed.
- Added `mobile-stdio-audit.test.js`, an isolated child-process integration test using a temporary HOME. It checks discovery/list leave the audit directory absent, then checks the first `qx_environment_list` tool call creates a valid two-event audit chain.
- Updated the MCP README and durable-audit design document to record the distinct Android lazy-initialization behavior. No dependency or permission was added.

**Files changed:**
- `integrations/mcp-server/src/mobile-stdio.js`
- `integrations/mcp-server/test/mobile-stdio-audit.test.js` (new)
- `integrations/mcp-server/README.md`
- `docs/PHASE-9-DURABLE-MCP-AUDIT-IMPLEMENTATION.md`
- this work log

**Verification:** test authored; CI execution is pending. No local execution is claimed. The review branch is not merged. Android/Termux live connectivity remains untested; no device or APK action was performed.

**Next gate:** run MCP package tests on the PR branch, inspect the exact changed-file diff and CI result, then present for owner review. Keep `main` unchanged until separate merge approval.


**Verification update — 2026-12-19:** MCP package workflow run [50470827173](https://github.com/alisrm73/ALI-QX/actions/runs/50470827173) completed successfully on the implementation head `c606cb672fea6732932ef3b4d29df98e2c33af97`. All workflow steps passed, including `npm test`, the independent STDIO client smoke test, and durable audit verification. The package suite reported **154 tests passed, 0 failed**; the new mobile lazy-audit integration case is test **71** and passed. This is CI evidence for the isolated child-process behavior, not a live Android/Termux device test. No APK or device action was performed.


## Merge confirmation — Android MCP lazy audit initialization — 2026-12-19

- Owner reviewed the CI results and explicitly approved merging.
- PR #269 merged into `main` using squash merge.
- Merge commit: `1e3048a658ec34956411f14191dcdd3fb821b7f7`.
- PR head tested: `a6ec549142317088c8777058f9102ecf26df411e`.
- Before merge, MCP package suite passed 154/154 (0 failures); new lazy-audit integration test passed; independent STDIO smoke and durable-audit verification passed; Web Persistence, QIR, Browser, and validation workflows passed. Netlify-related checks were neutral; no Netlify action was taken.
- Scope remains source/tests/docs only. No Termux settings, Android permissions, APK build/sign/install, or live device connection test was performed.
- Next step remains owner-reviewed device-side enablement and live handshake testing as a separate gate; no automatic action is authorized.


## Android MCP read-only discovery and lazy registry — 2026-12-19

**Owner authorization:** approved the two source hardening changes only. No device-side Termux setting, Android permission, APK build/sign/install, or live connection test is authorized by this change.

- Android now sends the explicit `aiReadOnly: true` envelope on every discovery request. The server therefore exposes only the fixed six-tool read-only allowlist; the unrestricted core and assistant modes are not selected by this client.
- `mobile-stdio.js` no longer creates or chmods the approved-project registry during process startup or discovery.
- The Termux provider treats a missing registry as an empty project list and returns a bounded not-found error when opening a project before any registration.
- The registry directory is created with private permissions only inside the explicit approved-project registration path, after the human approval callback accepts the exact reviewed digest.
- Extended the isolated mobile child-process test to assert that discovery creates neither audit nor approved-project storage, advertises exactly the six read-only tools, and rejects `qx_repair_execute`.

**Verification:** implementation and isolated tests are authored on `fix/android-mcp-readonly-lazy-registry`. CI and test outcomes are pending; no passing result is claimed yet.

**Files changed:** `TermuxMcpClient.kt`, `mobile-stdio.js`, `termux-provider.js`, `mobile-stdio-audit.test.js`, this work log.

**Device / APK state:** no Termux settings or Android permissions changed; no helper or dependency installed; no APK built, signed, downloaded or installed; no live device connection attempted.

**Decision / next step:** inspect the complete diff and run the relevant MCP and Android verification workflows. Keep `main` unchanged and do not merge until the owner reviews the evidence and separately approves.


**Verification update — 2026-12-19:** all six PR-triggered workflow runs completed successfully on exact source/test head `136a385fc6257df8af1c706beff41cede43d4071`:
- MCP package run **50471308296** — **154 tests passed, 0 failed**; the mobile discovery/read-only regression is test **71** and passed; independent STDIO smoke and durable-audit verification passed.
- Android Workbench run **50471308255** — Kotlin compilation succeeded; Android JVM suite **42 tests, 0 failures, 0 errors, 0 skipped**. The workflow compiled the host and ran unit tests only; it did not package an APK.
- Web Persistence run **50471308158** — success.
- QX browser run **50471308176** — success.
- QIR run **50471308241** — success.
- VM run **50471308290** — success.

These results verify source compilation and isolated tests, not a live Android/Termux connection. No APK, device permission, Termux setting, or install operation was performed. The work-log verification append is documentation-only and is not part of the tested source head.

**Current review state:** PR #270 remains open and unmerged; `main` remains at `008ea9962165681b715205301787d53d8874edbf`. Await owner review and separate merge approval.


## Post-merge verification — Android MCP read-only discovery and lazy registry — 2026-12-19

- PR #270 was approved and squash-merged into `main`. Merge commit: `0793f8593ea5c591863800845f8368be097871e0`.
- The source review confirmed that the Android client sends `aiReadOnly: true`; the mobile server selects the fixed six-tool read-only MCP facade; the discovery startup path does not create the approved-project registry; and registration creates the registry only after the trusted approval callback accepts the reviewed digest.
- The isolated regression test verifies that discovery and `tools/list` leave both audit and approved-project directories absent, advertise exactly the six allowlisted tools, reject `qx_repair_execute`, and preserve the valid audit chain for an allowed read-only tool call.
- Post-merge Web Persistence run **50471570930** completed successfully.
- Post-merge Android Workbench run **50471570869**: QX Core synchronization, browser runtime verification, embedded JavaScript syntax, and Android host compilation (without APK packaging) completed successfully. The Android local unit-test step was still running at the time of this entry; final Android workflow status and test totals remain pending and are not claimed here.
- The earlier statement above that PR #270 remains open/unmerged records the pre-merge review state only; it is superseded by this post-merge entry.
- No Termux settings or Android permissions were changed; no helper/dependency was installed; no APK was built, signed, downloaded, or installed; no live Android/Termux connection was tested.
- **Decision / next step:** wait for Android Workbench run **50471570869** to finish, inspect its final test report, then record the final acceptance decision. No device-side enablement or APK action is authorized by this documentation update.


**Final post-merge verification update — 2026-12-19:**
- Android Workbench run **50471570869** completed successfully. QX Core synchronization, browser runtime smoke, embedded JavaScript syntax, and Kotlin host compilation all passed.
- Android local unit tests: **42 passed, 0 failures, 0 errors, 0 skipped**. Gradle reported `BUILD SUCCESSFUL`; the XML report was published as artifact **17302239671**.
- Web Persistence run **50471570930** completed successfully.
- Android Workbench used `:app:compileDebugKotlin` and `:app:testDebugUnitTest`; it did **not** run APK packaging, signing, zipalign, or installation.
- **Source/CI acceptance:** the merged read-only discovery and lazy-registry change passes the post-merge source and CI checks. This does not establish a live Android/Termux connection or device-level permission behavior.
- **Next gate:** device-side enablement and live handshake remain separate owner-approved steps. No Termux setting, Android permission, APK build/sign/install, or device test was performed.


## Phase B — Termux MCP transport guards and test isolation — 2026-12-19

**Owner authorization:** the owner approved the pure-Java guard extraction and JUnit coverage, then separately approved merging PR #271. This entry records the completed source/CI work only.

- PR [#271](https://github.com/alisrm73/ALI-QX/pull/271) was marked Ready for Review (it was a draft) and squash-merged into `main`.
- Merge commit: `6cdad706a7633f558024f8e93e37a462aa5eea94`; tested PR head: `7114a3324c227e5d4b64c5591bff74d9b1a0531e`.
- Extracted UTF-8 request/response size validation and bounded CompletableFuture waiting into `TermuxMcpTransportGuards.java`; the Android client delegates to this helper. Existing limits remain 128 KiB request, 64 KiB response, and 120-second production timeout.
- Added `TermuxMcpTransportGuardsTest.java` with seven JUnit cases covering UTF-8 request byte counting, accepted response, truncation, oversized response, empty response, completed future, and timeout.
- No dependency was added. The PR changed only `TermuxMcpClient.kt`, the new helper, and its test.

**Verification on PR head:** Android Workbench run **50472560732** succeeded, including Android host compilation without APK packaging and the complete Android JVM test suite. The report artifact **17302949311** was uploaded. The 42 existing ProjectStore tests plus seven transport-guard tests passed: **49 total, 0 failures, 0 errors, 0 skipped**. Web Persistence **50472560772**, QIR **50472560764**, Browser **50472560705**, and VM **50472560736** also completed successfully.

**Device / APK state:** no APK/AAB packaging, signing, download, installation, or device test was performed. No Android RUN_COMMAND permission was granted. The Termux external-app setting was enabled earlier with owner approval; no further Termux configuration change was made in this slice. Live Android-to-Termux handshake remains unverified. Discovery and tools/list remain the only Android MCP operations; no tools/call or write capability was added.

**Decision / next gate:** PR #271 is merged. Continue with the next source-level integration work only after reviewing the remaining connection/handshake requirements. APK build/install and device-side permission grant remain separate approval gates; do not treat CI success as proof of a live device connection.


## Phase B2 — strict Android MCP handshake validation — 2026-12-19

**Owner authorization:** the owner requested review and merge. During independent review, a consistency gap was identified: the Android client validated the server identity from `server/discover` but did not compare the identity returned with `tools/list`. This was corrected on the PR branch before merge.

- PR [#272](https://github.com/alisrm73/ALI-QX/pull/272) was marked Ready for Review and squash-merged into `main`.
- Merge commit: `ec3d178bffab4599920117205eaeb079676ce413`; tested PR head: `39bc6ddb26308dfba15d42da91bd2b25e4219009`.
- Android now requires `tools/list` to return the same exact server name and version accepted from `server/discover`. Missing or mismatched identity is rejected.
- The client validates strict numeric JSON-RPC IDs, response envelope exclusivity and error shape, required protocol version, exact server identity, and the exact six approved read-only tool names; duplicates, missing, unexpected, or malformed tool entries are rejected.
- Added Android-independent handshake guard tests, including matching/mismatching discover-versus-list identity. No dependency was added.

**Verification on exact PR head:** Android Workbench run **50476863026** completed successfully. Its artifact **17305033661** was downloaded and the XML reports were inspected directly: ProjectStore **42 passed**, Termux MCP handshake guards **15 passed**, transport guards **7 passed** — **64 tests total, 0 failures, 0 errors, 0 skipped**. Android host compilation passed without APK packaging. Web Persistence **50476863025**, VM **50476863043**, QIR **50476863055**, and Browser **50476863034** all completed successfully. Netlify produced a Deploy Preview only; no production deployment was requested or performed.

**Scope / device state:** source, tests, and this work-log entry only. The Android client still performs discovery and tools/list only; no `tools/call`, write, repair, or delete operation was added. No APK/AAB packaging, signing, download, installation, or live Android-to-Termux handshake test was performed. The previously enabled Termux `allow-external-apps=true` setting remains as recorded; no new device setting or Android permission was changed in this phase.

**Decision:** PR #272 merged after the identity-consistency gap was closed and all required CI passed. Source/CI acceptance is established; device-level connectivity and RUN_COMMAND permission behavior remain unverified and are separate owner-approved gates.


## Phase B3 — bounded read-only MCP tool execution from native Android — 2026-12-19

**Owner authorization:** the owner approved completing the app connection scope before producing the next APK. This slice implements only the first safe execution boundary; it does not claim the whole app integration is complete.

- Working branch: `feat/android-mcp-tool-execution`, based on `main` at `5d6724fd5bc76804012be4622a72f4c48181b885`.
- Added `TermuxMcpClient.callReadOnlyTool` to invoke one MCP `tools/call` request through the existing fixed Termux RUN_COMMAND transport.
- The Android client independently enforces the exact six-tool read-only allowlist: environment list, Android toolchain probe, project list/select, project manifest validation, and project diagnosis. Names outside that list—including repair execution and Android build start—are rejected before dispatch.
- Added a preflight check for the Termux service and Android RUN_COMMAND permission before tool invocation. The existing request/response byte limits, one-shot PendingIntent result delivery, timeout, JSON-RPC identity/envelope validation, and durable server-side audit behavior remain in force.
- The native Integrations screen now exposes three read-only actions: list environments, inspect Android toolchain, and list approved Termux projects. It displays the bounded structured result or an explicit error.
- Added JUnit coverage proving the six allowed tool names are accepted and repair/build tool names and null are rejected. No dependencies or Android permissions were added or changed in this slice.

**Source status:** implementation committed to the feature branch; PR/CI verification pending at the time of this entry. This does not establish that the Termux service is present, permission is granted, or a live device request succeeds.

**Not included:** AI model selection/chat, Workspace bridge to the native ProjectStore, project draft/review/repair UI, build-job lifecycle UI, project test runner, delivery/import/export, APK packaging/signing/install, and device testing. These remain in the approved integration backlog and must be connected in later slices.

**Next step:** review the PR diff and run Android Workbench plus the relevant MCP checks. Fix any failures before merging. Continue the remaining integration slices on source/CI evidence; defer APK packaging and phone acceptance until the approved connection scope is complete.


**B3 merge and CI acceptance update — 2026-12-19:**
- PR [#273](https://github.com/alisrm73/ALI-QX/pull/273) was reviewed and squash-merged into `main`.
- Merge commit: `196e9cdd1a3c33fc80ca80e00e51166e1142469b`; tested PR head: `62e234040890aaf8152398eab1cdd49163887aa3`.
- Android Workbench run **50478026057** completed successfully. QX Core asset sync, browser runtime smoke, embedded JavaScript syntax, and Android host compilation passed; APK packaging was not run.
- Android unit-test artifact **17305812085** was downloaded and its XML files inspected: ProjectStore **42**, MCP handshake guards **16**, transport guards **7** — **65 tests total, 0 failures, 0 errors, 0 skipped**.
- Web Persistence **50478025967**, QIR **50478025966**, VM **50478025976**, and Browser **50478025936** completed successfully. Netlify status was Deploy Preview success only; no production deployment occurred.
- Android client now invokes only the six fixed read-only MCP tools. The three native UI actions are environment listing, Android toolchain inspection, and approved Termux project listing. Repair, build, writes, deletion, and arbitrary shell remain blocked.
- No dependency or permission was added. No APK/AAB was packaged, signed, downloaded, installed, or tested on the phone. The device-side RUN_COMMAND permission and live channel remain unverified.
- **Decision / next step:** continue connecting the native app's local ProjectStore to the MCP Workspace contract, then connect diagnostics, repair-preview/approval, test-runner, build-job, and delivery workflows. Keep APK packaging and final phone acceptance until those source integrations and CI checks are complete.


## Phase B4 — native ProjectStore Workspace bridge over abstract UNIX socket — 2026-12-19

**Owner authorization:** included in the owner's approval to connect the full native application feature set before the next APK. This slice is read-only; it does not implement repair writes or build dispatch.

- Working branch: `feat/android-native-workspace-mcp-bridge`, based on the current `main` source after PR #273.
- Added `AndroidWorkspaceBridgeServer.kt`: a per-MCP-call Android `LocalServerSocket` in the Linux abstract UNIX namespace, a fresh 256-bit random bearer token, bounded line protocol, bounded client concurrency/timeouts, and explicit shutdown when the Termux request completes.
- Added `AndroidWorkspaceBridgeDispatcher`: lists only projects with a currently valid approved QX manifest; returns bounded project entries and analysis; reads only approved `.qx` files or the virtual `.qx-project.json` manifest; blocks sensitive paths, write methods, unapproved projects, and oversized reads. Mobile reads are capped at 20 KiB and bridge responses at 56 KiB.
- No TCP listener, public listener, INTERNET permission, shared-storage copy, exported component, new dependency, or automatic project approval was added.
- Extended `workspace-tools.js` and QX Core `project-workspace.js` to use authenticated abstract UNIX socket requests while retaining the existing HTTP loopback transport for compatible hosts. Node's abstract-socket path is gated by the fixed `ali-qx-ws-` prefix and a per-session token.
- Extended the AI read-only MCP facade to expose the four Workspace read tools only when this local bridge is configured. The six existing read-only tools remain available; repair, smart-test, language execution, and build tools remain excluded.
- Native Integrations UI now exposes approved native project listing, project selection, Workspace entries/read/analyze, QX manifest validation, and a user-entered bounded diagnostic message.
- Added tests for abstract-socket Workspace client behavior, QX Core abstract-socket reads, Android dispatcher token/approval/write-denial boundaries, and the exact ten-tool read-only catalogue. CI is pending; no success is claimed yet.

**Important limits:** the Workspace bridge intentionally does not support file writes, repair approval/signing, project registration, build execution, or arbitrary commands. It only exposes approved project manifests and read-only content. The 20 KiB mobile read limit is a deliberate fit for the current 64 KiB Termux MCP response ceiling.

**Next step:** run MCP/QX Core tests and Android Workbench compilation/JUnit on this exact branch. Correct failures before merge. After acceptance, continue with the native repair-preview/approval path and local build-job lifecycle; do not build or install an APK yet.


**B4 initial CI finding and correction — 2026-12-19:**
- Initial MCP package run **50478997916** passed **156/156** tests, including the abstract UNIX Workspace client coverage and independent STDIO smoke.
- QX Core run **50478997929** passed **740/740** tests, including the new abstract UNIX bridged-file read test.
- Android Workbench run **50478997917** compiled the Android host successfully, but its first JUnit attempt reported **70 tests, 4 failures**. The four failures were in the new dispatcher tests because local JVM tests use Android's unimplemented `org.json.JSONObject` stub; they failed at test-side JSON construction, not in the production socket path.
- Corrective change: separated the dispatcher policy into pure `AndroidWorkspaceBridgeRequest/Response` values and added `ProjectStore.readApprovedProjectModel`; the Android socket adapter alone now performs Android JSON parsing/serialization. Rewrote the four dispatcher tests to exercise the pure policy without Android JSON stubs.
- The corrected source is on the same PR branch. Full CI rerun is pending; the initial Android run remains recorded as failed and is not counted as acceptance.


**B4 second CI correction — 2026-12-19:**
- After the dispatcher test refactor, Android host compilation succeeded, but `compileDebugUnitTestKotlin` failed because one overloaded Java test fixture helper remained private. This was a test visibility issue; production Kotlin compilation had passed.
- Changed both overloaded project-model fixture helpers to package-visible static methods so the Kotlin dispatcher test can build the same valid approved manifest fixture used by the existing ProjectStore tests.
- The corrected branch head is awaiting a complete CI rerun. No merge or APK build is performed on a failing check.


**B4 final acceptance and merge — 2026-12-19:**
- PR [#274](https://github.com/alisrm73/ALI-QX/pull/274) was reviewed and squash-merged into `main`.
- Merge commit: `c7e80348563e9db7ac889fe7c61ead4aad15b9f7`; final tested PR head: `36d6a015e46bbd64a1039c89346d7a4b274165ea`.
- MCP package run **50479731487**: **156/156** tests passed, including the authenticated abstract UNIX socket Workspace transport test.
- QX Core run **50479731492**: **740/740** tests passed, including approved project file reads over the abstract UNIX socket.
- Android Workbench run **50479731510**: host compilation succeeded; Android unit artifact **17306691843** was downloaded and XML-inspected: AndroidWorkspaceBridgeDispatcher **5**, ProjectStore **42**, MCP handshake guards **17**, transport guards **7** — **71 tests total, 0 failures, 0 errors, 0 skipped**.
- QIR **50479731552**, VM **50479731503**, Browser **50479731548**, Group 6 **50479731542**, and Web Persistence **50479731538** completed successfully. Netlify status was Deploy Preview only; no production deployment.
- The initial dispatcher test failure caused by Android `org.json` JVM stubs was corrected by separating pure request/response policy from the Android JSON socket adapter. A second compile-time test-fixture visibility error was also corrected. Only the final successful run above is counted as acceptance.
- Source now exposes ten read-only MCP tools when the per-call native Workspace socket is available: six core environment/project/diagnostic tools plus four Workspace project-list/entries/read/analyze tools. The Android client checks the exact six-tool or ten-tool catalogue and rejects repair/build tools.
- The native Workspace bridge uses a fresh 256-bit token and Android abstract UNIX socket per MCP call. It exposes only approved project models, read-only entries/analysis, and bounded 20 KiB file reads. No TCP listener, INTERNET permission, shared-storage copy, exported component, dependency, or package installation was added.
- No APK/AAB packaging, signing, download, installation, or physical phone verification occurred. Termux RUN_COMMAND permission and cross-UID Android abstract-socket operation remain pending final phone acceptance.
- **Next step:** connect the repair proposal/preview and explicit Android Keystore Ed25519 approval/apply flow, followed by build-job controls and test/delivery workflows. Preserve the explicit in-app approval gate for every file-changing repair. APK remains deferred until all source connections and CI checks are accepted.


## Phase B5 — native repair proposal, preview, approval signing, and guarded apply — 2026-12-19

**Status:** accepted and merged into `main`.

- PR [#276](https://github.com/alisrm73/ALI-QX/pull/276) was squash-merged after source review and successful CI.
- Merge commit: `ed12390ae720627e28132888f9e09bed048d3722`; tested PR head: `2c9dbef79aaf30e409e3361bc094de6c366c8ad8`.
- Android Workbench run **50484685946** compiled the Android host successfully. Artifact **17308253548** was downloaded and XML-inspected: ProjectStore **42**, MCP handshake guards **19**, transport guards **7**, Workspace bridge dispatcher **5**, repair dispatcher **5** — **78 tests total, 0 failures, 0 errors, 0 skipped**.
- MCP package **50484685890**, QX VM **50484685967**, QIR **50484685878**, Browser **50484685985**, and Web Persistence **50484685936** all completed successfully.
- The signer uses Android Keystore's EC key-pair generator with the Ed25519 named curve and Ed25519 signature algorithm. Android's own CTS includes the same AndroidKeyStore EC + `ECGenParameterSpec("ed25519")` generation/signing pattern. This confirms the platform API path is supported by Android implementations covered by CTS; it does not verify this particular handset or prove hardware-backed storage.
- The repair dispatcher binds each approval to the exact project ID and digest, proposal ID, canonical challenge, complete change-set digest, path, mode, contents, and expected current-file digest. A declined request does not sign. Replacements preserve the prior revision; create operations do not overwrite.
- The mobile UI currently supports one existing `.qx` file per proposal. Multi-file editing and create-file UI remain pending.
- No APK/AAB was assembled, signed, downloaded, or installed. Live Termux RUN_COMMAND permission, cross-UID abstract-socket connection, real handset signing, approval/decline interaction, and a real repair write remain unverified.

**Next integration inventory from the merged source:**
- The Android assistant catalogue currently omits the existing `qx_smart_test` tool and Android build-job start/latest/status tools.
- The Termux provider already has a local asynchronous Android build-job store and start/status methods, but they are not yet exposed in the Android assistant profile/UI.
- The smart-test engine requires a trusted build plan, explicit test cases, capability declarations, and real local executors. The current Termux provider does not supply that test context; exposing the tool without implementing those adapters would only return `QX_MCP_TEST_CONTEXT_UNAVAILABLE`.
- Delivery packaging/reporting and full import/export still need a verified Android-native workflow.
- **Next step:** connect the trusted local smart-test context and safe build-job lifecycle to the Android app. Keep APK build execution gated until all source integrations are complete; do not dispatch a build or install an APK during this phase.


## Phase B6 — read-only Android build-job status connection — 2026-12-19

**Status:** implemented on `feat/android-mobile-build-test-integration`; CI and review pending.

- Added conditional exposure of `qx_android_build_debug_latest` and `qx_android_build_debug_status` only when the selected provider declares `android.build.debug.status`.
- Deliberately did not expose `qx_android_build_debug_start`; no build can be started from this slice, preserving the no-APK-before-integration-completion gate.
- Extended the exact Android assistant catalogue profiles for 12-tool base+build-status, 16-tool Workspace+build-status, and 17-tool Workspace+build-status+repair configurations. Existing 10/14/15 profiles remain supported for providers without build-status capability.
- Added a per-project Android UI action to read the latest local build-job status. It does not start a build or change job state.
- Hardened the build-job store's `get` and `getLatest` paths so status lookups inspect only an existing real directory; when no job store exists they return not-found/null without creating directories, changing permissions, or modifying files.
- Added tests proving both read-only status lookups leave a missing job store absent, plus MCP conditional capability tests and Android catalogue tests for 10/12/14/15/16/17-tool profiles. Legacy profiles remain accepted.
- Updated the Android README to distinguish connected repair approval and read-only build status from pending smart tests, build start, multi-file repair, delivery, and import/export.
- Initial MCP run **50490804646** exposed one test expectation error: the latest-job result is nested under `structuredContent.job`. Corrected the test to match the existing MCP contract; no production change was required for that failure.
- Files changed: `integrations/mcp-server/src/ai-assistant-mcp.js`, `integrations/mcp-server/src/android-build-jobs.js`, `integrations/mcp-server/test/ai-assistant-mcp.test.js`, `integrations/mcp-server/test/android-build-jobs.test.js`, `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpHandshakeGuards.java`, `applications/ali-qx-android/app/src/test/java/com/ali/qx/TermuxMcpHandshakeGuardsTest.java`, `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`, `applications/ali-qx-android/README.md`, and this worklog.
- **Pending:** rerun MCP package tests and Android host compilation/JUnit on the corrected final PR head; review the exact runtime catalogue before merge. No APK build was dispatched.
- **Next:** complete trusted local smart-test context/adapters, then add guarded build-job start only in the final integration gate, followed by delivery and import/export workflows.


## Phase B7 — trusted local QX smart-test execution — 2026-12-19

**Status:** implemented and automated-test verified on `feat/android-smart-test-execution`; PR #278 remains draft and unmerged.

- Branch created from `main` at `9e5fa410d48424026ab057cf6a64b115ff9cd774`; no changes were made to `main`.
- Added `integrations/mcp-server/src/termux-smart-test-context.js`. It creates a digest-bound QX build plan and four required local tests from the exact approved project manifest:
  - component: validate the generated UI tree against the QX component registry/lifecycle contract;
  - contract: parse and semantically analyze the generated QX source;
  - integration: lower to QIR, validate QIR diagnostics, and execute inside the bounded local QX VM;
  - project: verify generated source identity/revision/digest/title/pages against the approved manifest.
- No arbitrary shell, external service, dependency, APK build, file write, project registration, or automatic repair was added. The tests use QX Core APIs only.
- Android browser/device `user_flow` coverage is deliberately not advertised: it requires a real browser/device executor and remains a separate pending capability. No test is marked passed merely because an executor is missing.
- Termux provider now declares `test.run` and supplies a trusted context factory. MCP validates that providers declaring `test.run` actually implement that factory.
- The AI assistant conditionally exposes `qx_smart_test` only when the provider declares `test.run`. The Android native tool catalogue has a matching exact profile and the Integrations page adds a per-project smart-test action.
- Tests added for local context execution, rejection of unapproved manifests, conditional tool exposure, actual MCP smart-test invocation, and native catalogue acceptance.
- Files changed: `integrations/mcp-server/src/termux-smart-test-context.js`, `integrations/mcp-server/src/termux-provider.js`, `integrations/mcp-server/src/index.js`, `integrations/mcp-server/src/ai-assistant-mcp.js`, corresponding MCP tests, `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpHandshakeGuards.java`, its JVM test, `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`, and integration documentation.
- Initial MCP run `50492905333` found one test expectation mismatch (the helper returned its own unapproved-project error before delegating to QX Core). Corrected the helper to call `assertProjectApproved` first; the final MCP package run `50493029034` passed **164/164 tests, 0 failures**.
- Android Workbench run `50493029037` succeeded on head `57bf555bb73105bf616948c2c3e204dd34db02a6`: embedded runtime checks and Kotlin host compilation passed; Android JUnit artifact `17312290244` contains **82 tests, 0 failures, 0 errors, 0 skipped**. This workflow compiled the host only and did not package an APK.
- QIR `50493029051`, VM `50493029052`, browser `50493029056`, and Web Persistence `50493029045` all succeeded on the same PR head.
- APK/AAB build, signing, download, installation, Android RUN_COMMAND permission, live Termux connection, and physical-device test remain not performed.
- **Next:** final PR review and owner decision. Do not merge or dispatch APK build without the required review/approval gate.


## Integration status correction — 2026-12-19 (after PR #278)

The entries above are historical records and must not be read as the current state where later merged work supersedes them. The current `main` baseline includes PR #278 (merge commit `89bf539ad3a88744facd4bee1d36694577d0df66`).

**Verified on current main:**
- Android native app has local multi-file QX workspace, project tree operations, recoverable trash/restore, revision preview/compare/restore, QX lexer highlighting and local command/domain/keyword completion.
- Native approved workspace read/write boundary and explicit Android Keystore-gated repair flow are present in source. The repair UI remains limited to one existing `.qx` file per proposal; multi-file UI remains pending.
- MCP/Termux discovery, fixed tool catalogues, read-only calls, trusted workspace bridge, repair proposal/preview/approved apply, build-job status lookup, and QX smart-test entry point are present in source.
- PR #278 added trusted Termux smart-test context for four local checks: component registry/lifecycle, source contract/semantic analysis, QIR plus bounded VM execution, and project identity/revision/digest consistency. Browser/device user-flow execution is not included.
- PR #278 CI evidence: MCP suite 164/164; Android JUnit artifact 82/82 with zero failures/errors/skips; QIR, VM, Browser and Web Persistence checks passed on the reviewed PR head. Post-merge push workflows on the merge commit: Android Workbench and Web Persistence both completed successfully.

**Still pending for the Android app:**
- Build-start is implemented in the lower-level Termux provider/core MCP server, but is intentionally absent from the fixed mobile-assistant catalogue and Android UI. The UI currently exposes read-only latest build status only. No APK build is authorized by this status update.
- Android-side verified artifact retrieval/delivery is not connected. `showDelivery()` remains a placeholder. The QX Core delivery package generator is host-side and depends on the Node filesystem workspace; it is not yet adapted to the native Android workspace.
- Safe project import/export via Android document picker, package validation and round-trip tests are not connected.
- Multi-file repair/create-file proposal UI remains pending; current repair UI is one existing `.qx` file at a time.
- Parameter/value, variable-name and full geometric-symbol completion remain pending; current completion is command/domain prefixes and lexer keywords.
- Browser/device user-flow smart tests remain pending.
- Live Termux RUN_COMMAND cross-app handshake, permission grant and private socket flow remain unverified on the physical phone. The Android manifest declares the RUN_COMMAND permission; this is not proof it has been granted or that the service works.

**Build gate:** no APK/AAB build, signing, download or installation was performed as part of this audit. Keep the manual APK workflow and mobile build-start tool gated until the remaining integrations, documentation, CI and owner-approved integration review are complete.

**Audit files inspected:** `applications/ali-qx-android/README.md`, `MainActivity.kt`, `AndroidProjectWorkspaceAdapter.kt`, `ProjectStore.kt`, `AndroidManifest.xml`, `integrations/mcp-server/src/android-build-jobs.js`, `android-build-worker.js`, `termux-provider.js`, `index.js`, `ai-assistant-mcp.js`, and `engine/qx-core/src/project-delivery.js`.

**Decision / next slice:** implement native delivery and verified export first (using the Android private workspace and SAF, with bounded package validation); then safe import/round-trip; then multi-file repair UI; then completion expansion and browser/device test coverage. Only after these are integrated and verified should the build-start gate be reconsidered. No destructive cleanup or permanent deletion is part of this plan.


## Phase B8 — expose the existing smart-test runner from Quality — 2026-12-19

**Status:** PR #280 merged into `main` at `1623b0e208b1986549c9028970424b7acd4d9e1d`; five CI checks passed and Android JUnit reported 82/82.

- Reviewed the current `main` source after PR #279. The Integrations page already exposes the merged `qx_smart_test` tool for approved Termux projects and reports the four bounded local checks.
- Found a contradictory stale state in `showQuality()`: it labelled Smart Test Runner as not connected even though the working entry point existed on Integrations.
- Updated the Quality page to identify the existing runner as connected through Termux/MCP, state its exact four-check scope and the still-missing browser/device user-flow coverage, and add a direct navigation action to the existing Integrations page.
- Clarified that the separate Project Test Suite is not connected as a standalone package; it is not conflated with the four smart checks.
- Files changed: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`, this worklog.
- No MCP tool, executor, permission, dependency, build-start capability, or backend behavior was added or changed. No APK workflow was dispatched.
- **First validation:** QIR, VM, Browser and Web Persistence passed. Android host compilation passed, but JUnit initially reported 1 failure in the pre-existing `ProjectStoreTest.restoringNestedRevisionPreservesCurrentContentAsAnotherRevision`; the new multi-file dispatcher test passed. The failing test assumed `listRevisions().get(0)` was always the `version one` snapshot, although two rapid saves can share the same filesystem-millisecond timestamp and leave ordering tied.
- **Correction:** changed only that test to locate the snapshot by its exact stored content before restoring it. No production `ProjectStore` behavior was changed. Exact-head CI is rerunning to confirm.
- **Tests:** first Android report had 82 total tests with 1 failure (ProjectStore 41/42; other groups all passed). Awaiting rerun on corrected head.
- **Next:** review CI results and the PR diff; merge only after checks pass. Continue the next slice strictly by exposing existing, tested capabilities in the native app—do not invent or expand functionality.

## Phase B9 — connect multi-file repair UI to the existing approval dispatcher — 2026-12-19

**Status:** implementation committed on branch `feat/android-multifile-repair-ui`; CI/review pending.

- Reviewed the merged repair tool contracts and native dispatcher on `main`. MCP proposal/preview/execute and the Android approval dispatcher already support an ordered set of 1–20 `.qx` file changes under one digest-bound challenge; the native screen was only collecting and previewing the first file.
- Connected the proposal form to accept one existing relative `.qx` path per line, validate uniqueness/count and read each file before submitting the proposal.
- Connected the preview screen to load an editor for every proposed path, preserve exact proposal order, and submit the complete replacement set to the existing `qx_repair_preview` tool.
- Kept the existing execution path unchanged: one native Android Keystore approval signs the exact full set; each approved file is applied through the existing dispatcher with its expected digest and revision preservation.
- Bounded combined original plus replacement content to 60 KiB in the UI, below the dispatcher/MCP review payload ceilings. No create-file UI was added; the existing native dispatcher create route remains unavailable from the UI.
- Added an Android unit test proving one approved change-set can safely apply two existing files, preserve both revisions, and reject replay after the set is consumed.
- Files changed: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`, `applications/ali-qx-android/app/src/test/java/com/ali/qx/AndroidWorkspaceRepairDispatcherTest.kt`, `applications/ali-qx-android/README.md`, this worklog.
- No MCP tool catalogue, server behavior, permissions, dependencies, APK workflow, build-start route, or project storage semantics were changed.
- **Tests:** pending exact-branch Android Workbench compile/JUnit and repository CI.
- **Next:** inspect all exact-head CI results and PR diff; merge only after checks pass and owner approval. Continue only with existing main capabilities that can be safely connected to the Android UI.


## Phase B9 — final automated verification — 2026-12-19

**Status:** source and automated checks passed on the exact PR head; awaiting owner review/merge decision.

- Final tested source head before this documentation-only update: `050fd448a53587833fff6c2e5cbbddf5304941a8` (PR #281).
- Android Workbench workflow run **50500231911** completed successfully, including Android host compilation. Its JUnit artifact **17314991619** was downloaded and each XML report inspected:
  - ProjectStore: **42/42**.
  - Workspace bridge dispatcher: **5/5**.
  - Workspace repair dispatcher: **6/6**, including the multi-file exact-change-set approval/replay test.
  - MCP handshake guards: **23/23**.
  - MCP transport guards: **7/7**.
  - **Total: 83 tests, 0 failures, 0 errors, 0 skipped.**
- Exact-head repository workflows also completed successfully: QIR **50500231943**, VM **50500231947**, Browser **50500231916**, and Web Persistence **50500231975**.
- The earlier nondeterministic ProjectStore test-selection assumption was corrected in test code only; the final artifact confirms the corrected suite passes. No production ProjectStore behavior was changed for that correction.
- No APK/AAB was packaged, signed, downloaded, or installed. No physical-device acceptance, live Termux permission/connection, or real-device repair interaction is claimed.
- **Decision:** PR #281 remains open and unmerged. The source change is ready for owner review; do not merge without explicit owner approval. APK build gate remains closed.


## Phase B9 — merge and main documentation reconciliation — 2026-12-19

**Status:** merged and present on `main`.

- PR #281 was squash-merged after explicit owner approval.
- Merge commit: `2dd91fa87ee59f1cabe67c22f12159f9ee032eac`.
- The merged feature supports proposal and preview of 1–20 existing `.qx` files in order, with one digest-bound native approval and a 60 KiB combined review-content bound. Create-file repair UI remains unavailable.
- Exact PR-head validation remains: Android Workbench/host compile passed; Android JUnit **83/83**; QIR, VM, Browser and Web Persistence all passed.
- Reconciled the Android README's stale single-file statement to reflect the merged multi-file UI. No production code changed in this documentation correction.
- No APK/AAB was built, signed, downloaded, or installed. Live phone/Termux connection and physical-device acceptance remain unverified.
- **Next audit focus:** inspect the remaining source-level gaps on current `main`: native delivery/import-export, parameter/value and variable/geometric completion, browser/device user-flow tests, create-file repair UI, and live Termux transport. Do not start APK packaging until the integration inventory is closed and the owner separately approves the build gate.


## Phase B10 — current-main integration gap audit — 2026-12-19

**Status:** read-only source audit completed; no application code or device settings changed.

- Confirmed PR #281 multi-file repair is merged. The Android README was reconciled to 1–20 existing files, ordered change set, one native approval and 60 KiB combined review-content limit. Create-file repair UI remains pending.
- Inspected `MainActivity.kt`, `ProjectStore.kt`, `AndroidProjectWorkspaceAdapter.kt`, `app/build.gradle.kts`, QX Core `completion.js`, `project-delivery.js`, `project-export.js`, and `project-workspace.js` on `main`.
- Delivery: `showDelivery()` remains informational placeholder. The Android Gradle asset allowlist excludes delivery/export/workspace modules. Core delivery reads through the host Node filesystem Workspace; export writes via Node filesystem APIs and requires a create-only explicit permission bound to an absolute destination path. Android currently has no SAF `ACTION_CREATE_DOCUMENT` / `ACTION_OPEN_DOCUMENT` integration found in source search. Therefore no ready native delivery/export/import function was found to simply connect.
- Import: no Android document-picker flow or project-package import API was found in the searched Android/Core source. Safe import/round-trip remains unimplemented, not merely hidden behind a UI button.
- Completion: current Android runtime sync includes `completion.js`, but its implemented contexts are statement, domain, command, keyword and expression suppression. It displays command parameter names as detail only; it does not suggest parameter values, variables in scope, or geometric symbols. The latter are genuine engine/editor capability gaps, not an unconnected screen action.
- Smart tests: existing four checks are local source/semantic/QIR/VM/project-integrity checks. Browser/device `user_flow` remains absent; no native browser/device executor was found in this audit.
- Build: mobile assistant still exposes read-only latest/status only; no build-start action was added or invoked. Verified artifact retrieval into Android remains pending.
- Verification after documentation updates: Web Persistence push run **50501473510** on commit `9424ca416a126341a684b6df4164847ee3f78eb4` completed successfully. This is a docs-change workflow only; it does not replace the PR #281 exact-head Android evidence (83/83 unit tests and successful Android Workbench) and does not establish device acceptance.
- No APK/AAB was built, signed, downloaded, installed, or tested. No paid service/dependency or permission was added.

**Decision / next step:** source-only connection work remaining is not just wiring. The next substantive integration slice requires an Android-native delivery adapter over the private ProjectStore plus Storage Access Framework create/open flows, with package digest verification and non-overwrite semantics; then round-trip tests. This requires implementation and tests rather than a direct UI hookup. Completion expansion and browser/device user-flow are separate engine/executor work. Keep APK build gate closed.


## Phase B11 — editor completion and build-gate reconciliation — 2026-12-19

**Status:** source audit completed; documentation corrected; no application implementation changed.

- Follow-up source trace corrected an earlier preliminary interpretation: local completion IS wired into the native editor. `MainActivity.refreshCompletionSuggestions()` calls `window.QXEngine.complete` through the WebView, renders suggestion chips, and `applyCompletion()` inserts the selected suggestion at the validated replacement range. Editor text/cursor changes refresh suggestions.
- Actual completion coverage remains limited to enabled command/domain/keyword suggestions. Command parameter names are shown as detail text only; no contextual parameter-value suggestions, in-scope variable suggestions, or geometric-symbol suggestions were found in `completion.js`. Do not report completion as disconnected; report it as connected with capability gaps.
- Generic smart-test runner supports a `user_flow` executor contract, but `termux-smart-test-context.js` advertises only component/contract/integration/project and supplies no browser/device executor. Therefore Android browser/device user-flow is not implemented in this provider.
- Reconfirmed Android app has a read-only latest build-status UI action. The MCP server/provider backend contains build-job start functionality, but Android assistant tool catalogue deliberately exposes only latest/status read tools; there is no app-side start action. Updated `integrations/mcp-server/README.md` to remove its stale statement that the Android UI has a build-start button. Build gate remains closed.
- Build worker stores verified APK under Termux private `android-builds` and returns path/size/SHA-256/signature/zipalign status. No app-side artifact transfer/open/install flow is present; do not confuse successful backend packaging with APK delivery to the Android app.
- Documentation correction commit: `7eda576df823b24d9cf6c30b3babb004969e2287`.
- No APK build, signing, download, installation, device permission change, new dependency, or paid service was performed.

**Next audit/decision:** the remaining work divides into genuine new Android integration (SAF-based delivery/import/export and verified APK handoff), QX engine capability expansion (parameter values, variables, geometric symbols), and a trusted browser/device user-flow executor. These are not all simple wiring tasks. Continue read-only inventory unless the owner explicitly authorizes the implementation slices; never open the APK build gate as part of this audit.


## Phase B12 — native integration surface reconciliation — 2026-12-19

**Status:** read-only source audit completed; no application code or runtime behavior changed.

### Confirmed connected in current Android source
- MCP assistant discovery validates protocol version, exact server identity, tool catalogue and JSON-RPC envelopes before use. The client dispatches only discovered tools through the bounded Termux transport; no general shell API is exposed.
- Integrations screen exposes environment listing, Android toolchain probe, Termux project listing, optional native Workspace project/file/read/analyze actions, project selection/manifest validation, bounded diagnosis, smart-test invocation, and latest Android build status lookup.
- Native repair is connected beyond read-only: the UI creates a proposal, reviews up to 20 existing .qx files in order, previews exact replacements, and invokes repair execution only when the trusted device signer/tool is available. The native approval dialog displays exact project/proposal/change details and full before/after contents. Existing-file writes remain digest-bound and revision-preserving. Create-file repair remains unavailable.
- Local editor completion is connected through window.QXEngine.complete; Android renders suggestion chips and applies validated replacement ranges. Its current suggestion catalogue remains limited to enabled command/domain prefixes and lexer keywords; parameter values, in-scope variables and full geometric-symbol suggestions remain gaps.
- Smart tests are connected for four bounded local levels only: component, contract, integration, project. No Termux browser/device user_flow executor exists.
- Build status is read-only in the Android UI. Backend worker can start a build, but the mobile assistant catalogue exposes only latest/status; no app-side build-start action exists. APK artifact handoff into app storage is absent.

### Confirmed not connected / genuine implementation gaps
- Delivery page showDelivery() is still an informational placeholder. No SAF document picker or native delivery adapter was found in MainActivity, manifest or ProjectStore. QX Core host delivery/export modules depend on Node filesystem APIs and are not a drop-in Android implementation.
- No safe project-package import/round-trip API or Android document import/export flow was found.
- Android Build Host status card is informational only; its green “source exists” label must not be read as an app-connected build backend. Build Center itself says the host is not connected and artifacts are unavailable.
- No app-side verified APK retrieval/copy/open/install workflow exists; backend artifact path and SHA-256 report do not prove delivery to the app.
- Android RUN_COMMAND declaration and source-level transport do not establish device-level permission grant or successful cross-app Termux connection. No physical handset verification is claimed.

### Documentation reconciliation
- Some older worklog paragraphs describe repair as single-file and multi-file/create-file UI as wholly pending. Current MainActivity.kt and README confirm multi-file existing-file repair (1–20 files) is already implemented; only create-file repair UI remains pending. Historical entries are retained as history; this entry is the current-state correction.
- Current README correctly documents multi-file repair and the read-only build-status limitation. No changes were made to Android code, permissions, dependencies, build configuration, or APK workflows.

**Recommended next implementation slice:** native SAF-based project package export/import and verified delivery handoff, built as a feature branch with bounded package size, canonical digest validation, create-only export/no overwrite, safe import into a new project UUID, and round-trip tests. Keep APK build and install gates closed until the integration work is complete and separately reviewed.


## Phase B13 — native project package SAF transfer — 2026-12-19

**Status:** implementation added on feature branch; automated verification and device acceptance pending. No merge to main.

- Created feature branch `feat/android-project-package-saf-transfer` from main commit `360f2b43210f65d7540597e4c0edd5b73e830dd5`.
- Added `ProjectPackageTransfer.kt`: bounded ZIP archive with first-entry manifest, strict record parsing, SHA-256 verification, duplicate/unlisted/missing entry rejection, 50 MiB aggregate payload limit, 2 MiB per QX file, 256 KiB project model, 100 QX file cap and 2,000 total record cap. ZIP entry names are never used directly as filesystem destinations.
- Export includes QX source files, nested and empty directories, revision snapshots, and optional project model. Import validates the complete archive before creating a new UUID-scoped project; file creation is create-only, and failures roll back only the newly created import directory.
- Imported project models are rebound to the new UUID and canonical digest, set to `draft`, and have prior approval cleared. Existing projects and approvals are not modified.
- Connected native Delivery screen to Android Storage Access Framework `ACTION_CREATE_DOCUMENT` and `ACTION_OPEN_DOCUMENT`; no broad storage permission, network access, new dependency or paid service added.
- Added round-trip test for nested/empty directories, source, revision history and model approval reset; added tampered-payload rejection test asserting no project is created.
- Files changed: `ProjectPackageTransfer.kt`, `ProjectStore.kt`, `MainActivity.kt`, `ProjectStoreTest.java`, Android README.
- Commits on feature branch include: `c229ae7`, `af5bde1`, `f9764c5`, `71f4fd6`, `43e58c4`, `f83b36e`, `21106c7`, `493d6fd` (plus README and this log update).
- Tests: not yet executed at the time of this entry; exact-head Android Workbench CI is required. No physical SAF interaction has been tested.
- APK state: no APK/AAB built, signed, downloaded, installed or dispatched. No production deployment or device permission changes.

**Verification update:** PR #282 was opened and marked ready for review to trigger CI. The first Android Workbench run on intermediate head `f1431d0` compiled successfully but reported one round-trip test failure: the import guard compared a literal backslash-n instead of the actual initial main.qx template. Corrected the guard in commit `dc70cac`. The test must be rerun on the corrected head before this slice is considered verified. PR #282 remains open and unmerged. Physical-device import/export acceptance remains after the separately approved APK stage.


**Security follow-up — 2026-12-19 (branch head `a2e258784bcec114cae42edfb0ca47c592eb86e7`):**
- Added a 52 MiB cap on the raw compressed ZIP input stream. The importer also drains and counts bytes after the final ZIP entry so oversized central-directory/trailing data cannot bypass the bound.
- This change is on the feature branch only; it does not alter `main`.
- The prior 85-test result belongs to earlier head `db265797`; it does not verify this follow-up commit. No workflow run was returned for the new head yet, so compilation and tests for this change remain pending.
- Remaining review items: hostile archive tests (path traversal, duplicate/missing entries, oversized payload/archive and rollback after partial project creation); export snapshot consistency under concurrent project edits; clarify SAF provider behavior because `ACTION_CREATE_DOCUMENT` cannot guarantee universal no-overwrite semantics. Do not describe export as universally create-only.
- No APK/AAB build, signing, download or installation; no permission or dependency changes; PR #282 remains open and unmerged.


- Follow-up commit `ed85b1dc40c6dfcdd702a00757f60670e8eede08`: SAF export now shows an explicit warning that a document provider may offer replacement of an existing file; users are told to choose a new name or cancel rather than approve replacement when preserving the old file. This is a UX safeguard, not a universal no-overwrite guarantee.
- Current PR head is `ed85b1dc40c6dfcdd702a00757f60670e8eede08`; PR #282 remains open and unmerged. No workflow run or status check is currently reported for this exact head. The earlier 85 passing tests apply only to `db265797`, not these follow-up changes.


**Security test and export-snapshot update — 2026-12-19:**
- Added six hostile-package tests: traversal path, duplicate manifest record, missing declared payload, declared per-file oversize, raw ZIP archive oversize including trailing bytes, and rollback after file creation when the imported model fails validation.
- Exact test commit `26ae6217cc80b1b1f5a103b657635f3bf8e4e91b` passed all five PR workflows: Android Workbench, Web Persistence, QIR, VM and Browser.
- Android Workbench run `50504757503` compiled the Android host without packaging an APK and passed **91 JUnit tests, 0 failures, 0 errors, 0 skipped**. ProjectStore suite: 50 tests; the eight project-package tests all passed. Artifact `17316448180` was downloaded and its five XML reports were inspected directly.
- Follow-up commit `65334b90450d6c055ddf670abccce8b93f70556c` adds export snapshot revalidation: project metadata, directory/file listings, source contents, revision listings/content and project model are re-read before ZIP output; if any change is detected during collection, export fails closed rather than emitting a mixed snapshot.
- This snapshot-revalidation change is newer than the 91-test run and is not yet verified by CI. Exact-head CI is pending. The extra verification narrows races but is not a cross-process filesystem lock.
- SAF provider replacement remains provider-dependent; the UI warns the user, but universal no-overwrite cannot be guaranteed by ACTION_CREATE_DOCUMENT.
- PR #282 remains open and unmerged; `main` is unchanged. No APK/AAB built, signed, downloaded, installed or dispatched; no permissions or dependencies added.


## Phase B13 — merge and exact-head verification reconciliation — 2026-12-19

**Status:** merged to `main`; physical-device SAF acceptance remains pending.

- PR #282 is closed with `merged=true`; squash merge commit: `2e9b5f25d2dd85cd01bc728d7af5db43b2bbaf6b`.
- Exact PR head: `6fb23239251f286c95025d197b4f93468a7fe5c5`. All five PR workflows completed successfully: Android Workbench `50505019701`, QIR `50505019720`, Web Persistence `50505019713`, QX VM `50505019718`, Browser `50505019715`.
- Android Workbench compiled the native host without packaging an APK. The inspected JUnit artifact `17316900725` reports 91 tests, 0 failures, 0 errors, 0 skipped.
- The export snapshot revalidation change is included in the tested exact PR head. SAF provider behavior remains provider-dependent: the UI warns before export, but ACTION_CREATE_DOCUMENT cannot promise universal no-overwrite.
- The earlier B13 paragraphs describing PR #282 as open/unmerged or exact-head CI as pending are historical checkpoints and are superseded by this final merge/verification record.
- No APK/AAB was built, signed, downloaded, installed or dispatched. No new permission, dependency, paid service or production deployment. Physical-device SAF interaction and live Termux cross-app acceptance remain unverified.

## Phase B14 — Android create-file repair UI connection — 2026-12-19

**Status:** implemented on feature branch; automated verification and review pending. Not merged to main.

- Base: `main` at `2e9b5f25d2dd85cd01bc728d7af5db43b2bbaf6b`.
- Branch: `feat/android-create-file-repair-ui`.
- Inspected the existing native repair chain before editing: MCP proposal/preview already accepts exact paths and `create|replace` modes; the Android Workspace dispatcher and ProjectStore already implement approved exclusive creation, reject existing targets, validate safe relative `.qx` paths, and have a dispatcher test proving create occurs only after native approval with no invented backup.
- Connected the proposal form to accept existing paths and optional new-file paths separately. New paths are validated against ProjectStore path rules, existing project entries, and parent-directory existence before proposal creation.
- Connected preview to show an empty editor for each new file, require non-empty new content, and send `mode=create` with a null expected digest. Existing files continue to use `mode=replace` with their current SHA-256 digest.
- Kept the existing one-use, digest-bound native approval and exclusive-create dispatcher unchanged. New files are visibly labeled in the approval details; no write occurs during proposal or preview.
- Files changed: `MainActivity.kt`, Android README, this worklog.
- Existing dispatcher regression test `createsOnlyAnAbsentFileAndDoesNotInventABackup` already covers the native create boundary; exact-head Android Workbench/JUnit and repository workflows still need to run.
- No APK/AAB build, signing, download, installation, device permission change, dependency addition, paid service or merge was performed.
- **Next:** inspect the exact feature-branch diff, run CI, fix any findings, then present the PR for owner review. APK gate remains closed.


### Phase B14 — verification and review addendum — 2026-12-19

- Exact reviewed PR head: `78f8208e9149bacf1af94e84e0eeb1518101bab5`.
- Android Workbench run `50506089012`: **success**. Native Android host compile succeeded without APK packaging; local unit tests and XML report publication succeeded.
- JUnit artifact `17316189988` inspected directly: ProjectStore 50, Workspace Bridge 5, Workspace Repair 6, MCP Handshake 23, MCP Transport 7 = **91 tests, 0 failures, 0 errors, 0 skipped**. The existing `createsOnlyAnAbsentFileAndDoesNotInventABackup` dispatcher test passed.
- Other exact-head workflows: QIR `50506089019`, QX VM `50506089185`, Browser `50506089064`, Web Persistence `50506089035` — all **success**. Netlify deploy preview succeeded; no production deployment.
- Reviewed all three PR file patches (`MainActivity.kt`, Android README, worklog). No additional code correction was identified after the nested active-file path default was corrected. GitHub PR review submissions and inline review threads are empty.
- PR #283 remains **open and draft**. This verification does not authorize merging; `main` remains at the B13 merge base. Physical-device UI/approval/create flow and Termux cross-app operation remain unverified.
- No APK/AAB build, signing, download, installation, device permission change, dependency addition, paid service, or production deployment.
- **Next decision:** owner reviews PR #283 and explicitly approves or declines merge. APK gate remains closed.


## Phase B15 — contextual smart completion — 2026-12-19

**Status:** implementation on feature branch; repository CI mostly successful, Android Workbench still queued at the latest check. PR #284 is open and ready for owner review; not merged.

- Base: `main` at `a0af89c6635f4829885c704af4e960a0dfc83388`.
- Branch: `feat/qx-smart-completion-contexts`.
- PR: https://github.com/alisrm73/ALI-QX/pull/284
- Audited the existing completion API, parser, lexer, command signatures, geometric vocabulary, semantic scope handling, Android WebView bridge, and native suggestion insertion offsets.
- Added local contextual suggestions for declared command parameter values, type-compatible visible module/function variables, same-type-as-target assignments, and searchable canonical geometric-symbol names. Blank statement context offers the first canonical geometric suggestions; typing a symbol name searches the remaining vocabulary.
- Semantic analyzer can optionally expose function-local symbol metadata only when completion requests it. The default `analyze(program)` result shape remains unchanged to preserve existing consumers.
- Completion remains local/deterministic. No model calls, network access, command execution, project writes, permissions, dependency changes, or Android UI changes.
- Tests added to `applications/ali-qx-android/scripts/test-browser-runtime.mjs` for TXT literals, module variables, function-local NUM variables, same-type target values, and geometric symbol search.
- First CI attempt at head `8066aae12db7671252133bbe61fb31f292109c4f` exposed an existing semantic-analyzer result-shape contract test failure because local symbols were initially added unconditionally. Corrected by making local-symbol output opt-in; no existing analyzer consumer contract was changed.
- Corrected head: `aec53b426242edf8dd263e4bf9b730d93c6d3968`.
- At latest recorded check: MCP package, QIR, VM, Group 6, Core, Web Persistence, and Browser workflows succeeded. Android Workbench run `50507608595` remained queued; its Kotlin compile and browser-runtime completion tests are not yet verified on the corrected head.
- No APK/AAB build, signing, download, installation, device permission change, paid service, or merge.
- **Next:** wait for Android Workbench exact-head result; inspect its JUnit/browser-runtime evidence, fix any remaining issue, then present final PR status for owner review. APK gate remains closed.


### Phase B15 — exact-code-head CI verification addendum — 2026-12-19

- Corrected implementation head `aec53b426242edf8dd263e4bf9b730d93c6d3968`: all eight repository workflows succeeded:
  * Android Workbench `50507608595`
  * Web Persistence `50507608585`
  * QIR `50507608918`
  * QX VM `50507608653`
  * Browser `50507608635`
  * QX Core `50507608750`
  * Group 6 validation `50507608752`
  * MCP package tests `50507608661`
- Android Workbench passed embedded QX Core synchronization, browser-compatible runtime verification (including the new contextual completion regression cases), embedded JavaScript syntax, Android host Kotlin compilation without APK packaging, and unit tests.
- JUnit artifact `17317672819` downloaded and inspected: ProjectStore 50, Workspace Bridge 5, Workspace Repair 6, MCP Handshake 23, MCP Transport 7 = **91 tests, 0 failures, 0 errors, 0 skipped**.
- The earlier analyzer contract failure on head `8066aae` is resolved by opt-in local-symbol metadata; all original analyzer result-shape tests pass on the corrected head.
- Documentation-only commits after the tested code head updated Android README and this worklog; no runtime code changed after `aec53b4`. PR #284 remains open and unmerged. Latest branch head at this addendum: `6e55cfaf6444fda01a9ed1ece8e6245b0f2ae508`.
- No APK/AAB build, signing, download, installation, permission change, paid service, production deployment, or merge. Physical-device completion UI acceptance remains deferred to the separately approved APK/device-test stage.


### Phase B15 — final scope/mutability verification — 2026-12-19

- Final implementation head: `b5bd7e3968e78f4025b59d918dc4d7076c8b04c5`.
- Follow-up hardened identifier completion to respect QX semantic rules:
  * `DATA.SET` and PROCESS target suggestions stay in the current module/function scope.
  * `DATA.SET_GLOBAL` targets only module bindings, including when completion is inside a function.
  * Immutable `VALUE` and recovery-error bindings are not offered as mutable targets.
  * Geometric `STORE` suggests only mutable DATA/COLLECTION bindings; `FETCH` suggests declared bindings.
  * Same-type assignment suggestions resolve the target's actual scope and inferred type.
- Added regression cases for immutable targets, preventing module variables from being suggested as local PROCESS targets, and exposing module targets to `DATA.SET_GLOBAL` inside functions.
- All eight exact-head PR workflows succeeded on `b5bd7e3968e78f4025b59d918dc4d7076c8b04c5`:
  * Android Workbench `50508039211`
  * Web Persistence `50508039259`
  * QIR `50508039205`
  * QX VM `50508039232`
  * Browser `50508039214`
  * QX Core `50508039291`
  * Group 6 `50508039195`
  * MCP package `50508039237`
- Android Workbench verified the browser runtime and new completion tests, embedded JS syntax, Kotlin host compilation without APK packaging, and Android unit tests. Artifact `17317728481` inspected: **91 tests, 0 failures, 0 errors, 0 skipped** (ProjectStore 50, Workspace Bridge 5, Workspace Repair 6, MCP Handshake 23, MCP Transport 7).
- The earlier CI contract failure at initial head `8066aae` remains resolved by opt-in-only function-local metadata; default semantic analyzer output contract is unchanged.
- PR #284 remains open, ready for review, and unmerged. No merge approval has been given.
- No APK/AAB build, signing, download, installation, permission changes, paid service, production deployment, or device-side changes. Physical-device acceptance remains for the later approved APK stage.


## Phase B16 — Android Build Host start-action connection — 2026-12-19

**Status:** implementation on feature branch; exact-head CI pending; not merged. APK build execution remains gated by an explicit user action and was not started during this work.

- Base: `main` at `09c75296537f98ea94677ffc56e5c465edddd23a`.
- Branch: `feat/android-build-host-app-bridge`.
- Existing Termux backend was inspected: `src/android-build-jobs.js` already queues approved Android Debug APK jobs, starts a detached worker, and records artifact path, size, SHA-256, signature verification, and ZIP-alignment verification. The provider already declares `android.build.debug.start`; the mobile assistant facade and native Android catalogue intentionally hid the start tool.
- Connected the existing `qx_android_build_debug_start` tool conditionally in the assistant facade only when the provider declares the start capability. Added exact Android MCP catalogue acceptance for the new build-start profile.
- Added an Android Integrations action. Before enabling the start request it reopens the selected project through `qx_project_select`, checks target `android` and obtains the current project digest, then displays a native confirmation with project identity and digest. Only the positive confirmation dispatches the start tool; discovery/status lookup does not start a build.
- Updated Build Center and Android README to distinguish the connected build-job start action from the still-pending artifact transfer into app-private storage.
- Tests updated: assistant facade conditionally advertises start only with the start capability; Android handshake catalogue accepts the exact new profile. CI has not yet run on this branch.
- Files changed: `ai-assistant-mcp.js`, `ai-assistant-mcp.test.js`, `TermuxMcpHandshakeGuards.java`, `TermuxMcpHandshakeGuardsTest.java`, `MainActivity.kt`, Android README, this worklog.
- No APK/AAB build was triggered, no APK was signed/downloaded/installed, no device permission or Termux setting was changed, no paid service/dependency was added, and `main` was not modified.
- Remaining B16 follow-up: implement a bounded, authenticated native artifact handoff from Termux's private build output to app-private storage, then independently recompute SHA-256 and verify package identity/signature metadata before offering an open/share action. The current Termux MCP response is intentionally capped at 64 KiB, so returning APK bytes in JSON/stdout is not an acceptable transfer design. No artifact is currently transferred to the app.
- **Next:** run exact-head CI, inspect Android JUnit and MCP tests, and present the PR for review. Artifact handoff remains a separate implementation slice; do not run the APK build workflow or start a build job as part of CI.


## Phase B17 — verified Android APK artifact handoff — 2026-12-19

**Status:** implementation on feature branch; CI pending; not merged. No APK build or transfer was executed during implementation.

- Base: `main` at `0d499b5f66c3071e57af6936874ff7b61b54fdc4` (PR #285 merge).
- Branch: `feat/android-apk-artifact-handoff`.
- Inspected the current native abstract UNIX bridge, Termux MCP client, QX workspace bridge client, Termux provider, Android build-job store, app-private ProjectStore, and manifest. The existing per-call bridge has a 56 KiB JSON response limit, so APK bytes are not sent through MCP/stdout.
- Added `AndroidBuildArtifactStore.kt`: exact approved-project digest check, 150 MiB transfer bound, app-private `filesDir/android-build-artifacts` destination, temporary-file receive, streamed SHA-256 recomputation, ZIP entry/path/duplicate/count/expanded-size/CRC checks, required AndroidManifest.xml, and create-only publication. Existing artifact names are never replaced.
- Extended `AndroidWorkspaceBridgeServer.kt` with one exact authenticated binary receive route. It checks the session token before consuming bytes, then hands the bounded stream to the artifact store. The bridge remains per MCP invocation; no TCP/HTTP listener, shared storage, or INTERNET permission was added.
- Wired the receiver through `TermuxMcpClient.kt`. Artifact transfer receives a dedicated five-minute command timeout; other MCP calls retain the existing two-minute timeout. Updated the RUN_COMMAND label/description to reflect exact assistant tools and their separate native confirmation gates.
- Added `sendBuildArtifact` to `workspace-tools.js`: only the abstract UNIX transport is accepted; the source must be a regular non-symlink file with the exact declared size; the open file identity is checked; bytes are streamed directly; SHA-256 is computed during streaming; and the native receipt must match the job/project/digest/size/name and host verification flags.
- Added provider method `transferAndroidBuildArtifact`. It requires the current approved Android project, a successful matching build job, exact expected artifact SHA-256 and size, and host-side signature and zipalign verification before opening the artifact path for transfer.
- Added conditional MCP tool `qx_android_build_debug_artifact_transfer`. It is advertised only when the private bridge and transfer-capable provider are both configured. The MCP handler reopens the approved project and validates its current digest, exact job ID, expected artifact digest and size, then validates the native receipt.
- Extended the exact native MCP catalogue for both repair-enabled and repair-disabled transfer profiles. Arbitrary tools remain rejected.
- Added native UI flow: revalidate selected project/digest; read latest build job; require successful job, matching project digest, size <=150 MiB, valid SHA-256, and host signature/zipalign flags; display job/digest/size and request a second explicit native confirmation; then transfer and verify the exact receipt. The app reports private storage receipt only. It does not install or automatically open the APK.
- Tests added:
  * `AndroidBuildArtifactStoreTest.kt`: successful receive; digest mismatch; unverified metadata; create-only/no-overwrite; truncated and trailing streams; invalid ZIP payload.
  * `workspace-tools.test.js`: raw binary streaming over authenticated abstract UNIX socket and exact receipt.
  * `server.test.js`: transfer requires approved Android digest and exact artifact metadata.
  * `ai-assistant-mcp.test.js` and `mobile-stdio-ai-assistant.test.js`: conditional transfer-tool exposure.
  * `TermuxMcpHandshakeGuardsTest.java`: exact transfer-enabled catalogue profiles and rejection of transfer tool in a base profile.
- Files changed: `AndroidBuildArtifactStore.kt`, `AndroidBuildArtifactStoreTest.kt`, `AndroidWorkspaceBridgeServer.kt`, `TermuxMcpClient.kt`, `TermuxMcpHandshakeGuards.java`, `TermuxMcpHandshakeGuardsTest.java`, `MainActivity.kt`, `workspace-tools.js`, `workspace-tools.test.js`, `termux-provider.js`, `index.js`, `server.test.js`, `stdio-transport.js`, `stdio-transport.test.js`, `mobile-stdio.js`, `ai-assistant-mcp.js`, `ai-assistant-mcp.test.js`, `mobile-stdio-ai-assistant.test.js`, Android README, and this worklog.
- **Tests:** authored but not yet executed on the final feature-branch head. Exact-head CI and JUnit report remain pending.
- **Errors/risks:** no live Android/Termux cross-UID socket test; no real APK transfer test; Android validates host-reported signature/zipalign success and independently recomputes APK bytes/ZIP integrity, but no physical-device package-installer signature check has been performed. No APK open/install UI is included in this slice.
- **Install/build state:** no APK/AAB built, signed, downloaded, transferred, opened, or installed. No workflow dispatch, build-job start, device permission grant, Termux setting change, paid dependency/service, or external network listener.
- **Decision:** keep all build/install gates closed. Run exact-head MCP, Android Workbench and repository CI; inspect logs and JUnit artifact; correct only concrete failures; then present PR for owner review. Do not merge without explicit approval.


### Phase B17 — artifact source-path hardening addendum — 2026-12-19

- Follow-up source review found that trusting an artifact path from the job status alone could allow a modified local status record to point at an unrelated Termux file. The transfer provider now calls `androidBuildJobs.getArtifactPath`, which rechecks the job/status project digests, recomputes the package digest from the project digest and APK SHA-256, rejects symlinked build roots/files, and confines the source to the exact generated `android-{projectDigest-prefix}-{UUID}/app/build/outputs/apk/debug/app-debug.apk` location under the private `android-builds` workspace.
- Added a regression test that accepts the exact generated output path and rejects an APK path outside the build workspace.
- The private Android receive route now requires exactly seven typed metadata fields; no extra/missing fields, numeric-string sizes, or string-coerced verification flags are accepted. The Termux client requires an exact eight-field receipt and rejects trailing response bytes.
- Latest source changes are included in PR #286. CI must be rechecked against the latest PR head after these changes; no CI success is inferred from earlier commits.


### Phase B17 — long-transfer deadline alignment — 2026-12-19

- Source review found the mobile STDIO transport's default 120-second request-wide deadline would have aborted a large APK transfer before the Android client's five-minute timeout. Added a per-tool execution-deadline override and set only `qx_android_build_debug_artifact_transfer` to 300 seconds; all other mobile MCP tools retain the existing 120-second default.
- Added a regression test proving the transfer tool receives the extended deadline while an ordinary tool still observes the 120-second/default test deadline.
- The Android Workbench run for the preceding Android-source head completed successfully: Android host compile without APK packaging passed; local Android unit tests passed, 98 tests, 0 failures, 0 errors, 0 skipped. The latest source head's Android Workbench run is pending separately. MCP package tests on the prior tested head passed 169/169; the new per-tool deadline test awaits the next exact-head MCP run.
- No APK build or transfer was started.


### Phase B17 — idempotent receipt recovery — 2026-12-19

- Hardened retry behavior for a completed transfer whose MCP response/audit receipt might be lost: if the job-named APK already exists, the native receiver recomputes its SHA-256, verifies its ZIP structure/CRC again, and returns the same receipt only when the bytes and declared size match exactly. A different file with the same job ID is rejected and never overwritten.
- Added tests for exact-repeat idempotency and rejection/preservation of a different artifact. The five-minute per-tool MCP deadline is also covered by a dedicated transport test; all other tools keep the 120-second default.


### Phase B17 — intermediate CI evidence — 2026-12-19

- MCP package run `50514305667` passed **170/170** tests, 0 failures, 0 skipped. This includes the new per-tool five-minute transfer-deadline regression.
- QIR run `50514305721` and QX VM validation run `50514305775` passed.
- Browser run `50514305638` was still running at the time of this note. Web Persistence run `50514305670` was cancelled by concurrency after a newer PR update; it is queued again on the latest head.
- Android Workbench run `50514305657` was compiling the Android host without APK packaging; its unit tests had not started at the time of this note. A newer run is queued for the idempotent receiver update.
- These are intermediate results only. The latest head still requires its own Android and repository workflow conclusions before PR review/merge.


### Phase B17 — final CI and source review — 2026-12-19

- Tested source head: `87d90aba5590c9daf5c9b4555008e68a063e6630` on PR #286.
- Android Workbench run `50514606144`: success. QX Core sync, browser runtime validation, embedded JS syntax, Android host compile **without APK packaging**, local unit tests, report publication, and XML upload all succeeded.
- JUnit artifact `17320661869`: **99 tests, 0 failures, 0 errors, 0 skipped**:
  * ProjectStore 50
  * Android Workspace Bridge dispatcher 5
  * Android Workspace Repair dispatcher 6
  * MCP handshake guards 23
  * MCP transport guards 7
  * Android Build Artifact Store 8
- MCP package run `50514606356`: success, **170/170 tests**.
- QIR run `50514606115`, QX VM run `50514606127`, Browser run `50514606260`, and Web Persistence run `50514606287`: all success.
- Source review: exact provider capability gating, project/job/digest binding, package digest recomputation, artifact path confinement, no-follow file opening, raw binary socket streaming, exact receipt validation, app-private create-only storage, idempotent exact retry, and per-tool timeout were reviewed. No review comments or unresolved review threads were present when checked.
- PR #286 remains open and unmerged; `main` remains at PR #285 merge commit `0d499b5f66c3071e57af6936874ff7b61b54fdc4`. Merge requires separate owner approval.
- **Build/device gate:** no APK/AAB workflow was run; no build job was started; no APK was built, signed, downloaded, transferred, opened, or installed. No physical-device cross-UID Termux socket test or real artifact transfer has been performed. No permission or Termux setting was changed.
- Decision: present PR #286 for owner review and explicit merge approval. After merge, continue with the separate Delivery-page/open/install handoff and remaining browser/device user-flow integration. Keep APK build/install closed until all integration slices are reviewed and approved.


## Phase B18 — Delivery page APK open/share handoff — 2026-12-19

**Status:** implementation on feature branch; exact-head CI pending; not merged. No build, transfer, open, or install was run.

- Base: `main` at `04294a73f4fe2224c2c7b1f62cb8b6492f97e360` (PR #286 merge).
- Branch: `feat/android-delivery-apk-open`.
- Audited the merged B17 receiver and existing Delivery page. B17 stored APKs privately but had no local listing, read-back inspection API, or safe Android content URI for opening/sharing.
- `AndroidBuildArtifactStore.kt` now supports `inspect(jobId)` and bounded listing of the ten most recent valid job artifacts. It accepts only UUID-derived filenames under the app-private artifact directory, rejects symlinks/path escape, enforces the APK size bound, recomputes full SHA-256, and rechecks ZIP paths, entry counts, expanded size, CRC, and AndroidManifest.xml before returning metadata.
- Added `AndroidBuildArtifactProvider.kt`: private non-exported ContentProvider, temporary URI grants only, exact content authority/path/job UUID, read-only file mode, no insert/update/delete, and full artifact reinspection before query/type/open.
- Registered the provider in AndroidManifest.xml with `exported=false` and `grantUriPermissions=true`. No storage permission, internet permission, install permission, or dependency was added.
- Connected Delivery page to list local APKs with size and SHA-256, explicit confirmation before Android ACTION_VIEW, and a separate Android share chooser. Both flows use the private provider URI and temporary read grant. Android's installer/system screen, if available, remains responsible for the final installation confirmation.
- Strengthened transfer success reporting: after the exact Termux receipt arrives, Android reopens the local artifact through `inspect` and compares the recomputed SHA-256 and size with the receipt before reporting success. Transfer completion navigates to Delivery.
- Added `AndroidBuildArtifactStoreTest.kt` coverage for inspection/listing, changed bytes after receipt, and invalid job IDs. Existing receive tests remain unchanged.
- Files changed: `AndroidBuildArtifactStore.kt`, `AndroidBuildArtifactProvider.kt`, `AndroidBuildArtifactStoreTest.kt`, `AndroidManifest.xml`, `MainActivity.kt`, Android README, and this worklog.
- Tests: source changes committed on feature branch; exact-head Android Workbench and repository CI not yet run. No physical-device provider URI, package installer, share chooser, or cross-UID Termux acceptance test has been performed.
- Important limitation: this slice intentionally does not declare `REQUEST_INSTALL_PACKAGES` and does not open Android settings. Therefore Android may block the installer intent; the app reports that clearly and does not change permission state. The share chooser is available without that install permission.
- Build/install state: no workflow dispatch, no build-job start, no APK/AAB build, no transfer, no open/share launch, and no installation. No permission, Termux setting, paid service, external endpoint, or dependency changed.
- Decision: run exact-head Android Workbench, MCP/repository tests, inspect JUnit and source review; then present PR for owner review. Keep actual APK build and device acceptance gates closed until separately authorized.


### Phase B18 — initial exact-head CI evidence — 2026-12-19

- Source head tested: `614d77bf927f072582e24a19a4f10dfb762306d5`.
- Android Workbench run `50515727677`: success. Embedded QX Core sync, browser runtime, JavaScript syntax, Android host compilation **without APK packaging**, local Android unit tests, report publication, and XML upload all succeeded.
- JUnit artifact `17321032329` inspected: **102 tests, 0 failures, 0 errors, 0 skipped**:
  * ProjectStore 50
  * Android Workspace Bridge dispatcher 5
  * Android Workspace Repair dispatcher 6
  * MCP handshake guards 23
  * MCP transport guards 7
  * Android Build Artifact Store 11
- QX Core validation run `50515727631`, QIR `50515727628`, Browser `50515727610`, and Web Persistence `50515727637`: all success.
- PR #287 has seven changed files, no review submissions or unresolved review threads, and GitHub reports it mergeable. It remains open and unmerged.
- No APK packaging, build-job start, transfer, open/share launch, or installation occurred. No physical device was used. The installer permission remains intentionally undeclared.
- The worklog update itself is documentation-only; exact source head above is the code that passed the tests.


### Phase B18 — persistent receipt integrity hardening — 2026-12-19

- Follow-up review identified that recomputing SHA-256 without retaining the original expected digest would detect random corruption but could not distinguish a replacement with another structurally valid ZIP. The receiver now persists a create-only `.receipt` sidecar containing the original job/project binding, project digest, size, SHA-256, and host signature/zipalign flags.
- Every later Delivery listing, explicit open, share, and ContentProvider read compares the current bytes to that stored receipt before ZIP validation. A retry for an already received identical APK can reconstruct a missing receipt only after the exact size and SHA-256 match the retry metadata; a conflicting receipt is rejected.
- Added a regression test replacing the APK with a different but valid ZIP and verifying inspection rejects it.
- This hardening was added after the first B18 CI pass (102 tests). The latest branch head must rerun Android Workbench and repository CI; do not treat the earlier pass as evidence for this latest code.


## Phase B19 — APK signer certificate trust gate — 2026-12-19

- Added `AndroidApkSignerTrust.kt`: reads the APK signing certificate from Android PackageManager (API 26+), requires exactly one current APK content signer, and calculates the certificate SHA-256 fingerprint from the certificate bytes.
- First use displays the full fingerprint and requires an explicit in-app owner confirmation before the app stores a local pin in app-private SharedPreferences. A later different signer is rejected; this implementation deliberately has no silent pin replacement/reset path.
- Both Delivery-page actions (open via Android and share) pass through the signer check after the existing artifact receipt/hash/ZIP reinspection. The read-only content provider independently rechecks the signer pin again when another app opens the granted content URI.
- Trust boundary: first-pin approval is TOFU. The UI warns that this is local acceptance, not independent publisher authentication; the initial fingerprint must be checked against a separately trusted source before approval.
- Extracted the pure fingerprint/pin decision logic into `AndroidApkSignerTrustPolicy.kt` and added nine JVM tests in `AndroidApkSignerTrustPolicyTest.kt`: format validation, Unpinned/Trusted/Changed states, first pin, same-pin confirmation, replacement rejection, invalid input, and corrupt stored pin fail-closed.
- Files added: `AndroidApkSignerTrustPolicy.kt`, `AndroidApkSignerTrustPolicyTest.kt`. Files changed: `AndroidApkSignerTrust.kt`, `MainActivity.kt`, and this worklog.
- No new dependency; existing JUnit 4.13.2 is used.
- Exact-head CI for the final branch head is pending. Earlier 103-test success predates these nine tests and is not evidence for them.
- Remaining gap: PackageManager certificate extraction and ContentProvider handoff require Android runtime/device coverage; JVM tests cover only the pure trust policy.
- No APK build, install, device setting change, paid service, or permission change was performed. Do not merge without explicit owner approval.


### B19 CI correction — 2026-12-19

- Latest Android Workbench run for head `18583cf3500e1f65b57b3fd5a0216fee63a4fe32` failed at Kotlin compilation because one caller in `AndroidBuildArtifactProvider.kt` still referenced the enum under the adapter class after the policy extraction.
- Corrected the remaining caller in `AndroidBuildArtifactProvider.kt`; `MainActivity.kt` already updated. Source review confirms no remaining `AndroidApkSignerTrust.Status` references in the trust adapter, provider, activity, or policy test.
- Fix commit: `152bcf25a8ed9097332300deec419dc0028b45b0`.
- Validation for this fix head is pending; do not treat the prior failed run as passing or claim the new tests executed.


## Phase B20 — dedicated Project Test Suite screen — 2026-12-19

- Added a dedicated Quality-page entry point for the existing Project Test Suite engine through the already approved mobile MCP `qx_smart_test` operation.
- The Quality page lists approved Android-local projects already discovered through the read-only Workspace list; each action passes the exact project ID and fixed `termux-local` provider to the existing assistant allowlist.
- The page now renders the structured `smartTestReport`: overall status, passed/failed/skipped/total counts, per-test IDs/status/summaries, and an explicit coverage limitation.
- The underlying suite is not duplicated: `runProjectSmartTestRunner` continues to invoke QX Core `runProjectTestSuite`. This UI makes the existing connection accessible from Quality rather than claiming a new test engine.
- Coverage remains the four deterministic Termux checks only (component, contract, integration, project). User-flow/browser/device execution is explicitly reported as not included; no false pass is generated for unavailable levels.
- W1–W6 remain deferred. This change does not add tools, capabilities, permissions, external services, dependencies, filesystem writes, build execution, or APK packaging.
- Validation: pending exact-head Android Workbench compile and unit tests, plus repository CI. No physical-device test has yet been performed.


### Phase B20 validation result — 2026-12-19

- Functional Android UI source commit: `a285df03032e3d181f4a15040f78dd6988403e73`; PR head after worklog update will be recorded separately.
- Android Workbench run `50520096352` completed successfully: browser-compatible runtime verification, embedded JavaScript syntax check, Android host Kotlin compilation without APK packaging, and local unit tests all passed.
- Android unit-test report: **112 tests, 0 failures, 0 errors, 0 skipped**. Build log reported `BUILD SUCCESSFUL`.
- Repository validations on functional PR head `766c208c12cdf3e63d3f8b4bf06939edbeebb51c`: QIR run `50520096264`, VM run `50520096283`, browser run `50520096303`, and Web Persistence run `50520096290` all completed successfully.
- These are CI results only. No Android APK was packaged, no APK was installed, and no physical-device MCP/Termux workflow was exercised. At the time of this entry PR #290 was awaiting owner review; that state was superseded when PR #290 was merged to main on 2026-12-19 (see Phase B21 below).


## Phase B21 — Android build-job status UI connection — 2026-12-19

- Added on feature branch `feat/android-build-job-status-ui-2026-12-19`, based on main after PR #290 merge.
- The Integrations page previously exposed an action labelled “عرض آخر حالة بناء Android” but discarded the `qx_android_build_debug_latest` result, so the user received no status details.
- The action now reads the latest job, validates its UUID, then calls the already-advertised `qx_android_build_debug_status` with the exact project ID and job ID.
- The response is accepted only when job ID and project ID match and, when present, the project digest matches the latest-job record. The UI displays the job state, completed phases, APK size/hash prefix when available, and bounded failure details.
- This is read-only status retrieval. It does not start a build, transfer an artifact, open an installer, or install an APK.
- No MCP schema, Termux provider capability, permission, dependency, external service, or device setting changed.
- Validation is pending exact-head Android Workbench compilation/unit tests and repository CI. No APK packaging or physical-device test was run.
- PR #290 was merged to main as `0888475540de7b374ee9db68dfbeb56a8f2e8f93`; its Project Test Suite UI is now part of main. Its CI report was 112 Android unit tests passed, with no failures, errors, or skipped tests; this does not replace physical-device validation.

**Next gate:** validate this focused status-UI change on its exact PR head. Keep Web Build Host deferred, and keep Phase F repair execution behind its separate owner-approval gate.


## Phase B22 — Android Termux permission onboarding and integration continuation — 2026-12-19

- Baseline: current `main` commit `258a704bec73456e769394296d4f7c59e8d50683` (PR #291 merged).
- Re-audited the current Android source and confirmed that Termux MCP discovery/handshake, Workspace read tools, assistant profile, Smart Test Runner, Android Build Host start/status, artifact transfer, private artifact storage, signer trust gate, and Delivery UI are already connected in source. This work must not be described as a fresh implementation of those existing paths.
- The current Integrations page exposes the MCP discovery action and the approved tools it discovers. The Quality page consumes the structured Smart Test report. The mobile Termux test context remains limited to four deterministic checks: component, contract, integration, and approved-project manifest binding; browser/user-flow/device test executors are not present.
- Android Build Host start/status and artifact-transfer actions are present in the app source. PR #291 added verified latest-job status retrieval and was merged as `258a704bec73456e769394296d4f7c59e8d50683`. Its exact-head CI completed successfully, including Android Workbench compilation/unit tests and repository checks. This does not constitute a real Termux build or APK transfer on the phone.
- Artifact receive and Delivery are present in source with private storage, size/hash/ZIP validation, PackageManager signer trust gate, non-exported ContentProvider, and explicit open/share actions. The physical signer extraction, transfer, URI handoff, installer/share, and device flows remain unverified.
- Previous device setup evidence: Termux `allow-external-apps=true` was written successfully. At the last device check, `com.termux.permission.RUN_COMMAND` had not been granted because ALI-QX was not yet installed. The permission must be granted by the owner from Android App Info; it cannot be silently granted by the app.
- Added a conditional setup card and button in `MainActivity.kt` to open ALI-QX App Info when RUN_COMMAND permission is missing. This does not request/grant the permission or change Termux settings.
- PR #292: `feat/android-termux-permission-guidance-2026-12-19`, initial source commit `4b5dc87a59e5777a061c33222067e2912c1e8bd0`; the current PR head is tracked in GitHub metadata. One source file changed; PR opened and confirmed mergeable. Exact-head Android Workbench and CI are pending; no run was visible at the time of this entry.
- Web Build Host remains not connected to Android/Termux. The dedicated Quality-page Project Test Suite report is already connected through the Smart Test Runner; broader user-flow, browser, and Android-device executors remain unavailable and must not be counted as passed.
- PR #275 native repair bridge remains draft and unmerged. Its latest commit `f927d6e1dac87b06144bd0510dd1904d34e1758f` has no GitHub Actions push workflow run visible and only Netlify preview status; exact-head Android compile/JUnit and security review are still required before merge. This capability changes project files only through native approval and remains separately gated.
- Compatibility audit found PR #275 is based on an older main snapshot and its branch copies of `MainActivity.kt`, `TermuxMcpClient.kt`, `TermuxMcpHandshakeGuards.java`, and `AndroidWorkspaceBridgeServer.kt` do not contain the later B18–B21 artifact-transfer/build-status changes now present on main. Merging #275 as-is would regress those connections. Any repair work must be ported onto a fresh branch from current main and revalidated; do not merge the stale branch directly.
- Security review of the proposed persistent signer in #275 found two issues to resolve before porting: the stored public-key bytes are outside the AES-GCM authenticated ciphertext and the loaded key pair is not checked for public/private correspondence; additionally, the file is read fully before its maximum-size check. These appear fail-closed/availability and integrity-hardening concerns, but they must be corrected and tested before relying on the persistent identity.
- PR #237 duplicates tests already present on main; PR #218 records a historical 2026-12-13 APK and is not current package evidence; PR #289 is documentation-only and based on an older main snapshot. No stale PR was merged or closed, and no branches were deleted.
- No APK was built, transferred, opened, or installed. No Termux settings, Android permissions, external services, paid dependencies, or release settings were changed.

**Next actions:** validate PR #292 exact-head CI; then continue source-level gap audit. Physical Termux/MCP and Workspace acceptance must wait until a later owner-approved APK build/install step. Keep W1–W6 deferred. Do not enable or merge repair execution without exact-head validation and a complete security review.


## Phase B23 — Exact-head validation correction — 2026-12-19

- Corrects the pending-CI statement in Phase B22 using the completed GitHub Actions evidence for PR #292 head `40eb66f5db3cc51d02d2693562e4d02139c7f100`.
- Android Workbench run `50522085839` completed successfully. All steps succeeded: Node 24, Java 21, Gradle 9.9.4, Android SDK setup, embedded QX Core synchronization, browser-compatible runtime verification, UI JavaScript syntax check, Android host compilation without APK packaging, Android local unit tests, detailed test report publication, and XML report upload.
- The exact-head QIR run `50522085762`, VM run `50522085764`, Web Persistence run `50522085832`, and browser run `50522085898` also completed successfully.
- This is CI/source validation only. No APK was packaged, no physical Android/Termux permission was granted, and no device-level Termux MCP or Workspace invocation was tested.
- PR #292 remains open and unmerged; main remains unchanged. The next source-only task is to complete the current-main integration inventory without importing code from stale branches. Device acceptance remains gated on a later owner-approved APK build/install.


## CI regression correction — revision comparison test — 2026-12-19

- Baseline: `main` commit `11cc498f18adb34ee660c7a536ca209af7e5942b` (PR #292 merged).
- The post-merge Android Workbench run `50522999327` compiled the Android host and passed the embedded QX runtime and JavaScript syntax checks, but its unit-test task failed: 111/112 tests passed.
- Inspected the JUnit XML artifact `17323742414`. The sole failure was `ProjectStoreTest.compareRevisionsReturnsOnlyTheSelectedFilesSnapshots`, with `IllegalArgumentException: اختر نسختين مختلفتين للمقارنة`.
- Root cause: the test selected index 0 twice from a revision list sorted only by filesystem modification time. Two snapshots created within the same timestamp resolution can tie, so index 0 is not guaranteed to identify the newly added distinct snapshot. The production method correctly rejected comparing the same snapshot twice.
- Corrected the test to select the second snapshot by a filename distinct from the first selected snapshot, rather than relying on unstable ordering. No production behavior, data format, permissions, dependencies, or app settings changed.
- Change is isolated on branch `fix/android-revision-comparison-test-order-2026-12-19`, based on the exact current `main` head. Exact-head CI is pending; no merge, APK packaging, installation, or device test was performed.
- The 12 language groups and 72 symbols remain deferred by owner direction; this correction is limited to the current Android app integration test.


## Phase B26 — Termux RUN_COMMAND foreground-service launch — 2026-12-20

- Owner approved a focused correction after the installed foreground-dispatch APK continued to receive Android's `Not allowed to start service ... app is in background uid null` rejection.
- Reviewed the current Termux RUN_COMMAND implementation and official Android foreground-service launch guidance. Termux's `RunCommandService` calls `startForeground()` from `onCreate()` and again in `onStartCommand()`, then forwards the command to its own `TermuxService`; this satisfies the service-side promotion contract for `startForegroundService()`.
- Changed the existing explicit, fixed Termux service invocation in `TermuxMcpClient.executeMcpRequest` from `appContext.startService(commandIntent)` to `appContext.startForegroundService(commandIntent)`. The request still targets only `com.termux/.app.RunCommandService` with the same fixed Node executable, MCP script, work directory, bounded stdin, result PendingIntent, permission check, and allowlisted MCP tool catalogue.
- New branch: `fix/termux-run-command-foreground-service`, created directly from main commit `d6df304781bdf23276ca700a0c26772450f66fc1`. Source commit: `3f06080e2b85d9500c742488b606b40db8921de2`.
- Only `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt` is changed in the code portion. No new permission, service, dependency, Termux setting, shell path, external endpoint, or paid component was added. Main and the existing draft PR #295 were not changed.
- Android documentation notes that foreground-service starts remain restricted while an app is backgrounded on newer target SDKs, with an exemption for a user action on an app UI element. Therefore the call must be initiated by the user's visible in-app connection action; this source change is not a guarantee of device acceptance.
- Validation state: source change committed only. Exact-head Android compilation/unit tests and repository CI are pending. No APK was built, installed, or tested on a device; no merge was performed.
- Decision: keep this branch isolated and validate exact-head CI before requesting a one-time owner-approved device retest. Do not merge automatically.


### Phase B26 — exact Termux 0.118.3 / Android API compatibility review — 2026-12-20

- Rechecked the exact installed Termux release tag `v0.118.3`, not only current upstream: `RunCommandService.onCreate()` calls `runStartForeground()`; `onStartCommand()` repeats it; `runStartForeground()` calls Android `startForeground()` with Termux's notification. The service then forwards execution to TermuxService.
- Exact Termux v0.118.3 Gradle configuration sets `targetSdkVersion=28`; ALI-QX sets `targetSdk=35`. Android's cross-app background-FGS restriction applies only when both the caller and target app target Android 12/API 31 or later. Termux 0.118.3 does not, so the specific cross-app restriction does not block ALI-QX from using `startForegroundService()` to invoke this Termux service on Android 13.
- Android's `Context.startForegroundService()` contract requires the target service to promote itself promptly. The exact Termux 0.118.3 implementation promotes in `onCreate()`, before command processing in `onStartCommand()`. This matches that contract.
- Therefore the one-line API replacement is technically aligned with the actual Termux 0.118.3 implementation and the Android target-SDK compatibility rules; it is not merely an unverified guess. It directly removes the normal-background-service start path that produced the observed `Not allowed to start service` rejection.
- Remaining evidence gap: GitHub Actions produced no workflow runs for this PR head. The only commit status returned is Netlify deploy-preview success, which is not an Android build/test. No Android compile, JUnit, APK package, or device acceptance result exists for this head. Do not describe the patch as CI-verified or device-proven, and do not merge until those checks are available and pass.
- The previous sentence in Phase B26 saying the call must be initiated from a visible UI action is conservative but not required for this exact cross-target combination; the decisive compatibility fact is Termux target SDK 28. Keep the patch isolated pending Android validation.


### Phase B27 — missing caller permission found and corrected — 2026-12-20

- Deeper Android API review found a concrete omission in the initial B26 patch: ALI-QX calls `Context.startForegroundService()` but its manifest did not declare `android.permission.FOREGROUND_SERVICE`. Android documents that callers targeting API 28+ must declare this permission; without it the call can fail with `SecurityException`. This was a real defect in the earlier patch, so B26 alone was not a complete fix.
- Added only the normal (non-runtime) `android.permission.FOREGROUND_SERVICE` permission to the ALI-QX manifest. Existing `com.termux.permission.RUN_COMMAND` remains unchanged and is still required to access Termux's exported service.
- Confirmed the cross-app background-start rule from Android documentation: when one app starts a foreground service owned by another app, the API 31+ background-start restriction applies only if both apps target API 31+. ALI-QX targets API 35, while the exact installed Termux v0.118.3 targets API 28; therefore that specific cross-app restriction does not apply to this pairing. This is distinct from ALI-QX starting its own foreground service.
- Confirmed exact Termux v0.118.3 `RunCommandService` calls `startForeground()` in `onCreate()` and `onStartCommand()`, then forwards the command to `TermuxService`.
- Branch now contains the foreground-service API change plus the required caller permission. No new runtime permission prompt, new service, dependency, shell access, Termux configuration, external endpoint, or paid component was added.
- Exact-head Android CI and physical device acceptance remain pending. A Netlify status is not Android validation. No APK has been built or installed from this branch; no merge performed.
- Decision: treat the missing permission as a confirmed correction to B26; keep PR #296 draft and isolated until Android build/tests are green. Do not ask the owner to install an unverified APK.

### Phase B28 — JSON-RPC response diagnostics and mobile tools/call coverage — 2026-12-20

- Owner explicitly approved safe diagnostics and an integration test on PR #296, with the explicit restriction: do not build an APK.
- Updated `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpHandshakeGuards.java` so identity failures report the JSON-RPC version value, response ID type/value (strings capped at 32 characters), and expected numeric ID. No response-identity rule was relaxed; non-`2.0` versions and non-numeric/mismatched IDs remain rejected.
- Updated `applications/ali-qx-android/app/src/test/java/com/ali/qx/TermuxMcpHandshakeGuardsTest.java` with an assertion that the diagnostic identifies the failed fields safely.
- Updated `integrations/mcp-server/test/mobile-stdio-ai-assistant.test.js` with an end-to-end mobile-envelope `tools/call` test. It sends a deliberately non-allowlisted tool name so the assistant facade returns a safe denial without executing a project operation, then checks the exact JSON-RPC version, numeric request ID, and denial result.
- Commits on the existing PR branch: `89333d2cc6590615a9303d49cf130a2fc7663dc0` (diagnostic), `3fdd9f56b38337aa119de54fa2d2273019b21850` (Android unit test), `67f6eaedc6dcfadd0115b74d91022d4902573a6f` (MCP integration test), `e08b725584b4c3242ee292323163afb173eda88d` (test newline correction).
- Exact-head PR checks were automatically queued: MCP package tests run #549 (`50585857893`) and Android Workbench Verification run #348 (`50585857907`). At log time both were queued/pending; results are not yet established. Android Workbench workflow compiles Kotlin and runs unit tests; it does not assemble/package an APK. MCP workflow runs the MCP package test suite.
- No APK workflow was dispatched; no APK was built, uploaded, installed, or tested. No local tests were run. PR #296 remains draft/open; main remains unchanged; no merge or device retest occurred.
- Decision: wait for exact-head MCP and Android test results before interpreting the diagnostic. The runtime root cause and physical-device behavior remain unconfirmed.

### Phase B29 — exact-head test outcome review — 2026-12-20

- MCP package workflow run #549 (`50585857893`) completed successfully on code head `e08b725584b4c3242ee292323163afb173eda88d`. Its test output explicitly includes the new mobile assistant `tools/call` response-identity integration test: PASS. Full Node test suite: 171 passed, 0 failed; independent STDIO smoke test and durable-audit verification also passed.
- Android Workbench Verification run #348 (`50585857907`) was cancelled before any job was created. Therefore Kotlin compilation and Android JUnit results remain unverified; cancellation is not a test pass or failure.
- The later commit `3e0866ee1edbf23921b719bfe4c2d4f098b526a0` only appends this work-log record; it does not change tested source or tests.
- No APK build workflow was started. No APK was produced or installed. No device retest occurred.
- PR #296 remains open and draft, unmerged, based on main `d6df304781bdf23276ca700a0c26772450f66fc1`; comparison reports 11 commits ahead and 0 behind. Main remains unchanged.
- Decision: MCP-side transport/facade identity coverage is green. Android guard diagnostic unit test still needs Android test execution; root cause remains undetermined until the next real response exposes the diagnostic fields. Keep PR draft; do not merge or build APK.


### Phase B30 — Android test-only workflow exact-head verification — 2026-12-20

- Owner approved adding an Android verification trigger for the existing fix branch, with no APK build. Updated only the push branch filter in `.github/workflows/ali-qx-android-workbench-checks.yml`; the workflow's build steps remain limited to runtime checks, Kotlin compilation, and local unit tests. No assemble/package/sign/upload APK step exists in this workflow.
- The workflow ran as GitHub Actions run #352 (ID `50586327465`) on exact branch head `580a8620337c97c51f69c822f253ebe74451e84f`; final run conclusion: success. Job `verify-phone-workbench` completed successfully.
- Logs confirm QX Core synchronization and browser-runtime checks passed; Android host Kotlin compilation completed with `BUILD SUCCESSFUL`; `:app:testDebugUnitTest` completed with `BUILD SUCCESSFUL`; published JUnit summary reports 113 tests, 0 failures, 0 errors, 0 skipped. The new `TermuxMcpHandshakeGuardsTest.identityFailureIncludesSafeFieldDiagnostics` test is explicitly PASS.
- This is CI compile/unit-test evidence only. It does not prove Termux RUN_COMMAND works on a physical phone or that the original JSON-RPC response-identity error is resolved. No APK was built, uploaded, installed, or tested; no device retest occurred.
- PR #296 remains open and draft, unmerged. Comparison against `main` reports 14 commits ahead and 0 behind, with merge base/main `d6df304781bdf23276ca700a0c26772450f66fc1`; no change was made to main. Netlify deploy-preview success is not counted as Android validation.
- Decision: record Android source compilation and 113/113 JUnit tests as green; retain PR as draft. Do not merge or build an APK without separate owner approval. Physical-device validation remains outstanding.


### Phase B31 — distinguish missing versus explicit-null JSON-RPC response ID — 2026-12-20

- Owner approved a narrowly scoped safe diagnostic on PR #296, with no APK build.
- Updated the Android MCP response-validation call to pass only structural metadata to the guard: whether the top-level response contains `id`, whether its value is explicit JSON null, and the top-level key names.
- Updated `TermuxMcpHandshakeGuards` to include those flags and a bounded, sanitized list of at most 12 response keys (40 characters per key) in identity-failure diagnostics. No response body values, project data, tool arguments, stdout contents, or credentials are recorded.
- Kept the strict protocol checks unchanged: JSON-RPC must remain `2.0`, and the response ID must remain numeric and equal to the expected ID. No fallback ID or relaxed validation was introduced.
- Added Android unit tests for both a missing `id` key and an explicitly-null `id` value, including sanitization of unexpected key names.
- Commits on the existing PR branch: `5565399b367f4d3c90762af7869cfcd586dadd5e` (Kotlin response metadata), `42ff10d36c187001803740cae50869cea34248ab` (guard diagnostics), `95a7ae60b1b7a5d44dac8d90b3ee06d60e228d8e` (unit tests).
- Exact-head CI has not yet been inspected in this entry. No APK workflow was dispatched; no APK was built, installed, or tested. No merge was performed; main remains untouched.
- Decision: inspect exact-head Android compile/unit-test and MCP package workflow results before any further action. Device-side root cause remains unconfirmed.


### Phase B32 — safe JSON-RPC error and request-shape diagnostics — 2026-12-20

- Owner approved a focused diagnostic follow-up after the phone reported a JSON-RPC 2.0 error response with top-level keys `jsonrpc,error` and no response `id`.
- On the existing `fix/termux-run-command-foreground-service` branch, extended the Android identity-failure diagnostic to include only the request method, whether the locally generated request ID is present, whether the locally generated protocol metadata is valid, and the JSON-RPC error code/message when present.
- Error messages are restricted to a conservative ASCII character set and capped at 160 characters. No request arguments, project paths, stdout, response payload, credentials, or file contents are logged.
- Strict JSON-RPC identity validation remains unchanged: version must be `2.0`, response ID must be numeric and match the expected ID. No fallback ID or bypass is introduced.
- Added an Android unit test for a missing-ID error response, checking safe request-shape fields, error code/message sanitization, and exclusion of unsafe characters.
- Files changed: `TermuxMcpHandshakeGuards.java`, `TermuxMcpClient.kt`, `TermuxMcpHandshakeGuardsTest.java`, and this work log.
- Validation: source/test changes committed on the existing PR branch; exact-head Android compile/unit-test and MCP CI results are pending. No APK build, install, device test, merge, or main-branch change.
- Decision: wait for exact-head CI before asking for another phone-side diagnostic result.


### Phase B33 — successful real Termux Android Build Host smoke build — 2026-12-20

- Owner authorized preserving and publishing the successful local Android Build Host smoke result.
- Environment: Android 13 / Termux aarch64; Node.js 26.15.1; OpenJDK 21.0.13.1; system Gradle 9.9.4; Android Gradle Plugin 9.5.3; Android SDK Platform 37.1; SDK Build Tools 36.0.0.
- Installed/used Termux-native verifier paths: `$PREFIX/bin/aapt2`, `$PREFIX/bin/apksigner` (Termux wrapper), and `$PREFIX/bin/zipalign`. Termux `aidl` is installed. The smoke command explicitly supplied the AAPT2, apksigner, and zipalign overrides.
- Exact command was run from `$HOME/ALI-QX` with Java 21, Android SDK environment variables, and the three `QX_ANDROID_*` overrides, invoking `node engine/qx-core/scripts/android-build-host-smoke.mjs`.
- Actual script result: `status: completed`; all five lifecycle phases completed: `compile`, `build`, `run`, `package`, and `version`.
- Produced Debug APK: `$HOME/ALI-QX-Android-Builds/android-sha256:6b00eb098-be83b674-ab49-4d70-9b09-48998185c55e/app/build/outputs/apk/debug/app-debug.apk`.
- APK size: 1,371,368 bytes. SHA-256: `3e7b8bb6f358bd5c93cd62c67ce300d737cfd0e50f5ebca939df32911d5b204b`.
- The host reported `apkSignatureVerified: true` and `apkZipalignVerified: true` for that exact APK. Toolchain reported by the run: Java 21, Gradle 9.9.4, AGP 9.5.3, Gradle source `system-gradle`.
- This is a real local Android build and package verification on the owner's Termux device, not a mocked unit test. The smoke script's `run` phase is the generated-project lifecycle phase; it is not evidence that this APK was installed or launched by Android.
- Acceptance boundary: the APK is the approved generated demonstration project, not the ALI-QX production phone application. It is a Debug APK, not production/release-signed. No installation or device launch of this exact APK was performed in this verification. No APK binary was uploaded to GitHub; this record publishes the exact local path, size, and digest.
- Source commit/worktree SHA was not captured in the smoke output, so this record deliberately does not attribute the local APK to a specific Git commit. The repository evidence is documentation-only and does not modify application source.
- Certificate record: `docs/ANDROID-BUILD-HOST-TERMUX-SMOKE-CERTIFICATE-2026-12-20.md`.
- Decision: mark the local Termux Build Host smoke path PASS for the exact toolchain and verifier configuration above. Keep release signing, production app build, installation/launch of this smoke APK, and end-user phone-app acceptance as separate unverified gates.

## Phase B34 — owner-accepted ALI-QX Android APKs: previous branch and current main — 2026-12-20

- Owner confirmation: both tested ALI-QX Android application builds were installed and worked successfully on the owner's phone. The earlier APK from the previous build branch `ALI-QX-native-build-51` was tested successfully; the owner then removed that older installation, installed the newer APK built from current `main`, and confirmed the newer application also works successfully.
- Previous build evidence retained from the earlier work record: source workspace `ALI-QX-native-build-51`, source commit `2cd7041961d0e07b879915f4a1feada44f9f2344`; APK previously copied as `ALI-QX-1.1.0-debug.apk`, SHA-256 `beaa309ee175f4bd758e4638efd615de139ff8bfe6bc874a9dcd1b49983573da`. Owner-reported installation/device test: PASS.
- Current-main source: repository `alisrm73/ALI-QX`, branch `main`, commit `5862642f133a67c5606675f10a53c41277ba9b5d`. A separate clean review workspace `ALI-QX-main-review` was used; the protected original local `ALI-QX` workspace and its uncommitted changes were not used as the build workspace.
- Current APK build: Gradle offline Debug build completed successfully using the already available local Java 21, Gradle 9.9.4, Android SDK and Termux-native AAPT2. No dependency download was required. The build completed 36 tasks and synchronized the 19 declared QX Core modules.
- Current APK path in the review workspace: `applications/ali-qx-android/app/build/outputs/apk/debug/app-debug.apk`. APK SHA-256: `8805afa887ea65d70dfcb297ab0c1b63bf2e6a6c648836205d6aa2b2014e1170`. Signature verification passed (V2 signature; one debug signer); `zipalign -c -v 4` passed.
- Current APK was copied without overwriting an existing file to the owner's Downloads folder as `ALI-QX-1.1.0-main-debug.apk`. The copied file's SHA-256 was checked and matched the built APK exactly: `8805afa887ea65d70dfcb297ab0c1b63bf2e6a6c648836205d6aa2b2014e1170`.
- Owner confirmation on 2026-12-20: the older app was removed, the newer main-based APK was installed, and the newer app is working successfully. Device installation and launch acceptance for the current-main APK: PASS (owner-confirmed).
- Acceptance decision: the current `main` build is the accepted baseline for the ALI-QX Android application. The earlier branch build is also recorded as a successful tested predecessor. This records the two successful APK/device outcomes; it does not claim release signing, Play Store readiness, or completion of all remaining product capabilities.
- Scope and safety: this entry documents the verified build and owner-reported device result only. No application source, Netlify file/configuration, branch history, or local protected workspace was changed as part of this documentation update. No paid service or dependency was introduced.
- Next step: continue from the accepted `main` baseline, preserving the existing roadmap and pending capability gates. Any further source changes, installation, release signing, publishing, or configuration changes require their normal review and owner approval.



## Phase B35 — successful live Termux MCP tool invocation and concise result UI — 2026-12-20

- Owner-run device evidence: from the installed ALI-QX app, the owner invoked the read-only `qx_android_toolchain_probe` MCP tool through the Termux provider. The returned MCP result had `resultType=complete`, `isError=false`, and server identity `ali-qx-ai-assistant-mcp` version `0.1.0`.
- The structured report declared `ready=true`. All seven required checks were available: Node.js 26.15.1, Termux, Java 21, Gradle 9.9.4, Android SDK, Android platform android-37.1, and Android Build Tools 36.0.0. Android NDK was missing but explicitly optional (`required=false`).
- This is direct device evidence that the installed app invoked Termux RUN_COMMAND, reached the local MCP server, executed a real read-only tool, and received a valid structured result. It does not by itself prove every MCP tool or the full project build/repair workflows. The earlier Parse error is not generalized as resolved for every request; this specific tool invocation completed successfully.
- Updated `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt` so the integrations screen no longer displays the full raw MCP JSON inline. It now shows a concise result summary; the full response remains available on demand through `عرض التفاصيل التقنية`, in a selectable monospaced scroll view. The Android toolchain summary reports readiness, required-check counts, any missing required checks, and optional NDK status.
- Source change committed directly to `main`: `ae9d8a2ed9f0deb8bd96454b37a31cd5d5f53a83` (`feat(android): keep MCP tool details behind a concise summary`).
- Validation boundary: source update was applied through GitHub and must be rebuilt and checked on the owner's Termux device. No post-change Gradle compile, APK build, install, or UI test has yet been performed. No GitHub Actions workflow was triggered, avoiding quota use. The currently installed APK therefore does not yet include this UI improvement.
- Safe next device test: create a small QX project inside ALI-QX, complete its specification and explicitly approve that exact version, then use Integrations → MCP discovery → `عرض مشاريع التطبيق المحلية المعتمدة` → `فحص نموذج QX المعتمد`. The workspace bridge exposes only owner-approved projects; this read-only path reads the approved manifest through Termux and validates it through QX Core. Follow with `عرض الملفات` or `تحليل مساحة المشروع` as read-only checks. Do not start a build, repair, or file write as part of this connectivity test.
- Decision: accept the successful toolchain probe as a confirmed live MCP integration milestone; retain detailed JSON for troubleshooting but hide it from the normal screen. Keep the existing Netlify configuration unchanged. No paid services, new dependencies, W3 work, or Ali-App builder work.


## Phase B36 — keep project specification actions visible on small screens — 2026-12-20

- Owner-reported issue: the QX project specification dialog showed the description, requirements, and pages, but the form could not be scrolled to reach its action buttons; the owner could not save the draft.
- Source review confirmed that the fields were inside a ScrollView, but its height was not bounded. The dialog also contains a title, explanatory message, and fixed action buttons, so an oversized custom view could push the actions outside the visible area.
- Updated applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt: the specification fields now use a fill-viewport vertical ScrollView with a bounded height (up to 420dp, constrained by available display height). The save-draft and submit-for-review buttons remain dialog actions outside the scroll view.
- Scope: layout-only correction. No changes to the specification schema, digest generation, save logic, review flow, approval confirmation, workspace bridge, Termux/MCP behavior, Netlify, or project files. The owner's unsaved form text was not programmatically recovered or altered.
- Source commit on main: 9ca73c0e04ebbe4007fd7d296213a6f4385b7c75 (fix(android): keep project specification actions visible).
- Validation status at documentation time: source patch committed; Gradle build, APK signing/zipalign checks, installation, and device UI verification are pending. No GitHub Actions workflow or paid service was used.
- Next step: build the updated Debug APK using the already verified offline Termux toolchain, then have the owner install and verify that the specification fields scroll while the save button remains visible. Do not submit or approve the project model without the owner's separate explicit confirmation.


## Phase B37 — safe diagnostics for Android Workspace bridge creation — 2026-12-20

- Owner approved a narrowly scoped diagnostic change after the installed app exposed the ten core MCP tools but not the four optional Workspace tools.
- Source review found that `TermuxMcpClient.executeMcpRequest()` constructed `AndroidWorkspaceBridgeServer` inside `runCatching { ... }.getOrNull()`. Any constructor failure was silently converted to a null bridge, so the mobile MCP envelope omitted `workspaceBridge` and the Node server correctly advertised only its core catalogue.
- Updated `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt` to retain a bounded diagnostic status for the current MCP request: `workspaceBridge=created`, or `workspaceBridge=unavailable` with exception type and a short sanitized message. Absolute paths, UUIDs, and token-shaped strings are redacted; diagnostic text is bounded. The status is appended to the existing transport diagnostic metadata, available in the technical details view.
- No credentials, bridge token, socket name, project identifiers, tool arguments, project contents, or file contents are intentionally recorded. No retry, permission change, network endpoint, or relaxed security behavior was added. Bridge creation, authenticated abstract UNIX socket transport, read-only Workspace routes, and approval gates are unchanged.
- Files changed: `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt` and this work log.
- Source commits on `main`: `d852fe9177566a19a79d51bc47b8fb3b2d5a64b3` (diagnostic capture), `68cdb8b94cc4b224b75103205f75cbf72bac53fc` (sanitizer correction).
- Validation status: source edits were applied through GitHub and require an offline Android compile/build plus owner-side installation and one MCP discovery retest. No build, APK, installation, or device test has yet been performed for this diagnostic change. No GitHub Actions workflow was triggered; no paid service or dependency was added.
- Project boundary: `MCP-Test-01` remains a draft. No submission or approval was performed. Workspace project listing still intentionally exposes only projects with a valid approved QX manifest; this diagnostic change does not alter that policy.
- Decision: build and install a diagnostic Debug APK only after the owner-side offline build step; inspect the technical transport details for the bridge status, then decide the next fix from the observed exception. Keep the project draft and all file contents unchanged.


## Phase B38 — Termux-side Workspace bridge diagnostics — 2026-12-20

- Owner approved a bounded diagnostic addition to identify why the optional Workspace MCP tools were absent from the Android assistant catalogue.
- Updated `integrations/mcp-server/src/mobile-stdio.js` to report only validated setup metadata on stderr: whether bridge configuration is absent, accepted, or rejected; a bounded error type/code for rejected configuration; whether the optional approval public key is available; and the number of Workspace tools attached to the MCP server (0–4). No socket path, session token, project ID, tool arguments, or project/file contents are logged.
- Important distinction retained: failure to obtain the optional approval public key does not discard an otherwise valid read-only Workspace client. The diagnostic reports approval-key availability separately from configuration acceptance and Workspace tool attachment.
- Updated `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpTransportGuards.java` and `TermuxMcpClient.kt` to accept only a strict diagnostic field pattern and include the validated Workspace status in the existing technical transport details. Raw stderr is not surfaced.
- Added Node regression coverage in `integrations/mcp-server/test/mobile-stdio-ai-assistant.test.js` for absent, accepted-but-unreachable, and rejected bridge configurations; the tests assert tool counts and that a sample secret is not logged. Added Android diagnostic-filter tests in `TermuxMcpTransportGuardsTest.java`.
- Files changed: `integrations/mcp-server/src/mobile-stdio.js`, `integrations/mcp-server/test/mobile-stdio-ai-assistant.test.js`, `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpTransportGuards.java`, `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpClient.kt`, and `applications/ali-qx-android/app/src/test/java/com/ali/qx/TermuxMcpTransportGuardsTest.java`.
- Source commits on `main`: `16982fd2cf3cb6cc4391773388c97ce082187aed` (Termux diagnostic), `b537cedea64cb2300a3f5778adeec2d053f8b4ed` (stderr line framing), `b23341e0d83094d8d67e047447d9d2c7736c7950` (Node regression tests), `c837dacab38fdeb509a99a7dc7e8250589581238` (test framing correction), `009faab8f15f46b0f221a5f120f99967cb52dab4` (Android diagnostic filter), `9553b8aa177adc66e61694da3391885f419faf06` (surface validated status), `42b0ab7a5916346411f1c4b56543f067cd24eec4` (Android regression test), and `388844ac721805b6455940c0a706093cc4f41ab3` (test fixture newline correction).
- Validation status (updated 2026-12-20): the B38 Node regression tests are included in the complete MCP suite, which passed 173/173 with 0 failures, 0 skipped, and 0 cancelled in the isolated B39 test worktree using the already-present compatible local dependency tree. Android unit tests and Gradle build remain unexecuted: the owner-side Gradle attempt stopped before task execution because no Android SDK/ANDROID_HOME/local.properties was available, and a read-only search found no SDK platform/build-tools directories under Termux home. No APK signing/zipalign check, installation, or device-side bridge retest was performed. No dependency was downloaded or installed; no paid service or quota was used.
- Security and scope: no transport, socket, authentication, workspace authorization, read-only policy, project approval, repair approval, or Netlify behavior was changed. No project data was read, written, submitted, approved, or deleted. Existing B37 diagnostic remains intact.
- Next step: after the next agreed grouped development checkpoint, run the focused Node and Android tests and the offline Android build; only then prepare one combined Debug APK for owner installation and inspect the resulting technical diagnostics. Do not install an APK after this phase alone.



## Phase B39 — anchor audit export directory traversal on Android — 2026-12-20

- Owner approved the follow-up fix after B39 targeted tests passed (19/19) but the full MCP suite exposed two audit-export failures and five missing-\`jose\` module imports.
- Source review confirmed \`scripts/export-audit-log.mjs\` still opened the filesystem root directly before walking to the requested export parent. On this Termux device, opening \`/\` is denied even though the private home and \`/data/data/com.termux/files/usr/tmp\` are available.
- Updated \`integrations/mcp-server/scripts/export-audit-log.mjs\` to anchor descriptor-relative traversal at the most specific matching OS-provided private home or runtime temp directory. Filesystem root is explicitly excluded as an anchor. Descendant traversal continues through \`/proc/self/fd\` with \`O_DIRECTORY | O_NOFOLLOW\`; paths outside those trusted roots are rejected.
- No audit data, export files, credentials, permissions, symlink protections, or export verification rules were changed. No dependencies were installed or downloaded.
- File changed: \`integrations/mcp-server/scripts/export-audit-log.mjs\`.
- Source commit on \`main\`: \`ed5641d60b0a2f9cb07a745962074313be8dabd6\`. The updated file was fetched again from \`main\` and its new blob SHA verified as \`d19f556f63285784d1eb1a758732952322785669\`.
- Dependency investigation: the existing local \`ALI-QX-MCP-CLEAN/integrations/mcp-server/node_modules\` contains \`jose 6.3.1\`, matching the exact package version required by \`package.json\`. The B39 test worktree currently links to \`$HOME/ALI-QX/node_modules\`, where \`jose\` is absent. No symlink or dependency directory has been changed yet.
- Validation status: after linking the already-present local dependency tree (including exact `jose 6.3.1`) in an isolated detached worktree, targeted audit-store, audit-export, and mobile-stdio tests passed 26/26. The complete MCP Node test suite then passed 173/173 with 0 failures, 0 skipped, and 0 cancelled. This supersedes the earlier B39 full-suite result of 149 passed and 7 failed; the two export failures are fixed, and the five module-import failures were resolved for testing by using the existing compatible local dependency tree without downloading packages. No APK build, signing, installation, or device UI verification was performed for this phase.
- Next step: when an Android SDK is available through an already-approved free local setup, run the focused Android unit tests and grouped offline Android build from an isolated worktree. Until then, retain the successful 173/173 MCP result, do not claim Android verification, and do not package or install an APK. No SDK installation, dependency download, paid service, or quota use is authorized by this entry.

## Phase B40 — local QX assistant conversation foundation — 2026-12-21

- Owner approved implementation of the first bounded assistant UI phase on main; the technical scope is a native Arabic conversation screen with app-private local persistence only.
- Added applications/ali-qx-android/app/src/main/java/com/ali/qx/AssistantConversationStore.kt: versioned JSON storage under the app-private files directory, atomic file replacement, symbolic-link/path checks, strict role/content validation, a maximum of 100 messages, an 8 KiB per-message limit, and a 128 KiB total storage limit. Corrupt history fails closed and is retained for diagnosis.
- Added applications/ali-qx-android/app/src/test/java/com/ali/qx/AssistantConversationStoreTest.kt: five tests cover ordered persistence/reload, invalid and oversized input, message-count limit without dropping existing messages, explicit clear behavior, and preservation of corrupt history.
- Updated applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt: added the Arabic Assistant bottom-navigation destination, local message display/composer, save and reload behavior, and a confirmation dialog before clearing the local conversation.
- Source commits directly on main: b6490c9dfde61dd90a1bb2cc08082bd4bb7e1496 (conversation store), 386bcaf4fffc2e00c63f735ac9c51c43c18e3c11 (store tests), and 81f0db23534e95363462e4d32fca228787529b5c (assistant UI).
- Scope protections: no provider/model/endpoint/API key, no internet permission or CSP change, no Termux MCP behavior change, no dependency change, no project/workspace access, no automatic assistant response, no build/install, and no paid service or quota use.
- Validation status: source files have been fetched back from main and their current blob identities verified. The five new JUnit tests have been authored but have not yet been executed; Android/Kotlin compilation and UI/device verification remain pending. No APK has been built or installed.
- Next step: run the focused Android unit test and offline compile through the owner's existing Termux toolchain, without installing/updating tools or requesting Android SDK setup. If those pass, run the broader Android unit test suite and then update this record with actual results before proceeding to the MCP integration phase.


### Phase B40 validation update — 2026-12-21

- Owner-run Termux validation used the isolated worktree `ALI-QX-assistant-b40-validation` at the current `main` source. The existing Android platform directories are `android-37.1` and `android-37.0` under `$PREFIX/opt/android-sdk`; no SDK installation or environment change was made.
- Initial Gradle resource processing failed because the Maven AAPT2 daemon could not load Termux's `libtermux-exec-ld-preload.so`. Re-running with the already-installed Termux AAPT2 override (`-Pandroid.aapt2FromMavenOverride=$PREFIX/bin/aapt2`) passed resource processing, Java compilation, and Kotlin compilation for the app. No AAPT2 package or build tool was installed or changed.
- The unit-test task then stopped at `:app:compileDebugUnitTestKotlin` because `junit:junit:4.13.2` was not present in the local Gradle cache and the build was run with `--offline`. A read-only search of `$HOME/.gradle/caches`, `$HOME`, and `$PREFIX/share` found no `junit-4.13.2.jar` or `hamcrest-core-*.jar` files.
- Result: Android application Kotlin/Java compilation and resource processing PASS; JUnit test compilation/execution NOT RUN (offline test dependency unavailable). The five B40 JUnit tests remain authored but unverified. No APK was assembled, signed, installed, or device-tested. No dependency was downloaded or added.
- Decision: preserve the current source and local toolchain. Do not fetch dependencies or modify Gradle configuration solely to force this test. Continue with source review and other checks that can run with already-available tools; record the JUnit gate as pending.


## Phase B41 — local read-only MCP checks from the assistant screen — 2026-12-21

- Added a bounded Termux MCP connection status and discovery action to the native assistant screen. The screen reuses the existing `TermuxMcpClient.discoverTools()` handshake and reports the verified server identity and count of recognized read-only tools.
- Added one explicit local diagnostic action, `qx_android_toolchain_probe`, invoked through `callReadOnlyTool()`. The assistant screen rejects any other tool name in this new path; it does not route through the broader assistant-tool invocation method.
- Discovery and diagnostic results are displayed as status/technical details; they are not represented as natural-language AI answers and are not appended as assistant messages. User messages continue to be stored locally.
- Source commit directly on `main`: `bb5337bfceaa3ad338766d27f504be6669151b13`.
- Scope: no provider/model/endpoint/API key, no general Internet permission, no new dependency, no MCP server/runtime changes, no write/repair/build/approval tool exposed from the assistant screen, and no APK build or installation. The existing fixed Mwmbl tool remains dormant unless explicitly invoked through its existing tool path.
- Validation: source patch committed; Android compile and device-side MCP discovery/tool invocation are pending. JUnit remains pending because `junit:junit:4.13.2` is unavailable in the local offline Gradle cache. No dependency was downloaded.
- Next step: run an offline Android compile using the already-installed Termux AAPT2 override, then exercise discovery and the read-only tool from the app only after a combined APK checkpoint is explicitly reached.


### Phase B41 validation update — 2026-12-21

- Owner-run Termux validation used the fresh isolated worktree `ALI-QX-assistant-b41-validation`, created from `origin/main` at `eca8d43a1777bf643f03e82521e3ae919942dcba`, which includes the B41 source commit `bb5337bfceaa3ad338766d27f504be6669151b13`.
- Gradle tasks `:app:compileDebugKotlin` and `:app:compileDebugJavaWithJavac` completed successfully in offline mode using the already-installed Termux AAPT2 override. The build synchronized 19 QX Core modules. Both Kotlin and Java compilation passed; only existing deprecation/unchecked-cast warnings were reported.
- Result: B41 Android Kotlin/Java compile PASS on the current main source. This is compile evidence only; it does not prove live UI/MCP interaction or JUnit execution.
- JUnit remains pending because the required JUnit/Hamcrest artifacts are unavailable in the local offline cache. No dependency was downloaded or installed.
- No APK was assembled, signed, installed, or device-tested. No provider, network permission, CSP, dependency, Termux client, or build-tool configuration was changed. The earlier B40 validation worktree was preserved; the B41 validation used a separate fresh worktree.
- Decision: accept the B41 compile checkpoint and continue within the approved local assistant/MCP scope. Defer combined APK packaging and device interaction until the grouped development checkpoint; do not install without the owner's separate approval.


## Android / MCP grouped closeout — 2026-12-21

- Scope closed: previously completed Android assistant/conversation and bounded MCP handshake work. No new Android feature work is opened by this closeout.
- Final corrective test commit on main: 862e1e2c66764132a9af1b9c0d93892bd91e9ff9 (test fixture now targets the binary conversation store file, conversation.bin). The bounded binary store implementation remains in  d2f09e50; the corresponding test-path update is 45d638db; this final fixture alignment is 862e1e2c.
- Final GitHub Android Workbench Verification: run 50688750503, completed SUCCESS. All steps passed, including embedded QX Core synchronization (19 modules), browser-compatible QX runtime verification, embedded UI JavaScript syntax, Android host compilation, and Android local unit tests.
- Downloaded and inspected the run's XML test reports: 129 tests total, 0 failures, 0 errors, 0 skipped. Suite counts: AndroidApkSignerTrustPolicy 9; AndroidWorkspaceBridgeDispatcher 5; AndroidBuildArtifactStore 12; AndroidWorkspaceRepairDispatcher 6; AssistantConversationStore 5; TermuxMcpHandshakeGuards 32; ProjectStore 50; TermuxMcpTransportGuards 10.
- GitHub Web Persistence Tests: run 50688750551, completed SUCCESS.
- Owner-run Termux APK validation: :app:assembleDebug completed BUILD SUCCESSFUL (36 actionable tasks); the build synchronized 19 QX Core modules from 45d638db2e0eacbea75a8e4ded7c387fc4a68ca9. Owner then reported apksigner verification successful and the explicit APK verification completion marker. ZIP alignment was included in the verification command; the owner reported the final verification marker. Build emitted existing Kotlin/Java/Gradle deprecation and nullable/unchecked warnings only; no build failure.
- Device runtime: already tested by the owner in prior work. No repeat device test requested or performed in this closeout.
- Installation: no new APK installation performed during this closeout.
- Scope/cost protections: no new dependencies or tools installed, no paid services or quota, no provider activation, no Android INTERNET permission or WebView CSP change, no Netlify changes, and no unrelated app-builder work.
- Git state: all implementation and correction commits were made directly on main; no merge commit is required. The closeout record itself is committed directly to main.
- Decision: Android/MCP grouped work is closed based on the recorded prior device test, successful local APK build and verification, and final GitHub CI (129/129 Android unit tests plus Web Persistence success). Further Android changes are out of scope unless the owner explicitly reopens them.
- Next stage: resume QX engine development only inside engine/qx-core/, starting with the B16 dedicated completion-engine test coverage. Do not modify Android, integrations, Netlify, or other paths during that stage.


## Build Center navigation connection — 2026-12-22

- Scope: make the existing Android Build Center actionable by routing it into the already-implemented Termux MCP build flow; no new build engine or provider was introduced.
- Source change committed directly to `main`: `7292c757ba740d7cc96a245bbda39d81fff5a3f7` (`applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`).
- Build Center now reflects whether `qx_android_build_debug_start` was discovered, provides a button to discover/recheck Termux MCP or open the existing approved-project build flow, and provides a direct route to received APK artifacts.
- The existing project selection, current approved-digest revalidation, explicit Debug APK start confirmation, artifact transfer verification, and separate Android installer confirmation remain the only execution path.
- Safety boundary: this UI change does not start a build, transfer an APK, open the installer, install an APK, enable network access, add dependencies, or modify Termux/build-tool settings.
- Verification: reviewed the exact Git diff; no GitHub Actions run was returned for this push commit. Kotlin compile, Android unit tests, APK build, and on-device retest are **pending**. No test success is claimed.
- Decision: code/navigation change is committed; runtime acceptance remains pending until the owner opens the updated Build Center and tests the Termux MCP connection. Any Debug APK start still requires the separate in-app project/digest confirmation.

## Phase B42 — Repair Android / Termux Workspace bridge transport — 2026-12-22

- Owner explicitly reopened the narrow Workspace transport repair after a real MCP invocation returned EACCES while connecting to the Android abstract UNIX socket. Scope remains limited to the existing ALI-QX Android host, Termux MCP client, and QX Core Workspace bridge; no app-builder route or new build engine was introduced.
- Replaced the Android bridge listener with a Java ServerSocket bound exclusively to 127.0.0.1 on an OS-assigned ephemeral port. The per-invocation random 256-bit session token remains required for every request. The bridge is not bound to 0.0.0.0 or a device LAN interface.
- Updated the MCP Workspace client and QX Core project-workspace bridge to accept the tcp-loopback transport while retaining the previous abstract-unix and authenticated HTTP loopback compatibility paths.
- Preserved the existing one-request JSON-line framing, bounded request/response sizes, explicit native approval/signature checks for repair writes, and raw APK streaming with size, SHA-256, signature-verification, ZIP-alignment, and exact receipt validation.
- Added regression tests for authenticated loopback project listing, APK byte streaming/receipt validation, and QX Core approved-file reads over loopback.
- Files changed: applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidWorkspaceBridgeServer.kt, integrations/mcp-server/src/workspace-tools.js, engine/qx-core/src/project-workspace.js, integrations/mcp-server/test/workspace-tools.test.js, and engine/qx-core/test/project-repair-execution.test.js.
- Source commit directly on main: 32f423a43a07246b657797fc94a13ecaf10ae77d. No merge was needed.
- Verification on that commit: QX phase 6 core validation run 51112132290 SUCCESS; Android Workbench Verification run 51112132378 SUCCESS; Web Persistence run 51112132384 SUCCESS. Android Workbench completed QX Core synchronization, browser runtime validation, embedded JavaScript syntax, Android Kotlin compilation, and Android unit tests. The downloaded XML reports contain 219 tests, 0 failures, 0 errors, 0 skipped. In particular, Android Workspace dispatcher tests passed (5) and repair dispatcher tests passed (6).
- Test boundary: the new QX Core loopback-read regression is included in the successful QX Core workflow. The new MCP workspace-tools.test.js socket/transfer cases were added but the MCP package test workflow is not configured to trigger on pushes to main; those two Node tests have NOT yet been executed. The Android unit tests exercise the dispatcher, not a live cross-UID Android-to-Termux TCP socket.
- Not performed: no APK packaging/build, signing, transfer, installation, or physical-device retest; no new dependencies, paid service, or manual workflow dispatch. The automatic Android Workbench workflow explicitly compiles and runs unit tests without packaging an APK.
- Decision: source implementation and Android/QX Core CI gates are successful; end-to-end Termux socket access and the new MCP Node socket/transfer tests remain open verification gates. Next step is a focused MCP package test run and then one owner-side in-app 'عرض المشاريع المعتمدة في Termux' retest. Do not claim the original EACCES is fixed on-device until that retest succeeds.


## Phase B43 — Enable and run MCP package tests on main — 2026-12-22

- Owner approved the minimal CI trigger adjustment so the new Workspace loopback transport regression tests could execute on the canonical `main` branch.
- Updated `.github/workflows/mcp-package-tests.yml`: added `main` to the existing `push.branches` list. Existing branch entries, path filters, pull-request filters, permissions, job steps, and dependency-install behavior were preserved.
- Workflow configuration commit directly on `main`: `9621e1051770223f7ff6ebd78582de60d2b2bdc3` (`Run MCP package tests on main`).
- MCP package workflow run `51113424385` completed **SUCCESS** on that exact commit. Dependency installation and all syntax checks passed. `npm test` passed with **253 tests, 0 failures, 0 cancelled, 0 skipped**. The new authenticated IPv4 loopback request and raw APK transfer/receipt regression cases passed (test output entries 250 and 251).
- Independent child-process STDIO smoke test passed: server discovery, listing 18 tools, and calling `qx_environment_list` with the provider registry deliberately disabled.
- Durable audit verification passed: `valid=true`, `empty=false`, sequence 2, 891 bytes.
- The same push also queued Web Persistence Tests run `51113424370`; this entry records only the MCP package run, whose complete job status and logs were inspected.
- No APK was packaged, built, signed, transferred, installed, or tested on the physical device. No Termux action or project data operation was performed. The original Android-to-Termux cross-UID TCP connection and in-app EACCES retest remain pending until an updated app build is separately approved and tested.
- Decision: MCP Node regression gate is now **PASS** (253/253); Android Workbench and QX Core gates remain as recorded in Phase B42. Do not declare the device-side EACCES resolved yet. Next required verification is a separately approved updated APK build/install followed by the owner's in-app `عرض المشاريع المعتمدة في Termux` retest; no such build or install is authorized by this phase.


## 2026-12-22 — توضيح نتيجة قائمة مشاريع Termux في Android

- المرحلة: تشخيص وعرض نتائج MCP للقراءة فقط؛ لا تغيير في دورة البناء أو استلام APK.
- المراجعة: تأكد أن `qx_project_list` يفوض الطلب إلى `provider.listProjects()` ويعيد قائمة وصفية؛ القائمة الفارغة استجابة صحيحة وليست خطأ اتصال.
- السبب المسجل: سجل Termux المعتمد هو `$HOME/.local/share/ali-qx/approved-projects`، والتوثيق السابق يسجل عدم وجود مشاريع معتمدة مسجلة فيه وقت الفحص.
- التعديل على `main`:
  - إضافة `TermuxMcpProjectListSummary.java` لتمييز القائمة الفارغة عن فشل MCP أو تعذر تفسير الحمولة، وعرض عدد المشاريع وأسمائها عند وجودها.
  - ربط الملخص بنتيجة `qx_project_list` في `MainActivity.kt`.
  - إضافة `TermuxMcpProjectListSummaryTest.java` بخمس حالات: قائمة فارغة من structuredContent، قائمة فارغة من content النصي، قائمة غير فارغة، حمولة غير قابلة للتفسير، وخطأ أداة MCP.
- الملفات: `applications/ali-qx-android/app/src/main/java/com/ali/qx/TermuxMcpProjectListSummary.java`, `applications/ali-qx-android/app/src/test/java/com/ali/qx/TermuxMcpProjectListSummaryTest.java`, `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`.
- commits: `3d9c0cf8d06454c6fc389c17dc13bf1a390c19ae`, `8604d12c873d9725d736e5882dbbbe66755290a0`, `cd1089029ed44f5331125ea91d395a26ef3b059b`, `1b0a589b05fba4e9f13533473ecedbd4de9c0dfa`.
- الاختبارات: أضيفت خمسة اختبارات JUnit، لكن لم تُشغّل Gradle/JUnit أو APK بعد هذا التعديل. استعلام GitHub Actions عن commit النهائي لم يُرجع تشغيل push؛ لا نسجل نجاح CI.
- حالة الجهاز: لم يُبنَ APK جديد ولم يُثبّت على الهاتف. نسخة التطبيق المثبتة لا تحتوي هذا الإصلاح حتى إعادة البناء والتثبيت بموافقة المستخدم.
- الأمان والنطاق: لا تثبيت أدوات أو اعتماديات، لا تعديل سجل Termux، لا إنشاء أو اعتماد مشروع، ولا تغيير بناء APK أو نقل الملف أو صلاحيات Android.
- القرار التالي: فحص سجل Termux الحالي وتسجيل مشروع Android المعتمد فقط بعد اختيار المستخدم ومراجعته وموافقته؛ ثم التحقق من ظهوره في القائمة قبل الانتقال إلى أي بناء.


## تصحيح توضيحي — مصدر qx_project_list عند تفعيل Workspace Bridge (2026-12-22)

- تصحيح لسطر سجل المرحلة السابقة: مسار `$HOME/.local/share/ali-qx/approved-projects` هو مصدر القائمة فقط عندما يعمل Termux Provider دون `workspaceBridge`.
- في جلسة Android الحالية، ظهور أدوات Workspace الأربع ضمن MCP يعني أن `workspaceConfig` متاح، ويُنشأ `termuxProvider` مع `workspaceBridge`.
- في هذا الوضع، `qx_project_list` لا يقرأ سجل Termux المستقل؛ بل يطلب قائمة مشاريع التطبيق من `AndroidWorkspaceBridgeServer`، ثم يقرأ نموذج `.qx-project.json` لكل مشروع، ولا يعيد إلا النماذج ذات الحالة `approved` وبصمة صحيحة وهوية مطابقة.
- لذلك فإن نتيجة `[]` لا تثبت أن سجل Termux فارغ، ولا تثبت أن المشروع المحلي غير موجود؛ إنها تعني أن موفّر Workspace لم يجد مشروعاً مستوفياً لشروط الاعتماد وقت الاستدعاء.
- مسار اعتماد Android موجود بالفعل في `MainActivity.kt`: «مواصفات المشروع» ← «إرسال للمراجعة» ← مراجعة خالية من التشخيصات ← موافقة مستقلة على البصمة ← حفظ حالة `approved` في `ProjectStore`. هذا المسار محلي ولا يستدعي أداة MCP `qx_project_approve`؛ استبعاد هذه الأداة من قائمة مساعد MCP مقصود لمنع المساعد من اعتماد المشاريع.
- دالة `approveAndRegisterTermuxProject` وسجل Termux المستقل هما مسار بديل للمضيف الموثوق عند عدم استخدام Workspace Bridge، وليسا خطوة مطلوبة في وضع Android الحالي.
- لم يُجر أي تعديل على ملفات التطبيق في هذا التصحيح، ولم يُسجّل أو يُعتمد أي مشروع. يلزم التحقق من حالة نموذج المشروع المحلي المستهدف داخل واجهة التطبيق قبل تحديد سبب عدم ظهوره.

## 2026-12-22 — إصلاح الوصول إلى فحص اعتماد المشروع

- المرحلة: تحسين وصول المستخدم إلى فحص اعتماد مشروع Android وتشخيص سبب رفضه، ضمن ALI-QX.
- السبب: صفحة «الإصلاح الموجّه» كانت موجودة ضمن قائمة الأقسام، لكن بطاقة المشروع لم توفر مدخلاً مباشراً لها؛ كما أن فشل التحقق كان يعرض رسالة عامة لا تميز بين غياب النموذج أو حالة غير معتمدة أو اختلاف بصمة الاعتماد.
- التعديل على `main`: أضيف زر «فحص الاعتماد» إلى بطاقة كل مشروع. يحدد المشروع المقصود ويفتح صفحة الإصلاح الموجّه مباشرة.
- عند فشل التحقق، تعرض الصفحة تشخيصاً للقراءة فقط اعتماداً على نموذج المشروع المحلي: غياب ملف المواصفات، حالة النموذج، غياب البصمة، عدم تطابق بصمة الاعتماد، غياب العنوان، أو فشل تحقق إضافي. لا يجري هذا المسار أي حفظ أو إعادة اعتماد أو تعديل للمواصفات.
- الملف المعدل: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`.
- commits مباشرة على `main`: `77999fd54d582a6f02ea815f3b04f2b40f87545c` (إضافة الفحص والتشخيص)، `a38fd19c2b55ca5de50585c4be5327f2f0ae8bb4` (إبقاء زر الفحص بعرض كامل لتجنب تزاحم أزرار البطاقة).
- الاختبارات: لم تُشغّل بعد؛ Kotlin compile وAndroid unit tests وAPK build وdevice retest معلّقة. لا نسجل نجاحاً قبل ظهور النتائج الفعلية.
- الحالة: تعديل المصدر committed؛ لا APK جديد، لا تثبيت، ولا تغيير في بيانات مشروع المستخدم أو حالة اعتماده.
- الخطوة التالية: فحص CI للـcommit، ثم تحديد أقل اختبار متاح دون تثبيت أدوات أو تنزيل اعتماديات؛ بعد ذلك لا يُبنى APK ولا يُثبّت إلا ضمن الموافقة الممنوحة وبالطريقة المحلية المعتمدة.


## 2026-12-22 — عزل نتائج MCP في شاشة فحص الاعتماد والإصلاح

- المرحلة: إصلاح تسرّب نتيجة عملية MCP سابقة إلى صفحة «الإصلاح الموجّه».
- السبب المؤكد: المتغير العام `mcpToolResult` كان يعرض أي نتيجة أخيرة في صفحة الإصلاح، دون ربطها باسم الأداة أو المشروع؛ لذلك ظهرت نتيجة `qx_android_toolchain_probe` القديمة تحت «نتيجة آخر عملية» عند فحص `MCP-Test-01`.
- التعديل على `main`: إضافة هوية مصدر النتيجة (اسم أداة MCP ومعرّف المشروع المرتبط)، وقصر عرض النتيجة في صفحة الإصلاح على نتائج أدوات الإصلاح `qx_repair_propose` و`qx_repair_preview` و`qx_repair_execute` المرتبطة بالمشروع المحدد. نتائج فحص البيئة وغيرها لا تُعرض كأنها نتائج إصلاح.
- الملف: `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`.
- commits: `8fd79a608e9f64be38960eddf4ff7cc61b8eaf1d` (عزل نتائج MCP) و`aa15f004c04df3c353483e8d38466fbc92652880` (إزالة متغير محلي غير مستخدم).
- الاختبارات: لم تُشغّل بعد. يلزم Kotlin/Gradle compile وAndroid unit tests ثم بناء APK محلياً وفحصه؛ لا نسجل نجاحاً قبل استلام المخرجات الفعلية.
- حالة الجهاز: لم يُبنَ APK لهذا الإصلاح ولم يُثبّت بعد. لم تُغيّر حالة اعتماد `MCP-Test-01` أو ملفاته أو بصمته، ولم يُنشأ مفتاح Ed25519 ولم تُعدّل إعدادات الأمان.
- القرار: متابعة التحقق والبناء المحلي فقط؛ لا تثبيت قبل عرض نتيجة الفحوص والحصول على موافقة مستقلة لفتح مثبّت Android.

## 2026-12-22 — تحقق الهاتف من عزل نتائج MCP في شاشة الإصلاح

- المرحلة: اختبار النسخة المحدّثة على هاتف Android بعد إصلاح تسرّب نتيجة أداة سابقة إلى شاشة «الإصلاح الموجّه».
- البناء المحلي: في worktree المعزول `~/ALI-QX-MCP-RESULT-FIX` نُفّذ `:app:testDebugUnitTest :app:assembleDebug` باستخدام Gradle offline؛ النتيجة `BUILD SUCCESSFUL`، مع تنفيذ 44 مهمة Gradle. نجح اختبار الوحدة وتجميع APK.
- ملف APK الناتج: `applications/ali-qx-android/app/build/outputs/apk/debug/app-debug.apk`؛ الحجم 1,391,799 بايت؛ SHA-256 `e21029eedade18f7d3e2d3c2b19b02474e03d0d4cc136acfdf73921fbd04b968`.
- فحوص الحزمة: `apksigner verify` أكد صحة التوقيع (v2=true، موقّع واحد)؛ بصمة شهادة Debug SHA-256 `8efd7605e2b4ff258a756bf0c2b23178b0710b1faadbe4e2da762a145ea85425`. تحقق `zipalign -c -v 4` ناجح. الحزمة `com.ali.qx.debug`، الإصدار `1.1.0-debug`، versionCode 2، compile SDK 37، min SDK 26، target SDK 35.
- اختبار الهاتف وفق ما عرضه المستخدم: فتحت شاشة «الإصلاح الموجّه» للمشروع `MCP-Test-01` وبقيت بصمة المشروع المعروضة `9919c1aa469a95300` كما هي؛ لم تعد نتيجة `qx_android_toolchain_probe` القديمة تظهر تحت نتيجة عملية الإصلاح.
- اختبار التنقل: فتح زر «إعداد مقترح إصلاح» نموذج المقترح؛ اختار المستخدم «إلغاء»، ثم أكد أن التطبيق عاد إلى شاشة «الإصلاح الموجّه» بصورة طبيعية. لم يُنشأ مقترح ولم يُنفّذ إصلاح.
- حدود النتيجة: تحقق عرض الشاشة والتنقل وعزل النتيجة القديمة على الهاتف. لا يُعد ذلك اختباراً لتنفيذ أدوات الإصلاح أو كتابة الملفات أو اعتماد المشروع.
- حالة المشروع والأمان: لم تتغير موافقة المشروع أو ملفاته أو بصمته؛ لم يُنشأ مفتاح Ed25519 ولم تُغيّر إعدادات الأمان. بقيت قدرة الإصلاح «الاقتراح والمعاينة فقط» بسبب عدم توفر مفتاح Ed25519 على الجهاز.
- CI: لا نسجل نجاح CI لهذا التعديل؛ سجل التشغيل السابق لم يقدم نتيجة نجاح مكتملة للـworkflow المرتبط به. نجاح Gradle المحلي وفحوص APK أعلاه موثق بصورة مستقلة.
- حالة التثبيت: وافق المستخدم على فتح مثبّت Android، ثم عرض واجهة التطبيق المحدّثة في الهاتف؛ لا نسجل نتيجة مستقلة لتأكيد شاشة Android النهائية على التثبيت.
- القرار: قبول اختبار الواجهة وعزل نتائج MCP ضمن النطاق المحدد. لا يبدأ تنفيذ إصلاح أو إنشاء مفتاح أو أي مرحلة جديدة تلقائياً؛ تبقى أي كتابة أو تغيير مشروع بحاجة إلى موافقة صريحة مستقلة.


## Notion documentation mirror — 2026-12-26

- أُنشئت صفحة توثيق موازية في Notion ضمن قاعدة Documents: [ALI-QX Android APK Build — سجل بناء تطبيق ALI-QX](https://app.notion.com/p/44261fc6c335818daaedc257c4c42786).
- تجمع الصفحة روابط سجل عمل تطبيق Android، وسجل الحفاظ على أدوات البناء ونسخة B39، وشهادة Android Build Host/Termux Smoke، ومواصفة Android Build Host.
- فُصل في الصفحة بين APK التطبيق الفعلي وAPK المشروع التجريبي الذي ينتجه Smoke Host؛ لا يُعد نجاح بناء المشروع التجريبي دليلاً على تثبيت تطبيق ALI-QX.
- يبقى هذا الملف وسجلات البناء الأصلية في GitHub مراجع المصدر التفصيلية، وNotion فهرساً توثيقياً موازياً. أي تحديث لاحق لنتيجة بناء أو تثبيت يجب أن يذكر SHA-256 والنسخة والدليل الفعلي، وألا يرفع حالة التحقق فوق ما تثبته السجلات.
