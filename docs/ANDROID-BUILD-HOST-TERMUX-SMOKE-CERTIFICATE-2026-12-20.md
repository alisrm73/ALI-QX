# ALI-QX Android Build Host — Termux Smoke Verification Certificate

**Record ID:** ALI-QX-ANDROID-TERMUX-SMOKE-2026-12-20  
**Verification date:** 2026-12-20  
**Status:** PASS — local smoke build and APK package verification  
**Repository:** [alisrm73/ALI-QX](https://github.com/alisrm73/ALI-QX)

## Certified result

A real Android Debug APK was successfully generated on the owner's Android/Termux environment through the ALI-QX Android Build Host smoke script. The script returned `status: completed` and reported completion of all five lifecycle phases:

1. Compile
2. Build
3. Run
4. Package
5. Version

The host also reported successful APK signature verification and ZIP alignment verification on the produced APK.

## Verified environment

| Component | Observed version/configuration |
| --- | --- |
| Device environment | Android 13, Termux, aarch64 |
| Node.js | 26.15.1 |
| Java | OpenJDK 21.0.13.1 (major 21) |
| Gradle | 9.9.4 |
| Android Gradle Plugin | 9.5.3 |
| Android SDK Platform | 37.1 |
| Android SDK Build Tools | 36.0.0 |
| Gradle source | `system-gradle` |
| AAPT2 | Termux-native `$PREFIX/bin/aapt2` override |
| APK signer | Termux `$PREFIX/bin/apksigner` override |
| ZIP aligner | Termux `$PREFIX/bin/zipalign` override |

## APK evidence

| Field | Result |
| --- | --- |
| Artifact type | Generated demonstration-project Debug APK |
| Size | 1,371,368 bytes |
| SHA-256 | `3e7b8bb6f358bd5c93cd62c67ce300d737cfd0e50f5ebca939df32911d5b204b` |
| Signature verified | `true` |
| ZIP alignment verified | `true` |
| Local path | `$HOME/ALI-QX-Android-Builds/android-sha256:6b00eb098-be83b674-ab49-4d70-9b09-48998185c55e/app/build/outputs/apk/debug/app-debug.apk` |

The SHA-256 value is calculated and reported by the build host from the actual APK bytes. It can be used to verify the artifact if the local file is retained.

## Execution record

The command was run from the local repository root with Java 21 and the Android SDK environment configured, plus these Termux-native verifier overrides:

- `QX_ANDROID_AAPT2=$PREFIX/bin/aapt2`
- `QX_ANDROID_APKSIGNER=$PREFIX/bin/apksigner`
- `QX_ANDROID_ZIPALIGN=$PREFIX/bin/zipalign`

Entry point:

```bash
node engine/qx-core/scripts/android-build-host-smoke.mjs
```

The full command and environment were executed by the owner in Termux. The recorded JSON result reported `status: completed`, all five phases, the APK path/size/digest, both verification flags as true, AGP 9.5.3, Gradle 9.9.4, Java major 21, and `system-gradle`.

## Scope and limitations

This certificate records **a successful real local Android build and APK package verification**. It does not claim more than the observed result:

- The APK is the generated smoke demonstration project, not the ALI-QX production phone application.
- It is a Debug APK, not production/release-signed.
- The lifecycle phase named `run` is not proof of installation or launch by Android.
- Installation and on-device launch of this exact APK were not performed in this verification.
- The local smoke output did not capture the repository source commit SHA; this certificate does not claim a source-revision binding.
- The APK binary itself was not uploaded to GitHub by this record. Its local path, size, and SHA-256 are preserved here.
- This is a repository evidence record, not a third-party accreditation or a cryptographically signed certificate.

## Acceptance decision

**PASS:** the ALI-QX Android Build Host successfully built a generated Android demonstration project on Termux with the pinned Java 21 / Gradle 9.9.4 / AGP 9.5.3 toolchain, and the resulting APK passed signature and ZIP-alignment verification.

**Still separate/unverified:** production ALI-QX app packaging, release signing, installation/launch of this exact smoke APK, and full product/device acceptance.

Related specification: [QX/spec/ANDROID-BUILD-HOST.md](../QX/spec/ANDROID-BUILD-HOST.md)  
Project work log: [docs/ALI-QX-ANDROID-APP-WORKLOG.md](ALI-QX-ANDROID-APP-WORKLOG.md)
