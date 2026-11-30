# Group 12 — Android Lifecycle Implementation Evidence

## Scope

Android Native Host lifecycle:

COMPILE -> BUILD -> RUN -> PACKAGE -> VERSION

DEPLOY remains excluded and requires separate explicit authorization.

## Implementation

- Added Android project generation from an approved QX project.
- Added Android build adapter integrated with the build orchestrator.
- Generated Android Gradle project and Kotlin MainActivity.
- Integrated WebViewAssetLoader for local Web assets.
- Added restricted QX JavaScript bridge.
- Disabled cleartext traffic and omitted network/storage permissions.
- Added Android SDK and dependency configuration.
- Added Android backend and lifecycle integration tests.
- Exported Android backend and adapter from the package entry point.

## Verification

- Android backend focused tests: 5 passed, 0 failed.
- Android lifecycle integration tests: 3 passed, 0 failed.
- Full qx-core suite after Android package-path correction: 660 passed, 0 failed.
- Latest integration cleanup verification: 3 passed, 0 failed.
- Node.js environment: v24.22.3.

## Real Gradle Build Evidence

- Gradle: 9.9.2.
- Android Gradle Plugin: 9.5.1.
- Compile SDK: 37, minor API level 1.
- Minimum SDK: 24.
- Target SDK: 37.
- Result: BUILD SUCCESSFUL.
- Tasks: 34 actionable, 7 executed, 27 up-to-date.
- APK SHA-256:
  b6fb8a493fa682450a09de3236ed3cc7448457be22a94697038623c97f514593
- APK archive integrity and embedded Web assets were verified.
- APK signature verification succeeded with a debug certificate.

## Adapter Boundary

The Android adapter receives host-provided project-writing and APK-building
functions. The lifecycle integration test uses a controlled host stub.
The real Gradle build and APK verification above are recorded separately.

## Boundaries

- No deployment was performed.
- No release APK signing was performed.
- No merge or publication is recorded by this evidence document.
