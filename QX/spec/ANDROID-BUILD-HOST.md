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
- Java 21, Gradle 9.9.2, and Android Gradle Plugin 9.5.1 are checked before
  building. Incompatible versions produce an explicit error.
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
