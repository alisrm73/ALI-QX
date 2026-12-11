# QX Geometric Language — Agent Integration Contract

**Status:** Reference and integration rules; no glyph or language behavior is changed here.  
**Canonical vocabulary:** `الدستور الهندسي للغة QX — QX Geometric Language Specification.md`  
**Grammar:** `GEOMETRIC-LANGUAGE-GRAMMAR-V1.md`  
**Per-symbol contracts:** `GEOMETRIC-SYMBOL-CONTRACTS-V1.json`  
**Runtime status:** `GEOMETRIC-LANGUAGE-ENGINE-COMPATIBILITY.md`

## 1. Non-negotiable language identity

QX has its own geometric alphabet. The canonical specification approves exactly **12 symbol groups and 72 symbols**, six per group. These are language groups, not twelve sequential project-development stages.

The exact glyph, functional name, group, and meaning in the canonical constitution are authoritative. The English names are metadata; they are not substitutes for glyphs in QX source. No symbol may be renamed, replaced, assigned a new meaning, or given an inferred side effect without explicit project-owner approval.

## 2. Exact approved vocabulary

The following table transcribes the canonical constitution and is cross-checked against `engine/qx-core/src/geometric-symbols.js` and the 72 entries in `GEOMETRIC-SYMBOL-CONTRACTS-V1.json`.

| Group | Approved glyph | Canonical name | Meaning |
|---|---|---|---|
| 1 — Creation & Definition | ⬡ | ORIGIN | Create a new element |
| 1 — Creation & Definition | ⬢ | FORM | Define an element structure |
| 1 — Creation & Definition | ◈ | CORE | Define a core entity |
| 1 — Creation & Definition | ⬣ | SEED | Create a new component |
| 1 — Creation & Definition | ⬠ | ROOT | Set the root element |
| 1 — Creation & Definition | ⟐ | IDENTITY | Define an element identity |
| 2 — Data & Storage | ◉ | DATA | Define data |
| 2 — Data & Storage | ◍ | STORE | Store data |
| 2 — Data & Storage | ◌ | FETCH | Fetch data |
| 2 — Data & Storage | ⊙ | VALUE | Define a value |
| 2 — Data & Storage | ⊚ | RECORD | Create a record |
| 2 — Data & Storage | ⊛ | COLLECTION | Create a data collection |
| 3 — Interface & Design | △ | SCREEN | Create a screen |
| 3 — Interface & Design | ▱ | PANEL | Create a panel |
| 3 — Interface & Design | ▰ | BLOCK | Create a UI block |
| 3 — Interface & Design | ◫ | WINDOW | Create a window |
| 3 — Interface & Design | ⌑ | BUTTON | Create a button |
| 3 — Interface & Design | ▤ | LAYOUT | Define element layout |
| 4 — Execution & Processing | ⟁ | EXECUTE | Execute a command |
| 4 — Execution & Processing | ⧫ | PROCESS | Process data |
| 4 — Execution & Processing | ⧬ | COMPUTE | Perform a computation |
| 4 — Execution & Processing | ⧭ | TRANSFORM | Transform data |
| 4 — Execution & Processing | ⧮ | ACTION | Perform an action |
| 4 — Execution & Processing | ⧯ | FINISH | Finish an operation |
| 5 — Conditions & Decisions | ⟡ | IF | Begin a condition |
| 5 — Conditions & Decisions | ⟢ | ELSE | Alternative branch |
| 5 — Conditions & Decisions | ⟣ | ELSE-IF | Alternative condition |
| 5 — Conditions & Decisions | ⟤ | EQUAL | Equality comparison |
| 5 — Conditions & Decisions | ⟥ | GREATER | Greater-than comparison |
| 5 — Conditions & Decisions | ⟦ | LESS | Less-than comparison |
| 6 — Loops & Flow Control | ⟳ | LOOP | Begin a loop |
| 6 — Loops & Flow Control | ⟲ | REPEAT | Repeat execution |
| 6 — Loops & Flow Control | ⤴ | BREAK | Break a loop |
| 6 — Loops & Flow Control | ⤵ | CONTINUE | Continue to the next iteration |
| 6 — Loops & Flow Control | ⤷ | RETURN | Return a result |
| 6 — Loops & Flow Control | ⤶ | EXIT | Exit execution |
| 7 — Linking & Communication | ⛓ | CONNECT | Establish a connection |
| 7 — Linking & Communication | ⧉ | LINK | Link two elements |
| 7 — Linking & Communication | ⧊ | BIND | Bind a component to data |
| 7 — Linking & Communication | ⧋ | IMPORT | Import a component |
| 7 — Linking & Communication | ⧌ | EXPORT | Export a component |
| 7 — Linking & Communication | ⧍ | API | Connect to an API |
| 8 — Security & Permissions | ⛨ | SECURITY | Enable security |
| 8 — Security & Permissions | ⛉ | AUTH | Authenticate identity |
| 8 — Security & Permissions | ⛊ | PERMISSION | Define permissions |
| 8 — Security & Permissions | ⛋ | ACCESS | Control access |
| 8 — Security & Permissions | ⛌ | ENCRYPT | Encrypt data |
| 8 — Security & Permissions | ⛍ | VALIDATE | Validate data |
| 9 — Input & Output | ⊞ | INPUT | Accept input data |
| 9 — Input & Output | ⊟ | OUTPUT | Produce output data |
| 9 — Input & Output | ⊠ | READ | Read data |
| 9 — Input & Output | ⊡ | WRITE | Write data |
| 9 — Input & Output | ⊢ | DISPLAY | Display content |
| 9 — Input & Output | ⊣ | RECEIVE | Receive information |
| 10 — Calls & Components | ⌘ | CALL | Call a function |
| 10 — Calls & Components | ⌬ | MODULE | Define a module |
| 10 — Calls & Components | ⌭ | COMPONENT | Define a component |
| 10 — Calls & Components | ⌮ | FUNCTION | Define a function |
| 10 — Calls & Components | ⌯ | EVENT | Define an event |
| 10 — Calls & Components | ⌰ | TRIGGER | Trigger an event automatically |
| 11 — Errors & Diagnostics | ⚠ | WARNING | Warning |
| 11 — Errors & Diagnostics | ⛔ | ERROR | Error |
| 11 — Errors & Diagnostics | ⛑ | RECOVER | Recover after an error |
| 11 — Errors & Diagnostics | ⛒ | DEBUG | Debug |
| 11 — Errors & Diagnostics | ⛓️‍💥 | EXCEPTION | Software exception |
| 11 — Errors & Diagnostics | ⛕ | LOG | Log events |
| 12 — Build & Runtime | ⬟ | BUILD | Build the project |
| 12 — Build & Runtime | ⬢⃝ | COMPILE | Compile the language |
| 12 — Build & Runtime | ⬣⃝ | PACKAGE | Package the project |
| 12 — Build & Runtime | ⬤ | RUN | Run the project |
| 12 — Build & Runtime | ⬥ | DEPLOY | Deploy the project |
| 12 — Build & Runtime | ⬦ | VERSION | Define the project version |

## 3. Exact Unicode identity — do not normalize away glyph identity

The registry and contracts record the following important multi-code-point tokens:

| Token | Unicode sequence | Canonical role |
|---|---|---|
| ⛓️‍💥 | U+26D3 U+FE0F U+200D U+1F4A5 | Group 11 — EXCEPTION |
| ⬢⃝ | U+2B22 U+20DD | Group 12 — COMPILE |
| ⬣⃝ | U+2B23 U+20DD | Group 12 — PACKAGE |

These are three complete tokens, not multiple adjacent tokens. The single-code-point ⬢ FORM and ⬣ SEED remain distinct from the two-code-point COMPILE and PACKAGE tokens. The registry sorts glyphs by descending JavaScript string length before matching; the Lexer tests the full registered glyph at the current source offset before rejecting default-ignorable characters. The raw glyph, canonical name, group, and source location are retained on the `GEOMETRIC_SYMBOL` token.

**Do not apply blanket Unicode normalization to source glyphs.** The grammar explicitly requires exact glyph matching and preservation of composite sequences. Identifier normalization rules must not rewrite a registered geometric token.

## 4. How the agent must use QX

The agent does not translate a user request directly into arbitrary glyph strings. It follows this contract:

1. Understand the user's requested outcome and constraints.
2. Select a capability only from the actual host capability/tool registry.
3. Determine whether the needed QX symbol contracts and backend path are implemented.
4. Generate QX source using exact approved glyphs and Grammar V1 syntax.
5. Run the real Lexer and Parser; preserve source glyphs and locations.
6. Run symbol-specific semantic validation; reject wrong argument count, types, context, block shape, or dependencies.
7. Lower only supported constructs to QIR and validate the QIR.
8. Execute only through the supported VM/backend and trusted host interfaces.
9. Report unsupported or partial operations as blocked/approval-required; never simulate success.

The general Grammar V1 invocation form is:

```qx
<GEOMETRIC_SYMBOL>(<arguments>)
```

A block may follow an invocation only where the symbol's semantic contract allows it. Grammar V1's generic ability to parse an invocation or optional block is not proof that a particular symbol accepts that form.

## 5. Recognition is not execution

A token being present in the registry or accepted by the Lexer/Parser does not mean it is executable. The contract registry tracks implementation separately across Lexer, Parser, raw/specialized AST, Semantic Analyzer, QIR, VM, backend, and tests.

Agent policy must distinguish at least these states:

- **Recognized:** exact glyph tokenization exists.
- **Parsed:** syntax and AST preservation exist.
- **Semantically validated:** symbol-specific argument/context rules are enforced.
- **QIR-supported:** a defined and validated lowering exists.
- **VM-supported:** runtime behavior exists and is tested.
- **Backend-supported:** the requested target has an implemented path.
- **Partially supported:** some guarded behavior exists, but the complete requested operation does not.
- **Not designed / metadata only:** no executable behavior may be inferred.

A capability is executable only when all required stages for that exact operation and target are supported. The agent must consult the per-symbol contract, not infer status from the group.

## 6. Important implementation facts and limits

- Groups 1 and 7–8 are not generally executable just because their symbols are registered. Group 1 currently has declaration/semantic and metadata behavior, not general VM runtime object creation. Groups 7 and 8 are documented as metadata-only in their contracts at the inspected baseline.
- Groups 9–11 have implemented capabilities within their individual contracts and host/backend limits; for example, browser I/O is constrained and does not imply arbitrary network, filesystem, or persistent storage access.
- Group 10 differentiates function execution from declaration-only MODULE and COMPONENT, and from explicit EVENT/TRIGGER dispatch. Declaration does not imply an autonomous event source.
- Group 12 has a dedicated lifecycle contract and host orchestration path. COMPILE, BUILD, RUN, PACKAGE, and VERSION are recorded as `RUNTIME_SUPPORTED`; DEPLOY is `PARTIAL`. No external deployment adapter or external publishing is established by the language contract. RUN in the lifecycle contract must not be described as proof that an Android app or browser was launched on a real device.
- The compatibility document records historical test evidence and commit references. Historical evidence must not be represented as a fresh test on the current HEAD.

The contracts JSON is marked `DRAFT` at the document level because some symbol contracts still have unresolved fields. That top-level status must not erase the detailed per-symbol implementation data, nor may detailed status for one symbol be generalized to its group.

## 7. Rules for language changes

- No glyph, Unicode sequence, functional name, group membership, or constitutional meaning changes as part of Agent Engine work.
- No alias glyphs or replacement spellings are introduced silently.
- Any proposed language change requires a separate proposal, compatibility analysis, tests, and explicit project-owner approval.
- The Mathematics symbol reference remains separate from the QX geometric alphabet.
- The agent must preserve existing QX V1 compatibility and must not replace the geometric language with `DOMAIN.COMMAND` syntax. That older syntax remains a separate existing execution slice, not a replacement for the approved geometric vocabulary.

## 8. Source of truth

If documentation disagrees, use this precedence:
1. Canonical geometric constitution for glyph/name/group/meaning.
2. Approved Grammar V1 for general syntax.
3. Per-symbol contracts JSON for argument, semantic, and implementation status.
4. Current source and tests for what is actually implemented.
5. Compatibility matrix for cross-layer integration and historical evidence.

Any mismatch must be reported and resolved explicitly; do not silently edit the canonical vocabulary.
