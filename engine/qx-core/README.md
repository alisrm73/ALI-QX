# QX Core — Lexer, Parser, Semantic Analysis, and QIR

This directory contains the current executable QX Core V1 language slice, implemented as dependency-free JavaScript ES modules. The legacy domain-command syntax remains supported alongside the geometric language. The geometric vocabulary has a central 72-symbol registry and Grammar V1 parsing into `GeometricStatement` and `GeometricCallExpression`. Semantic analysis, QIR lowering, VM execution, and Web Backend support are implemented for the symbols and layers documented in the per-symbol status records; support is not uniform across all 72 symbols. Some declarations are compile-time metadata only and some groups have runtime execution paths. Group 12's six geometric language symbols have implemented Semantic, QIR, and VM paths through `project_lifecycle_v1`, delegated by `projectLifecycleHost` to the existing build orchestrator and Web/Android adapters. The first five lifecycle phases are runtime-supported; DEPLOY remains partial and fail-closed without authorization, with no verified external deployment adapter. The canonical vocabulary is documented in the repository-root QX geometric specification; per-symbol contracts are tracked in `../../QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json`, the compatibility boundary in `../../QX/spec/GEOMETRIC-LANGUAGE-ENGINE-COMPATIBILITY.md`, and the current group-level status in `../../QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md`.

## Requirements

- Node.js 22 or later.

## Run the tests

```sh
npm test
```

## API

```js
import { tokenize, parse, analyze, lowerToQIR, validateQIR, serializeQIR, parseQIR } from "./src/index.js";

const source = 'DATA.CREATE(name, "Ali")';
const tokens = tokenize(source);
const ast = parse(source);
const semantic = analyze(ast);
if (semantic.valid) {
  const qir = lowerToQIR(ast, semantic);
  const diagnostics = validateQIR(qir);
  const serialized = serializeQIR(qir);
  const restored = parseQIR(serialized);
}
```

## Implemented

- Tokenization of domains, command names, punctuation, numeric/string literals, lists, comments, operators, and line boundaries.
- English and Arabic aliases for V1 control keywords and Boolean/null literals.
- Pinned Unicode 18.0.0 XID_Start, XID_Continue, Letter, Latin/Arabic Script, and Default_Ignorable_Code_Point properties.
- Unicode 18.0.0 NFC normalization using ECMAScript canonical decomposition/composition with pinned Unicode 18.0.0 combining classes.
- Parsing of domain commands, qualified command calls as expressions, function calls, expressions, list literals, IF/ELSE/END, WHILE/END, and FUNCTION/RETURN/END.
- Qualified command calls use the AST node `CommandCallExpression`, containing `domain`, `command`, `args`, and source `location`.
- Top-level-only function declarations and RETURN statements restricted to function bodies.
- AST nodes with source locations and stable lexer/parser error codes.
- Automated tests for Arabic/English input, Unicode 18.0.0 identifiers, NFC, nested qualified calls, expressions, blocks, malformed syntax, comments, escapes, and CRLF locations.
- AST-to-QIR lowering for constants, variables, lists, unary/binary expressions, function calls, approved command calls, IF/ELSE, WHILE, and RETURN.
- Explicit control-flow blocks and terminators; AND/OR lower through conditional branches to preserve short-circuit evaluation.
- QIR validation for module/function/block structure, opcode contracts, value types, variable storage, control-flow targets, dominance, source locations, control-flow-aware definite-assignment dataflow, global reads at initializer call sites, typed LOAD/STORE/RETURN/CALL contracts, and same-block value-use ordering.
- Canonical JSON serialization and validated QIR parsing; QIR remains pinned to Unicode 18.0.0.

## Unicode 18.0.0 data provenance and regeneration

The generated tables in `src/unicode-data.js` are derived from the official Unicode Character Database 18.0.0. The source archive SHA-256 and hashes of the source files are recorded in `src/unicode-data-metadata.json`.

To regenerate the tables from an extracted Unicode 18.0.0 UCD directory:

```sh
python3 scripts/generate-unicode-data.py /path/to/UCD --out-dir src
```

The generator rejects a source directory whose `ReadMe.txt` does not identify Unicode 18.0.0. It also checks that Unicode 17/18 additions introduce no canonical decomposition mappings, which is required by the normalization strategy. Do not hand-edit `src/unicode-data.js`.

To run the official Unicode NFC conformance file:

```sh
node scripts/verify-unicode-normalization.mjs /path/to/NormalizationTest.txt
```

The Unicode 18.0.0 `NormalizationTest.txt` was run during this update: **100,855 NFC checks passed, 0 failed**. The regular project test suite also covers representative canonical composition, Unicode 18 combining-mark reordering, and algorithmic Hangul composition.

## Semantic analysis — phase 2

`analyze(program)` returns `{ valid, diagnostics, symbols, functions }`. Diagnostics have stable codes and source locations.

Implemented:
- Module and function scopes, duplicate declarations, undeclared identifiers, local/global assignment rules, and type-stable assignments.
- TXT, NUM, BOOL, and LIST inference; arithmetic, comparison, Boolean, and condition type constraints.
- Function parameter and return-type inference from body constraints and all call sites, including uncalled functions, forward calls, nested calls, and recursion.
- Validation of every RETURN path, incompatible return types, fallthrough, unresolved parameter types, and procedure/value-use boundaries.
- Rejects commands whose semantic contracts are still pending instead of silently accepting them as statements.
- Semantic contracts for `DATA.COUNT`, `DATA.ADD`, `DATA.REMOVE`, `UI.SHOW`, `UI.TEXT`, `UI.TREE`, `PROCESS.ADD`, `PROCESS.CALCULATE`, `PROCESS.COMPARE`, and `INTEGRATION.REQUEST`. `DATA.ADD` and `DATA.REMOVE` are expression-only immutable list operations introduced by the QIR 1.1 extension. `PROCESS.ADD` increments an existing NUM target using QIR 1.0 load-add-store lowering; `UI.SHOW` and `UI.TEXT` are statement-only output effects in the QIR 1.2 extension; `DATA.GET` remains disabled.

A procedure without RETURN may be called as a standalone statement, but cannot supply a value to an expression. A successful parse alone does not prove semantic correctness.

## QIR — phase 3

The QIR V1 normative specification is maintained at `QX/spec/QIR-V1.md`.

`lowerToQIR(program, semanticAnalysis)` converts a semantically valid Program AST to QIR V1. `validateQIR(module)` returns structured diagnostics; `serializeQIR(module)` emits canonical JSON; `parseQIR(json)` parses and validates serialized QIR. The module initializer is `fn_0`; source functions receive stable `fn_1` onward identifiers in source order. The QIR module carries the Unicode 18.0.0 version marker and source start locations.

The phase-3 QIR 1.0 implementation is consumed by the phase-4 VM described below. QIR 1.0 remains unchanged; modules using `DATA.ADD` or `DATA.REMOVE` are emitted as QIR 1.1 under `QX/spec/QIR-DATA-LIST-EXTENSION-1.1.md`; modules using `UI.SHOW` or `UI.TEXT` use QIR 1.2 under `QX/spec/QIR-UI-OUTPUT-EXTENSION-1.2.md`; modules using `UI.TREE` use QIR 1.4 under `QX/spec/QIR-UI-COMPONENT-TREE-EXTENSION-1.4.md`. QIR 1.4 retains all prior DATA, UI output, and integration contracts.

## QX Virtual Machine — phase 4 (complete)

The QIR interpreter is exported as `runQIR`; QIR 1.2 UI effects are collected in the returned `outputs` array:

```js
import { parse, analyze, lowerToQIR, runQIR } from "./src/index.js";

const ast = parse('DATA.CREATE(total, 4 + 5)');
const semantic = analyze(ast);
if (!semantic.valid) throw new Error(JSON.stringify(semantic.diagnostics));
const qir = lowerToQIR(ast, semantic);
const result = runQIR(qir);
```

The VM executes the module initializer, local/global storage, constants, unary/binary operations, lists, function calls, branches, jumps, returns, `DATA.COUNT`, `DATA.ADD`, `DATA.REMOVE`, `UI.SHOW`, `UI.TEXT`, and QIR 1.4 `UI.TREE`. ADD/REMOVE return deep-copied lists and never mutate their inputs; REMOVE validates a zero-based safe-integer index. Runtime limits cover instruction count, call depth, list length, and string length. The VM has no host I/O, filesystem, network, or dynamic code execution interface.

LIST equality remains deliberately rejected because QIR V1 does not define its equality semantics. Phase 4 was merged into `main`; its original validation suite contained 90 passing tests.

## Static UI component trees — QIR 1.4

`UI.TREE(TXT)` validates and emits a declarative static component tree. The built-in host registry currently exposes `UI.CONTAINER`, `UI.TEXT_BLOCK`, and `UI.HEADING`, all at contract version `1.0.0`. Every component must be pinned by the project's `qx.ui-lock.json`; the host does not select a latest version or substitute a renderer. `createDefaultUILock()` returns the lock entries for the built-in registry but does not write project files.

The VM requires the project lock through `runQIR(qir, { uiLock })` and rejects missing or mismatched pins and invalid trees before producing output. The static browser backend requires the same lock via `buildWebProject(source, { uiLock })` and renders approved components using safe DOM element and text-node APIs. Interactive components, events, input, arbitrary styling, navigation, and host capabilities remain disabled.

### Host registry core — Phase B

The host can construct an immutable registry catalog containing multiple exact component versions and immutable registry snapshots:

```js
import { createUIComponentRegistry, validateUIComponentTreeWithRegistry } from "./src/index.js";

const headingV1 = {
  type: "UI.HEADING",
  contractVersion: "1.0.0",
  renderer: "heading",
  props: { level: { type: "number", required: true, integer: true, minimum: 1, maximum: 6 } },
  children: { text: true, components: [] }
};
const headingV2 = { ...headingV1, contractVersion: "2.0.0" };

const registry = createUIComponentRegistry({
  snapshots: [
    { registryRelease: "ui-registry-1.0.0", components: [headingV1] },
    { registryRelease: "ui-registry-2.0.0", components: [headingV1, headingV2] }
  ]
});

const release = registry.resolve("UI.HEADING", "1.0.0", "ui-registry-1.0.0");
// release.schemaDigest and release.registryRelease are exact immutable pins.
const validatedTree = validateUIComponentTreeWithRegistry(tree, projectLock, registry);
```

A snapshot ID is an exact opaque host identifier; each snapshot also exposes a deterministic SHA-256 content digest. Component schema digests are computed from canonical schema data. The same `(type, contractVersion)` cannot be republished with a different schema digest. Registry enumeration is deterministic and never chooses a version for resolution.

The original `getUIComponentRegistry()`, `createDefaultUILock()`, and `validateUIComponentTree(input, lock, limits)` APIs remain compatible. The new validator is a separate host API so the existing third argument remains resource limits. This phase exposes the multi-version registry and exact validator; VM/browser injection and lifecycle/revocation policy are not part of this slice.

## Diagnostics note

Diagnostics currently provide stable codes and English messages with source positions. Arabic message localization and project-language selection are later diagnostics-layer work.

## Qualified command expression compatibility slice

The parser recognizes a domain-qualified command call wherever an expression is accepted, including nested arguments, list elements, and binary expressions. For example:

```qx
DATA.CREATE(item, DATA.GET(items, 0))
```

This parser capability is syntax/AST only. Phase 2 validates the three approved command contracts; remaining pending signatures and runtime permission enforcement are not implemented.


## Command registry

The registry contains 18 QX V1 command names. Thirteen commands are enabled with specified semantic contracts: the three foundational data commands (`DATA.CREATE`, `DATA.SET`, and `DATA.SET_GLOBAL`) plus ten additional contracts (`DATA.COUNT`, `DATA.ADD`, `DATA.REMOVE`, `UI.SHOW`, `UI.TEXT`, `UI.TREE`, `PROCESS.ADD`, `PROCESS.CALCULATE`, `PROCESS.COMPARE`, and `INTEGRATION.REQUEST`). Five commands remain pending and disabled: `DATA.GET` and the four host-control names `QX.RUN`, `QX.BUILD`, `QX.TEST`, and `QX.STOP`.

Use `resolveCommand(domain, command)` to resolve an English or Arabic alias to its canonical entry, and `isCommandEnabled(domain, command)` to inspect registry enablement. Enablement denotes an approved semantic contract; runtime availability is still constrained by the supported VM/browser backend and exact UI lock requirements.


## Verification

The B19 QIR 2.6 global-mutability fix was validated on 2026-12-21: the focused QIR test file passed, followed by the full QX Core suite (**754 passed, 0 failed, 0 skipped**). QIR 2.6 is selected by the Group 12 project-lifecycle plan; lowering now also enables the explicit mutability metadata required by that QIR version. Regression coverage verifies mutable and immutable global descriptors, boolean mutability on DECLARE instructions, QIR validation, and serialize/parse round-trip validation. Commits on `main`: `02cf79f` (lowering fix), `e02584d` (regression test). Files: `src/qir.js`, `test/qir.test.js`. No dependencies, paid services, provider activation, or device installation were involved.

## Verification

The B18 compatibility fix was validated on 2026-12-21: the focused VM regression for `INTEGRATION.REQUEST` alongside a project-lifecycle plan on QIR 2.6 passed, followed by the full QX Core suite (**753 passed, 0 failed, 0 skipped**). The implementation change is limited to adding QIR `2.6` to the VM's existing trusted-broker integration allowlist; the regression exercises the response through `UI.TEXT` to avoid changing the separate global-declaration schema. The static Web backend continues to reject `INTEGRATION.REQUEST` by design. Commits on `main`: `4d65bdc` (VM compatibility), `57ba74b` (regression test), and `fae2d69` (test correction). Files: `src/vm.js`, `test/vm.test.js`. No dependencies, paid services, provider activation, or device installation were involved.

The phase-4 validation baseline contained **90 passing tests**. The PR #12 head passed **155 core tests** on Node.js 22.16.0, including QIR 1.4 static UI trees, exact lock validation, VM execution, browser-runtime validation, and compatibility coverage. PR #12 also passed the separate Chromium smoke workflow. The sample in `examples/ui-tree-static/` is covered by `test/ui-tree-example.test.js`. A separate Chromium smoke test also passes against the generated site. The official Unicode 18.0.0 NFC conformance file has **100,855 passing checks and 0 failures**. Execution-time integer validation for remainder operations remains a runtime concern, not a semantic-analysis guarantee.

## Web Backend — phase 5

The phase-5 Web Backend builds a static, dependency-free web project from valid QX V1 source:

```js
import { buildWebProject } from "./src/index.js";

const project = buildWebProject('DATA.CREATE(total, 4 + 5)', { title: "QX Demo" });
// project.files: index.html, styles.css, app.js
```

The build pipeline parses and semantically analyzes QX, lowers it to QIR 1.0, the compatible QIR 1.1 DATA list extension, QIR 1.2 UI output extension, QIR 1.3 asynchronous integration extension, or QIR 1.4 static UI component-tree extension, then validates the QIR. The static browser runtime supports local execution through QIR 1.4, including lock-pinned `UI.TREE` static components, and rejects modules containing `INTEGRATION.REQUEST`; QIR 1.3 integration requests require a trusted host runtime and broker. UI output is rendered as safe DOM text via `textContent`. It embeds the Unicode 18.0.0 combining-class table so NFC ordering and equality follow the pinned project data. It renders explicit UI output and resulting global values as text. UI output does not expose HTML, event handlers, network, or host APIs.

Generated projects have no network or host integration API, use DOM `textContent` for output, and include a restrictive Content Security Policy. The generated assets are deterministic for identical QIR and title inputs. The browser backend remains network-disabled; host integrations are isolated behind the separately documented broker API and are not available to generated browser projects.


## Host-owned integration broker — phase 6

The isolated broker is available from `src/integration-broker.js` for trusted host code:

```js
import { createIntegrationBroker } from "./src/integration-broker.js";

const broker = createIntegrationBroker({
  connectors: {
    demo: {
      id: "demo",
      version: "1.0.0",
      operations: {
        lookup: {
          permissions: ["demo:read"],
          invoke: async ({ payload, signal }) => JSON.stringify({ received: payload, aborted: signal.aborted })
        }
      }
    }
  },
  grants: [{ connector: "demo", operation: "lookup", permissions: ["demo:read"] }]
});

const responseJson = await broker.request("demo", "lookup", '{"query":"QX"}');
```

The broker denies by default, accepts only registered connector/operation identifiers, enforces JSON byte limits, timeout and concurrency limits, and passes an AbortSignal to trusted adapters. Credentials and destination policy must remain inside host-controlled adapter implementations. The QX language command `INTEGRATION.REQUEST(connector, operation, payloadJson)` is wired as a TXT-valued expression in QIR 1.3. Execute such modules with `runQIRAsync`; synchronous `runQIR` rejects them with `QX_VM_ASYNC_REQUIRED`. The broker remains host-only and browser builds remain network-disabled.


## QIR 1.3 asynchronous integration execution

A source program can use the approved expression form:

```qx
DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{\"id\":1}"))
```

Trusted host code supplies the broker to the async VM API:

```js
import { runQIRAsync, createIntegrationBroker, parse, analyze, lowerToQIR } from "./src/index.js";

const source = 'DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{\\\"id\\\":1}"))';
const ast = parse(source);
const semantic = analyze(ast);
if (!semantic.valid) throw new Error("QX semantic validation failed");
const module = lowerToQIR(ast, semantic);

const integrationBroker = createIntegrationBroker({
  connectors: {
    demo: {
      id: "demo",
      version: "1.0.0",
      operations: {
        lookup: {
          permissions: ["demo:read"],
          invoke: async ({ payload }) => JSON.stringify({ received: payload })
        }
      }
    }
  },
  grants: [{ connector: "demo", operation: "lookup", permissions: ["demo:read"] }]
});

const result = await runQIRAsync(module, { integrationBroker });
```

Only trusted host code registers adapters and grants. Adapter credentials and destination restrictions must remain outside QX source and generated browser assets. No production connector is included.



### UI component lifecycle — Phase C

The lifecycle-aware host API wraps an immutable Phase B registry with trusted lifecycle metadata and a separate host policy overlay:

```js
import {
  createUIComponentLifecycleRegistry,
  validateUIComponentTreeWithLifecycle
} from "./src/index.js";

const lifecycleRegistry = createUIComponentLifecycleRegistry({
  registry: hostRegistry,
  lifecycle: [{
    registryRelease: "ui-registry-1.0.0",
    type: "UI.HEADING",
    contractVersion: "1.0.0",
    schemaDigest: headingDigest,
    lifecycle: "deprecated",
    supported: true,
    deprecation: "Use the reviewed replacement when ready"
  }],
  hostPolicy: {
    revision: "host-policy-2026-11",
    status: "available",
    entries: []
  }
});

const result = validateUIComponentTreeWithLifecycle(tree, projectLock, lifecycleRegistry);
// result.tree is the validated static tree.
// result.warnings contains QX_UI_RELEASE_DEPRECATED diagnostics.
```

Lifecycle states are `active`, `deprecated`, and `retired`. Deprecated releases remain runnable only when host-supported and produce structured warnings. Retired releases fail with `QX_UI_RELEASE_RETIRED`; unsupported releases fail with `QX_UI_RELEASE_UNAVAILABLE`. The host policy overlay is keyed by the exact registry release, component type, contract version, and schema digest. A host revocation overrides historical lifecycle metadata, while an unavailable policy fails closed before validation can return a tree.

This API is additive: the existing `validateUIComponentTree(input, lock, limits)` return shape and the Phase B validator remain unchanged. The host must supply lifecycle metadata and its current trusted policy explicitly. This phase does not implement remote policy distribution, signatures/trust roots, VM/browser injection, rollback proposals, or automatic lock changes.

### Explicit UI upgrade proposals — Phase D

`proposeUIComponentUpgrade({ tree, lock, sourceRegistry, targetRegistry, mappings, targetTree? })` validates the current tree and lock against the exact source lifecycle registry, then builds a new lock/tree proposal against the exact target lifecycle registry. Every source lock entry—including unused entries—requires one explicit mapping with complete source and target tuples (registry release, component type, contract version, and schema digest).

Without `targetTree`, the proposal preserves the existing component types, properties, and children and changes only explicitly mapped contract versions. When a target schema requires a reviewed transformation, the caller may supply that transformed candidate as `targetTree`; it is validated against the exact target contracts and current host policy. Missing mappings, duplicate targets, stale digests, incompatible trees, retired releases, and unavailable releases are rejected. The immutable result includes the proposed lock/tree, source/target deprecation warnings, and policy revisions. Neither the source tree nor source lock is modified or written to disk.


### Explicit UI rollback proposals — Phase E

`proposeUIComponentRollback({ tree, lock, currentRegistry, targetRegistry, mappings, targetTree? })` builds an immutable proposal to return from the exact currently pinned component releases to explicitly selected historical releases. Each current lock entry—including unused entries—must have one exact mapping from its full current tuple to the historical target tuple (registry release, component type, contract version, and schema digest).

The historical target is resolved through the current host lifecycle registry and policy overlay; retired or unsupported releases are rejected. The default proposal preserves component types, properties, and children while changing only mapped versions. If the historical schema requires a reviewed transformation, a caller may supply `targetTree`, which is validated against the exact historical contracts. Missing or stale mappings and incompatible target trees fail with `QX_UI_ROLLBACK_INCOMPATIBLE`. The API never changes or writes the source tree or lock. Rollback is a proposal only; applying it to project files remains a separate explicit host action.

## Verification — B20 ACTION_CALL version compatibility

B20 was validated on 2026-12-21. The VM and generated browser runtime now execute registered, synchronous, host-granted ACTION_CALL instructions on QIR 2.1, 2.2, and 2.3, aligning their version gates with QIR validation. Regression tests exercise UI.DISPLAY on QIR 2.2 with Group 10 creation-definition metadata in both runtimes. The owner-run focused VM/browser-runtime test command completed successfully, followed by the full QX Core suite: **756 passed, 0 failed, 0 skipped** (15.45 seconds). Commits on main: f15b751 (VM version gate), c341254 (browser runtime version gate), 15539c5 (VM regression), and 6ea4bba (browser regression). Files: src/vm.js, src/web-backend.js, test/vm.test.js, and test/web-backend-runtime.test.js. No dependencies, paid services, provider activation, or device installation were involved. All changes were committed directly to main; no merge was required.


## Verification — B21 browser I/O parity

B21 was validated on 2026-12-21. The generated browser runtime now enforces the VM's maximum TXT input length for INPUT and validates READ values against the declared target type before assignment; mismatches raise QX_VM_IO_VALUE_TYPE and oversized text raises QX_VM_INVALID_TEXT. Added browser regression tests for both cases. Owner-run focused Group 9 input/output tests completed successfully, followed by the full QX Core suite: **758 passed, 0 failed, 0 skipped** (15.23 seconds). Commits on main: 9f731b2 (browser I/O guards) and 93ccfeb (regression tests). Files: src/web-backend.js and test/group-9-input-output.test.js. No dependencies, paid services, provider activation, or device installation were involved. All changes were committed directly to main; no merge was required.


## Verification — B22 VM/Web Backend compatibility and fail-closed lifecycle handling

B22 was validated on 2026-12-21. The static browser backend now rejects QIR 2.6 modules containing `project_lifecycle_v1` because those plans require a trusted `projectLifecycleHost`; static browser builds do not provide that host. The rejection uses `QX_WEB_PROJECT_LIFECYCLE_UNSUPPORTED` and prevents lifecycle metadata from being silently ignored. A regression test verifies the rejection. An existing browser UI/ACTION_CALL test was corrected to exercise its unrelated behavior on QIR 1.9 rather than creating a real Group 12 lifecycle plan merely to select QIR 2.6; the lifecycle behavior remains covered by the dedicated rejection test.

Owner-run focused Web Backend tests passed, followed by the full QX Core suite: **759 passed, 0 failed, 0 skipped** (15.49 seconds). Commits on main: a6e6931 (static lifecycle guard), 7626a4a (guard regression test), and aa3d384 (isolate browser action test from lifecycle). Files: `src/web-backend.js`, `test/web-backend.test.js`, and `test/web-backend-runtime.test.js`. All changes are confined to `engine/qx-core/`. No dependencies or tools were installed; no paid services/quota, provider activation, device installation, or changes outside the QX Core directory were involved. Changes were committed directly to main; no merge was required. B22 is closed.


## Verification — B23 event and interaction compatibility

B23 was validated on 2026-12-21. The generated Web UI preserves the explicitly user-initiated `UI.BUTTON` click path and dispatches its event only through the trusted `qxRuntime.dispatchEvent` host boundary. No autonomous event source, timer, queue, polling, or background dispatch was introduced. Added a Group 3 browser-renderer regression test that verifies no event is dispatched during initial execution and that a manual button click dispatches successfully. The owner-run focused Group 3 and Group 10 tests passed: **26 passed, 0 failed, 0 skipped**. The full QX Core suite then passed: **759 passed, 0 failed, 0 skipped** (15.33 seconds). The test-fixture correction supplies `TextEncoder` to the VM browser context; no production runtime change was needed. Commits on main: cd096a1 (regression test) and 647ab37 (test-fixture correction). Files: `test/group-3-button.test.js` only for B23 implementation/test changes. All changes are confined to `engine/qx-core/`; no dependencies/tools were installed, no paid services/quota or providers were activated, and no APK/device installation was performed. Changes were committed directly to main; no merge was required. B23 is closed.


## Verification — B24 fail-closed UI.BUTTON host boundary

B24 was validated on 2026-12-21. Added a browser-renderer regression test proving that a `UI.BUTTON` click fails closed when the trusted `qxRuntime.dispatchEvent` API is unavailable: the renderer reports `QX_EVENT_ERROR` and does not report successful event completion. No production runtime change was necessary. Owner-run focused Group 3 and Group 10 tests passed: **27 passed, 0 failed, 0 skipped** (1.05 seconds). The full QX Core suite then passed: **760 passed, 0 failed, 0 skipped** (15.40 seconds). Commit on main: `32f5450` (fail-closed regression test). File: `test/group-3-button.test.js` only for B24 code/test changes. All changes are confined to `engine/qx-core/`; no dependencies/tools were installed, no paid services/quota or providers were activated, and no APK/device installation was performed. Changes were committed directly to main; no merge was required. B24 is closed.


## Verification — B25 trusted UI.BUTTON dispatch identity

B25 was validated on 2026-12-21. The generated Web Backend now retains a closure-held reference to the exact trusted event-dispatch API created for the current run. A `UI.BUTTON` click is rejected with `QX_EVENT_HOST_UNTRUSTED` if the public `qxRuntime` reference is deleted or replaced; only the original trusted dispatcher can receive the event. Regression coverage verifies both the unavailable and replaced API cases, including that a replacement function is never invoked. The owner-run focused Group 3 and Group 10 tests passed: **28 passed, 0 failed, 0 skipped** (1.04 seconds). The full QX Core suite then passed: **761 passed, 0 failed, 0 skipped** (15.85 seconds). Commits on main: `7c66f6e` (replacement regression), `f1a1164` (trusted dispatcher identity guard), and `7a7efc5` (align unavailable/replaced API test expectations with `QX_EVENT_HOST_UNTRUSTED`). Files: `src/web-backend.js` and `test/group-3-button.test.js`. All changes are confined to `engine/qx-core/`; no dependencies/tools were installed, no paid services/quota or providers were activated, and no APK/device installation was performed. Changes were committed directly to main; no merge was required. B25 is closed.

## Verification — B26 per-run UI.BUTTON dispatch isolation

B26 was validated on 2026-12-21. A regression test reproduced a stale-handler defect: a button retained from an earlier browser run could dispatch through the shared mutable trusted runtime reference after a newer run began. The Web Backend now captures the trusted runtime created by each run; a button click is rejected with `QX_EVENT_HOST_UNTRUSTED` if its run is no longer current, or if the public trusted API is missing or replaced. The current run's button remains functional. Owner-run focused Group 3 tests passed: **10 passed, 0 failed, 0 skipped** (0.999 seconds). The full QX Core suite passed: **762 passed, 0 failed, 0 skipped** (15.535 seconds). Commits on main: `4211cf9` (stale-run regression test) and `afe66eb` (per-run runtime isolation fix). Files: `test/group-3-button.test.js` and `src/web-backend.js`. All changes are confined to `engine/qx-core/`; no dependencies/tools were installed, no paid services/quota or providers were activated, and no APK/device installation was performed. Changes were committed directly to main; no merge was required. B26 is closed.

B26 CI portability follow-up (2026-12-21): GitHub Actions on Node.js 22 initially exposed a test-fixture issue in the existing fail-closed test: deleting `context.qxRuntime` from the outer VM context did not remove the property from the context's `globalThis`. The fixture now executes `delete globalThis.qxRuntime` inside the VM realm (commit `f8910cb`). This is test-only; no production behavior changed. After the correction, GitHub Actions `QX phase 6 core validation` passed **762/762** (run `50693149724`), and `ALI-QX Web Persistence Tests` passed its QX Core stage **762/762** plus Web Persistence suite **55/55** (run `50693149796`). The earlier failing runs were superseded by these successful runs. All changes remain on `main`; no merge, dependency installation, paid service, or APK installation was required.
