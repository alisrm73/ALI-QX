# Phase 6 — Real Android/APK Delivery Export Verification

**Date:** 2026-12-09  
**Repository:** `alisrm73/ALI-QX`  
**Scope:** PH6-GAP-02 real-destination Android/APK delivery export and read-back evidence  
**Evidence source:** User-executed Termux build, verification, test, delivery, and export runs

## 1. Result

**Android/APK local export: VERIFIED.** A real Debug APK was produced through the approved Android project and build-adapter path, verified, staged as an explicitly typed `android-apk` artifact, tested, included in a ready delivery package, exported to the user-designated create-only destination, and read back for independent verification.

This closes the real-destination Android/APK export evidence item for the demonstrated project. It does not close the overall Phase 6 exit gate or establish a production/release APK.

## 2. Approved project and build provenance

- Project ID: `phase6-android-real-demo`
- Target: `android`
- Project revision: `1`
- Project digest: `sha256:4e7b270d35cad3ec4a160eeca0ddefa10bf9343bcd37bbfbcdbb394331c3449e`
- Runtime: OpenJDK 21.
- Gradle: `9.9.2`.
- Android adapter phases completed: `compile`, `build`, `run`, `package`, `version`.
- Gradle task: `assembleDebug`; user-reported result: `BUILD SUCCESSFUL`.

The adapter uses host-provided project-writing and APK-build callbacks. The APK was produced by the real local Gradle build, not by the mock APK callback used in the existing adapter integration fixture.

## 3. Generated Android project comparison

A separate local comparison recreated the approved project and regenerated the Android project files, then compared those generated outputs with the files in the retained Android build directory.

**Result: 9 passed, 0 failed, 9 total.**

| Generated file | SHA-256 |
|---|---|
| `settings.gradle.kts` | `ae1d9eee1e2db4e482050f8cbed41ae96367a2bbddaae497339884612c8cc643` |
| `build.gradle.kts` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `gradle.properties` | `fa078c27c9e4bde28a029d673875b028884505efa436b68cf60e1ac0be5b679b` |
| `app/build.gradle.kts` | `5708aaf553f871c12c9b7246e35864cdd6699287330266e97f9c05ab8677432c` |
| `app/src/main/AndroidManifest.xml` | `84d7fc959392d2d3328faef0b151c9f6e487a57ff8b57b10698a069cb6ef7ce6` |
| `app/src/main/java/com/aliqx/generated/p17249444b7/MainActivity.kt` | `801a34c1b5f2b494f4dfcb924a6700eee0a9a8511c7438be396689660ac7892c` |
| `app/src/main/assets/www/index.html` | `624d59cf4c8ccde76d536711ce84a11dfcd5c0b546e58c204739dd456919c1b7` |
| `app/src/main/assets/www/styles.css` | `d8b25bd71e6d3a81aaeb0fa070143021d62b119b19fc622342f9523d813693ad` |
| `app/src/main/assets/www/app.js` | `95819c3adb265f7c2d8c02893df2f023f45cd79e9eeb17e1405b763cf13830b1` |

This comparison demonstrates that all nine retained generated project files matched the output regenerated from the approved project digest. It does not claim a separate cryptographic proof of every byte-to-APK build input beyond the recorded build directory, APK digest, and verification outputs.

## 4. APK integrity and signature checks

- APK size: `1,371,340` bytes.
- APK SHA-256: `sha256:e47c3f855ec68005d5ef5aed3770de6da21115e28a7840900f7d2e71ba28e0c2`.
- `apksigner verify --verbose`: **PASSED**.
- APK Signature Scheme v2: `true`.
- Number of signers: `1`.
- `unzip -t`: no errors detected in compressed data.
- `AndroidManifest.xml`: present in archive.

The signature is a **Debug signature**. No release keystore or release-signing claim is involved.

## 5. APK test and delivery artifact

The existing APK was staged into a temporary delivery workspace as `app-debug.apk`. The delivery manifest explicitly declared:

| Field | Value |
|---|---|
| Artifact ID | `android-apk` |
| Artifact type | `android-apk` |
| Artifact version | `1.0.0` |
| Source digest | `sha256:e47c3f855ec68005d5ef5aed3770de6da21115e28a7840900f7d2e71ba28e0c2` |

The focused `ANDROID-APK-VERIFY` test checked the staged APK digest, signature verification, and Manifest presence.

| Stage | Reported result |
|---|---|
| Focused APK test report | `passed` |
| Delivery report | `ready` |
| Export receipt | `exported` |
| Read-back | `PASSED` |

## 6. Real destination and export receipt

**Destination:**

`/data/data/com.termux/files/home/ALI-QX-Delivery/android-apk-package.json`

The user-executed script checked that the destination did not exist before export. The export used the exact create-only permission contract. No pre-existing destination was overwritten.

| Receipt field | Value |
|---|---|
| Receipt schema version | `1.0.0` |
| Receipt status | `exported` |
| Project ID | `phase6-android-real-demo` |
| Project revision | `1` |
| Project digest | `sha256:4e7b270d35cad3ec4a160eeca0ddefa10bf9343bcd37bbfbcdbb394331c3449e` |
| Build plan digest | `sha256:101c275eaa56d46a0428736edab5430e89a2e18ee23dc7cc1a2d890460123ce7` |
| Test report digest | `sha256:97062be1f7ec907bf3172bdb5b30d9b74ad006e0322c0ce843bdb0cfcdd63cd3` |
| Delivery report digest | `sha256:3177ea5e62bc3a48fb02edd931fc5fceadb790b591219e91dfba0e39c2d677d3` |
| Package digest | `sha256:1f6b8ab0b3a2baf08f44088c956d355dfaefe884574fd38b2b5dbbf660300a7f` |
| Exported size | `1,829,273` bytes |
| Export file digest | `sha256:dd048a4bddea51af48ae798f208859e69856779248b7bf13e1196bfe83cb6f2d` |

After export, the script reopened and parsed the JSON package and checked:
- The exported file digest against the export receipt.
- The embedded package digest against the delivery package digest.
- The project digest.
- The declared `android-apk` artifact type.
- The single packaged file and its embedded content digest against the APK SHA-256.

All checks passed: **`readBack: PASSED`**. The temporary continuation workspace was cleaned after verification.

## 7. Evidence boundaries

- This is a real local Debug APK build and local delivery export, not a release build.
- The Debug V2 signature was verified; release signing was not performed.
- No new device installation or launch test was performed during this export run.
- No browser interaction test, Android device field test, external publication, or deployment is claimed.
- The focused APK verification test is not a repository-wide test suite.
- No new GitHub Actions run is claimed for this user-executed Termux operation.
- No repository source or test files were changed by the local Android demonstration.
- The existing Web package at `$HOME/ALI-QX-Delivery/package.json` was not overwritten or modified by the Android export.

## 8. Phase 6 decision

**PH6-GAP-02 Android/APK real-destination export/read-back evidence: CLOSED for this demonstrated artifact.**

Together with `docs/PHASE-6-REAL-WEB-EXPORT-VERIFICATION.md`, the local evidence now covers both Web and Android/APK real-destination exports with distinct artifact identities.

**Phase 6 exit gate: CLOSED — PASS (2026-12-09).** The remaining acceptance-matrix review passed, the three focused suites completed 34/34 on the pinned source SHA, and the full repository test evidence on that same SHA is 817/817. See `docs/PHASE-6-DELIVERY-EXPORT-ENTRY-AUDIT.md`, Section 9. This closes Product Item 14's local delivery/export gate; it does not claim Release signing, publication, or deployment.
