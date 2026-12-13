# Deploy Platform Independence Decision

Date: 2026-12-13
Scope: ALI-QX Deploy — Web and Android
Status: Accepted implementation constraint

## Owner requirement

ALI-QX and QX Studio must remain usable without requiring the user to install, subscribe to, authenticate with, or keep running any separate companion application or proprietary connector. An unavailable external integration must not prevent the core product, project workspace, or other independent features from starting or operating.

## Binding decisions

1. **Core-first execution.** QX language execution and core project functionality run inside the product by default. The embedded QX runtime is the primary execution path where the target platform supports it.
2. **No mandatory companion app.** Termux, MCP hosts, Telegram, AI endpoints, browser providers, and other integrations are optional adapters. They may add capabilities, but they are not startup dependencies and their failure must be isolated to the feature that requested them.
3. **Open integration contract.** External tools connect through documented, versioned, permission-scoped interfaces. MCP / JSON-RPC may be used as an optional interoperability protocol; no vendor-specific SDK or account is required by the core.
4. **Platform adapters, not platform assumptions.** File storage, networking, browser preview, secrets, and host processes must be behind platform-specific interfaces. Android-native implementations must remain intact while Web gets browser-native implementations or an explicit unsupported capability result.
5. **No silent degradation.** An unavailable capability must report a precise feature-level status. It must not crash app startup, erase data, or disable unrelated features.
6. **No new paid dependency or mandatory external API.** Prefer the existing open-source dependencies and platform APIs. Any proposed dependency must be open-source, actively maintained, web-compatible where needed, free for the intended use, and separately approved before addition.
7. **Deployment is not coupling.** A hosting provider serves built assets only; the app's core runtime and local data model must not depend on that provider. Hosting can be replaced without rewriting core application logic.
8. **No automatic public exposure.** Web deployment must remain private/personal until an access-control design is verified. Android distribution is separate from Web hosting and requires a valid owner-approved release-signing path.

## Web runtime constraint discovered

The current QX Studio app uses `flutter_qjs_next` for its embedded QX runtime. The package is based on native Dart FFI and its published platform list excludes Web. Therefore the existing Android runtime cannot simply be imported into a Flutter Web build.

The Web implementation must use the existing platform-independent QX source / browser backend in this repository (or another owner-approved open-source implementation), not a mandatory remote service or proprietary companion app. Android must continue using its existing native runtime unless tests prove a safe equivalent.

## Required implementation boundaries

- A platform capability interface separates core product behavior from host-specific capabilities.
- Android retains filesystem, secure storage, WebView, native approval, and optional Termux/MCP host adapters.
- Web uses browser storage, browser networking, and browser preview implementations. It must not attempt to start a loopback `HttpServer`, access a native filesystem, or invoke Android MethodChannels.
- Unsupported native-only integrations on Web are marked unavailable independently; core project creation, QX execution, and browser-supported project workflows remain available.
- Optional integrations are loaded or invoked only when explicitly requested by the user.

## Deploy acceptance gates

### Web
- Flutter Web compiles without native-only imports or plugin registration failures.
- App starts with no Termux, Telegram, AI provider, or MCP companion installed/configured.
- Core QX execution uses a local/browser implementation and requires no paid API.
- Project metadata and supported workspace data persist in browser storage with documented size limits and export/backup path.
- Unsupported capabilities fail locally and clearly without blocking unrelated features.
- Browser smoke tests cover startup, project creation, reload persistence, QX core execution, workspace operations, and safe preview.
- No public deployment until the personal-access boundary is verified.

### Android
- Existing Android behavior and native QX runtime remain intact.
- Termux/MCP remains optional and does not gate app startup or embedded QX execution.
- Release APK signing uses an owner-approved key; no debug-key or unapproved signing substitution.
- Installation, startup, and core smoke tests pass on Android.

## Explicit non-goals

- No forced email/password registration for a local or personal build.
- No forced Telegram, AI provider, Termux, MCP server, or proprietary connector.
- No mandatory cloud account for local core functionality.
- No new dependency, paid service, GitHub Actions workflow, main-branch change, public deployment, or merge as part of this decision record.
