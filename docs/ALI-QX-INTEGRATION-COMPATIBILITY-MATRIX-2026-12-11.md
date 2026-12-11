# ALI-QX — Integration Compatibility Matrix

**Date:** 2026-12-11  
**Target baseline:** `main` at `d690eeaaf5d6ca0d3e34e050a614541a96d7344d`  
**Status:** Integration planning and evidence classification; not a release approval.  
**Packaging gate:** APK/AAB remains on HOLD.

## 1. Purpose and interpretation

This matrix distinguishes source presence, automated validation, and proven end-to-end capability. A component being present in the repository does not prove that another runtime embeds it, can call it, or has the authority to use it.

Status terms:

- **Implemented:** source exists on the audited mainline.
- **CI-verified:** automated tests/workflows have passed on a named commit; this does not imply device or production acceptance.
- **Partial:** only a documented subset is implemented.
- **Host-only:** requires a trusted Node/server/Termux host and is not part of the embedded mobile runtime.
- **Not proven:** no current end-to-end evidence was found.
- **Deferred:** intentionally outside the current acceptance scope.

## 2. Runtime and target compatibility

| Runtime / target | Execution path present on main | Capabilities established | Important boundary | Compatibility status |
|---|---|---|---|---|
| QX Core on Node.js | Lexer → parser → AST/semantic analysis → QIR → VM and host services | Core language execution, project/build services, workspace, diagnostics/repair, delivery, policy evaluator and integration broker APIs | Host APIs require explicit trusted host configuration; source presence alone does not connect every language symbol or MCP tool to them | Implemented; package CI evidence exists |
| QX Studio embedded Android | Flutter UI → Dart FFI → QuickJS embedded runtime and fixed mobile bundle | Local language parse/semantic/QIR/VM execution in the embedded route | Fixed 18-module bundle; not the full Node host. Project build orchestrator, Android Build Host, MCP server, policy evaluator and integration broker are not bundled. Local embedded execution does not write files or call external providers | Implemented and CI-verified on PR #164; physical-device acceptance for full product integration not proven |
| QX Studio optional Termux route | Flutter app delegates to explicitly selected Termux/MCP route | Host-side project/workspace/MCP capabilities can be reached through the configured route | Requires Termux environment, process/transport setup and device-side acceptance; it is not equivalent to embedded execution | Partial; field acceptance remains |
| Web target | QX Core Web backend and browser validation | Supported Web generation/execution and browser smoke path | Does not establish Android target parity or production deployment | Implemented; historical browser CI evidence |
| Generated Android target | Android backend + Android Build Host + Gradle project generation | Fresh project generation, toolchain checks, bounded Gradle invocation, APK path/hash verification; historical Debug APK build-host run | Limited host demonstration; not proof all generated app features work. Build-host workflow is manual and source changes do not all trigger it | Partial; historical workflow success; broader device/product acceptance not proven |
| MCP local STDIO | MCP server + STDIO transport + core tools | 13 core tools in the recorded V1 baseline; local client discovery/list/call evidence | Optional providers are separate; local STDIO is not remote authenticated MCP | Implemented; bounded V1 acceptance recorded |
| MCP private Streamable HTTP | Loopback-only private HTTP + OIDC verifier + durable audit + allowlist | Authenticated local HTTP boundary and gated remote-tunnel foundation | No owner-controlled relay, real issuer/client registration, or authenticated remote end-to-end call has been accepted | Partial; external path not proven |
| Host Integration Broker V2 | Node host-owned connector registry + V2 policy evaluator | Exact connector/operation permission checks, deny-by-default V2 evaluation, bounded JSON, timeout/concurrency limits | Not wired from QX language/QIR; not automatically applied to MCP dispatch. V1 static grants remain when V2 is not configured | API boundary implemented and CI-verified; runtime wiring incomplete |
| Release / distribution | Candidate gated release workflow and release engineering helpers | Lock verification, helper tests, candidate manifest/SBOM/checksum/attestation steps | No approved signing route, signed production artifact, production attestation/SBOM run, publication or read-back | Not release-ready; HOLD |

## 3. Language-group capability boundaries

| Group | Current mainline interpretation | Integration consequence |
|---|---|---|
| Groups 1–6 | Implemented to varying per-symbol contracts | Validate through shared fixtures; do not infer identical behavior across all symbols |
| Group 7 — Linking & Communication | Metadata/declaration-oriented at language level | CONNECT/LINK/BIND/IMPORT/EXPORT/API are not general network, module-loading, or connector execution permissions |
| Group 8 — Security & Permissions | Metadata/declaration-oriented at language level | AUTH/PERMISSION/ACCESS/ENCRYPT/VALIDATE do not independently authenticate, authorize, encrypt, or validate external operations |
| Group 9 | Implemented to documented per-symbol contracts | Include in conformance coverage |
| Group 10 | Mixed: CALL/FUNCTION typed execution; MODULE/COMPONENT/EVENT declarations; TRIGGER trusted-host dispatch | Do not treat all Group 10 symbols as general runtime dispatch |
| Group 11 | Diagnostics/error handling implemented within documented bounds | Keep diagnostic/repair approval and verification gates intact |
| Group 12 — Build & Runtime | Lifecycle/build stages exist; DEPLOY remains partial and fail-closed | No deployment without trusted adapter, preflight, explicit approval and receipt |
| 72-symbol registry | Contract registry exists; top-level DRAFT reflects unresolved contract fields | DRAFT does not mean all 72 symbols are unimplemented |

## 4. Security and integration boundaries

1. The V2 policy evaluator and broker are host-side APIs. A QX program cannot acquire capabilities merely by declaring a symbol.
2. V2 broker authorization requires a host-owned context resolver and checks each declared permission against the scoped connector resource. Missing, mismatched, expired, malformed, denied or failed authorization rejects the operation.
3. No V2 fallback to V1 occurs after a V2 denial. Existing V1 static grants remain available only when V2 is not configured.
4. The broker passes connector metadata to the authorization resolver, not QX payloads, credentials or connector objects.
5. The broker does not currently receive calls from QX language constructs/QIR, and MCP tool dispatch is a separate path. A future wiring change must explicitly identify which calls are governed by V2 and add negative tests for bypass attempts.
6. Group 8 requires a separate host-owned identity, policy, secret, crypto and schema-provider design. Do not claim these capabilities from metadata declarations.
7. Group 12 deployment remains fail-closed without a trusted target adapter and explicit per-deployment approval.
8. Preserve local-only defaults, bounded requests, approval-gated repair, secret isolation and audit redaction. No broad shell, arbitrary URL, public listener or automatic deployment is implied.

## 5. Open pull-request reconciliation

All six open PR heads were compared against current `main`. Each branch is behind the current mainline and diverged; none should be merged as-is.

| PR | Topic | Current disposition | Safe next action |
|---:|---|---|---|
| #167 | Groups 7/8/12 Runtime V2 proposal | Design material may be useful, but its branch is 28 commits behind and modifies a release workflow as well as specifications. It predates the merged evaluator/broker. | Reconcile the proposal against this matrix and the merged broker; port only still-valid design text. Do not merge the workflow change blindly. |
| #162 | AI assistant, provider API and web search | Large feature branch, 30 commits behind, changes QX Studio networking and MCP package/provider surfaces. Live provider connectivity is not established by mocks. | Defer implementation until embedded/host capability boundaries and provider security are agreed. Preserve the branch; no provider or credentials selected. |
| #159 | OIDC identity and MCP authorization | 38 commits behind. Its files overlap the current mainline OIDC verifier, audit store and transport areas; it is not a clean incremental candidate. | Treat as stale/overlapping. Compare individual behavior against current main only if a concrete missing test or feature is identified. |
| #158 | Durable MCP audit | 38 commits behind. Audit-store and transport changes overlap the current mainline durable audit implementation. | Treat as stale/overlapping; do not merge duplicate implementation. |
| #157 | Private MCP tunnel entrypoint | 38 commits behind and introduces an older private STDIO tunnel approach. Current mainline has a private Streamable HTTP architecture and tunnel-client foundation. | Treat the old entrypoint as superseded. Salvage architecture notes only if still applicable; do not enable or provision a relay. |
| #156 | Phase 8 MCP V1 closeout documentation | 38 commits behind; documentation-only historical closeout. | Keep as historical candidate; do not merge stale branch until its evidence is checked against the consolidated mainline record. |

No open PR was closed or force-updated as part of this matrix. No branch history was rewritten.

## 6. Required integration work before packaging

### Gate A — Shared runtime conformance

- Establish one versioned set of QX source fixtures and expected parse, semantic, QIR and VM outcomes.
- Run the same applicable fixtures through Node Core and embedded QuickJS.
- Classify expected host-only failures explicitly rather than weakening checks.
- Add Web and Android target contract checks where the fixture is target-applicable.
- Record exact source SHA, tool versions, fixture version and results.

### Gate B — Host capability routing

- Define a typed, versioned host capability boundary; keep it outside the embedded bundle unless deliberately designed for mobile.
- Decide, per operation, whether it is Node-host-only, Termux-hosted, loopback MCP, or embedded-safe.
- Wire only explicitly selected QX/QIR operations to the broker; preserve deny-by-default and add bypass/negative tests.
- Decide separately whether selected MCP tools must use the same policy boundary; do not silently claim universal coverage.

### Gate C — Device and transport acceptance

- Validate QX Studio embedded execution on a supported physical Android device.
- Validate the optional Termux path separately, including process lifecycle and cancellation.
- Validate Workspace read, approval-gated repair and audit behavior using disposable test data.
- Do not use production credentials or enable a remote relay during local acceptance.

### Gate D — Artifact diagnosis and release gate

- Diagnose the previously reported package-parse failure against its exact artifact, workflow run, package metadata, SDK compatibility and signing state.
- Do not infer that the historical Build Host demo APK and the reported release APK are the same artifact.
- Preserve the prior decision not to create a personal signing identity.
- Require an owner-approved, lawful and free install/update/signing route before any signed production artifact.
- Verify source SHA, reproducibility, package metadata, signature, checksum, SBOM/provenance and install/update/read-back before release consideration.

## 7. Explicit hold and non-actions

- No APK or AAB was built for this work.
- No signing key or personal signing identity was created.
- No provider, relay host, external account, credential or production environment was selected or configured.
- No paid service was selected.
- No GitHub secrets, repository settings or workflow permissions were changed.
- No source runtime behavior was changed by this compatibility matrix.
- Existing branches and user work were preserved.

**Decision:** Continue with shared conformance fixtures and explicit host-capability routing. Packaging remains blocked until Gates A–D have evidence and the release route is approved.
