> **قرار مالك لاحق — 2026-12-16:** أُلغي اعتبار QX Studio Flutter Host هدف تكامل Android نشطاً داخل ALI-QX، وأُزيل مجلده وسير عمله. هذا القرار يستبدل أي فقرة أدناه تتحدث عن بقاء Flutter host أو تحويله إلى Web. نطاق الوثيقة الحالي هو Web وAndroid Backend للمشاريع المولّدة، لا تطبيق Flutter.

# Deploy Platform Independence Decision

Date: 2026-12-13
Scope: ALI-QX Deploy — generated Web and Android applications (not a Flutter Web port of QX Studio)
Status: Accepted implementation constraint

## Owner requirement

ALI-QX must remain usable without requiring the user to install, subscribe to, authenticate with, or keep running any separate companion application or proprietary connector. An unavailable external integration must not prevent the core product, project workspace, or other independent features from starting or operating.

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

The generated Web target must use the existing platform-independent QX source and browser backend in this repository, not a mandatory remote service or proprietary companion app. The generated Android target must continue using its existing Android backend. This Deploy scope does not require converting the separate QX Studio Flutter host application into a browser application.

## Required implementation boundaries

- A platform capability interface separates the ALI-QX core and generated target backends from optional host integrations.
- The former QX Studio Flutter host was retired and removed on 2026-12-16; it is not an active Deploy target.
- Web generation uses the existing browser backend and produces static browser assets. It must not require Termux, an MCP companion, a proprietary provider, or a paid remote runtime.
- Android generation uses the existing Android backend and trusted build host. A Termux provider may be used as an optional host implementation, but its absence must not disable core language execution or unrelated product features.
- Unsupported host integrations are reported as unavailable only for the feature that needs them; they must not block app startup or unrelated project work.
- Optional integrations are loaded or invoked only when explicitly requested by the user.

## Deploy acceptance gates

### Web
- The generated Web package contains the complete validated static asset set and can be served without a Node.js runtime or paid API.
- The generated Web package passes the existing real-browser smoke suite, including user-triggered execution, safe rendering, repeat execution, and error reporting.
- Deploy does not require Termux, Telegram, an AI provider, an MCP companion, or a proprietary service.
- Unsupported host-only operations are rejected before side effects and do not block the generated Web application.
- No public deployment until the personal-access boundary is verified.

### Android
- The generated Android project builds through the existing Android backend and produces a real APK.
- The build host is an explicit adapter; Termux is not a product-wide dependency and its absence must not block embedded QX execution or unrelated app features.
- Release APK signing uses an owner-approved key; no debug-key or unapproved signing substitution.
- Installation, startup, and core smoke tests pass on Android.

## Explicit non-goals

- No forced email/password registration for a local or personal build.
- No forced Telegram, AI provider, Termux, MCP server, or proprietary connector.
- No mandatory cloud account for local core functionality.
- No new dependency, paid service, GitHub Actions workflow, main-branch change, public deployment, or merge as part of this decision record.


## Owner decision — Cloudflare excluded (2026-12-14)

The owner explicitly rejected Cloudflare for ALI-QX. This is a binding decision for the replacement Web application and its deployment path:

- Cloudflare Workers, Pages, D1, Wrangler, Cloudflare account authentication, and Cloudflare-specific deployment adapters are not approved for this product.
- No Cloudflare resource, database, Worker, secret, domain, or deployment configuration is to be created, modified, or deployed for this work.
- The previous `deploy/cloudflare-private-portal/` implementation is retired from this replacement branch; it is not the target architecture.
- No alternative hosting provider is selected by this decision. Hosting and private access must be evaluated separately against the owner's free-only requirement before implementation.
- The Web application must remain provider-independent. Do not introduce a replacement vendor, paid service, or new dependency without a documented comparison and the owner's approval.
- The requested personal email/password account flow remains a product requirement to design and implement with a trusted backend; this decision does not authorize public registration or pretend that client-only authentication is secure.
