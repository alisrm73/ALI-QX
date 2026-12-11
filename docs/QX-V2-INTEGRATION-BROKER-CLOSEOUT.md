# QX Runtime V2 Integration Broker Closeout

## Status

PR #170 was merged into `main` after all eight required GitHub Actions workflows completed successfully.

- Pull request: https://github.com/alisrm73/ALI-QX/pull/170
- Head commit validated by CI: `98e8a5ce9d3fc849a9d619fb08b9b69880de31c8`
- Merge commit: `7678d2f3ea5a1228be81284a1fee910b78aa6c20`
- Merge method: squash
- CI result: 8/8 workflows successful

## Integrated changes

- Added an opt-in V2 policy-evaluator authorization path to the host-owned integration broker.
- Required a host-owned authorization-context resolver whenever V2 evaluation is enabled.
- Resolver receives frozen connector metadata only; it does not receive QX payloads, credentials, or connector objects.
- Each declared operation permission is checked against the exact scoped resource `connector:<connector-id>/<operation-id>`.
- Missing, expired, mismatched, malformed, explicitly denied, or errored authorization fails closed with `QX_INTEGRATION_PERMISSION_DENIED`; V2 does not fall back to V1.
- Preserved the existing V1 static-grant behavior when V2 is not configured.
- Added integration tests for allow, deny-by-default, principal/project binding, expiry, explicit-deny precedence, resolver isolation, and configuration requirements.
- Added `docs/QX-V2-INTEGRATION-AUTHORIZATION.md` describing the trust boundary and host responsibilities.

## CI evidence

All runs below completed with conclusion `success` for the validated PR head:

| Workflow | Run ID |
|---|---:|
| QX phase 6 core validation | 48786187102 |
| QX phase 5 browser validation | 48786187086 |
| MCP package tests | 48786187067 |
| QX phase 3 QIR validation | 48786187256 |
| QX Group 6 validation | 48786187161 |
| QX phase 4 VM validation | 48786187238 |
| QX Studio - Flutter checks | 48786187090 |
| QX Release Engineering - Helper Tests | 48786187060 |

## Boundaries and remaining work

- This change integrates policy evaluation at the host-side integration-broker API boundary.
- It does not yet connect a QX language construct or QIR instruction to the broker.
- Policy manifest authenticity, storage, rotation, and project-digest computation remain host responsibilities.
- No APK/App Bundle was built, no physical-device test was performed, and no deployment was made.
