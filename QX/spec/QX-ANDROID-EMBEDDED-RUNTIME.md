> **متقاعد بقرار المالك بتاريخ 2026-12-16 — مرجع تاريخي فقط.** أُزيل تطبيق QX Studio Flutter الذي كانت هذه الوثيقة تصفه، وأُزيلت سير عمله ومدخل Runtime المحمول. لا تنفّذ أوامر Flutter أو خطوات البناء الواردة أدناه، ولا تعتبر هذا المستند مواصفة نشطة. حُفظ النص لأغراض تتبع القرارات والأدلة التاريخية. المرجع الحالي للواجهة هو `docs/ALI-QX-WEB-ENGINEERING-BLUEPRINT.md`؛ محرك QX وAndroid Backend وMCP مستقلة ومحفوظة.

---

# QX Android Embedded Runtime

## Goal

QX Studio runs the approved QX V1 language pipeline inside the Android app process. Termux is an optional execution host, not a prerequisite for the embedded mode.

## Runtime architecture

- The app uses the MIT-licensed `flutter_qjs_next` QuickJS runtime through Dart FFI.
- `engine/qx-core/src/mobile-entry.js` imports the same QX Core modules used by the MCP server: lexer/parser, semantic analyzer, QIR lowerer, VM and default UI lock.
- `engine/qx-core/scripts/prepare-mobile-runtime.mjs` creates the Flutter asset module map from the authoritative engine source. The workflow runs this generator before Flutter dependency resolution and tests.
- The build-time generator uses Node `node:zlib` to decode the pinned Unicode tables and emits plain JavaScript arrays/maps for QuickJS. The embedded mobile host supplies only `node:crypto` through the existing SHA-256 implementation. Unsupported algorithms fail closed.
- The embedded execution limits match the MCP language tool: 100,000 source characters, 10,000 VM instructions, 64 call depth, 1,000 list elements and 100,000 string characters.

## Operating modes

1. **QX Studio — embedded:** default mode; executes the QX language pipeline without Termux, network access, external providers or file writes.
2. **Termux — standalone:** the existing MCP server and QX Core Node engine remain usable directly from Termux; this path is not removed or replaced.
3. **QX Studio + Termux:** the screen exposes an explicit Termux MCP route for requests that need the existing Termux host. It is optional and separate from the embedded route.

## Capability boundary

This embedded entry point deliberately mirrors the bounded `qx_language_execute` MCP tool. It does not grant filesystem, process, network, deployment or project-lifecycle host capabilities. Operations requiring a trusted host continue to fail closed rather than being simulated. The QX symbol contracts, Unicode tables, parser, semantic analyzer, QIR and VM are not forked or redefined.

## Prepare and test

From the repository root:

```sh
node engine/qx-core/scripts/prepare-mobile-runtime.mjs
npm test --prefix engine/qx-core
cd applications/qx-studio
flutter pub get
flutter analyze --no-fatal-infos
flutter test
```

The Flutter workflow runs the generator and tests automatically. No APK is built by these checks. Device-level verification still requires a separately approved Android package build and installation.
