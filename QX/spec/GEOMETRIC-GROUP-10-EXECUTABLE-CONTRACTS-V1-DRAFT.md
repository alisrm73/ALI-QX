# Group 10 — Detailed Executable Contracts V1

**Status:** APPROVED V1 CONTRACT — IMPLEMENTED — VERIFIED within the per-symbol boundaries recorded below. The filename retains its historical `DRAFT` suffix; this content is the approved current contract, not an open proposal.  
**Implementation evidence:** full qx-core suite 633/633 at source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`, Termux Node.js `v24.22.3`, duration `10951.135146 ms`.  
**Original implementation branch:** `audit/geometric-language-alignment`  
**Scope:** Group 10 only: CALL `⌘`, MODULE `⌬`, COMPONENT `⌭`, FUNCTION `⌮`, EVENT `⌯`, TRIGGER `⌰`.  
**Parent architectural decision:** Group 10 direction approved and recorded in commit `6329552d273d9b58672159ec01d4997f53307c5d`.

## 1. Decision boundary

The owner approved the architectural direction:
- FUNCTION defines a function; CALL invokes a declared function.
- MODULE declares a module identity without replacing Group 1 ORIGIN.
- COMPONENT declarations must preserve the existing component registry and immutable version/lifecycle boundaries.
- EVENT is declaration-only in the initial slice.
- TRIGGER uses an explicit trusted-host dispatch model with bounded synchronous execution; no autonomous event sources are enabled in V1.

The owner approved all six concrete defaults in Section 14. These signatures, arities, scopes, and restrictions are binding for the V1 Group 10 implementation. FUNCTION/CALL, MODULE, COMPONENT, and EVENT implementation records are followed by the integrated TRIGGER implementation. All six slices are covered by the final full-suite verification recorded in Section 9.5 and `QX/spec/IMPLEMENTATION-EVIDENCE-GROUP-10-FUNCTION-CALL-V1.md`; the test output does not provide a separate focused-only run. QIR changes are permitted only when existing instructions support the approved call/return contract or a separately versioned QIR proposal is approved.

## 2. Shared rules

1. Preserve the six registered glyphs and Unicode identities exactly:
   - CALL `⌘` U+2318
   - MODULE `⌬` U+232C
   - COMPONENT `⌭` U+232D
   - FUNCTION `⌮` U+232E
   - EVENT `⌯` U+232F
   - TRIGGER `⌰` U+2330
2. Use the existing Grammar V1 generic invocation, expression, statement, and block forms. This draft does not add lexer tokens, English aliases, or grammar productions.
3. Declarations are compile-time entities. They do not execute when encountered.
4. Declarations are module-top-level only in V1. They cannot appear inside IF, LOOP, PROCESS, FUNCTION, COMPONENT, or another declaration body unless a later contract explicitly permits it.
5. Names are case-sensitive QX Identifiers. Duplicate names in the same declaration namespace are errors.
6. No implicit type conversion. Argument and return types must match exactly.
7. No cross-module name resolution, dynamic lookup, reflection, arbitrary command dispatch, or host capability is introduced.
8. Preserve the raw parser AST and exact source locations. Specialized semantic nodes must retain `syntaxType: "GeometricStatement"`, original glyph, symbol name, group, arguments, body-presence, and location.
9. Any unsupported or invalid Group 10 form must produce a stable semantic diagnostic and be rejected before QIR. No unresolved Group 10 form may be silently dropped or lowered.

## 3. Shared V1 type vocabulary

Proposed accepted declared value types are the existing QX V1 types:
- `NUM`
- `TXT`
- `BOOL`
- `LIST`
- `RECORD`

`NULL` is not a declared parameter or return type in this proposal. A function must return a value of its declared type on every reachable return path. Type names are exact string literals in declaration schemas. The implementation must verify these labels against the actual semantic type registry rather than create a parallel type system.

If the current semantic analyzer cannot safely validate one of these types at a function boundary, that type is excluded from the first implementation slice until the gap is resolved; no coercion or approximation is permitted.

## 4. FUNCTION — `⌮` (QX.G10.S04)

### 4.1 Proposed signature

```qx
⌮(functionName, { parameterName: "TYPE", ... }, "RETURN_TYPE") {
    <function statements>
}
```

- Usage: statement only.
- Arity: exactly three arguments.
- Argument 1: Identifier; function name.
- Argument 2: non-empty or empty RecordLiteral; field names are parameter names and values are StringLiteral type labels from Section 3. Empty record means zero parameters.
- Argument 3: StringLiteral return type from Section 3.
- Body: required; ordinary QX executable statements.
- Context: module top level only.
- Output: no expression value at declaration site; compile-time function signature metadata only.

### 4.2 Scope and control flow

- Each function has a new lexical scope.
- Parameters are immutable local bindings for the duration of the call.
- Local DATA/VALUE/COLLECTION declarations follow their existing contracts and are scoped to the function.
- A function cannot read or mutate caller-local bindings.
- Existing module-level binding visibility rules remain unchanged; this draft does not grant functions new authority to mutate module state.
- Nested FUNCTION declarations, closures, overloads, default parameters, variadic parameters, and mutual/direct recursion are disabled in V1.
- Every reachable normal completion path must terminate through the existing geometric RETURN symbol `⤷` with exactly one expression of the declared return type.
- Falling through the end of a value-returning function is a semantic error.
- RETURN outside a Group 10 FUNCTION remains invalid under existing rules.
- FINISH, EXIT, BREAK, and CONTINUE retain their existing distinct meanings and cannot substitute for RETURN.

### 4.3 Validation

Reject:
- wrong arity, non-Identifier function name, non-RecordLiteral parameter schema, duplicate parameter names, invalid type labels, or missing body;
- duplicate function names in the module namespace;
- nested declaration placement;
- parameter/local name collisions where the existing scope rules prohibit them;
- return type mismatch, missing return on a reachable path, or unsupported control-flow path analysis;
- recursive or unresolved function references.

### 4.4 AST and lowering boundary

Proposed semantic AST node: `FunctionDeclaration`, retaining original syntax metadata and normalized ordered parameter descriptors. The parser AST remains unchanged. Function declarations do not themselves emit executable instructions. Function body lowering and call-frame behavior require a separately verified QIR mapping; do not assume an existing opcode is compatible without tests.

## 5. CALL — `⌘` (QX.G10.S01)

### 5.1 Proposed signature

```qx
⌘(functionName, argument1, argument2, ...)
```

- Usage: expression only in V1.
- Arity: at least one argument.
- Argument 1: Identifier resolving to exactly one declared FUNCTION in the current module.
- Remaining arguments: zero or more ordinary QX expressions, in positional order.
- Named arguments and argument spreading are not supported.
- Body and alternate branch are forbidden.
- Result: expression of the exact declared return type of the target function.

### 5.2 Evaluation and resolution

- Resolve function names statically within the current module.
- Reject missing, duplicate, ambiguous, or non-function targets.
- Argument count must equal the declared parameter count.
- Each argument type must exactly equal the corresponding parameter type.
- Evaluate arguments left-to-right, exactly once each.
- No implicit conversion, defaulting, variadic expansion, dynamic dispatch, or external-module lookup.
- Calls to recursive functions are rejected in V1.
- CALL used as a standalone statement is rejected; callers must use the expression in a supported value-consuming context.

### 5.3 AST and QIR boundary

Proposed semantic AST node: `FunctionCallExpression`, preserving the original `GeometricCallExpression` source metadata. The QIR mapping must be documented against the actual current instruction schema. If existing QIR cannot represent typed calls and returns without changing its contract, stop at semantic validation and submit a separate versioned QIR proposal; do not introduce an opcode/version implicitly.

## 6. MODULE — `⌬` (QX.G10.S02)

### 6.1 Proposed signature

```qx
⌬(moduleName)
```

- Usage: statement only.
- Arity: exactly one Identifier.
- Body: forbidden.
- Context: source-module top level only.
- Cardinality: optional, at most one MODULE declaration per source module.
- Output: compile-time module identity metadata only.

### 6.2 Relationship and restrictions

- MODULE identifies the logical QX module namespace.
- Group 1 ORIGIN remains the application-origin declaration and is neither renamed nor replaced by MODULE.
- MODULE and ORIGIN may coexist; they are distinct metadata fields.
- MODULE does not load files, resolve imports, expose exports, or enable cross-module calls.
- Until Group 7 receives a separate approved executable resolution contract, all Group 10 function resolution is confined to the current source module.
- Duplicate module names within one compilation unit are rejected. Global package/path uniqueness is deferred because no module loader is authorized.

### 6.3 AST and lowering

The adapter produces `ModuleDeclaration`; `moduleMetadata` is retained in semantic analysis only and does not alter QIR or runtime behavior. No QIR field/instruction, module loader, filesystem access, or network access is added.

## 7. COMPONENT — `⌭` (QX.G10.S03)

### 7.1 Approved first-slice signature

```qx
⌭(componentName, componentType, pinnedVersion, registryRelease)
```

- Usage: statement only.
- Arity: exactly four arguments.
- Argument 1: Identifier; module-local component alias.
- Argument 2: StringLiteral containing the canonical, case-sensitive component type (for example `UI.HEADING`).
- Argument 3: StringLiteral containing the exact immutable SemVer component contract version.
- Argument 4: StringLiteral containing the exact immutable host registry release identifier.
- Resolution uses the existing read-only registry tuple `(componentType, pinnedVersion, registryRelease)`; no version fallback or registry-release inference is permitted.
- Body: forbidden in the first slice.
- Context: module top level only.
- Output: compile-time component declaration metadata only.

### 7.2 Registry and lifecycle boundary

- The declaration must resolve to an existing registry entry and an existing pinned version; it cannot create, replace, upgrade, or mutate registry entries.
- Preserve the existing registry, version pinning, lifecycle, upgrade, rollback, and compatibility checks unchanged.
- The module-local alias must be unique.
- COMPONENT does not instantiate a UI component, create DOM, render, bind events, execute callbacks, or access host APIs.
- COMPONENT is not equivalent to Group 1 SEED. SEED remains the Group 1 compile-time component/entity declaration; COMPONENT is a reference to a reusable registered component definition.
- Props, state, slots, children, composition, and runtime instantiation are excluded from this first slice.

### 7.3 Registry resolution and AST

The host registry exposes exact read-only resolution by `(type, contractVersion, registryRelease)`. COMPONENT uses that existing resolver and records only the resolved immutable identity and schema digest as compile-time metadata. It does not mutate registry snapshots, locks, lifecycle records, host policy, upgrade state, or rollback state.

The adapter produces `GeometricComponentDeclaration`; the resolved immutable registry identity and schema digest are retained as semantic-analysis metadata only, with no QIR lowering or runtime instantiation.

## 8. EVENT — `⌯` (QX.G10.S05)

### 8.1 Proposed signature

```qx
⌯(eventName, { payloadField: "TYPE", ... })
```

- Usage: statement only.
- Arity: exactly two arguments.
- Argument 1: Identifier; event name.
- Argument 2: RecordLiteral payload schema; empty record represents an event with no payload.
- Field values: StringLiteral type labels from Section 3.
- Body: forbidden.
- Context: module top level only.
- Output: compile-time event schema metadata only.

### 8.2 Restrictions

- Event names are unique in the module event namespace.
- Payload field names are unique and case-sensitive.
- Declaring an event does not dispatch, subscribe, register a browser listener, or create a handler.
- No event source, delivery guarantee, ordering, queue, cancellation, retry, or host integration is enabled.
- EVENT declarations remain metadata-only by themselves; an approved TRIGGER may bind the event to a same-module geometric FUNCTION for explicit trusted-host dispatch.

Proposed semantic AST node: `EventDeclaration`; metadata only. Runtime delivery is out of scope.

## 9. TRIGGER — `⌰` (QX.G10.S06)

**Disposition: APPROVED FOR A CONTROLLED, EXPLICIT-HOST-DISPATCH V1.** TRIGGER is an event-to-function binding; it is not a timer, listener, polling task, or autonomous background process.

### 9.1 Approved signature

```qx
⌰(eventName, handlerFunction)
```

- Usage: statement only; exactly two Identifier arguments.
- Context: module top level only; no body or alternate branch.
- `eventName` must resolve to exactly one top-level EVENT declaration in the same source module.
- `handlerFunction` must resolve to exactly one top-level geometric Group 10 FUNCTION in the same source module.
- At most one TRIGGER binding may target a given EVENT in V1. Duplicate bindings are semantic errors.
- TRIGGER names and FUNCTION names remain in their separate namespaces.

### 9.2 Handler contract

- EVENT payload fields are mapped to FUNCTION parameters by exact field name, not positional coincidence.
- The handler must declare exactly the same number of parameters as the EVENT payload schema; each parameter name and type must exactly match the corresponding payload field name and type.
- An empty EVENT payload therefore requires a zero-parameter handler.
- The handler must satisfy all existing Group 10 FUNCTION return-path and recursion rules. Its declared return value is discarded by event dispatch; no new VOID/NULL function type is introduced.
- No implicit conversion, default field, extra field, missing field, or undeclared field is allowed.

### 9.3 Explicit event source and dispatch API

- V1 event sources are trusted host code only. The host explicitly dispatches a named event through a runtime session API; QX source does not gain a new event-emission glyph or implicit event source.
- Dispatch accepts one event name and one RECORD payload. The payload must contain exactly the EVENT schema's fields and each value must have the declared QX type.
- Dispatch invokes the bound FUNCTION once, passing values in the EVENT schema's declared field order after validating exact field-name/type correspondence.
- Dispatch is synchronous in V1. Asynchronous handlers, queued delivery, retries, debounce, timers, subscriptions, browser listeners, polling, and automatic dispatch are excluded.
- Re-entrant dispatch of the same event while its handler is active is rejected. Dispatch depth is bounded by the runtime's existing maximum call depth and instruction budget.
- The runtime exposes dispatch only through an explicit trusted host API. It does not expose arbitrary function invocation, dynamic function names, reflection, or unrestricted host capabilities.
- A static Web build must provide the same explicit host-dispatch boundary without registering browser or system event listeners automatically. If that boundary cannot be implemented with VM/Web parity, Web build generation must reject TRIGGER-bearing QIR rather than silently omit the binding.

### 9.4 QIR and compatibility gate

- TRIGGER bindings and EVENT schemas use a separately versioned QIR metadata schema. They must not be added to QIR 2.3 or reinterpret existing metadata.
- QIR 2.4 implements the dedicated `event_metadata_v1` and `trigger_metadata_v1` fields. Deterministic serialization, metadata validation, VM dispatch, Web host-dispatch, and regression coverage are included in the integrated 633/633 full-suite evidence.
- Older QIR versions and programs without EVENT/TRIGGER must retain their existing behavior.
- Invalid EVENT/TRIGGER declarations, unresolved names, duplicate bindings, mismatched handler signatures, malformed payloads, and asynchronous handler paths must be rejected before handler execution.
- This was the pre-verification implementation gate. The later integrated 633/633 full-suite evidence satisfies the recorded V1 verification gate; it does not by itself claim deployment or production release.

### 9.5 Current implementation boundary (2026-11-30)

The integrated Group 10 implementation is present across AST, semantic analysis, QIR 2.4, VM, and Web:

- AST preserves the original geometric statement and specializes `⌰` as `GeometricTriggerDeclaration`.
- Semantic analysis resolves one same-module EVENT and one same-module geometric FUNCTION, validates exact parameter names and types independent of parameter order, and rejects duplicate bindings, malformed declarations, unresolved names, and nested TRIGGER declarations.
- QIR 2.4 carries deterministic `event_metadata_v1` and `trigger_metadata_v1` metadata. The validator rejects unversioned metadata, malformed schemas, duplicate parameter names, invalid payload types, and handlers that can yield through asynchronous host operations.
- VM exports `createQIRRuntime` with explicit synchronous `dispatchEvent`, exact RECORD payload validation, bounded safe cloning of nested LIST/RECORD values, circular/accessor rejection, same-event re-entrancy rejection, and a shared dispatch-depth counter enforced against the existing `maxCallDepth` limit; handler function calls continue to consume that same execution-depth budget.
- Static Web builds expose `host.qxRuntime.dispatchEvent` as an explicit host boundary after the program is run. The generated runtime selects `window` in browsers and `globalThis` in non-browser hosts, preserving the same bounded payload cloning and validation without requiring a `window` global. No automatic EVENT source, timer, queue, polling, or TRIGGER listener is registered; the existing Run-button listener remains a UI control.
- `engine/qx-core/test/group-10-triggers.test.js` contains 19 test cases covering semantic checks, QIR 2.4 metadata/round-trip, malformed metadata, VM dispatch, and Web API generation.

**Final validation status (2026-11-30):** the owner-provided Termux run of the complete QX Core suite passed at source HEAD `73e3fee7b21d7727385f83b3fc34e23326e3da30`: 633 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo; Node.js `v24.22.3`; command `cd engine/qx-core && npm test`; duration `10951.135146 ms`. The full suite discovered the five Group 10 test files, including 19 TRIGGER test cases and the regression proving Web host dispatch works without a `window` global. No separate focused-only run or GitHub Actions success is claimed. This historical evidence does not by itself claim deployment or production release.

## 10. Cross-symbol namespaces and ordering

Approved V1 module-local namespaces:
- Functions: unique function names.
- Components: unique component aliases.
- Events: unique event names.
- Module identity: one optional module name per source module.

Function declarations are collected before validating CALL expressions, allowing forward calls between non-recursive functions in the same source module. A call graph cycle is rejected in V1. COMPONENT and EVENT declarations do not share the function namespace. No implicit name conversion or cross-namespace lookup is allowed.

## 11. Diagnostics and rejection guarantees

The implementation must assign stable diagnostic codes in the existing Group 10 diagnostic range (or another explicitly reserved range after checking the registry). Do not invent codes that collide with existing diagnostics.

At minimum, test diagnostics for:
- invalid signature/arity/type/body/context;
- duplicate declarations and parameter names;
- unresolved or ambiguous CALL target;
- argument count/type mismatch;
- return type mismatch and missing return;
- unsupported recursion;
- unknown component registry key or pinned version;
- invalid event payload schema;
- valid same-module TRIGGER binding plus rejection of unresolved, duplicate, malformed, nested, or payload-mismatched bindings.

All invalid forms must be rejected before QIR. Tests must prove that invalid Group 10 syntax cannot disappear from the semantic result and cannot be emitted as executable or metadata QIR.

## 12. Required test matrix

### Parser and AST
- Exact six glyphs and Unicode code points.
- Statement/expression placement for every symbol.
- Correct argument count and literal/Identifier/RecordLiteral forms.
- Required/forbidden body behavior.
- Exact source location and non-mutation of raw parser AST.
- No confusion between geometric FUNCTION `⌮` and the existing traditional `FUNCTION` token syntax.

### Semantic
- Declaration cardinality, module-top-level restrictions, uniqueness, and namespaces.
- Parameter schema typing, exact argument arity/types, and left-to-right call semantics.
- Forward function reference, unresolved target, wrong target kind, and cycle rejection.
- Return type checks and all reachable return paths.
- MODULE coexistence with ORIGIN without namespace collision.
- COMPONENT registry key/version positive and negative lookup tests, without registry mutation.
- EVENT payload schema validation and proof of no dispatch/subscription.
- TRIGGER valid same-module EVENT/FUNCTION binding, exact payload field-name/type matching, and rejection of malformed, nested, duplicate, or unresolved bindings.

### QIR / VM / Web
- Validate the existing QIR function/call mapping and its typed return behavior; keep EVENT/TRIGGER in the separately versioned QIR 2.4 metadata fields.
- QIR validator rejects unsupported Group 10 forms.
- If a later QIR extension is required, version it explicitly and test old-version compatibility.
- VM and Web Backend must have parity for every enabled call/return behavior.
- Prove no runtime side effects for MODULE, COMPONENT declarations, and EVENT declarations.
- Prove no trigger, timer, listener, or background task is created.

### Regression
- Group 1 ORIGIN/SEED declarations.
- Group 3 UI tree and existing component registry lifecycle.
- Group 6 RETURN/EXIT/LOOP/PROCESS control flow.
- Group 7 metadata-only IMPORT/EXPORT/CONNECT contracts.
- Existing traditional FUNCTION syntax and all current QX Core tests.

## 13. Proposed implementation order and gates

| Order | Slice | Entry condition | Exit evidence |
|---|---|---|---|
| 1 | Contract approval | Owner approves or edits this draft | Approved contract revision committed |
| 2 | FUNCTION AST + semantic declaration | Approved syntax/types/scope | Focused parser/AST/semantic tests |
| 3 | CALL resolution + typing | FUNCTION signatures complete | Focused resolution/type tests; QIR feasibility documented |
| 4 | QIR/VM/Web calls | Existing mapping proven or versioned proposal approved | QIR validator + VM/Web parity tests |
| 5 | MODULE metadata | MODULE identity rules approved | Compile-time metadata tests; no loader |
| 6 | COMPONENT registry reference | Registry schema and read-only lookup verified | Registry positive/negative tests; no lifecycle mutation |
| 7 | EVENT metadata | Event schema approved | Payload schema tests; no runtime delivery |
| 8 | TRIGGER | **IMPLEMENTED — VERIFIED** across AST/Semantic/QIR 2.4/VM/Web within the explicit host-dispatch boundary | 19 test cases are included in the historical full qx-core 633/633 suite; no separate focused-only result is claimed |

Each implementation slice received independent commits and evidence. The integrated source state at `73e3fee7b21d7727385f83b3fc34e23326e3da30` is an ancestor of current `main`; this contract closeout changes documentation only and does not claim deployment or production release.

## 14. Approved owner decisions

The owner approved these concrete defaults as written:

1. FUNCTION: three arguments `(name, parameter RecordLiteral, return-type StringLiteral)`, required body, top-level only, no overloads/nesting/recursion.
2. CALL: expression-only; first argument is function Identifier; remaining arguments are positional expressions; exact type/arity match; same-module static resolution.
3. MODULE: optional single top-level Identifier; distinct from ORIGIN; metadata-only; no loader or cross-module resolution.
4. COMPONENT: four arguments `(alias Identifier, componentType StringLiteral, pinnedVersion StringLiteral, registryRelease StringLiteral)`; exact read-only resolution by `(componentType, pinnedVersion, registryRelease)`; declaration-only metadata; no instantiation or lifecycle mutation.
5. EVENT: event Identifier plus payload RecordLiteral; declaration-only metadata; no dispatch or subscriptions.
6. TRIGGER: `⌰(eventName, handlerFunction)` is approved as a top-level, statement-only binding between one same-module EVENT and one same-module geometric FUNCTION. The handler parameters must exactly match EVENT payload field names and types. Each EVENT may have at most one binding. Dispatch is synchronous and initiated only by trusted host code through an explicit runtime session API; no autonomous event sources, listeners, timers, queues, polling, retries, or implicit dispatch are enabled. Re-entrant dispatch of the same event is rejected, and execution is bounded by the existing call-depth and instruction budgets. The dedicated QIR metadata schema and VM/Web runtime boundary passed within the historical full qx-core 633/633 regression run; no autonomous event sources or unrestricted host capabilities are included.

Approval confirmation received: “نعتمد”. All six items above are approved. The integrated implementation passed the recorded 633/633 full qx-core regression suite at the source HEAD stated above. This confirms the approved V1 scope and does not authorize unversioned QIR changes, deployment, publication, or expansion beyond the documented host/metadata boundaries.


## Validation execution

- The complete QX Core test suite is configured to run on pushes to `audit/geometric-language-alignment` through `.github/workflows/geometric-language-validation.yml`.
- Termux validation commit: `a663efd0473b9d91d79013edddfdcb422c8e87eb`.
- Command: `npm test` (complete QX Core suite).
- Result supplied from the project Termux environment: **633 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo**.
- Duration: `10951.135146 ms`.
- Node.js version: `v24.22.3`.
- The GitHub Actions workflow was configured, but no Actions run result is recorded here; the validation evidence above is the actual Termux test output.
