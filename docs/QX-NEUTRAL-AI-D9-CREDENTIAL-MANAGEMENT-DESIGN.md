# ALI-QX — D9 Local Provider Credential Management

**Date:** 2026-12-21  
**Branch:** `main`  
**Status:** Implementation committed; automated validation pending.

## 1. Owner-approved scope

D9 implements local-only credential entry and lifecycle for an already configured provider candidate:
- masked API-key input;
- save and replace through the existing Android Keystore AES-256-GCM credential store;
- show only whether a bounded encrypted credential file exists, never decrypting it for display;
- delete only the selected provider's credential;
- clear the editable input and mutable character buffers on success, failure, and dialog dismissal;
- fake/in-memory tests for ciphertext-only persistence, bounds, replacement, deletion, and buffer clearing.

## 2. Security boundaries

- The UI passes a mutable `CharArray` to the credential store; the store consumes and clears that array on every exit path.
- UTF-8 plaintext bytes are bounded to 8 KiB and cleared after encryption or failure.
- The encrypted file remains app-private; AES-256-GCM uses a non-exportable Android Keystore key and provider-bound AAD.
- Credential save does not read the key back, log it, add it to conversation history, or send it to Termux, MCP, QX Core, or any provider.
- The input is masked and disabled for autofill; the field is cleared after save/failure and whenever the dialog closes.
- Credential status is metadata-only: a bounded encrypted-file presence check; no decryption or secret display.
- Deletion is provider-scoped and does not change chat history or other providers' credentials.

## 3. Explicit exclusions

D9 does not register or activate a provider, choose an active provider, construct/invoke transport, grant Android INTERNET permission, perform DNS/network activity, validate a key against a remote service, change account privacy/quota settings, or send any request. No real API key is entered as part of implementation or tests.

No dependency, paid service, quota, APK packaging/signing/install, W3, Netlify, Termux/MCP runtime, or QX Core changes are included.

## 4. Implementation files

- `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderCredentialStore.kt`
  - adds a consuming `CharArray` save API, clears the mutable input and UTF-8 byte buffer, and adds a bounded metadata-only `hasCredential` check.
- `applications/ali-qx-android/app/src/main/java/com/ali/qx/AndroidProviderSettingsDialog.kt`
  - adds masked save/replace/delete UI, provider-scoped credential status, and input clearing on dismissal.
- `applications/ali-qx-android/app/src/test/java/com/ali/qx/AndroidProviderCredentialStoreTest.kt`
  - tests mutable-buffer clearing, ciphertext-only persistence, bounded input rejection, and credential lifecycle.

## 5. Validation gate

Automated Android host compilation and unit tests must pass on the final source revision before D9 can be declared closed. CI/JVM tests do not prove physical-device Keystore/TEE behavior or device UI behavior. No APK is packaged or installed by this phase.


## 6. Final validation and closeout — 2026-12-21

- Android Workbench run `50807802612`: SUCCESS; Android host compilation completed without APK packaging.
- Android XML artifact `17440407006`: 18 suites, **196 tests, 0 failures, 0 errors, 0 skipped**. D9 credential store tests 10/10; atomic-move test 1/1.
- Web Persistence run `50807802692`: SUCCESS; QX Core 762/762 and ALI-QX Web Persistence 55/55, with zero test failures.
- Static web build passed but emitted duplicate-object-key warnings in the existing `applications/ali-qx-web/src/app.js`; unrelated to D9 and unchanged.
- D9 implementation and automated validation are closed. No provider activation, real key, network permission/request, APK, or installation occurred.
- Physical-device Keystore/TEE and UI behavior remain unverified and are explicitly outside this CI closeout.
