# ALI-QX Android Build Host

## Purpose

This is the production Node.js host for the ALI-QX Android project backend. It is
separate from the Flutter-based QX Studio APK build. It builds an Android
application generated from an approved ALI-QX project.

## Production entry point

Use `createAndroidBuildRuntime({ workspaceDirectory })` from
`engine/qx-core/src/index.js`. The workspace directory must be an absolute
path selected by the trusted host.

The runtime connects:

1. The existing QX compile and runtime lifecycle.
2. `generateAndroidProject`.
3. The filesystem writer in `android-build-host.js`.
4. The real Gradle process and APK verifier.
5. The existing build orchestrator and project lifecycle host.

The lower-level `createAndroidBuildAdapter({ writeProject, buildApk })` remains
available for alternate hosts and tests. The production runtime supplies those
two capabilities from one host implementation; they are not duplicate
implementations.

## Safety and tool independence

- The host creates a new, unique project directory for each build.
- Generated paths must be relative and cannot escape the project directory.
- Files are created with exclusive-create semantics; existing files are never
  overwritten.
- The host does not delete build directories or user files.
- The host does not install, download, upgrade, or configure Java or Gradle.
- A Gradle Wrapper is used only when it is executable, declares the required
  Gradle version, and that exact distribution is already cached locally.
  Otherwise the host uses the system Gradle executable.
- Java 21, Gradle 9.9.4, and Android Gradle Plugin 9.5.3 are checked before
  building. Incompatible versions produce an explicit error.
- Android SDK Platform 37.1 and SDK Build Tools 36.0.0 are provisioned by the
  trusted CI build environment; the host itself never installs or updates tools.
- APK verification is mandatory: the host requires executable absolute paths
  in `QX_ANDROID_APKSIGNER` and `QX_ANDROID_ZIPALIGN`. Missing, partial, or
  invalid configuration fails before Gradle starts.
- After `assembleDebug`, the host runs
  `apksigner verify --verbose --print-certs` and
  `zipalign -c -v 4` against the exact APK file. Either non-zero exit status
  fails Package; success flags are returned only after both commands pass.
- The generated Debug APK is expected to use Android Gradle Plugin's debug
  signing configuration. This is not production/release signing and does not
  use a private release keystore.
- Gradle is launched with an argument array and `shell: false`; the build task
  is fixed to `assembleDebug`.
- The APK must exist at the expected debug output path, be a non-empty regular
  file, and resolve inside that output directory.
- SHA-256 is calculated from the actual APK bytes. A caller-supplied digest is
  not accepted as build evidence.
- Build cancellation and a configurable timeout are supported.
- This path creates a Debug APK. Release signing and deployment remain outside
  this host and require their own explicit authorization and verification.

## Automated tests

Run the focused host tests:

```bash
node --test engine/qx-core/test/android-build-host.test.js
```

The tests cover safe project writing, path traversal rejection, Java and
Gradle compatibility, refusal of missing APK output, real file hashing, and
rejection of untrusted project directories. Their fake process runner is
test-only and is not evidence of an actual Android build.

## Real local build verification

From the repository root, run:

```bash
QX_ANDROID_AAPT2="$PREFIX/bin/aapt2" \
QX_ANDROID_APKSIGNER="$ANDROID_HOME/build-tools/36.0.0/apksigner" \
QX_ANDROID_ZIPALIGN="$ANDROID_HOME/build-tools/36.0.0/zipalign" \
node engine/qx-core/scripts/android-build-host-smoke.mjs
```

This creates a small approved demonstration project, runs the complete
compile/build/run/package/version lifecycle, and invokes the locally available
Java and Gradle executables. It writes only under
`$HOME/ALI-QX-Android-Builds`, in a new unique directory, and does not install
the APK or modify the QX Studio application.

A successful result prints the actual APK path, byte size, SHA-256, Java
version, Gradle version, and selected Gradle source. The build remains local;
it is not a release-signed APK.

### Termux runtime compatibility

On Termux, Android Gradle Plugin's Maven AAPT2 executable can conflict with
Termux's `libtermux-exec-ld-preload.so`. The host removes only that preload
entry from the environment of Gradle subprocesses; the parent shell and Java
version check retain their original environment.

When a compatible Termux AAPT2 is available, set
`QX_ANDROID_AAPT2="$PREFIX/bin/aapt2"` for the host process. The host verifies
that the configured path is absolute and executable, then writes
`android.aapt2FromMavenOverride` into that host-generated project's
`gradle.properties`. It does not replace or modify the system AAPT2 package.
This override is opt-in and must be validated by a real compile/build with the
project's pinned Android Gradle Plugin before being treated as supported.


## Verification record — 2026-12-11

### Automated Android build-host verification

- Workflow: [ALI-QX Android Build Host run 48672357747](https://github.com/alisrm73/ALI-QX/actions/runs/48672357747)
- Source commit: `92140ac50b915c10f8409c02ec79a663e56156a2`
- Branch: `main`
- Job: `Verify and build ALI-QX Android APK`
- Result: **success**. All job steps completed successfully, including:
  - Java 21 and Gradle 9.9.2 setup.
  - Android SDK setup and required package installation.
  - Toolchain verification.
  - Android Build Host unit tests.
  - Real ALI-QX Android build.
  - APK verification/collection and upload of both artifacts.

### Published build artifacts

The successful run uploaded both artifacts (GitHub artifact records; these digests identify the uploaded artifact archives):

| Artifact | Size | GitHub artifact archive SHA-256 |
| --- | ---: | --- |
| `ALI-QX-Android-Debug-APK` | 1,337,975 bytes | `8c653600ef25c70310582a7f8923875abb70cbee5590362ba833095433b12ca9` |
| `ALI-QX-Android-APK-SHA256` | 226 bytes | `0daf4b767642c674ec6c80d7c2aa35678889f3c055ae6f0b2c1090a2be0517eb` |

Both artifacts were reported as present and unexpired when this record was written. GitHub's artifact retention expiry was 2026-12-17 (UTC); download and retain a copy if it is needed beyond that date.

### Owner-reported device smoke verification

The owner confirmed that the Debug APK was installed and launched on an Android phone. The displayed screen reported:

- `ALI-QX Android Host Verification`
- `Generated from a validated QIR module`
- `Execution completed`
- `3 instructions executed`
- `QX V1 · Local execution · No network integrations`

This is owner-reported physical-device evidence, not an automated device-lab test. It verifies this demonstration path only; it does not establish completion of all ALI-QX features.

### Acceptance boundary

- **Verified:** CI toolchain setup, host tests, real Gradle Debug build, APK artifact production, and owner-reported installation/launch with the three-instruction verification screen.
- **Not claimed:** release signing, production/release APK, Play Store publication, network integrations, or full product acceptance.
- The artifact is a **Debug APK**. Release signing and distribution remain separate, gated work.


## Generated Android project compile-only validation

The workflow `.github/workflows/ali-qx-android-backend-compile.yml` validates
changes to the generated Android backend without producing an APK or AAB. It:

1. Runs the focused Android backend, lifecycle-adapter, and build-host tests.
2. Creates an approved demonstration project through the real QX source
   generator, QIR compiler, Web asset generator, and Android project generator.
3. Writes the generated Android project through the production build host.
4. Runs the real Gradle task `:app:compileDebugKotlin` with Java 21 and
   Gradle 9.9.2.
5. Fails if an APK output directory is produced.

This is a compile/integration gate, not device-runtime verification, APK
packaging, signing, or release acceptance.

## Resolved architecture decision: trusted-host system Gradle

**Status: CLOSED — Android V1 architecture aligned with the implemented production host.**

The master integrated plan section 3.2 and decision record section 26 define the approved model:

- Generated Android projects contain the Gradle build files, but do not embed Gradle Wrapper scripts, wrapper JAR, or wrapper properties.
- The trusted build host invokes the pre-installed system Gradle and validates Java 21, Gradle 9.9.4, and Android Gradle Plugin 9.5.3 before building.
- The host does not download, install, upgrade, or configure Java or Gradle. An existing executable Wrapper may be used only when it declares the required Gradle version and that exact distribution is already cached locally; otherwise the host uses system Gradle.
- The generated APK has no runtime dependency on Gradle, its Wrapper, Node.js, or Termux.

This decision deliberately supersedes the former requirement that every generated Android project include a Gradle Wrapper. The current system-Gradle pins are 9.9.4 and AGP 9.5.3. Package additionally requires mandatory APK signature and alignment verification as defined in the current Package gate above. Earlier build records in this document remain historical and are not acceptance evidence for the current Package run.

**Acceptance boundary:** this closes the Wrapper-versus-host architecture mismatch. It does not claim release signing, AAB production, deployment, or device testing beyond the separately recorded evidence.

## Local Termux verification — 2026-12-12

The owner ran the focused host test suite and the real smoke integration script
on the Android/Termux environment after updating the repository to the merged
Termux runtime fix.

### Focused host tests

Command:

```bash
node --test engine/qx-core/test/android-build-host.test.js
```

Result: **8 tests passed, 0 failed, 0 skipped**.

### Real local Android build

Command:

```bash
ANDROID_HOME="$HOME/android-sdk" ANDROID_SDK_ROOT="$HOME/android-sdk" node engine/qx-core/scripts/android-build-host-smoke.mjs
```

The smoke script returned `status: completed` and completed all five lifecycle
phases: `compile`, `build`, `run`, `package`, and `version`.

| Field | Verified result |
| --- | --- |
| Java major version | 21 |
| Gradle version | 9.9.2 |
| Gradle source | `system-gradle` |
| APK size | 1,371,364 bytes |
| APK SHA-256 | `d3d11e873069a312c9b20d5e4d6b7dd4866995f2272302b9300158aff1cf3f3d` |
| APK path | `$HOME/ALI-QX-Android-Builds/android-sha256:6b00eb098-468bc03c-e86b-4f58-a1fb-e25b5f5f8062/app/build/outputs/apk/debug/app-debug.apk` |

The successful command did not set `QX_ANDROID_AAPT2`; therefore this run
verified the pinned Android Gradle Plugin AAPT2 path with the Gradle-only
Termux preload isolation, not the optional local AAPT2 override.

### Acceptance boundary

- **Verified on the owner's Termux device:** all eight focused host tests and
  a real local Gradle Debug APK build through the complete five-phase smoke
  lifecycle, including APK existence, non-zero size, and SHA-256 reporting.
- **Not performed or claimed:** APK installation, launch on the device,
  release signing, AAB generation, or publication.
- The APK is a local Debug smoke artifact under
  `$HOME/ALI-QX-Android-Builds`; it is not a release deliverable.


## Current Package gate — 2026-12-13

The current acceptance baseline is the implementation introduced by branch
`feat/package-current-toolchain-mandatory-apk-verification`; earlier dated
build records in this document are historical evidence only and are not used
to accept the current Package phase.

Current stable toolchain pins:
- Java 21 (LTS runtime supported by the selected toolchain).
- Gradle 9.9.4 (current stable patch).
- Android Gradle Plugin 9.5.3 (current stable patch).
- Android SDK Platform 37.1.
- Android SDK Build Tools 36.0.0, providing the pinned `apksigner` and
  `zipalign` executables.

Package acceptance requires all of the following on the exact current source
SHA:
1. The generated project declares AGP 9.5.3 and the host accepts only that pin.
2. The host verifies Java 21 and Gradle 9.9.4 before invoking
   `assembleDebug`.
3. Both APK verifier paths are mandatory, absolute, and executable.
4. `apksigner verify --verbose --print-certs` exits successfully on the
   produced APK.
5. `zipalign -c -v 4` exits successfully on that same APK.
6. The host confirms the APK is a non-empty regular file in the expected
   output directory and computes SHA-256 from its actual bytes.
7. The workflow independently repeats signature and alignment verification,
   then publishes the APK and a checksum record tied to the workflow run and
   source SHA.

## Package closeout — 2026-12-13

The current-source workflow completed successfully on main:

- Source SHA: `47f87dd4359794ba4a822640b36d9195861ef35d`
- Workflow: [49105218688](https://github.com/alisrm73/ALI-QX/actions/runs/49105218688)
- Result: `completed / success`
- Android Build Host tests: 11 passed, 0 failed, 0 skipped.
- Real `assembleDebug`: success.
- `apksigner verify --verbose --print-certs`: `Verification successful`; APK Signature Scheme v2 verified.
- `zipalign -c -v 4`: success on the staged APK.
- APK size: 1,371,368 bytes.
- APK SHA-256: `63be9f961a41736dd905d361195f561a5282963370a366afd5d05b42e6d7e05b`.
- Checksum record includes the source SHA and workflow run ID.
- Artifacts: [Debug APK](https://api.github.com/repos/alisrm73/ALI-QX/actions/artifacts/16672297496/zip) and [checksum record](https://api.github.com/repos/alisrm73/ALI-QX/actions/artifacts/16672746122/zip).

The artifact is a Debug APK signed by the Android Debug certificate. This is
not production Release signing. Device installation/launch, AAB, and external
publication are not included in this Package closeout.

**Package: CLOSED — 100% within the acceptance criteria above.** See
[Package phase closeout](../../docs/PHASE-PACKAGE-CLOSEOUT-2026-12-13.md).


## Real Termux smoke verification — 2026-12-20

**Result: PASS — local generated Android Debug APK built and package-verified on Termux.**

The owner ran the real `android-build-host-smoke.mjs` script locally from `$HOME/ALI-QX` using Node.js 26.15.1, OpenJDK 21.0.13.1, system Gradle 9.9.4, Android Gradle Plugin 9.5.3, SDK Platform 37.1, and SDK Build Tools 36.0.0. The process used Termux-native overrides for AAPT2, apksigner, and zipalign.

The script returned `status: completed` and completed all five lifecycle phases: `compile`, `build`, `run`, `package`, and `version`.

| Field | Verified result |
| --- | --- |
| APK size | 1,371,368 bytes |
| APK SHA-256 | `3e7b8bb6f358bd5c93cd62c67ce300d737cfd0e50f5ebca939df32911d5b204b` |
| Signature verification | `true` |
| ZIP alignment verification | `true` |
| Java | 21 |
| Gradle | 9.9.4 |
| Android Gradle Plugin | 9.5.3 |
| Gradle source | `system-gradle` |
| APK | `$HOME/ALI-QX-Android-Builds/android-sha256:6b00eb098-be83b674-ab49-4d70-9b09-48998185c55e/app/build/outputs/apk/debug/app-debug.apk` |

**Evidence boundary:** this is a real local build of the generated demonstration project and a Debug APK. The lifecycle `run` phase is not an Android device installation/launch. This exact APK was not installed or launched on the phone in this run. It is not the ALI-QX production application and is not release-signed. The smoke output did not capture a source commit SHA, so no exact source revision is asserted. See the repository certificate record at [docs/ANDROID-BUILD-HOST-TERMUX-SMOKE-CERTIFICATE-2026-12-20.md](../../docs/ANDROID-BUILD-HOST-TERMUX-SMOKE-CERTIFICATE-2026-12-20.md).
