# ALI-QX Android

The Android-first personal phone application. This is a native Android Activity
and private app-sandbox workspace; it is not the retired Flutter QX Studio app
and it does not embed or reuse the postponed Web UI.

## Design

- Arabic-first RTL application shell with a light engineering-workbench layout.
- Approved palette: background #F8F6F2, white surfaces, ink #0B1329,
  green #25B99A, blue #3D9BE9, amber #E39A4D, soft red #E28A8A.
- Phone-first navigation for projects, editor, language, QIR/runtime, build,
  quality, diagnostics, repair, delivery, MCP, security, and settings.
- No login, accounts, public listener, analytics, internet permission, or paid
  service in this personal build.

## Implemented in the first native app slice

- Native Android launcher application and light RTL shell.
- Local project creation and listing in the private app sandbox.
- A main.qx editor with local save and timestamped prior source snapshots.
- Truthful capability status pages. Existing repository modules are not shown
  as connected until a real Android adapter is implemented.

## Not yet connected

- QX lexer/parser/semantic analysis and QIR/VM invocation from Android.
- Syntax highlighting and smart completion.
- Android Build Host / MCP local-process lifecycle from inside this app.
- Project test runner, diagnostics engine, constrained repair, and delivery
  adapters.
- Import/export and full multi-file workspace.

The sections are present as navigation destinations, but the unconnected
capabilities remain explicitly marked as pending. Do not treat their presence
as end-to-end implementation.

## Build

The GitHub Actions workflow .github/workflows/ali-qx-android-phone-app.yml
uses Java 21, Gradle 9.9.4, Android SDK Platform 37.1, and Build Tools 36.0.0.
It builds a Debug APK, verifies its signature and zip alignment, and uploads
the APK plus SHA-256 record. It does not run the deferred W1-W6 validation
suite, sign a production release, install the APK, or publish it.

## Local project storage

Projects are stored only below the application's private files/projects
directory. The app requests no broad storage or network permission. Each
project receives a generated UUID directory, a manifest, main.qx, and
timestamped source snapshots on save. No project deletion operation is exposed
in this initial slice.
