# Group 9 — Input & Output Implementation Contract

**Status:** Implementation contract for the approved Group 9 signatures and host boundaries. This document preserves the constitutional symbol registry and defines the approved Group 9 signatures and host boundaries; the six Group 9 contract records in `GEOMETRIC-SYMBOL-CONTRACTS-V1.json` are reconciled to this implementation contract in the 2026-12-01 documentation closeout.

## 1. Approved symbols and signatures

| Glyph | Symbol | Signature | Runtime role |
|---|---|---|---|
| `⊞` | INPUT | `INPUT(target)` | Acquire a value from the user and assign it to an existing mutable binding. |
| `⊟` | OUTPUT | `OUTPUT(value)` | Append a value to the execution output channel. |
| `⊠` | READ | `READ(source, target)` | Read a value from a host-defined local source and assign it to an existing mutable binding. |
| `⊡` | WRITE | `WRITE(target, value)` | Write a value to a host-defined local destination. |
| `⊢` | DISPLAY | `DISPLAY(content)` | Present content to the user through the display output channel. |
| `⊣` | RECEIVE | `RECEIVE(source, target)` | Receive data from a trusted host-provided source and assign it to an existing mutable binding. |

All six symbols are statement-only. They reject bodies and alternate branches. They are not aliases for command-registry entries.

## 2. Semantic validation

- `INPUT` accepts exactly one Identifier. Its target must be an existing mutable `DATA` binding of type `TXT`, `NUM`, or `BOOL`.
- `OUTPUT` accepts exactly one expression whose result is a supported QX value type.
- `READ` accepts a `TXT` source expression and an Identifier target. The target must be an existing mutable `DATA` or `COLLECTION` binding.
- `WRITE` accepts a `TXT` destination expression and one supported QX value expression.
- `DISPLAY` accepts exactly one expression whose result is a supported QX value type.
- `RECEIVE` accepts a `TXT` source expression and an Identifier target. The target must be an existing mutable `DATA` or `COLLECTION` binding.
- `VALUE` and `RECORD` bindings are immutable and cannot be INPUT, READ, or RECEIVE targets.
- Host-returned values must match the declared target type. No implicit coercion is performed.
- Source and destination expressions are evaluated by QX before the host operation. A missing source, invalid host result, or host failure is a runtime error; no placeholder values are fabricated.

## 3. VM host boundary

The VM receives an optional `ioHost` object through `runQIR` / `runQIRAsync` options. It does not read process stdin, access operating-system files, or open network connections.

Supported host methods:

- `input(targetName, targetType)` — returns a value matching `targetType`.
- `read(source)` — returns a supported QX value.
- `write(target, value)` — writes to a host-authorized local destination.
- `receive(source)` — returns a supported QX value from a trusted host source.

A method may return a Promise. The synchronous runner rejects asynchronous I/O with `QX_VM_ASYNC_REQUIRED`; the asynchronous runner awaits it. Missing methods fail with `QX_VM_IO_HOST_UNAVAILABLE`. Invalid or mismatched host values fail closed.

`OUTPUT` and `DISPLAY` append immutable records to the VM result's output channel; they do not call arbitrary host callbacks.

## 4. QIR

Group 9 lowers to dedicated, validated I/O instructions. QIR version `2.3` is the first version that may contain these instructions. Existing QIR versions and their validation gates remain unchanged.

Every instruction must have an exact operation-specific operand schema, valid value/variable references, and a type consistent with the semantic target. Unknown or malformed I/O instructions are rejected by `validateQIR`. No Group 9 instruction may bypass QIR validation.

## 5. Web Backend

- `INPUT` is rendered as a browser form input. TXT, NUM, and BOOL targets use matching input controls; the value is read when the user runs the program.
- `OUTPUT` is appended to the output channel.
- `DISPLAY` is rendered as safe text using DOM `textContent`; it never injects HTML.
- `READ` and `WRITE` use a run-scoped in-memory local store. They do not access cookies, browser storage, files, or network resources. A read before a matching write fails with a source-not-found error.
- Static browser builds reject `RECEIVE` because they have no trusted receive host. The generated runtime makes no network requests.

## 6. Non-goals and compatibility

- No changes to the 72 constitutional glyphs, Unicode sequences, names, or group membership. The JSON implementation/contract records are maintained separately and must match this approved Group 9 contract.
- No new fifth base library group.
- No changes to Groups 1–8 semantics or metadata.
- No stdin, filesystem access, implicit network access, persistent browser storage, or implicit permission grants.
- No QIR version bump for programs that do not use Group 9.
- No merge to `main` or deployment is implied by implementation completion.

## 7. Required verification

Tests must cover all six symbols across semantic analysis, AST preservation, QIR lowering and malformed-QIR rejection, synchronous and asynchronous VM host behavior, browser input/output behavior, local read/write isolation, static-build rejection of RECEIVE, and cross-group regressions. The full `qx-core` suite must pass before Group 9 is declared complete.

## 8. Verification record — 2026-11-29

**Status:** Group 9 implementation and regression verification passed, based on the test output supplied by the repository owner.

The supplied full `qx-core` test run reported:

- Tests: **568**
- Passed: **568**
- Failed: **0**
- Cancelled / skipped / todo: **0 / 0 / 0**
- Duration: **10075.463185 ms**

The full suite includes the Group 9 test file and its semantic, QIR 2.3 lowering/validation, synchronous and asynchronous VM host, browser input/output, local read/write, and static RECEIVE rejection coverage. The reported all-pass result therefore verifies these Group 9 regression cases together with the full qx-core suite.

**Evidence limits:** The pasted output excerpt does not include the Node.js version, the exact command line, or the tested commit SHA. Those values are intentionally not inferred or fabricated. No CI result is claimed. The result above records the actual counts and duration visible in the supplied output.
