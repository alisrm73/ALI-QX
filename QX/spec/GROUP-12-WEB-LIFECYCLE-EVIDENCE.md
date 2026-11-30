# Group 12 — Web Lifecycle Implementation Evidence

## Scope
Web build lifecycle implementation:
COMPILE -> BUILD -> RUN -> PACKAGE -> VERSION

DEPLOY remains excluded from the default lifecycle and requires
separate explicit authorization.

## Implementation
- Added compileQXSource as a separate compilation entry point.
- Refactored Web build to consume compiled QIR.
- Added build orchestrator with ordered phases and dependency validation.
- Added Web build adapter.
- Integrated compilation, Web asset generation, QIR runtime execution,
  delivery packaging, and version identification.
- Kept large artifacts inside the adapter and returned bounded references
  and metadata to the orchestrator.
- Added integration coverage for the successful lifecycle and failure
  isolation.

## Verification
- Full qx-core suite: 652 passed, 0 failed.
- Full suite duration: 10432.9513 ms.
- Real Web lifecycle integration: 1 passed, 0 failed.
- Integration duration: 1052.386691 ms.
- Integration marker: GROUP12_REAL_WEB_LIFECYCLE_INTEGRATION_PASS

## Verification Environment
- Branch: audit/geometric-language-alignment
- Pre-commit HEAD: ab7bce092708b0c11ae266bd91ec44210e934c47
- Node version: v24.22.3.

## Boundaries
This evidence establishes the Web lifecycle only.
It does not claim Android Gradle/APK lifecycle completion.
No deployment, merge, or publication was performed.
