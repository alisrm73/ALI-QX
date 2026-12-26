# ALI-QX Android Toolchain Preservation Record

**Recorded:** 2026-12-20  
**Repository:** `alisrm73/ALI-QX`  
**Branch:** `main`  
**Purpose:** Preserve the verified Android app build, embedded QX Core runtime, and the owner's existing Termux build environment without replacing, upgrading, or deleting working tools.

## Preservation rules

- Treat the owner's Termux environment as a working build host. Do not reinstall, upgrade, remove, or reconfigure tools as part of routine app work.
- Do not require a conventional Android SDK installation. The verified SDK is already present at `$PREFIX/opt/android-sdk`.
- Do not commit private keys, signing material, access tokens, Termux secrets, app-private user projects, or personal data.
- Keep source and reproducible build instructions in Git. Keep APK binaries as separately verified artifacts (for example, a GitHub Release attachment only after owner approval), not as ordinary source files.
- Keep each verified APK and its SHA-256 record; never overwrite a prior accepted APK.
- A build success does not authorize installation. Device installation and acceptance remain owner-controlled.

## Verified B39 Android APK

- Source repository commit: `d23306763b61d0c61ff19f81d28bb0b538bd697a`
- Build workspace: `~/ALI-QX-main-b39-build` (detached worktree; preserve it)
- APK output: `applications/ali-qx-android/app/build/outputs/apk/debug/app-debug.apk`
- Owner-facing copy: `~/storage/downloads/ALI-QX-B39-debug.apk` (copied with no-overwrite behavior and opened for installation)
- Build command completed successfully with `--no-daemon`, `--offline`, the SDK environment variables, and the Termux-native AAPT2 override.
- Gradle result: **BUILD SUCCESSFUL**, 36 actionable tasks executed.
- QX Core asset synchronization: **19 modules**, source commit recorded as `d23306763b61d0c61ff19f81d28bb0b538bd697a`.
- APK size: approximately 1.3 MiB.
- APK SHA-256: `2377330571a128ce6a9682a6ae3855d68e9de28d4d439055cba2eabbbadb7cd2`.
- Signature: verified; one signer; APK Signature Scheme v2 valid; Android Debug certificate.
- Signer certificate SHA-256: `8efd7605e2b4ff258a756bf0c2b23178b0710b1faadbe4e2da762a145ea85425`.
- ZIP alignment: `zipalign -c -v 4` successful.
- Owner confirmed that the B39 update was installed. This record does not claim Workspace MCP device acceptance; that remains a separate functional test.

## Android SDK and build tools found in Termux

Verified SDK root:
`$PREFIX/opt/android-sdk`

Observed SDK components:
- `cmdline-tools/latest`
- `build-tools/36.0.0`
- `platforms/android-37.0`
- `platforms/android-37.1`
- `platform-tools`

The successful B39 build used:
- `ANDROID_HOME=$PREFIX/opt/android-sdk`
- `ANDROID_SDK_ROOT=$PREFIX/opt/android-sdk`
- `$PREFIX/bin/aapt2` via `-Pandroid.aapt2FromMavenOverride=...`
- Gradle 9.9.4 (previously observed in the Termux environment)
- Offline dependency resolution

The successful command was:

```bash
cd "$HOME/ALI-QX-main-b39-build" &&
unset JAVA_HOME &&
ANDROID_HOME="$PREFIX/opt/android-sdk" \
ANDROID_SDK_ROOT="$PREFIX/opt/android-sdk" \
gradle --no-daemon -p applications/ali-qx-android :app:assembleDebug --offline \
-Pandroid.aapt2FromMavenOverride="$PREFIX/bin/aapt2"
```

The `--no-daemon` run succeeded where the reused Gradle daemon did not recognize the SDK environment. This is a per-command workaround; no permanent project or environment setting was changed.

Termux commands previously confirmed available: `java`, `gradle`, `aapt2`, `apksigner`, `zipalign`, and `adb`. Exact installed package versions for every command have not yet been captured in a single inventory; do not infer them from package-search output.

## Embedded QX Core preservation

- Canonical source remains `engine/qx-core/src`.
- Android packaging is driven by the Gradle `syncQxCoreAssets` task in `applications/ali-qx-android/app/build.gradle.kts`.
- The task has a reviewed allowlist of 19 modules, applies the browser crypto adapter only to the copied Android assets, rejects unexpected Node-only imports, and writes `engine-manifest.json` and `engine-manifest.js`.
- The APK contains the synchronized runtime assets under `assets/qx-core/`.
- Do not manually replace these packaged assets with an older build's copies. Rebuild from the canonical source and verify the manifest's source commit.
- The standalone helper `applications/ali-qx-android/scripts/sync-qx-core-assets.mjs` has a separate allowlist and is not the authoritative Gradle APK sync path. Review/reconcile it before relying on it for a full Android asset backup; do not silently substitute it for the Gradle task.

## Backup status and remaining work

This document records verified locations and the B39 artifact identity. It does **not** claim that a complete Termux backup archive has already been created.

A safe next preservation step is a read-only inventory of installed package names/versions, executable paths, SDK component metadata, and the existing Gradle cache location, followed by a separate backup plan. Any backup must exclude credentials, private keys, tokens, caches that can be regenerated when storage is constrained, and app-private user data unless the owner explicitly requests otherwise.

No Termux packages were installed, upgraded, or removed for B39. No signing key, SDK component, Gradle setting, Netlify file, or user project was changed as part of this preservation record.


## Notion documentation mirror — 2026-12-26

- النسخة التوثيقية المقابلة في Notion: [ALI-QX Android APK Build — سجل بناء تطبيق ALI-QX](https://app.notion.com/p/44261fc6c335818daaedc257c4c42786).
- تتضمن صفحة Notion مرجع B39 الذي سُجل تثبيته، وبناء التطبيق المحلي الأحدث الموثق في سجل العمل، وشهادة بناء Android Build Host التجريبي عبر Termux.
- يجب إبقاء بصمات APK منفصلة وعدم الخلط بين APK التطبيق الفعلي وAPK المشروع التجريبي.
- GitHub يحتفظ بسجلات الأدلة التفصيلية، وNotion يحفظ صفحة الفهرسة والتجميع. لا يغيّر هذا التوثيق أي ملف APK محلي أو إعداد Termux أو توقيع التطبيق.
