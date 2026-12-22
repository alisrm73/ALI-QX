# QX Core ↔ ALI-QX Android Integration Map

**Recorded:** 2026-12-22  
**Repository:** `alisrm73/ALI-QX`  
**Target branch:** `main`  
**Scope:** Integration mapping only. This document records the existing connection and its evidence. It does not authorize or implement new runtime features.

## 1. Executive result

The QX Core engine is already embedded and connected to the native Android application at source level. This is not a zero-integration situation.

The application uses a hidden 1×1 Android WebView strictly as a local JavaScript runtime host. The visible workbench remains native Kotlin Android Views. QX Core is packaged as local assets and invoked through a narrow JavaScript API exposed by `runtime.js`; the native Activity calls that API through `WebView.evaluateJavascript`.

## 2. End-to-end connection

```text
engine/qx-core/src (canonical QX Core source)
        |
        | Gradle syncQxCoreAssets (19-module allowlist)
        | browser crypto adapter applied only to copied assets
        v
applications/ali-qx-android/app/src/main/assets/qx-core/
        |
        | runtime.js imports the required ES modules
        | exposes window.QXEngine / window.QXProjectModel
        v
Hidden 1×1 Android WebView (local appassets origin)
        ^
        | WebView.evaluateJavascript(...)
        |
MainActivity.kt (native Kotlin workbench)
        |
        +--> native editor, analysis, QIR/runtime, completion and project UI
        |
        +--> native ProjectStore / Android workspace adapters for app-private files
```

## 3. Source-of-truth and packaging layer

| Responsibility | Canonical file / location | Current state |
|---|---|---|
| Engine source | `engine/qx-core/src/` | Canonical source; do not fork for Android |
| Android asset allowlist and sync | `applications/ali-qx-android/app/build.gradle.kts` | Gradle task `syncQxCoreAssets`; attached to `preBuild` |
| Browser crypto compatibility | `applications/ali-qx-android/engine-compat/browser-crypto.js` | Copied adapter; canonical Core source is not rewritten |
| Packaged engine assets | `applications/ali-qx-android/app/src/main/assets/qx-core/` | Generated from the canonical source |
| Runtime manifest | `engine-manifest.json` and `engine-manifest.js` in the packaged asset directory | Records source commit, runtime identity and copied modules |
| Runtime bridge | `applications/ali-qx-android/app/src/main/assets/runtime.js` | Imports engine modules and exposes the narrow global API |
| Native host | `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt` | Creates the hidden WebView and invokes the bridge |

The Gradle allowlist contains 19 modules. The browser crypto adapter is an additional compatibility asset, not a twentieth QX Core module. The standalone script `applications/ali-qx-android/scripts/sync-qx-core-assets.mjs` has a separate allowlist; the Gradle task is the authoritative APK packaging path.

The Gradle task rewrites the `node:crypto` import only in copied `ui-component-registry.js` and `project-model.js` assets, and rejects unexpected Node-only imports in the bundled module set. It records the source commit in the generated manifest.

## 4. Runtime API and native call sites

### `window.QXEngine`

Exposed by `runtime.js`:

- `tokenize(source)` — canonical QX lexer tokens with source offsets.
- `complete(source, cursor)` — canonical contextual completion.
- `analyze(source)` — lexer → parser → semantic analysis → QIR lowering and validation.
- `run(source)` — the same compilation pipeline followed by QX VM execution.

The bridge applies a 100,000-character source bound and returns structured status/error results.

### `window.QXProjectModel`

Exposed methods:

- `createDraft(input)`
- `submitForReview(project)`
- `approve(project, reviewedDigest)`
- `reject(project, reviewedDigest, reason)`
- `revise(project, changes)`
- `assertApproved(project, expectedDigest)`

The native Activity uses this API when creating project drafts and reviewing/approving project specifications. Approval remains a separate explicit owner action.

### Native integration

`MainActivity.kt`:

1. Creates a hidden 1×1 WebView; it is not the visible UI.
2. Loads the fixed local runtime asset URL.
3. Checks `window.QXEngineReady` after page load.
4. Calls the runtime API using `evaluateJavascript` for analysis, execution and project-model operations.
5. Converts returned JSON/status data into native editor, diagnostics, QIR/runtime and project UI state.

The native editor's syntax highlighting and completion are also driven by canonical QX Core lexer/registry information rather than a separate approximate parser.

## 5. Data and responsibility boundaries

| Concern | Owner |
|---|---|
| Language tokens, parsing, semantic analysis, QIR and VM | QX Core |
| Contextual command completion | QX Core |
| Project-model schema, draft/review/approval and digest rules | QX Core Project Model |
| Visible screens and user interaction | Native Android Kotlin |
| App-private project files, revisions and safe file operations | Native Android stores/adapters |
| Node filesystem-backed Project Workspace module | Host-side only; deliberately not imported into the WebView |
| Optional Termux/MCP route | Separate local host route; not a replacement for the embedded Core runtime |
| Optional external AI provider | Separate consent-gated provider path; not part of QX Core execution |

The Android app must not pretend Node filesystem APIs exist in WebView. Android file access is performed through native adapters and app-private storage boundaries.

## 6. Existing verification evidence

The repository's Android Workbench workflow performs:

- QX Core asset synchronization.
- Browser-compatible runtime smoke tests.
- Embedded UI JavaScript syntax validation.
- Android Kotlin/Java host compilation.
- Android local unit tests.

The browser-runtime test exercises the same runtime API consumed by the native Activity, including initialization, tokenization, completion, analysis, VM execution and Project Model lifecycle checks. The recorded grouped Android/MCP closeout also reports a successful Android Workbench run with 129/129 tests and a successful Web Persistence run; the owner previously confirmed device runtime testing.

The latest Debug APK built by the owner from merge commit `2a53977c5f118981b12ecb358701e95dc2a8a20c` completed `assembleDebug` and `testDebugUnitTest`; `apksigner` verified the APK with v2 signature. SHA-256:

`a4d1513f8fdf56a952ab5690f1875bbe538ca7fb86033d028d6a17c55e929a8a`

This is packaging/signature evidence, not by itself proof that every engine capability has been exercised through the installed UI.

## 7. Integration status by layer

| Layer | Status | Evidence / limitation |
|---|---|---|
| Canonical Core source → Android asset sync | Connected | Gradle allowlist and generated manifest |
| Browser compatibility | Connected | Bundled SHA-256 adapter and runtime smoke test |
| WebView runtime initialization | Connected in source | `QXEngineReady` handshake |
| Native → engine bridge | Connected in source | `evaluateJavascript` calls and matching smoke assertions |
| Lexer/parser/semantic/QIR/VM pipeline | Connected | Runtime API and arithmetic execution fixture |
| Completion and syntax highlighting | Connected | Canonical registry/lexer integration |
| Project Model lifecycle | Connected | Native draft/review/approval flow and smoke assertions |
| Native project storage/workspace | Connected through Android adapters | Node filesystem workspace remains excluded |
| Full device-level coverage of every exposed operation | Not established by CI alone | Requires operation-specific device evidence; do not infer it from compilation or Core unit tests |

## 8. Scope boundary and next integration-only checkpoint

This mapping does not change application code, engine code, providers, permissions, Termux/MCP, WebView security settings, dependencies, build tools, workflows or deployment.

If a later, separately approved implementation step is opened, it should be limited to closing evidence gaps in the existing native-to-engine path: identify each user-facing engine action, trace its exact Kotlin call → JavaScript API → Core module → returned result → native UI destination, and test that path. Do not start a new engine phase or broaden into unrelated Android, MCP, provider, or workspace features under this map.

## 9. References

- `applications/ali-qx-android/README.md`
- `applications/ali-qx-android/app/build.gradle.kts`
- `applications/ali-qx-android/app/src/main/assets/runtime.js`
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/MainActivity.kt`
- `applications/ali-qx-android/scripts/test-browser-runtime.mjs`
- `docs/ALI-QX-ANDROID-APP-WORKLOG.md`
- `docs/ALI-QX-ANDROID-TOOLCHAIN-PRESERVATION.md`
