# Group 1 — Creation & Definition: Approved V1 Contract

> **تنبيه الحالة | Status note (2026-12-01):** هذه وثيقة تصميم تاريخية وليست لوحة حالة تنفيذ. عبارات implementation-in-progress أو pending داخلها تصف وقت إعداد المقترح؛ Group 1 أصبحت IMPLEMENTED — VERIFIED كتصريحات compile-time وQIR metadata فقط. المرجع الحالي للحالة هو `QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md` و`QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json`.

**Status:** HISTORICAL DESIGN PROPOSAL — Group 1 implementation subsequently verified; see the current master plan and contract JSON implementationStatus.
**Branch:** `audit/geometric-language-alignment`
**Scope:** The six Group 1 symbols only: ORIGIN, FORM, CORE, SEED, ROOT, IDENTITY.
**Change boundary:** This document is a proposal only. It does not modify the symbol-contract JSON, source code, grammar, AST implementation, Semantic Analyzer, QIR, VM, Web Backend, or tests. No semantic decision is adopted by this document.

## 1. Purpose

Define the approved V1 semantics for Group 1. The six-symbol design in Section 12 is the controlling contract; the earlier decision sheets and option axes are retained as design history only. The parser and AST adapter already recognize these symbols. Semantic implementation and QIR metadata work now proceed against this contract, with execution and runtime side effects explicitly excluded.

## 2. Decisions already approved

The following items are carried forward as existing owner decisions; this proposal does not reopen them.

### 2.1 Constitutional function

| Glyph | Symbol | Approved high-level function |
|---|---|---|
| ⬡ | ORIGIN | Create a new element |
| ⬢ | FORM | Define an element structure |
| ◈ | CORE | Define a core entity |
| ⬣ | SEED | Create a new component |
| ⬠ | ROOT | Designate/select the root element |
| ⟐ | IDENTITY | Define an element identity |

These meanings are intentionally distinct. Do not collapse ORIGIN into SEED, FORM into CORE, or ROOT into IDENTITY.

### 2.2 Usage position

All six symbols are **STATEMENT_ONLY**. Their use as expressions is invalid. Their exact argument, type, body, context, relationship, ordering, and compile-time-only rules are defined in the approved V1 contract in Section 12.

### 2.3 AST architecture

The owner-approved AST architecture is a shared `DefinitionDeclaration` parent with these specialized nodes:

| Symbol | Specialized AST node |
|---|---|
| ORIGIN | `OriginDeclaration` |
| FORM | `FormDefinition` |
| CORE | `CoreEntityDeclaration` |
| SEED | `ComponentDeclaration` |
| ROOT | `RootSelectionDeclaration` |
| IDENTITY | `IdentityDeclaration` |

The adapter preserves the original parser AST and source/syntax metadata. This architectural mapping does not approve the remaining node shape or semantic behavior.

## 3. Current implementation boundary

Facts confirmed in the current branch:

- Registry entries and Unicode glyphs exist.
- Grammar V1 recognizes generic geometric invocations and optional structural blocks.
- The AST adapter maps the six symbols to the approved specialized nodes under `DefinitionDeclaration`.
- Semantic Analyzer rejects unresolved Group 1 declarations with `QX3028`.
- QIR lowering remains unsupported for these declarations; VM and backend execution are therefore not reached.
- Existing focused AST-adapter evidence is historical and does not establish positive semantic acceptance, QIR lowering, or runtime behavior.

**Implementation boundary:** the previous QX3028 guard is no longer a design approval gate. It may be replaced only as each part of the approved semantic contract is implemented and covered by focused tests. QIR lowering remains blocked until validated declaration metadata and validator support are implemented. No runtime instructions or side effects are permitted.

## 4. Preliminary decision dimensions — superseded by Section 12

The following list records the questions that motivated the design. These dimensions are no longer unresolved for V1; the controlling answers are specified in Sections 12.1–12.11.

| Dimension | Decision required |
|---|---|
| Semantic role | Exact compile-time and/or runtime responsibility beyond the approved high-level function |
| Argument count | Zero, one, multiple, or a precisely defined alternative |
| Argument schema | Identifier, expression, named fields, or another explicitly specified syntax |
| Input types | Allowed QX types and any constraints |
| Output/result | No value, declaration/binding, typed value, or another defined result |
| Body | Required, forbidden, or optional; exact body grammar and contents |
| Alternate branch | Whether an alternate branch is forbidden or has a defined meaning |
| Allowed context | Module/top-level only, inside a definition body, nested declaration context, or another explicitly defined scope |
| Name resolution | Declaration names, reference rules, duplicate detection, and forward-reference policy |
| Ordering | Whether declarations must precede use, whether forward references are allowed, and whether ordering constraints exist |
| Scope and uniqueness | Module/project/local scope, single or multiple instances, and collision rules |
| Relationships | Any explicit containment, ownership, composition, dependency, inheritance, or reference semantics; none are implied today |
| Lifecycle and mutability | Whether the declaration is immutable, replaceable, extendable, or has a lifecycle |
| Diagnostics | Stable error conditions and diagnostic codes for invalid forms and contexts |
| AST shape | Required fields and invariants of each specialized node |
| QIR lowering | Compile-time-only declaration handling, QIR declaration metadata, runtime instruction, or another explicit design |
| VM / Web Backend | Required runtime representation and parity, or explicit statement that no runtime action exists |
| Compatibility | QIR version impact and compatibility with existing programs |

## 5. Symbol-specific decision sheets

### 5.1 ORIGIN — ⬡

**Approved:** create a new element.
**Unresolved:** what qualifies as an “element”; whether ORIGIN introduces a named declaration; required arguments and their types; whether it owns a body; declaration scope; uniqueness; whether it creates a compile-time symbol or runtime entity; how other declarations may refer to it.

Questions for owner decision:
1. Is ORIGIN a named declaration, an anonymous creation operation, or another construct?
2. If named, what exact syntax identifies the name?
3. Is a body allowed, and if so, what may it contain?
4. Is the created element compile-time structure only, or does it require runtime representation?

No option is selected here.

### 5.2 FORM — ⬢

**Approved:** define an element structure.
**Unresolved:** whether FORM names a type/schema/template; member declaration syntax; allowed member types; whether fields are required or optional; whether nested FORM declarations are allowed; extension/redefinition rules; and whether a FORM creates an instance (not implied by “define a structure”).

Questions for owner decision:
1. Does FORM define a reusable structural type, a concrete element layout, a template, or another construct?
2. Are members declared in a required body, through arguments, or both?
3. Which member forms and QX types are legal?
4. Are duplicate member names, forward type references, and nested structures allowed?

No option is selected here.

### 5.3 CORE — ◈

**Approved:** define a core entity.
**Unresolved:** what “core entity” means in the language model; whether it is a distinct declaration category or a specialized element; required name and attributes; body policy; uniqueness; relation to ORIGIN and FORM; and whether it is executable or compile-time only.

Questions for owner decision:
1. What distinguishes CORE from ORIGIN and FORM in enforceable language semantics?
2. Is CORE a unique project/module-level declaration or can multiple CORE declarations exist?
3. What attributes or body content, if any, define it?
4. What references may target a CORE declaration?

No option is selected here.

### 5.4 SEED — ⬣

**Approved:** create a new component.
**Unresolved:** what a component is; whether SEED declares a component type, creates a component instance, or registers a component; required name/configuration; body policy; component lifecycle; uniqueness; and any relationship to FORM or CORE.

Questions for owner decision:
1. Is SEED a component declaration, instantiation, registration, or a distinct concept?
2. Does it require a name, a component kind, configuration, or other arguments?
3. Is its body a component definition, initialization content, or disallowed?
4. Are repeated seeds permitted, and how are component identity and lifecycle handled?

No option is selected here.

### 5.5 ROOT — ⬠

**Approved:** designate/select the root element.
**Unresolved:** what entity may be selected; whether the root is unique per module/project/program; whether ROOT declares or references an existing element; name/reference syntax; scope; whether selection must occur after declaration; and behavior when no root or multiple roots exist.

Questions for owner decision:
1. Is ROOT a reference to an already declared element or does it create/designate one?
2. Is there exactly one root per program, project, module, or another scope?
3. Can the root be changed or reassigned?
4. Are forward references permitted, and what happens if the selected element does not exist?

No option is selected here.

### 5.6 IDENTITY — ⟐

**Approved:** define an element identity.
**Unresolved:** whether identity is a name, key, typed identifier, identity declaration, or identity assignment; uniqueness scope; value domain; mutability; generation/assignment rules; and whether identity is intrinsic to an element or externally attached.

Questions for owner decision:
1. What is the identity value's type and syntax?
2. Is identity unique globally, per project, per module, or only within a parent element?
3. Is identity immutable after declaration or can it be reassigned?
4. Is IDENTITY declared independently or attached to a specific ORIGIN/CORE/SEED/FORM declaration?

No option is selected here.

## 6. Cross-symbol relationships — no assumptions

The following relationships are **not approved** and must not be inferred from the symbol names or high-level functions:

- ORIGIN creates the parent of SEED.
- FORM is the schema used by CORE or SEED.
- CORE must contain ORIGIN, FORM, or SEED.
- ROOT must point to CORE or ORIGIN.
- IDENTITY is automatically generated by ORIGIN/SEED or attached to every declaration.
- Any inheritance, composition, ownership, dependency, invocation, or lifecycle chain among the six symbols.

If any relationship is desired, it must be explicitly specified with direction, cardinality, scope, validation rules, and error behavior.

## 7. Candidate design dimensions (options, not recommendations)

These are neutral decision axes for discussion. They are not defaults and none is selected.

### 7.1 Declaration placement
- **A — Module-level only:** declarations are legal only at the module/project declaration level.
- **B — Nested declarations:** declarations may appear inside explicitly approved definition bodies.
- **C — Both:** module-level and selected nested contexts are legal, with per-symbol restrictions.

### 7.2 Body policy
- **A — No body:** the declaration is fully described by its argument list.
- **B — Required body:** the body carries the declaration's members/content.
- **C — Optional body:** both forms are legal, with clearly specified equivalence or differences.

This choice must be made independently per symbol.

### 7.3 Name/reference model
- **A — Declare by identifier:** the symbol introduces a new name.
- **B — Reference by identifier:** the symbol targets an existing declaration.
- **C — Mixed:** the symbol declares or references different entities according to an explicitly specified argument schema.

### 7.4 Declaration ordering
- **A — Sequential:** references may target only declarations already encountered.
- **B — Forward references:** references may target declarations later in the same allowed scope.
- **C — Multi-pass resolution:** declarations are collected first and relationships resolved in a defined later pass.

### 7.5 Execution model
- **A — Compile-time only:** the declaration affects symbol/type/project metadata and emits no runtime action.
- **B — QIR metadata:** the declaration is represented in QIR metadata but has no VM instruction.
- **C — Runtime entity:** the declaration lowers to explicit QIR/runtime behavior.

The chosen model may differ by symbol. No runtime behavior is authorized by this proposal.

## 8. Approval record and design authority

Sections 12.1–12.11 are the controlling V1 design for all six Group 1 symbols. The decision authority and implementation scope are recorded in Section 12.13. The contract is approved at the design level only; implementation, QIR validation, and test evidence remain separate completion gates.

## 9. Implementation and verification sequence

The approved contract is implemented in this order:

1. The six canonical Group 1 contract entries have been updated to reflect the approved V1 design.
2. Implement semantic validation while preserving the approved AST architecture and original syntax metadata.
3. Add deterministic QIR declaration metadata and validator support; do not emit executable instructions.
4. Add positive and negative tests for syntax, semantic constraints, scope, ordering, relationships, and QIR metadata validation.
5. Run the focused Termux test set and record exact branch, tested commit, Node version, command, counts, duration, and working-tree state.
6. Keep VM and Web Backend runtime execution disabled for Group 1; read-only metadata exposure remains outside V1.

## 10. Source references inspected

- `QX/spec/GEOMETRIC-SYMBOL-CONTRACTS-V1.json` — six Group 1 symbol entries and current blocked statuses.
- `QX/spec/GEOMETRIC-LANGUAGE-GRAMMAR-V1.md` — generic geometric invocation and optional body grammar.
- `QX/spec/GEOMETRIC-SEMANTIC-AST-CONTRACTS-V1-DRAFT.md` — owner-approved AST architecture, statement-only decision, and QX3028 boundary.
- `QX/spec/GEOMETRIC-LANGUAGE-ENGINE-COMPATIBILITY.md` — engine compatibility context.
- `engine/qx-core/src/geometric-symbols.js` — registry and Unicode identities.
- `engine/qx-core/src/geometric-ast-adapter.js` — specialized AST mapping.
- `engine/qx-core/test/geometric-ast-adapter.test.js` — existing AST and rejection-path coverage.
- `engine/qx-core/src/semantic-analyzer.js` — current QX3028 blocking behavior.

## 11. Change and verification record

- The V1 design in Section 12 is approved under the engineering authority recorded in Section 12.13.
- The six Group 1 canonical JSON entries were updated; other symbol entries were preserved.
- No semantic analyzer, QIR, VM, Web Backend, grammar, AST, or test source implementation has yet been changed.
- No positive semantic or QIR tests have been run; the existing QX3028 rejection behavior remains in source.
- No merge to `main` or deployment was performed.

## 12. Resolved V1 signature proposal — replaces the preliminary option axes

This section resolves the earlier open syntax choices into one internally consistent V1 proposal. It supersedes the preliminary per-symbol argument/body assumptions in Sections 5–7 where they differ. It remains a proposal until the owner explicitly approves the canonical contract update.

### 12.1 Canonical declaration model

Group 1 is a compile-time declaration system, not a runtime creation API.

- Exactly one `ORIGIN` declaration is allowed per source module.
- `ORIGIN` creates the module's declaration namespace and is the only Group 1 declaration with a body.
- The ORIGIN body contains only Group 1 declarations in V1. Executable statements, UI statements, data mutation, nested ORIGIN, and declarations from unrelated groups are rejected there.
- FORM, CORE, SEED, ROOT, and IDENTITY are header-only declarations; they do not accept bodies.
- All declarations are resolved in a module-level multi-pass process, so references may point to declarations appearing later in the ORIGIN body.
- One shared declaration-name namespace applies to FORM, CORE, and SEED names. Duplicate names are rejected regardless of declaration kind.
- Names are case-sensitive and use the existing QX Identifier rules. No implicit name coercion is allowed.

### 12.2 Exact signatures

| Symbol | Exact syntax | Required context | Meaning |
|---|---|---|---|
| ORIGIN | `⬡(originName) { declarations }` | Module top level; exactly once | Establish the module declaration namespace |
| FORM | `⬢(formName, fieldSchema)` | Direct child of ORIGIN | Declare a reusable structural schema |
| CORE | `◈(coreName, formName)` | Direct child of ORIGIN | Declare a named core entity type based on one FORM |
| SEED | `⬣(seedName, coreName)` | Direct child of ORIGIN | Declare a named component based on one CORE |
| ROOT | `⬠(seedName)` | Direct child of ORIGIN; exactly once | Select the module's root SEED |
| IDENTITY | `⟐(targetName, identityValue)` | Direct child of ORIGIN | Assign one immutable identity to one CORE or SEED |

All six remain `STATEMENT_ONLY`. No symbol returns an expression value. No symbol accepts an alternate branch.

### 12.3 FORM schema syntax

The second FORM argument is a non-empty QX Record Literal. Each field key is a member name; each value is a string literal containing exactly one supported primitive type label:

- `"TXT"`
- `"NUM"`
- `"BOOL"`

Example:

```qx
⬢(User, {
    name: "TXT",
    age: "NUM",
    active: "BOOL"
})
```

Rules:

- At least one field is required.
- Field names must be unique under the existing Identifier equality rules.
- Field type labels are case-sensitive and must match the three values above.
- LIST, RECORD, NULL, inferred types, defaults, computed expressions, nested schemas, and references to other FORM declarations are excluded from Group 1 V1.
- The schema describes structure only; it does not allocate data or create a runtime object.

### 12.4 CORE and SEED references

- CORE's second argument must resolve to exactly one FORM declared in the same ORIGIN.
- SEED's second argument must resolve to exactly one CORE declared in the same ORIGIN.
- The referenced declaration kind must match exactly; a SEED cannot reference a FORM, and a CORE cannot reference another CORE or a SEED.
- Each declaration has one parent schema/type reference only. Multiple inheritance, mixins, composition, and implicit conversion are excluded.
- Forward references are permitted because validation occurs after collecting declarations in the ORIGIN scope.
- Unknown references, duplicate names, and kind mismatches are compile-time errors.

### 12.5 ROOT cardinality and resolution

- Exactly one ROOT declaration is required per ORIGIN.
- ROOT accepts exactly one Identifier referencing a SEED in the same ORIGIN.
- ROOT cannot reference FORM or CORE directly.
- A missing ROOT, a second ROOT, or an unresolved/non-SEED target is a compile-time error.
- ROOT is a module entry designation in declaration metadata only; it does not execute or instantiate the selected SEED.

### 12.6 IDENTITY semantics

- IDENTITY accepts exactly two arguments: target Identifier and identity literal.
- Target must resolve to exactly one CORE or SEED in the same ORIGIN.
- Identity literal must be a non-empty TXT literal or a finite safe-integer NUM literal. BOOL, NULL, LIST, RECORD, identifiers, and computed expressions are rejected.
- At most one IDENTITY may target a given CORE or SEED.
- Identity values must be unique across the ORIGIN. TXT values compare by exact Unicode code-point sequence after NFC normalization; NUM values compare by numeric value. A TXT identity and NUM identity are distinct domains.
- Identity is immutable in V1. No reassignment, override, inheritance, or automatic identity generation is defined.
- IDENTITY is optional for each CORE/SEED; the language does not synthesize one.

### 12.7 Declaration ordering, scope, and lifecycle

- Exactly one ORIGIN per source module; its name identifies the module declaration namespace.
- All five inner declaration forms must be direct ORIGIN children; nested Group 1 declaration bodies are not allowed.
- Declarations may appear in any source order. The analyzer first collects names and declaration kinds, then resolves references and validates cardinality.
- FORM, CORE, and SEED share one name namespace. ROOT is a singleton declaration slot, not a name-bearing declaration. IDENTITY values use a separate unique-value index.
- Declarations are immutable for the compilation unit. Redeclaration or mutation is unsupported.
- Cross-module references/imports, package-wide identity uniqueness, external linking, and dynamic registration are excluded from V1.

### 12.8 Complete syntax example

```qx
⬡(Application) {
    ⬢(User, {
        name: "TXT",
        age: "NUM",
        active: "BOOL"
    })

    ◈(UserCore, User)
    ⬣(UserCard, UserCore)

    ⟐(UserCore, "user-core")
    ⟐(UserCard, 1001)

    ⬠(UserCard)
}
```

This example declares one module origin, one schema, one core entity type, one component, two immutable identities, and one root component. It does not create a runtime User or UserCard instance.

### 12.9 Required diagnostics (stable semantic categories)

The implementation must expose stable diagnostics for at least:

- Missing ORIGIN / duplicate ORIGIN / ORIGIN not at module top level.
- Invalid ORIGIN argument count or non-Identifier name.
- Non-declaration statement inside ORIGIN.
- FORM argument count, invalid/non-record schema, empty schema, duplicate field, unsupported type label, or non-literal field type.
- CORE unresolved FORM reference or wrong declaration kind.
- SEED unresolved CORE reference or wrong declaration kind.
- Duplicate declaration name across FORM/CORE/SEED.
- Missing ROOT / duplicate ROOT / unresolved ROOT target / ROOT target not SEED.
- IDENTITY invalid target / target not CORE or SEED / duplicate identity assignment to target / invalid literal type or value / duplicate identity value.
- Any Group 1 symbol used as an expression, or any inner declaration used outside ORIGIN.

Diagnostic code numbers are to be assigned through the repository's existing diagnostic registry; this proposal does not invent or reserve numeric codes.

### 12.10 AST and QIR implications

AST adapter requirements:

- Preserve the original `GeometricStatement`, glyph, symbol identity, source location, and argument nodes.
- Specialized nodes remain children of `DefinitionDeclaration`.
- ORIGIN node carries its Identifier and ordered declaration children.
- FORM node carries its Identifier and normalized field-schema entries (field name + primitive type label).
- CORE and SEED nodes carry their Identifier and unresolved reference Identifier, later linked to resolved declaration IDs by semantic analysis.
- ROOT carries its target Identifier and resolved SEED declaration ID.
- IDENTITY carries its target Identifier, literal value, and normalized identity key.
- Semantic resolution must not mutate the parser's original AST.

QIR requirements:

- These declarations produce no executable VM instructions and no runtime side effects.
- QIR must carry a validated, deterministic declaration metadata section containing ORIGIN, FORM schemas, CORE-to-FORM references, SEED-to-CORE references, selected ROOT, and explicit IDENTITY assignments.
- Metadata ordering must be deterministic and independent of declaration source order after semantic resolution (stable by declaration name, with source order retained separately for diagnostics/source mapping).
- QIR validator must reject unresolved references, duplicate declarations/identities, missing or duplicate ROOT, invalid schema types, and malformed metadata.
- If the current QIR schema cannot represent this metadata, define a versioned schema extension before enabling lowering. Do not silently overload existing instructions or claim VM support.
- VM and Web Backend perform no Group 1 execution. They may expose read-only declaration metadata only through a separately specified API; that API is outside this V1 contract.

### 12.11 Explicit V1 exclusions

No instances, constructors, default values, field initializers, field access, mutation, inheritance, nested forms, nested origins, imports, cross-module references, runtime creation, dynamic component registration, automatic identity generation, or multiple roots are supported in V1.

### 12.12 Approval and implementation gate

The signatures and semantics in Sections 12.1–12.11 are the approved Group 1 V1 design baseline. The canonical JSON must reflect this contract for the six Group 1 entries only. Implement semantic validation first, then deterministic QIR declaration metadata and validator support, followed by focused positive/negative tests. VM and Web Backend must not execute Group 1 declarations.

### 12.13 Design approval record

- **Decision:** adopt Sections 12.1–12.11 as the controlling Group 1 V1 design.
- **Authority:** engineering resolution under the owner's standing execution delegation and prior instruction to resolve design decisions (`احسم`) and continue the approved work; no claim is made that the owner separately approved each individual table row verbatim.
- **Scope:** ORIGIN, FORM, CORE, SEED, ROOT, and IDENTITY only.
- **Effect:** canonical contract updates and implementation may proceed without another design-approval pause.
- **Non-effect:** this design approval does not certify implementation, tests, QIR compatibility, VM behavior, or backend behavior. Those require separate evidence and status updates.
- **Protected scope:** Groups 2–12, the closed Group 6 implementation, `Mathematics/`, and `main` are unchanged by this approval.
