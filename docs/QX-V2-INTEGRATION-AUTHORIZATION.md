# QX Runtime V2 Integration Authorization

## Status

The V2 policy evaluator is integrated into the host-owned integration broker as an opt-in authorization mode. The existing V1 static-grant mode remains available and unchanged when no V2 evaluator is configured.

## Authorization boundary

A host may construct `createIntegrationBroker` with both:

- `policyEvaluator`: a host-created `createPolicyEvaluator` instance backed by a manifest authenticated and loaded by the host.
- `resolveAuthorizationContext`: a host callback that returns the current `principalId`, `projectId`, and `projectDigest`.

The resolver receives only frozen connector metadata (`connector`, `connectorVersion`, `operation`, and declared `permissions`). It does not receive the QX request payload, credentials, or connector objects. The host is responsible for deriving identity and project binding from trusted runtime state; it must not copy these values from QX source, QIR, or request payloads.

For every permission declared by the selected connector operation, the broker asks the evaluator for an exact decision using:

- `action`: the declared permission string.
- `resource`: `connector:<connector-id>/<operation-id>`.
- `principalId`, `projectId`, and `projectDigest`: values supplied by the host resolver.

Every permission must be allowed before payload parsing and adapter invocation continue. A missing, expired, mismatched, malformed, or explicit-deny decision fails closed with `QX_INTEGRATION_PERMISSION_DENIED`. Resolver/evaluator errors also fail closed. V2 mode never falls back to V1 grants.

## Compatibility and limitations

- Without `policyEvaluator`, the broker retains its existing static-grant behavior.
- Supplying a V2 evaluator requires a host authorization-context resolver; supplying the resolver without an evaluator is rejected.
- Policy manifest authenticity, storage, rotation, and project-digest computation remain host responsibilities. The evaluator does not authenticate manifests itself.
- The broker integration is a host-side API boundary. It does not by itself connect a QX language construct or QIR instruction to the broker.
- No APK/App Bundle build, device test, or deployment is part of this change.

## Validation

The integration-broker tests cover successful V2 authorization, deny-by-default behavior, principal/project binding, expiry, explicit-deny precedence, resolver isolation from payloads, and required V2 configuration. Repository CI is the authoritative execution environment for this change.
