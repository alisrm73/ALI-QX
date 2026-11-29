# Group 8 — Security & Permissions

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
- Full qx-core test suite: 557/557 passed.
- Failures, skipped, cancelled, and todo tests: 0.
- `git diff --check`: passed.

The full suite completed in 9279.901339 ms on the recorded run.
