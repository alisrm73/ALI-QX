# ALI-QX — W6 Release Signing, Provenance, and Distribution

**Record date:** 2026-12-10  
**Implementation branch:** \`feat/phase-9-mcp-deadlines-cancellation\`  
**Status:** RELEASE PIPELINE IMPLEMENTED AS A GATED CANDIDATE — REAL SIGNING AND PUBLICATION NOT RUN

## 1. Release deliverables and channels

The initial release candidate contains:
- Android APK for direct installation.
- Android App Bundle (AAB) for a future Google Play submission.
- SPDX JSON SBOM generated from the QX Studio source/dependency tree.
- Committed Flutter dependency lockfile.
- Release manifest containing source commit, version, toolchain, file sizes, and SHA-256 digests.
- SHA-256 checksum list and a detached Cosign signature over that list.
- Android APK/AAB signing-verification transcripts and the Cosign public key.

The workflow supports **GitHub Releases as a draft-only distribution channel**. It does not publish to Google Play, another app store, an external download host, or a public website. A GitHub draft release remains unpublished until the owner explicitly publishes it in GitHub.

The AAB is a prepared store-upload artifact only. Google Play registration, Play App Signing enrollment, listing metadata, policy declarations, internal testing track, staged rollout, and Play Console upload remain outside the implemented workflow.

## 2. Implemented release pipeline

Workflow: \`.github/workflows/qx-studio-signed-release.yml\`

- Manual dispatch only; build job accepts only \`main\`.
- Explicit version name, positive Android version code, and matching \`vX.Y.Z\` release tag.
- Refuses to reuse an existing tag.
- Pinned Flutter toolchain 3.50.2, Java 21, and Node 22.
- Regenerates Android platform files using the repository preparation script.
- Requires a committed \`applications/qx-studio/pubspec.lock\`; if absent, resolves dependencies once, uploads the generated lockfile as a 7-day bootstrap artifact, and stops before signing/building. The lockfile must be reviewed and committed before a release retry.
- Runs MCP tests, Flutter analysis, Flutter tests, and release-tool unit tests.
- Configures Gradle signing from environment variables. Keystore bytes and passwords are not written into Gradle files or source.
- Builds both APK and AAB in release mode.
- Verifies APK v2 signature and AAB JAR signature against the owner-declared SHA-256 certificate fingerprint.
- Generates SPDX JSON SBOM, release manifest, and SHA-256 checksums.
- Signs the checksum list using an owner-controlled Cosign key, then verifies that signature before packaging.
- Uploads the signed release bundle as a 90-day Actions artifact.
- Optional GitHub Release job is gated by both the manual \`create_draft_release=true\` dispatch input and repository variable \`QX_RELEASE_GATE_ENABLED=true\`. It creates a draft only, never publishes a public release automatically.

## 3. Required owner-managed configuration

No key or credential has been created, requested, or committed by this implementation.

### GitHub Actions secrets

| Secret | Purpose |
|---|---|
| \`QX_ANDROID_KEYSTORE_BASE64\` | Base64-encoded Android upload/release keystore |
| \`QX_ANDROID_KEY_ALIAS\` | Alias inside the keystore |
| \`QX_ANDROID_STORE_PASSWORD\` | Keystore password |
| \`QX_ANDROID_KEY_PASSWORD\` | Key password |
| \`QX_RELEASE_COSIGN_PRIVATE_KEY\` | Encrypted Cosign private key in PEM form |
| \`QX_RELEASE_COSIGN_PASSWORD\` | Cosign private-key passphrase |

### Repository variables

| Variable | Purpose |
|---|---|
| \`QX_ANDROID_CERT_SHA256\` | Expected 64-hex SHA-256 fingerprint of the Android signing certificate |
| \`QX_RELEASE_COSIGN_PUBLIC_KEY\` | Matching Cosign public key in PEM form |
| \`QX_RELEASE_GATE_ENABLED\` | Must be the literal \`true\` before the draft-release job is eligible |

The Android certificate fingerprint must be independently obtained from the owner-approved keystore, not copied from an unverified build log. The Cosign public key must be derived from and match the owner-controlled private key. Store passwords, keystore bytes, and the Cosign private key must never be placed in repository variables, source files, workflow inputs, or chat.

The \`production-release\` GitHub Environment is referenced by the draft-release job. Configure its protection rules and reviewers if the repository plan/settings support them. The manual dispatch flag and repository gate variable are additional owner-controlled gates; they are not a substitute for an independent reviewer.

## 4. Important repository/account limitation: provenance attestations

The repository is private. GitHub's current artifact-attestation documentation states that attestations are available for private/internal repositories only with GitHub Enterprise Cloud; Free/Pro/Team plans support them for public repositories. Therefore this workflow does **not** claim to create GitHub Artifact Attestations or SLSA provenance.

Instead, the candidate pipeline signs its release checksum manifest with an owner-managed Cosign key and includes the public key for independent offline verification. This proves that the checksum list was signed by the corresponding key; it does not, by itself, provide GitHub-hosted OIDC provenance or prove the build runner's identity. A move to GitHub artifact attestations requires an eligible repository visibility/plan arrangement and a separately reviewed change.

## 5. Current blockers and NOT RUN items

| Item | Status | Reason |
|---|---|---|
| Flutter dependency lockfile | **BLOCKED** | No committed \`applications/qx-studio/pubspec.lock\` exists in the inspected branch. The workflow has a bootstrap-artifact path but release remains blocked until the lockfile is reviewed and committed. |
| Android signing identity | **NOT CONFIGURED** | No owner-provided keystore, alias, passwords, or verified certificate fingerprint. |
| Cosign release signature | **NOT CONFIGURED** | No owner-controlled Cosign keypair/public-key variable or passphrase configured. |
| Signed APK/AAB build | **NOT RUN** | Requires the lockfile and owner-managed signing configuration. |
| SBOM and release manifest | **NOT RUN** | Generated only after the successful signed build. |
| GitHub Release draft | **NOT RUN** | Requires successful signed bundle, explicit dispatch input, and release gate variable. |
| Public GitHub publication | **NOT RUN** | Draft publication is deliberately manual. |
| Google Play publishing | **NOT IMPLEMENTED / NOT RUN** | No Play Console account, app registration, signing enrollment, listing, or rollout configuration. |
| Post-publication read-back | **NOT RUN** | No release has been published. |
| Rollback/revocation rehearsal | **NOT RUN** | Requires a release identity and distribution channel. |

## 6. Existing release-policy issue requiring review

The current Android preparation script sets \`android:allowBackup="true"\` and excludes the Flutter secure-storage shared-preferences file from backup. This does not establish that all project/workspace metadata is safe to back up. Before public distribution, the owner must decide whether application backup should remain enabled with a complete data-classification/backup policy or be disabled. This pipeline does not silently change that product behavior.

## 7. Verification and publication procedure

1. Review and commit the generated \`pubspec.lock\` from the bootstrap artifact.
2. Provision the Android signing keystore and Cosign keypair outside the repository; verify the public fingerprints independently.
3. Add the named Actions secrets and repository variables.
4. Configure the \`production-release\` Environment protections where available.
5. Review the Android backup policy and select the intended public distribution channel.
6. Run the signed-release workflow on \`main\` with a new version/tag and \`create_draft_release=false\`; inspect APK/AAB signatures, SBOM, manifest, checksum list, and Cosign verification.
7. Only after that review, run again with \`create_draft_release=true\` and \`QX_RELEASE_GATE_ENABLED=true\` to create a GitHub Release draft.
8. Owner reviews and publishes the draft manually. After publication, download the assets from the release page and independently verify \`SHA256SUMS\`, \`SHA256SUMS.sig\`, APK/AAB signatures, and installation/update behavior.
9. Record the published URL, tag, source SHA, artifact hashes, signing fingerprints, and rollback/revocation decision in the release record.

## 8. Acceptance boundary

W6 is **not closed** by adding this workflow. It can move to:
- **BUILD VERIFIED** only after a real signed APK/AAB build and independent signature/hash checks.
- **DRAFT DISTRIBUTION VERIFIED** only after a GitHub draft is created and its assets are read back.
- **PUBLISHED DISTRIBUTION VERIFIED** only after the owner publishes the selected channel and the downloaded artifacts pass independent verification.

No key generation, signing, release creation, public publication, store upload, or account setting change was performed by this branch implementation.
