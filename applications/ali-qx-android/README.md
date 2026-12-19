# ALI-QX Android

The Android-first personal phone application. The visible workbench is built
with native Android Views in Kotlin. A hidden, 1×1 WebView is used only as a
local JavaScript runtime host for the existing QX Core ES modules; it does not
render the interface and does not wrap or reuse the postponed Web edition.

## Design and boundaries

- Arabic-first RTL native interface with a light engineering-workbench layout.
- Approved palette: background #F8F6F2, white surfaces, ink #0B1329,
  green #25B99A, blue #3D9BE9, amber #E39A4D, soft red #E28A8A.
- Phone-first navigation for projects, editor, language, QIR/runtime, build,
  quality, diagnostics, repair, delivery, MCP, security, and settings.
- No login, accounts, public listener, analytics, INTERNET permission, or paid
  service in this personal build.
- WebView runtime loads only bundled local assets from the fixed appassets
  origin. File/content access, DOM storage, popups, external navigation and
  network access are disabled.

## Connected in source

- Native Android launcher and workbench screens.
- Private app-sandbox project creation/listing and safe project renaming.
- Native nested RTL project tree with file/folder rename and in-project move operations; revision history moves with each item.
- Recoverable project-item trash and restore; `main.qx` is protected, collisions never overwrite, and no permanent-delete action is exposed.
- Native Storage Access Framework project-package transfer: create a ZIP export or select a ZIP import without broad storage permissions. The bounded archive includes QX files, empty/nested directories, per-file revision snapshots, and the project model; every payload is SHA-256 checked before import. Import always creates a fresh project UUID, rebinds the model digest, and resets approval to `draft`; it never overwrites an existing project.
- File-management actions require successful saving of the active editor content or cancel; there is no discard option in these operations.
- Native multi-file QX workspace: list/create/open/save root-level `.qx` files in a horizontal tab strip, with unsaved-change confirmation before switching.
- Timestamped read-only revision previews for `main.qx` and per-file snapshots for additional QX files.
- QX Project Model manifests are stored per project in `project-model.json`, separate from the legacy storage manifest; each record is scoped to its UUID and updated with an optimistic previous-digest check.
- New projects receive a real QX Core draft. The native project specification editor supports requirement/page entry, review submission, diagnostic feedback, and a separate explicit approval action bound to the exact reviewed digest.
- Approved project file reads and editor saves pass through `AndroidProjectWorkspaceAdapter`; it rechecks the approved model envelope, confines paths through `ProjectStore`, compares the current file digest before writes, requires explicit owner confirmation, and preserves the prior revision.
- The Android sync task now includes the canonical QX `project-model.js` module and rewrites only its Node SHA-256 import to the existing bundled synchronous browser adapter. The Node filesystem-backed `project-workspace.js` remains excluded from the WebView runtime; Android uses the native adapter rather than pretending Node filesystem APIs exist on-device.
- Native comparison of two snapshots from the same file history, with added/removed line counts and bounded line-level output; comparison is read-only and does not change the editor or stored revisions.
- Owner-confirmed revision restore for the active QX file; the current content is first saved as a new revision, and earlier revisions are preserved.
- Native editor live status: saved/unsaved indicator, current line/column at the latest edit, and live line/character counts.
- Live syntax highlighting is driven by actual QX Core lexer tokens and source offsets; it does not use a separate or approximate keyword parser.
- Local QX completion suggestions are driven by the canonical command registry, declared parameter types, semantic bindings visible before the current line, lexer keywords, and canonical geometric symbols. Typed literal/variable suggestions are filtered by parameter type; geometric names can be searched by typing their names. Completion remains deterministic and offline.
- Native structured diagnostics for semantic and QIR validation, including error code, message, source line/column when supplied by QX Core, plus a direct editor-to-diagnostics path.
- Language Lab and QIR screens consume the latest real engine analysis result, show token/diagnostic and QIR summary counts, and link directly to diagnostics/editor instead of presenting static connection claims.
- QX Core modules are synchronized from engine/qx-core/src by a Gradle task;
  the APK build itself does not require Node.js.
- Real QX Lexer, Parser, Semantic Analyzer, QIR lowering/validation and VM
  invocation are exposed to the native UI through a narrow local runtime API.
- A bundled SHA-256 adapter supports the UI component registry without
  changing canonical QX Core source.
- The focused CI smoke test checks the adapter, QX arithmetic execution and
  UI registry initialization. The current native Android compile/runtime
  workflow must pass on the exact current main SHA before these integrations
  are called verified.

## Not yet connected

- Permanent deletion, bulk trash cleanup and permanent revision deletion remain intentionally unavailable; per-file preview, comparison and safe restore are connected.
- Contextual completion now includes supported command-parameter values, matching visible module/function variables, and searchable canonical geometric-symbol suggestions. It uses only declarations from completed preceding lines; symbols declared later in the current statement are not suggested. Browser-runtime and Android Workbench verification for this addition are tracked in PR #284.
- The Node filesystem-backed Project Workspace API remains host-only; the Android-native adapter covers the approved local file read/write boundary without importing Node filesystem modules.
- QX smart tests are connected to the Android Termux assistant through the trusted local provider context. The current executor runs four bounded local checks: component registry/lifecycle, source contract/semantic analysis, QIR plus bounded VM integration, and project identity/revision/digest consistency. Browser/device user-flow tests are not implemented.
- The Termux provider and core MCP server contain an asynchronous Android Debug build-job worker/store. The mobile assistant exposes latest/status lookup and a separate build-start action only after the native app reopens the approved Android project, checks its current digest, and obtains explicit confirmation. The build worker verifies the APK signature and ZIP alignment before marking a job successful.
- Native repair proposal, preview and explicit Android Keystore approval/apply are connected at source level. The UI supports a combined ordered change set of up to 20 existing and new `.qx` files, with a 60 KiB combined review-content limit and one explicit native approval. New files require a safe relative `.qx` path, an existing parent directory, and an absent target; they use exclusive creation and do not invent a backup. Existing-file replacements remain digest-bound and revision-preserving.
- The Android source contains a bounded Termux RUN_COMMAND transport for discovery, tools/list, allowlisted read-only tools/call, and the fixed assistant profile. The Integrations screen exposes environment listing, Android toolchain inspection, Termux project listing, native approved-project listing, file listing/reading, project analysis, manifest validation, bounded diagnostics, repair proposal/preview/approved execution, and an explicit confirmation-gated Android Debug APK build-job start action.
- The optional native Workspace bridge uses a per-call Android abstract UNIX socket with a fresh 256-bit bearer token. It exposes approved projects and bounded read-only file operations, plus the narrow exact repair route only after the native approval callback signs the approved challenge. It adds no TCP listener, shared-storage copy, exported component, or INTERNET permission.
- The optional native Workspace bridge uses a per-call Android abstract UNIX socket with a fresh 256-bit bearer token. It is active only during the matching MCP request, exposes only approved projects and read-only file operations, limits each mobile file/manifest read to 20 KiB, and adds no TCP listener, shared-storage copy, exported component, or INTERNET permission.
- The transport is not device-verified. The Android manifest declares `com.termux.permission.RUN_COMMAND`; successful operation still requires the Termux external-app policy and the Android runtime permission to be enabled/granted on the phone. Source declaration and CI tests do not prove that the cross-app connection works on the owner's device.
- The Android Integrations screen exposes the Termux Debug APK build-job start action only after a fresh project identity/digest check and explicit confirmation. It also exposes APK receipt only for a successful job whose project digest matches the current approved project, whose package digest binds the project and APK hash, and whose artifact path is confined to the exact generated Android Build Host output directory; a second native confirmation is required. The APK is streamed as raw bytes over the authenticated per-call abstract UNIX socket into app-private storage, with a 150 MiB bound, create-only publication (an exact repeat returns the same receipt without rewriting), SHA-256 recomputation, ZIP entry/path/CRC checks, and exact receipt matching. The app does not install the APK. Physical-device SAF and Termux acceptance tests remain pending.

The app shows these capabilities as pending until their real provider and
permission boundaries are connected and tested. The HTML/CSS workbench preview
files are retained in the repository for design reference but excluded from
the packaged APK; the visible UI is native Android.

### Phase 5 review status

The Project Model and native approved-workspace adapter are under review in draft PR #268. The canonical QX Core source retains its Node crypto import; Android's Gradle sync substitutes the bundled browser SHA-256 adapter only in the copied WebView asset. The Node filesystem-backed Workspace module is not bundled. Treat this integration as unverified until the Android Workbench workflow passes on the exact PR head; routine validation compiles/tests only and does not package an APK.

## Native phone APK

- APK packaging is a separate, owner-approved action. It is not part of routine
  push or pull-request validation.
- The dedicated workflow is
  `.github/workflows/ali-qx-native-phone-apk.yml` and is available only through
  an explicit manual `workflow_dispatch` run after owner approval.
- It builds a Debug APK, verifies the Android debug signature and ZIP alignment,
  and publishes the APK plus SHA-256 record as short-lived workflow artifacts.
- This is a test build signed with the Android debug certificate, not a
  production release signature. Debug package ID: `com.ali.qx.debug`, version
  `1.1.0-debug` (versionCode `2`). It does not install on a device.

## Build and validation

- `.github/workflows/ali-qx-android-workbench-checks.yml` performs QX Core
  synchronization, runtime and JavaScript checks, Android Kotlin compilation,
  and JVM unit tests only. It never assembles or uploads an APK.
- The dedicated native APK workflow is manual-only; do not dispatch it without
  separate explicit owner approval.
- W1–W6 and device validation remain governed by their separate owner-approved
  gates. Production signing, installation, field testing and publication are
  not implied by CI verification.

## Local project storage

Projects are stored only below the application's private files/projects
directory. The app requests no broad storage or network permission. Each
project receives a generated UUID directory, a manifest, main.qx, and
timestamped source snapshots on save. File/folder moves preserve their revision
subtrees. Removed items are moved to a private recoverable trash with their
revision data; restoring never overwrites an occupied path. `main.qx` cannot be
renamed, moved, or trashed. No permanent-delete operation is exposed.


### Native repair approval bridge

The Android app now has a source-level repair path that is designed to remain fail-closed:

- QX repair proposals and previews do not write files.
- The native approval dialog displays the exact project, proposal, file paths, change rationale, expected digests, and complete replacement contents.
- The Android Keystore Ed25519 signer signs only after the explicit positive confirmation action. Repair writes must match that one-session signature and exact approved content.
- Replacements preserve the prior file revision; new `.qx` files use exclusive creation.
- The optional repair-execution tool is advertised only when the device signer is available. If it is unavailable, Workspace read tools remain available and repair execution stays disabled.
- The repair UI now supports proposals and previews for a combined set of 1–20 existing and new `.qx` files in the exact proposal order, with a 60 KiB combined review-content bound. One native approval covers the exact change set. Existing files are applied only against their approved digest and preserve their prior revision; new files use exclusive creation and cannot replace an existing target.

Ed25519 support is gated to Android 13+ and still requires live device verification. Source/CI success alone does not establish that RUN_COMMAND permission is granted or that the phone can complete the cross-app socket flow. No APK packaging or installation is part of this source integration step.


### Phase B17 — verified Android APK artifact handoff — 2026-12-19

- Merged to `main` by PR #286 at commit `04294a73f4fe2224c2c7b1f62cb8b6492f97e360`.
- Added a native `AndroidBuildArtifactStore` that rechecks the currently approved project digest, enforces a 150 MiB limit, receives bytes into a temporary file under the app-private `filesDir/android-build-artifacts`, recomputes SHA-256, validates ZIP entry names/count/expanded-size/CRC by reading entries, requires `AndroidManifest.xml`, and publishes create-only without replacing an earlier artifact.
- Extended the per-invocation authenticated abstract UNIX bridge with one exact binary receive route. APK bytes do not pass through MCP JSON or Termux stdout; the bridge token remains session-scoped. The transfer socket has a bounded five-minute timeout.
- Added a Termux workspace-client stream operation. It requires a regular non-symlink file, checks the declared size and inode before streaming, hashes the streamed bytes, and validates the native receipt. The provider additionally requires a successful job, exact project/job identity, exact expected SHA-256 and size, and successful host signature/zipalign checks.
- Added the conditional assistant tool `qx_android_build_debug_artifact_transfer`; it is exposed only when the private native bridge and provider transfer capability are both present. The MCP handler reopens the approved Android project and checks the exact current project digest. The native handshake accepts only the exact transfer-enabled tool profiles.
- Added an Integrations action that revalidates the project and latest successful job, displays the job ID, size, digest and host verification results, and asks for a separate native confirmation before transfer. The app verifies the exact receipt and reports that the APK is stored privately; it does not install or automatically open the APK.
- Tests added: native artifact store tests for successful receive, digest mismatch, unverified metadata, create-only/no-overwrite, truncated/trailing streams, and invalid ZIP payload; Node abstract-socket streaming test; MCP tool capability and project-digest tests; exact native catalogue tests; mobile assistant conditional exposure test.
- Files changed: `AndroidBuildArtifactStore.kt`, `AndroidBuildArtifactStoreTest.kt`, `AndroidWorkspaceBridgeServer.kt`, `TermuxMcpClient.kt`, `TermuxMcpHandshakeGuards.java`, `TermuxMcpHandshakeGuardsTest.java`, `MainActivity.kt`, `workspace-tools.js`, `workspace-tools.test.js`, `termux-provider.js`, `index.js`, `server.test.js`, `ai-assistant-mcp.js`, `ai-assistant-mcp.test.js`, `mobile-stdio-ai-assistant.test.js`, Android README, and this worklog.
- Verification: exact-head CI passed; Android JUnit reported 99 tests with 0 failures/errors/skips, and MCP package tests passed 170/170. No physical-device cross-UID transfer test has been performed. No APK was built or transferred during implementation.
- No new Android permission, shared-storage location, network listener, paid service, or dependency was added. No build workflow was dispatched, no build job was started, and no APK was signed/downloaded/installed.
- Follow-up: PR #286 is merged. B18 adds the local Delivery listing and explicit Android open/share handoff; actual phone acceptance and any install-source permission remain separate and are not performed here.


### Phase B18 — Delivery page APK open/share handoff — 2026-12-19

- Branch: `feat/android-delivery-apk-open`, based on `main` at `04294a73f4fe2224c2c7b1f62cb8b6492f97e360`.
- Added bounded listing of up to ten recent APKs in app-private storage. Each receipt is persisted create-only beside the APK; every item is re-inspected before display against the original recorded size/SHA-256, then ZIP entry/path/CRC checks and required AndroidManifest.xml are revalidated.
- Added a read-only, non-exported Android ContentProvider. It exposes only a validated job UUID URI, grants temporary read access only when an explicit Android intent is launched, rejects all write modes and arbitrary paths, and rechecks the APK immediately before opening.
- Connected the Delivery page to display verified local APKs, file size and SHA-256, with separate explicit actions to open through Android or share through the Android chooser. The open flow asks for confirmation in ALI-QX first; Android's own installer/system UI remains the final authority and requires its own user confirmation. The app does not install silently.
- After artifact transfer, the app now re-inspects the actual file in private storage and checks local size/SHA-256 against the transfer receipt before reporting success; the UI returns to Delivery.
- Added unit tests for local inspection, bounded listing, rejection of changed bytes (including a different but structurally valid ZIP), and rejection of unsafe job IDs.
- Manifest change: registers only the private read-only content provider with URI grants. No new Android permission, dependency, network listener, external service, or paid component was added.
- Limitations: no physical-device acceptance test yet. Android may block the package-installer intent because this slice deliberately does not declare `REQUEST_INSTALL_PACKAGES`; no permission or system setting is changed. The share action remains available through the system chooser. Host-reported signing/zipalign flags are not a substitute for a physical-device installer signature acceptance test.
- No APK build, job start, APK transfer, opening, or installation was performed during this implementation.
