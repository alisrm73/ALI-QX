# Group 8 — Security & Permissions

**Implementation status:** CLOSED — PASS within the approved metadata-only boundary. This closure does not claim authentication, authorization enforcement, encryption, or runtime data-validation capabilities.

## Approved declarations

| Symbol | Signature |
|---|---|
| SECURITY | `SECURITY()` |
| AUTH | `AUTH(identity)` |
| PERMISSION | `PERMISSION(subject, action)` |
| ACCESS | `ACCESS(subject, resource)` |
| ENCRYPT | `ENCRYPT(data)` |
| VALIDATE | `VALIDATE(data)` |

Arguments must be valid identifiers. Declarations do not accept bodies or alternate branches. Duplicate declarations with identical kind and fields are rejected.

## Implementation boundary

The implementation provides AST recognition, semantic validation, and QIR 2.2 metadata under `security_definitions_v1`.

These declarations are descriptive metadata only. They do not authenticate identities, enforce permissions or access control, encrypt data, or execute data validation. No security runtime instructions are generated.

## Tests

Automated verification results:
- Group 8 focused tests: 8/8 passed.
- Geometric AST adapter tests: 18/18 passed.
- Earlier full qx-core checkpoint: 557/557 passed (9279.901339 ms); this is a historical result superseded by the later 569/569 verification record below.
- Failures, skipped, cancelled, and todo tests: 0.
- `git diff --check`: passed.


## Verification record — 2026-11-29

**Status: CLOSED — PASS (metadata-only implementation scope).**

The owner supplied the latest full `engine/qx-core` test result after the Group 1 deterministic metadata-ordering repair:

- Tests: **569**
- Passed: **569**
- Failed: **0**
- Cancelled / skipped / todo: **0 / 0 / 0**
- Duration: **9035.86884 ms**

The full `node --test` suite includes `test/group-8-security-definitions.test.js`. The Group 8 focused suite was previously recorded as 8/8 passing, and the AST adapter suite as 18/18 passing. The latest full-suite result confirms the current Group 8 tests remain green alongside the repository regression suite.

**Evidence limits:** The supplied latest full-suite summary did not include the exact tested commit SHA or Node.js version. Neither is inferred. No CI result is claimed.

**Closure boundary:** Group 8 is closed only for AST recognition, semantic validation, QIR 2.2 descriptive metadata, and malformed-metadata rejection. These declarations remain compile-time/descriptive metadata. They do not authenticate identities, enforce permissions or access control, encrypt data, or execute data validation. No security runtime instruction or host capability is authorized by this closure.
