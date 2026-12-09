# ALI-QX — G0 Baseline and Path-by-Path Gap Register

**Record date:** 2026-12-10  
**Inspected baseline:** `main` at `c35a332b431110aa9781e01537858859c03f9155`  
**Plan branch:** `plan/phase-9-private-mcp-tunnel-and-release`  
**Inspection type:** Git tree and source inspection only. No local Android device, Termux process, external tunnel, production credentials, or release account was accessed. No tests were run during this static audit.

## 1. Executive result

The repository has a working local MCP/Termux integration and a loopback-only Android Workspace bridge. It does **not** contain a private tunnel implementation or remote MCP gateway. The current Android app launches Termux for one MCP request at a time; it is not a persistent remote MCP service.

The repository already has useful foundations for several workstreams:
- Android Keystore Ed25519 signing for a narrowly scoped, human-confirmed repair approval challenge.
- Loopback-only Workspace bridge with a bearer token and request timeouts.
- Termux registry path checks, file bounds, registration locking, and symlink rejection.
- Per-STDIO-instance concurrency/rate limits and metadata-only audit callbacks.
- A manually triggered Flutter Android release-build workflow.

These foundations do not satisfy the six approved workstreams by themselves. This document records source facts and gaps; it is not a test report or a PASS declaration.

## 2. Source inventory

| Path | Observed responsibility | Relevant limitation / next action |
|---|---|---|
| `integrations/mcp-server/src/stdio.js` | Standard local STDIO launcher; optional Termux registry enabled only by explicit environment path. | No remote listener or tunnel client. Preserve local-only default. |
| `integrations/mcp-server/src/mobile-stdio.js` | Parses a bounded private Android envelope, loads the Termux registry, optionally connects to the Workspace loopback bridge, and handles one MCP request. | One-request process model; no persistent authenticated tunnel session. |
| `integrations/mcp-server/src/stdio-transport.js` | MCP JSON-RPC transport; 2 MiB line limit, concurrency limit 8, rate limit 60/60s per transport instance, metadata audit callback. | Default audit goes to STDERR; actor is constant `stdio-client`; cancellation is enabled only for `qx_smart_test`. Limits are process/instance scoped, not shared across replicas. |
| `integrations/mcp-server/src/index.js` | Declares and dispatches 13 QX MCP tools; accepts optional providers and approval host. | Need trace every tool/provider async boundary before introducing general deadlines and cancellation. |
| `integrations/mcp-server/src/termux-provider.js` | Local approved-project registry; bounded records, realpath/lstat checks, registration lock, max 200 projects. | Field behavior and race/failure cases still need Android/Termux execution evidence. |
| `integrations/mcp-server/src/workspace-tools.js` | Workspace HTTP client restricted to IPv4 loopback, bearer token, explicit request timeout, no general remote endpoint. | Current endpoint validation rejects non-loopback hosts; private-tunnel integration requires a separate trusted boundary, not weakening this restriction. |
| `integrations/mcp-server/test/stdio-transport.test.js` | Tests MCP transport, rate/concurrency limits, metadata-only audit, smart-test cancellation, request-ID behavior. | No durable-store tamper tests, trusted identity tests, or cross-tool deadline/cancellation matrix. |
| `integrations/mcp-server/test/termux-provider.test.js` | Unit coverage for local registry behavior. | Unit tests do not establish live Android filesystem/Termux behavior. |
| `integrations/mcp-server/test/workspace-tools.test.js` | Loopback HTTP test server; validates bearer forwarding and approval bridge behavior. | Does not establish device field validation or remote tunnel security. |
| `applications/qx-studio/lib/services/termux_mcp_bridge.dart` | Flutter MethodChannel client; sends one request to Termux and parses result. | No remote session identity or per-human authorization context is sent as a trusted claim. |
| `applications/qx-studio/lib/services/termux_mcp_settings_store.dart` | Stores Termux script/work-directory paths in app-private storage. | The configured script path is in shared storage by default; review path trust and executable integrity before remote access is enabled. |
| `applications/qx-studio/lib/services/workspace_bridge_server.dart` | Binds an ephemeral HTTP server to `127.0.0.1`; issues random bearer token; rejects non-loopback clients; handles workspace operations and approval. | Local loopback design only. Do not expose it directly to the network. Audit integration and token lifecycle need explicit design. |
| `applications/qx-studio/tool/android/MainActivity.kt` | Android Keystore Ed25519 repair approval, user review dialog, Termux RUN_COMMAND invocation, 120-second result timeout. | Ed25519 proves possession of this app/device key for a repair challenge, not the identity of the human for every MCP request. The Android timeout does not yet prove cancellation of the underlying Termux process. |
| `applications/qx-studio/tool/prepare_android_colab.sh` | Generates Android platform files and injects MainActivity, permissions, backup rules, minSdk 23. | Generated `android/` directory is not committed in the inspected tree; signing configuration is not defined here. Script sets `allowBackup=true`, which requires a separate security review for app data and signing material. |
| `applications/qx-studio/pubspec.yaml` | Flutter app dependencies, including `crypto`, `flutter_secure_storage`, and `path_provider`. | No tunnel SDK/dependency or release signing integration is declared in this file. |
| `.github/workflows/mcp-package-tests.yml` | Node 22 MCP package tests and independent custom STDIO smoke harness. | Does not test tunnel, persistent audit, field device, or release signing. |
| `.github/workflows/qx-studio-build-android.yml` | Manual Flutter build, MCP tests, analyze/test, `flutter build apk --release`, upload APK artifact. | Upload retention is 7 days; no explicit keystore/signing setup, provenance, SBOM, release record, publishing, staged rollout, or distribution verification is visible in this workflow. |
| `integrations/mcp-server/package.json` | Private Node package, Node >=22, test/start scripts. | Package is private and no signed MCP distribution/publishing workflow is present. |

## 3. Workstream findings

### W1 — Private MCP tunnel

**Observed:** Standard STDIO is local. The Android Workspace server binds only to IPv4 loopback and uses a random bearer token. The MCP Workspace client validates that its endpoint is exactly `127.0.0.1`. The Android app invokes Termux through the Android RUN_COMMAND service for one request.

**Gap:** No tunnel agent, private gateway, peer enrollment, remote session lifecycle, remote authorization policy, or tunnel-specific tests were found in the inspected tree.

**Required next design:** Keep the existing loopback Workspace server private. Introduce a separately authenticated tunnel gateway/agent boundary with explicit peer identity and tool allowlists. Choose a concrete provider only after deployment compatibility and security review. Do not open a public Termux listener.

### W2 — Durable tamper-evident audit

**Observed:** `stdio-transport.js` emits metadata-only audit events. Default sink is STDERR; an `onAudit` callback can be injected by a host.

**Gap:** No durable append-only store, integrity chain, verification command, retention policy, key separation, or tamper tests were found in the inspected MCP paths.

**Required next design:** Define event schema, append semantics, integrity protection, key management, recovery, retention, and audit-failure policy before wiring storage.

### W3 — Human actor identity

**Observed:** Transport audit hardcodes actor as `stdio-client`. Android Keystore Ed25519 is used for a user-visible repair approval challenge. Workspace bridge bearer token authenticates a local client to the loopback server.

**Gap:** No trusted identity issuer/session or actor binding for every MCP request was found. Device-key possession is not equivalent to verified human identity.

**Required next design:** Define trusted principal issuance, device binding, user-presence/step-up approval, session expiry/revocation, and how verified claims are attached to audit records. Never accept a caller-provided actor field as proof.

### W4 — General deadlines and cancellation

**Observed:** STDIO cancellation is routed only to `qx_smart_test`. Workspace client requests use `AbortSignal.timeout`; Android MethodChannel waits up to 120 seconds for a Termux response.

**Gap:** No single request deadline or AbortSignal propagation across all tool/provider/executor operations is established. The Android timeout currently reports timeout but source inspection does not establish that it terminates the child command or underlying work.

**Required next design:** Define per-tool budgets, a request-scoped signal, propagation contracts, cleanup, and a safe isolation strategy for non-cooperative operations. Test each tool family and Android cancellation separately.

### W5 — Android/Termux field validation

**Observed:** Existing unit tests cover Termux provider, Workspace client, and Flutter settings/bridge components. Android native code uses Termux RUN_COMMAND and a bounded request/result flow.

**Gap:** No physical-device evidence is present in the inspected repository state. The settings store defaults to a shared-storage checkout path; executable source integrity and path trust must be checked in the field procedure.

**Required next action:** Build a disposable device test plan with versions, exact commands, synthetic projects, log redaction, and rollback/cleanup. Do not use real projects for destructive tests.

### W6 — Release signing, publishing, and distribution

**Observed:** A manual workflow runs MCP tests, Flutter analyze/tests, builds an APK with `--release`, and uploads it as a 7-day Actions artifact.

**Gap:** No explicit release keystore configuration, signing identity verification, reproducible artifact/provenance capture, SBOM, long-term release record, external publishing, staged rollout, or post-publication read-back is present in that workflow. The generated Android project is produced at build time by the preparation script.

**Required next design:** Define deliverable matrix, release signing identity, protected secret/key handling, provenance/SBOM/checksum format, artifact retention, target channel, staged rollout, rollback/revocation, and publication authorization. Do not treat a release build as a signed/published release.

## 4. Initial gap/status matrix

| Workstream | Static source finding | Status |
|---|---|---|
| W1 Private tunnel | No tunnel/gateway/peer enrollment found | NOT IMPLEMENTED / NOT VERIFIED |
| W2 Durable tamper-evident audit | STDERR/callback only in transport | NOT IMPLEMENTED / NOT VERIFIED |
| W3 Human actor identity | Constant transport actor; repair-only device signature | NOT PROVEN |
| W4 General deadlines/cancellation | Smart-test cancellation only; Workspace timeout; Android wait timeout | PARTIAL |
| W5 Android/Termux field validation | Unit tests exist; no device evidence | NOT RUN / UNVERIFIED |
| W6 Release signing/publishing/distribution | Manual release APK build + 7-day artifact upload; no full release chain | NOT VERIFIED |

## 5. G0 exit decision

**G0 static inventory: COMPLETE.** This means the source paths and gaps have been mapped sufficiently to define the next architecture work. It does not mean any runtime capability or test has passed.

**Still open before implementation gates:**
1. Select the private tunnel provider/deployment target after comparing a small number of compatible private options. No vendor was selected by the owner.
2. Select durable audit storage and key custody model.
3. Select trusted human identity source and device/session enrollment model.
4. Define supported tool cancellation guarantees and non-interruptible isolation policy.
5. Confirm the Android device/runtime test target and disposable test setup.
6. Confirm release artifact matrix and intended distribution channel before external publication.

**Next gate:** G1 — shared security contracts and threat model. Runtime implementation should begin only after these contracts are reviewed and internally consistent. No test status is changed by this audit.
