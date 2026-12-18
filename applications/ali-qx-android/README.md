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

- Permanent deletion and bulk trash cleanup are intentionally not exposed. Bulk revision cleanup and permanent revision deletion remain intentionally unavailable; per-file preview, comparison and safe restore are connected.
- Parameter/value, variable-name and full geometric-symbol completion remain pending; current local completion covers enabled command/domain prefixes and lexer keywords.
- Project Model/Workspace APIs that require Node filesystem and crypto APIs.
- Project test runner, diagnostics engine, constrained repair and delivery.
- Android Build Host / Termux local-process lifecycle.
- MCP local discovery, handshake and provider operations.
- Full import/export and verified delivery packages.

The app shows these capabilities as pending until their real provider and
permission boundaries are connected and tested. The HTML/CSS workbench preview
files are retained in the repository for design reference but excluded from
the packaged APK; the visible UI is native Android.

## Native phone APK
- The active Android Workbench workflow performs the actual first Debug APK packaging after compile/runtime checks.

- The native phone app has a dedicated GitHub Actions workflow:
  `.github/workflows/ali-qx-native-phone-apk.yml`.
- It builds the current `main` source as a Debug APK, verifies the Android
  debug signature and ZIP alignment, and publishes the APK plus SHA-256 record
  as short-lived workflow artifacts for owner download.
- This is a test/install build signed with the Android debug certificate, not
  a production release signature. Debug package ID: `com.ali.qx.debug`, version
  `1.1.0-debug` (versionCode `2`). It does not publish to an app store or
  install on a device automatically.

## Build and validation

- The former incomplete shell APK workflow is paused and must not be used to
  produce a deliverable.
- The active workflow .github/workflows/ali-qx-android-workbench-checks.yml
  synchronizes QX Core, runs the runtime and JavaScript checks, compiles the
  Android host, then builds and verifies the native Debug APK and uploads it
  with a SHA-256 record.
- This first APK is the owner-directed phone baseline; remaining app features
  continue to be connected and activated in subsequent updates.
- W1–W6 remain deferred until the owner downloads the accepted new APK.
- Production signing, installation, field testing and publication are separate
  owner-approved gates.

## Local project storage

Projects are stored only below the application's private files/projects
directory. The app requests no broad storage or network permission. Each
project receives a generated UUID directory, a manifest, main.qx, and
timestamped source snapshots on save. File/folder moves preserve their revision
subtrees. Removed items are moved to a private recoverable trash with their
revision data; restoring never overwrites an occupied path. `main.qx` cannot be
renamed, moved, or trashed. No permanent-delete operation is exposed.
