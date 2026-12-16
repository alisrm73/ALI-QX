> **متقاعد بقرار المالك بتاريخ 2026-12-16 — مرجع تاريخي فقط.** أُزيل تطبيق QX Studio Flutter الذي كانت هذه الوثيقة تصفه، وأُزيلت سير عمله ومدخل Runtime المحمول. لا تنفّذ أوامر Flutter أو خطوات البناء الواردة أدناه، ولا تعتبر هذا المستند مواصفة نشطة. حُفظ النص لأغراض تتبع القرارات والأدلة التاريخية. المرجع الحالي للواجهة هو `docs/ALI-QX-WEB-ENGINEERING-BLUEPRINT.md`؛ محرك QX وAndroid Backend وMCP مستقلة ومحفوظة.

---

# QX Studio Android Native Compile Gate

## Purpose

The QX Studio Flutter workflow validates Dart analysis, Flutter tests, QX Core
mobile assets, and Python release/security helpers. The Android Backend compile
gate validates generated ALI-QX Android projects. Neither alone proves that
the QX Studio-specific Android native host source compiles in the Android
application project.

The workflow
`.github/workflows/qx-studio-android-compile.yml` closes that gap.

## Validation path

1. Set up Java 21, Android SDK platform 36/build-tools 36.0.0, and pinned
   Flutter 3.50.2.
2. Run `tool/prepare_android_colab.sh` to generate a fresh Flutter Android
   platform and install the checked-in `tool/android/MainActivity.kt` into
   the generated app. The script refuses to overwrite an existing
   `android/` directory.
3. Resolve dependencies using the committed `pubspec.lock`.
4. Run only Gradle task `:app:compileDebugKotlin`.
5. Fail if an APK or AAB file exists in the build output locations.

## Acceptance boundary

- **Verified by this gate when green:** QX Studio's Android native Kotlin host
  compiles against the generated Flutter Android host and its resolved
  Android plugin dependencies.
- **Not verified by this gate:** APK/AAB packaging, signing, installation,
  device runtime behavior, Termux availability on a device, or end-to-end
  MCP transport.
- This workflow does not invoke `flutter build apk`, `assembleDebug`,
  `assembleRelease`, signing, upload, or publication tasks.
- Existing Flutter tests and the Android Backend compile gate remain separate
  checks; passing one does not replace the others.

## Related boundaries

- `applications/qx-studio/` is the ALI-QX mobile integration target.
- `QX-Project` remains the canonical standalone QX Studio repository.
- The ALI-QX Android Backend generates user projects; it is not the QX Studio
  Flutter application.
