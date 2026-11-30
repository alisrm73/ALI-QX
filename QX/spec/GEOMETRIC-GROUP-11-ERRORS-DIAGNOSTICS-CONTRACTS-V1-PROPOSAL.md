# Group 11 — Errors & Diagnostics: Executable Contracts V1 Proposal

**Status:** IMPLEMENTED — VERIFIED (2026-11-30)
**Approval:** Owner approval received 2026-11-30; the six signatures and EXCEPTION/RECOVER structure are approved as written.  
**Repository:** `alisrm73/ALI-QX`  
**Target branch:** `audit/group-11-errors-diagnostics`  
**Baseline:** `main` at `8e62e228b8b8a6059201560bc53d03480e1741b5`  
**Scope:** Group 11 only — WARNING, ERROR, RECOVER, DEBUG, EXCEPTION, LOG.  
**Protected invariants:** The 72 glyphs, constitutional names, Unicode sequences, and Grammar V1 baseline are unchanged. Existing Project Diagnostics/Repair APIs remain separate and are reused only at the integration boundary.

## 1. Existing implementation boundary

The current engine already provides:
- Lexer and Parser error classes with stable codes and source locations: `QXLexError` and `QXParseError`.
- Semantic diagnostics as `{ code, message, location }` records.
- QIR validation diagnostics as structured code/message results.
- VM errors through `QXVMError`, including source location and function/block/instruction context.
- Web build errors through `QXWebBuildError`, with nested diagnostics.
- Product-level `project-diagnostics.js`, which normalizes errors into bounded, stable project diagnostic records and requires explicit phase/source/certainty.

These are existing capabilities, not Group 11 language-symbol implementations. The new group must not duplicate or replace them.

## 2. Proposed language-level model

Group 11 is a language-level diagnostic and exception-control layer over the existing compiler/runtime error model.

### 2.1 WARNING — `⚠`

**Proposed signature:** `⚠(message: TXT)`  
**Position:** statement; module, function, or permitted control-flow block.  
**Body:** forbidden.  
**Effect:** append a non-fatal warning diagnostic with the current source location and continue execution.  
**Failure rules:** wrong arity or non-TXT message is a semantic error. A warning must never be promoted to a thrown exception by the language runtime.

### 2.2 ERROR — `⛔`

**Proposed signature:** `⛔(code: TXT, message: TXT)`  
**Position:** statement; module or function execution body.  
**Body:** forbidden.  
**Effect:** raise a language-originated, recoverable QX exception carrying the explicit code, message, and source location. The nearest enclosing EXCEPTION boundary may handle it through RECOVER. If no matching boundary exists, it propagates to the host as a QX runtime failure and halts the current execution.  
**Failure rules:** code and message must be non-empty bounded TXT values. No implicit conversion.

### 2.3 EXCEPTION — `⛓️‍💥`

**Proposed signature:** `⛓️‍💥() { protected statements; ⛑(error) { recovery statements } }`  
**Position:** statement; module or function execution body.  
**Arguments:** none.  
**Body:** required. It contains protected statements followed by exactly one final RECOVER clause.  
**Effect:** establish a lexical exception boundary. Only language-originated exceptions raised by ERROR are caught. VM invariant failures, invalid QIR, host exceptions, permission failures, and malformed runtime state are not swallowed by this boundary.  
**Nesting:** nested EXCEPTION boundaries are supported; the nearest boundary catches first. A failure inside a RECOVER handler propagates to the next outer boundary or host.

### 2.4 RECOVER — `⛑`

**Proposed signature:** `⛑(error: Identifier) { handler statements }`  
**Position:** exactly once as the final direct child of an EXCEPTION body.  
**Body:** required.  
**Effect:** bind a read-only, handler-local error record with the approved public fields `code`, `message`, and `location`; execute the recovery body. Internal stack traces, host paths, credentials, raw host exceptions, and VM internals are not exposed.  
**Failure rules:** standalone RECOVER, multiple RECOVER clauses, non-final RECOVER, duplicate binding, or invalid binding shape are semantic errors.

### 2.5 DEBUG — `⛒`

**Proposed signature:** `⛒(message: TXT)`  
**Position:** statement; module or function execution body.  
**Body:** forbidden.  
**Effect:** emit a debug diagnostic only when the host explicitly enables debug mode. With debug mode disabled, it is a no-op and must not evaluate or serialize additional diagnostic payloads beyond what is necessary to preserve language evaluation rules.  
**Boundary:** no console access, filesystem access, network access, or implicit host introspection.

### 2.6 LOG — `⛕`

**Proposed signature:** `⛕(message: TXT, fields: RECORD?)`  
**Position:** statement; module or function execution body.  
**Body:** forbidden.  
**Effect:** emit a structured informational log event through the runtime diagnostic channel. The optional RECORD is limited to bounded scalar values (TXT, NUM, BOOL, NULL); nested objects and executable values are rejected.  
**Security:** no automatic serialization of arbitrary objects; no host paths, credentials, tokens, secrets, or environment data. No console, filesystem, or network sink is enabled implicitly.

## 3. Shared diagnostic envelope

All Group 11 runtime events use a common immutable record:
- `kind`: WARNING | DEBUG | LOG | ERROR
- `code`: explicit code for ERROR; null otherwise
- `message`: bounded TXT
- `location`: source line/column/offset when present; never invented
- `function`: QX function name when available
- `handled`: true only when an ERROR was caught by RECOVER

The envelope must be bounded, deterministic where practical, and must not include stack traces or arbitrary host objects. Product-level project diagnostics may normalize these events through the existing API; Group 11 does not call project repair or mutate project files.

## 4. AST and source-location contract

- Preserve the original `GeometricStatement` and exact glyph metadata.
- Add dedicated semantic AST forms for WARNING, ERROR, EXCEPTION, RECOVER, DEBUG, and LOG only after approval.
- Preserve source locations for each symbol and each nested statement.
- EXCEPTION owns a protected body and one final RECOVER handler; RECOVER is not lowered as an ordinary executable child of the protected body.
- No parser grammar rewrite is proposed. The generic invocation and nested-block syntax in Grammar V1 is sufficient for the proposed structure; any need to change Grammar V1 must be raised separately before implementation.

## 5. QIR / VM / Web proposal

- Introduce a versioned QIR 2.5 extension only if required by the approved lowering design; existing QIR 1.x–2.4 modules must remain byte-for-byte compatible in their declared version and behavior.
- Candidate QIR capabilities: bounded diagnostic emission, language exception raise, and lexical handler push/pop with explicit handler targets. Exact opcode names and operands are intentionally deferred until the executable contract is approved.
- VM execution must expose diagnostics through an explicit result/host channel, not global console output.
- VM exception handling catches only the language exception type created by ERROR. It must not convert internal VM/host errors into recoverable language exceptions.
- Browser execution uses a bounded in-page diagnostic channel and safe text rendering. No console, network, filesystem, or host introspection is added.
- No changes to Group 9 IO host permissions or Group 10 event dispatch semantics.

## 6. Required verification

1. Exact lexer identity for all six glyphs, including the multi-code-point EXCEPTION sequence.
2. AST preservation and source locations for valid and malformed Group 11 statements.
3. Positive and negative semantic tests for every signature, context, body rule, and argument type.
4. EXCEPTION/RECOVER nesting, nearest-handler selection, handler scoping, and propagation from a failing recovery body.
5. ERROR without a handler propagates and halts; ERROR caught by RECOVER continues after the EXCEPTION statement.
6. VM invariant errors, invalid QIR, permission failures, and arbitrary host exceptions are not caught by RECOVER.
7. WARNING/DEBUG/LOG event bounds, disabled DEBUG behavior, stable event shape, and safe serialization.
8. QIR validation rejects malformed handler tables, invalid targets, unbalanced handler operations, and unsupported version use.
9. Web output uses safe text rendering and does not expose host internals.
10. Cross-group regressions for Groups 1–10 remain unchanged.

## 7. Decisions requiring owner approval

The recommended model above deliberately separates:
- WARNING: non-fatal diagnostic.
- ERROR: explicit language-level exception raise.
- EXCEPTION: lexical protected boundary.
- RECOVER: final handler clause inside EXCEPTION.
- DEBUG: opt-in diagnostic trace.
- LOG: structured informational event.

**Approval record:** The owner approved this proposal on 2026-11-30. Implementation is authorized within Group 11 only, including semantic AST, QIR 2.5 if required, VM and browser runtime, focused regression tests, and implementation evidence. Existing Groups 1–10, the 72 glyph definitions, and Grammar V1 remain unchanged.

## 8. Non-goals

- No changes to the constitutional glyphs, names, or Unicode sequences.
- No replacement of `QXLexError`, `QXParseError`, `QXVMError`, `QXWebBuildError`, or Project Diagnostics.
- No automatic repair, file mutation, deployment, external logging, or network calls.
- No merge to `main`, release, or publication.


## 9. Implementation and verification record

**Implementation branch:** `audit/group-11-errors-diagnostics`  
**Verified source commit:** `327950fb5fecb3f0e194a3fe0b011b75e28185cd`  
**Implementation commits:** `3b0deab4226d8c1b10717dd6aae06d0a9ea2fe95`, `515f60813fc14a58fe29a2aa6accf03180cb79a5`, `6625b4782de0d4d262bf645ae97e397f7970b253`, `327950fb5fecb3f0e194a3fe0b011b75e28185cd`.

### 9.1 Verified test evidence

- Environment: Termux; command: `node --test` from `engine/qx-core`.
- Result on the verified source commit: **642 tests passed, 0 failed, 0 cancelled, 0 skipped, 0 todo**.
- Duration: **10626.156262 ms**.
- Syntax checks on the same source commit completed without errors:
  - `node --check src/parser.js`
  - `node --check src/qir.js`
- The full suite includes Group 11 VM diagnostics and language exception recovery, propagation to the nearest EXCEPTION handler, generated browser runtime, and QIR 2.5 Web asset generation.
- The full suite also exercised existing QX Core regression tests. This is local Termux evidence; no GitHub Actions/CI success is claimed.

### 9.2 Implementation boundary and release state

- Group 11 implements WARNING, ERROR, EXCEPTION, RECOVER, DEBUG, and LOG across parsing/AST adaptation, semantic validation, QIR 2.5, VM, and browser runtime.
- The parser preserves the qualified-command call requirement while supporting RECOVER record field access.
- QIR version selection preserves the Group 9 IO_CALL version path and assigns QIR 2.5 to Group 11.
- No changes were made to the 72 constitutional glyph identities, names, Unicode sequences, or Grammar V1 baseline.
- **Group 11 status: IMPLEMENTED — VERIFIED.**
- PR #87 remains Draft. No merge to `main`, release, or publication was performed or authorized.
