# W6 Owner Direction — Personal Signing Identity

**Date:** 2026-12-10  
**Branch:** `feat/phase-9-mcp-deadlines-cancellation`

## Owner decision

The owner explicitly rejected creating or activating a personal, persistent Android signing identity.

Effective direction:

- Do not generate a personal PKCS#12 keystore for the owner.
- Do not generate or request a keystore password for the owner.
- Do not run `tool/ensure_personal_release_signing.py` on the owner's device.
- Do not run `tool/build_personal_release.sh` on the owner's device.
- Do not create, upload, publish, or distribute a production APK/AAB under an assumed personal signing identity.
- Do not interpret Android signing material as an app account, email address, or login credential.

No claim is made that an owner key or owner password exists. Earlier CI helper tests and a smoke build used disposable temporary keys only; they were not the owner's signing identity. That personal-path smoke job has since been removed.

## W6 handling

The local personal-signing route is withdrawn from the active execution plan. The personal key-generation helper, personal APK build script, dedicated tests, and CI smoke job that invoked them were removed from this branch after the owner's cancellation.

The hosted release workflow also remains unrun. It requires an explicitly selected signing arrangement and owner-controlled signing material. No secrets, repository variables, release tags, or publishing gates are being provisioned by this decision.

The following remain separate and may continue to be validated without creating an owner signing identity:

- Flutter lockfile integrity and reproducible dependency resolution.
- Android project preparation and manifest policy checks.
- Release manifest and checksum generation logic.
- SBOM generation and dependency-coverage review.
- Workflow syntax, least-privilege permissions, artifact handling, and provenance configuration.
- CI tests that use disposable test keys only.

## Acceptance status

| Item | Status |
|---|---|
| Owner personal signing identity | **CANCELLED — DO NOT CREATE** |
| Owner signing password | **CANCELLED — DO NOT CREATE** |
| Personal Release APK on owner device | **NOT RUN** |
| Hosted signed APK/AAB | **NOT RUN** |
| SBOM/provenance production release run | **NOT RUN** |
| Draft or public release | **NOT RUN** |
| Remaining non-signing W6 engineering checks | **CONTINUE** |

A future Android installation/update route must be selected explicitly before any real release signing or distribution. This note does not authorize a debug-key, hosted-key, Play App Signing, or other alternative by implication.
