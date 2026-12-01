# Group 10 — Calls & Components: Contract Proposal V1

> **Status note (2026-12-01):** This is a historical design proposal. Do not infer that Group 10 is unimplemented from its proposal-stage wording. Current per-symbol implementation and limitations are recorded in the master plan and contract JSON; MODULE/COMPONENT/EVENT retain their documented declaration/metadata boundaries.

**Status:** HISTORICAL PROPOSAL — V1 implementation status is now tracked per symbol in `QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json`; proposal-stage pending labels below are not current implementation status.  
**Branch:** `audit/geometric-language-alignment`  
**Scope:** Group 10 symbols only: CALL, MODULE, COMPONENT, FUNCTION, EVENT, TRIGGER.  
**Canonical references:**  
- `الدستور الهندسي للغة QX — QX Geometric Language Specification.md`
- `QX/spec/GEOMETRIC-LANGUAGE-GRAMMAR-V1.md`
- `QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json`
- `QX/spec/GEOMETRIC-SEMANTIC-AST-CONTRACTS-V1-DRAFT.md`
- Existing UI component registry/lifecycle/runtime contracts.

## 1. Purpose and governing constraints

This proposal prepares the missing per-symbol contracts required before Group 10 implementation. It does not change the six constitutional glyphs, names, or functions, and it does not claim that generic Grammar V1 syntax is semantic approval.

The six registered symbols are:

| Symbol ID | Glyph | Constitutional name | Constitutional function |
|---|---|---|---|
| QX.G10.S01 | ⌘ | CALL | Call a function |
| QX.G10.S02 | ⌬ | MODULE | Define a module |
| QX.G10.S03 | ⌭ | COMPONENT | Define a component |
| QX.G10.S04 | ⌮ | FUNCTION | Define a function |
| QX.G10.S05 | ⌯ | EVENT | Define an event |
| QX.G10.S06 | ⌰ | TRIGGER | Trigger an event automatically |

The current symbol contract records all semantic fields as `UNSPECIFIED`. The grammar only establishes the generic forms `SYMBOL(arguments)`, optional structural blocks, nested invocations, and statement/expression AST shapes. It does not establish a symbol's arity, argument types, block policy, scope, result, side effects, or execution behavior.

## 2. Important specification discrepancy to resolve

The execution-sequence table currently lists “call, module, lifecycle, and event semantics approved” as Group 10's entry condition. However, the canonical constitution and the per-symbol contract records explicitly leave Group 10's argument schemas, types, outputs, block policies, contexts, scope, relations, AST semantics, QIR lowering, and runtime behavior unresolved.

Until a specific owner decision or approved contract is identified for each such field, the explicit `UNSPECIFIED` contract values remain authoritative. This proposal does not silently reinterpret the execution-sequence wording as approval.

## 3. Approved shared direction

The owner approved the following direction. This approval establishes the architectural direction, but does not silently resolve the per-symbol decision questions in Section 4 or authorize unspecified runtime behavior. Declarations and executable invocations remain distinct:

1. `MODULE`, `FUNCTION`, `COMPONENT`, and `EVENT` are declaration candidates. Their declaration identity, allowed nesting, lifecycle, and visibility must be specified before semantic registration.
2. `CALL` is an invocation candidate. It must resolve only to a declared and permitted function; it must not become arbitrary command dispatch.
3. `TRIGGER` is an event-control candidate. It must not be implemented until the event model, trigger source, timing, repeatability, and permission boundary are defined.
4. The raw parser AST remains authoritative and non-destructive. Any specialized semantic AST adapter must preserve glyph, symbol, group, arguments, body, and source location.
5. No Group 10 symbol with unresolved semantic fields may pass Semantic Analyzer into QIR.
6. No new QIR opcode/version, runtime host capability, module loader, or event loop is implied by this proposal.

## 4. Per-symbol contract proposals and decision gates

### 4.1 CALL — ⌘

**Constitutional function:** Call a function.

Approved direction:
- Usage: statement and/or expression only after return-value behavior is decided.
- Target: a declared function identifier, not a free-form command name.
- Arguments: positional arguments checked against the target function's declared parameter list; no implicit coercion unless separately approved.
- Resolution: compile-time lexical/module resolution, with unresolved and ambiguous targets rejected before QIR.
- Result: exactly the declared function result type; a no-result function may be used only as a statement.
- Execution: ordinary function-call semantics with bounded call depth and deterministic argument evaluation order.

Decisions still required:
- Is CALL valid both as a statement and as an expression?
- Are named arguments supported, or positional arguments only?
- Are recursive and mutually recursive functions allowed?
- What is the default/required return type model, including no-result functions?
- What are the parameter and local-variable scope rules?
- Are cross-module calls permitted in V1, given Group 7 IMPORT/EXPORT is metadata-only?

### 4.2 MODULE — ⌬

**Constitutional function:** Define a software module.

Recommended contract direction:
- Declaration-only; no runtime instruction.
- One explicit module identity per source module, unless the owner chooses a different rule.
- A module declaration should not duplicate or silently replace Group 1 ORIGIN. The relationship between ORIGIN and MODULE must be explicit.
- Module identity and source-file identity must be distinct concepts unless a mapping is explicitly approved.
- Import/export resolution remains unavailable until Group 7 receives an approved executable resolution contract.

Decisions still required:
- Is MODULE required, optional, or forbidden when ORIGIN exists?
- Does MODULE name a namespace, a package, a source unit, or another concept?
- Is it top-level only, and may it contain only declarations?
- How are duplicate module names and module paths handled?
- What is the exact relationship with ORIGIN, IMPORT, and EXPORT?

### 4.3 COMPONENT — ⌭

**Constitutional function:** Define a component.

Recommended contract direction:
- Declaration-only in the initial slice.
- Preserve the existing UI component registry, immutable version identity, lifecycle, upgrade, and rollback boundaries; do not replace them.
- A component declaration must not be conflated with Group 1 SEED (“create a new component”) or with the existing UI component registry entry without an explicit mapping.
- No DOM creation, event binding, or host effect is inferred merely from declaration.

Decisions still required:
- Is COMPONENT a UI component, a general reusable program component, or both?
- Is COMPONENT a declaration/template while SEED creates an instance, or are their roles different?
- What are component inputs, outputs, state, and child composition rules?
- Can components contain FUNCTION/EVENT declarations?
- How does a component declaration map to the existing UI component registry and pinned component versions?

### 4.4 FUNCTION — ⌮

**Constitutional function:** Define a function.

Recommended contract direction:
- Declaration-only; its body is analyzed in the function's own lexical scope.
- Parameters must have explicit, validated types unless an approved inference rule is supplied.
- Return behavior must be explicit and checked on every control-flow path.
- RETURN remains the only existing control-flow symbol for function return; FINISH must not be reinterpreted as return or block closure.
- Function declaration and function invocation remain separate: FUNCTION defines; CALL invokes.

Decisions still required:
- Exact syntax and order for function name, parameters, and return type.
- Supported parameter/return types in V1.
- Whether a function may omit an explicit return type or return value.
- Whether overloading, default parameters, variadic parameters, closures, or nested functions are allowed.
- Recursion policy, call-depth limit, and behavior on missing return paths.

### 4.5 EVENT — ⌯

**Constitutional function:** Define an event.

Recommended contract direction:
- Declaration-only in the initial slice; declaring an event does not execute it.
- Event identity and payload schema must be explicit.
- Event declaration must not implicitly subscribe handlers, dispatch an event, or access browser/host events.
- Runtime delivery remains unavailable until a trusted event source and dispatch boundary are approved.

Decisions still required:
- Is an event an application-defined signal, a UI event, a host event, or a supported subset?
- What is the event payload schema and type model?
- How are handlers associated with events?
- Are events synchronous or asynchronous, queued or immediate?
- What are ordering, cancellation, duplicate delivery, and error-propagation rules?
- Which host event sources, if any, are permitted?

### 4.6 TRIGGER — ⌰

**Constitutional function:** Trigger an event automatically.

Recommended contract direction:
- Do not lower to executable QIR until the event lifecycle and trigger conditions are approved.
- A trigger must reference a declared event and an explicit, validated condition or source.
- No implicit timers, network listeners, DOM listeners, background tasks, or recurring execution are introduced by the word “automatically”.
- Any future trigger runtime must have explicit cancellation, resource limits, and host permissions.

Decisions still required:
- What causes a trigger: state change, UI action, schedule, lifecycle transition, or another source?
- Is TRIGGER a declaration, subscription, or immediate dispatch instruction?
- How is its condition represented and typed?
- What are frequency, debounce, ordering, cancellation, and re-entrancy rules?
- What permissions and runtime resource limits apply?

## 5. AST and semantic validation boundary

The current parser emits:
- `GeometricStatement { symbol, glyph, group, args, body, alternate, location }`
- `GeometricCallExpression { symbol, glyph, group, args, location }`

Recommended implementation order after approval:
1. Add contract fixtures for the six symbols without changing parser grammar.
2. Add focused AST adapter tests preserving exact Unicode and source locations.
3. Add semantic declaration tables and lexical-scope rules only after the owner resolves the declaration and visibility decisions.
4. Add CALL resolution and type checking only after FUNCTION signatures and MODULE resolution are approved.
5. Keep EVENT/TRIGGER non-executable until their event source and lifecycle are approved.
6. Ensure all unresolved forms receive stable diagnostics and are rejected before QIR.

No semantic AST type names are approved by this proposal. Names such as `FunctionDeclaration`, `ModuleDeclaration`, `ComponentDeclaration`, `EventDeclaration`, or `FunctionCallExpression` remain candidates until the shared AST model is accepted.

## 6. QIR, VM, and Web Backend boundary

No QIR change is proposed at this stage.

A later implementation proposal must specify:
- Whether CALL can use an existing QIR call instruction or requires a versioned extension.
- How function declarations, parameters, return values, and call frames are represented and validated.
- Whether modules are compile-time namespaces only or require a module loader.
- Whether components lower to existing UI tree/runtime structures or require a new versioned representation.
- Whether EVENT/TRIGGER are metadata-only, VM instructions, or host-mediated capabilities.
- How Web Backend behavior remains aligned with VM behavior and how host permissions are granted.

Do not reuse QIR 1.9 `ACTION_CALL` as a substitute for geometric function calls without a documented semantic mapping and compatibility tests. Do not equate Group 7 integration metadata with module resolution.

## 7. Required acceptance tests after contract approval

For every symbol:
- Exact glyph, Unicode code point, symbol ID, constitutional name, and group identity.
- Valid and invalid syntax, including wrong argument counts and forbidden blocks.
- Correct statement/expression position.
- AST preservation and source locations.
- Positive and negative semantic validation.
- Duplicate declarations, unresolved names, and ambiguous resolution where applicable.
- Scope, visibility, parameter typing, and return-path checks where applicable.
- QIR schema/version rejection for unsupported forms.
- VM and Web Backend parity for every behavior actually enabled.
- Cross-group regressions with Group 1 declarations, Group 6 control flow, Group 7 metadata, and existing UI component lifecycle.
- Explicit tests proving that unsupported EVENT/TRIGGER/host behavior is denied.

The complete qx-core suite must run after source changes. Results must record the exact command, Node version, tested commit SHA, count, duration, and worktree state.

## 8. Proposed staged delivery

| Stage | Deliverable | Gate |
|---|---|---|
| A | Owner-approved semantic decisions for six symbols | No unresolved field required by the selected slice |
| B | AST adapter and semantic declaration model | Focused AST/semantic tests pass |
| C | FUNCTION + CALL semantics and implementation | Resolution, typing, QIR, VM, and backend tests pass for supported scope |
| D | MODULE resolution contract and implementation, if approved | Explicit Group 7 compatibility and module-resolution tests pass |
| E | COMPONENT declaration/lifecycle integration, if approved | Registry/version/lifecycle regression tests pass |
| F | EVENT + TRIGGER contract and implementation, if approved | Event lifecycle, source permissions, ordering, cancellation, and safety tests pass |
| G | Group 10 closeout | Full required regression evidence and implementation documentation committed |

Stages may be split into smaller independent commits. No merge to `main` or deployment is included.

## 9. Current disposition

- The owner approved the shared architectural direction recorded in Section 3 and the six per-symbol directions recorded in Section 4.
- This approval does not yet constitute a complete executable language contract: the explicit unresolved decisions under each symbol remain open and must be settled before implementing the affected behavior.
- FUNCTION/CALL may proceed only after the remaining signature, syntax, return, scope, recursion, and QIR/VM/Web mapping decisions are made explicit in a contract.
- MODULE and COMPONENT remain declaration/lifecycle work only after their identity, relationship, nesting, and registry mapping rules are specified.
- EVENT remains declaration-only; no dispatch, subscription, host-event access, or runtime delivery is authorized.
- TRIGGER remains non-executable and deferred until event sources, conditions, timing, cancellation, permissions, and resource limits are specified.
- No source file, grammar, symbol contract, QIR version, VM, Web Backend, component registry, or runtime behavior is changed by this approval record.
- The existing UI component lifecycle files remain untouched.
- Next gate: produce the detailed approved contract for the first implementation slice, preserving every unresolved decision as an explicit blocker rather than guessing.
