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
- Local QX completion suggestions are driven by the canonical enabled executable-command registry, command signatures and lexer keyword catalog; domain/prefix context is respected, disabled commands are excluded, and no AI or network service is used.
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
- Parameter/value, variable-name and full geometric-symbol completion remain pending; current local completion covers enabled command/domain prefixes and lexer keywords.
- The Node filesystem-backed Project Workspace API remains host-only; the Android-native adapter covers the approved local file read/write boundary without importing Node filesystem modules.
- Project test runner, diagnostics engine, constrained repair and delivery.
- Android Build Host / Termux local-process lifecycle.
- MCP write, repair, and build operations remain unavailable through the Android mobile channel. The first mobile execution slice adds only the six exact read-only tools already enforced by the AI read-only MCP facade.
- The Android source now contains a bounded Termux RUN_COMMAND transport for discovery, tools/list, and one allowlisted read-only tools/call per invocation. The client rejects names outside the exact six core read-only tools plus four optional Workspace read tools. The Integrations screen exposes environment listing, Android toolchain inspection, Termux project listing, native approved-project listing, file listing/reading, project analysis, manifest validation, and bounded diagnostics.
- The optional native Workspace bridge uses a per-call Android abstract UNIX socket with a fresh 256-bit bearer token. It is active only during the matching MCP request, exposes only approved projects and read-only file operations, limits each mobile file/manifest read to 20 KiB, and adds no TCP listener, shared-storage copy, exported component, or INTERNET permission.
- The transport is not device-verified. It requires the owner to enable Termux allow-external-apps and grant ALI-QX the RUN_COMMAND permission separately; neither device setting was changed by this source update.
- Full import/export and verified delivery packages.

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


## Protected repair execution bridge

The native Android host now includes a separate assistant MCP profile in addition to the existing read-only profile. It exposes the assistant catalogue only after strict server identity and exact tool-list validation. The optional `qx_repair_execute` tool is advertised only when the per-call Workspace socket and local approval signer are both available.

The approval signer uses an Ed25519 key pair. Android 13 devices do not consistently expose an AndroidKeyStore Ed25519 key generator, so the Ed25519 private key is encrypted at rest with an AES-256-GCM wrapping key held by Android Keystore. The private key is never sent to Termux, Git, logs, shared storage, or a network service. This is an encrypted software Ed25519 key, not a claim of hardware-backed Ed25519 signing. If the wrapping key or crypto provider is unavailable, repair execution remains disabled while read-only Workspace access stays available.

Before a repair write, the native host verifies the approved project digest, proposal identifier, canonical approval challenge, exact change-set digest, current file preconditions, safe relative paths, and mobile size limits. The Android screen displays the project identity, risk, test plan, rationale, current file contents, and complete proposed contents. Only the positive native approval action signs the challenge. The server then accepts only the exact approved file changes, once, within the approval lifetime.

Mobile repair limits are 16 KiB per file and 32 KiB total. Replacement uses an atomic rename and records a UUID backup revision. Creation uses an exclusive same-directory move and never overwrites an existing file. The approved project manifest and secret/credential paths are not repair targets. No generic shell, deletion, APK build, release signing, or automatic installation is exposed by this repair profile.
