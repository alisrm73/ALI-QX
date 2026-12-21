# ALI-QX — Provider Settings and Local Management

**Date:** 2026-12-21  
**Branch:** `main`  
**Status:** Local-only provider settings implementation; automated validation passed; D8 closed.

## 1. Owner-approved scope

The owner approved the revised local-only provider-management design after review. This slice may implement:
- strict atomic replacement for encrypted provider credential files, with no non-atomic fallback;
- provider-neutral local configuration metadata;
- an in-app trusted provider catalog and model allow-lists;
- add, inspect, and remove local provider configurations;
- provider-scoped credential deletion when a provider configuration is explicitly removed;
- fake/in-memory tests for catalog validation, persistence, isolation, and fail-closed behavior.

## 2. Hard boundaries

This slice does **not**:
- collect, enter, display, or save a real API key;
- register a provider with the runtime or select/activate one;
- construct or inject a production provider transport;
- grant Android INTERNET permission or perform DNS/network activity;
- send a request to Groq, OpenRouter, or any other service;
- change WebView CSP, Termux/MCP, QX Core, Netlify, W3, dependencies, paid services, or quotas;
- build, sign, install, or publish an APK.

Groq remains an optional candidate only. Its exact account Free tier and model quota are still unverified. OpenRouter remains a future replacement candidate, not an installed/active entry.

## 3. Settings data model

- Persist only provider ID and model ID.
- Never persist endpoint URLs from preferences; endpoint and model allow-lists are supplied by the trusted in-app catalog.
- Enforce a schema version, an eight-provider cap, a 16 KiB total metadata cap, unique provider IDs, and strict rejection of unknown providers/models/fields.
- Use app-private SharedPreferences with synchronous commit and explicit error handling.
- Settings are metadata only; they do not enable a provider or trigger a request.

The first trusted catalog entry is Groq with the two previously reviewed GPT-OSS model IDs. The catalog type is provider-neutral so another provider can be added later only after its endpoint, privacy, model, and free-tier review.

## 4. UI behavior

The assistant screen exposes a provider settings dialog:
- add a candidate from the trusted catalog;
- choose only a catalog-allowlisted model;
- view its local-only/inactive state and trusted endpoint;
- remove only that provider's local settings and its matching encrypted credential, if one exists.

There is no API-key input field, active-provider switch, test-connection action, or network action.

## 5. Credential file atomicity

Credential replacement uses only `ATOMIC_MOVE` with `REPLACE_EXISTING`. If the filesystem cannot guarantee atomic replacement, saving fails closed. There is no ordinary-move fallback. The prior credential remains authoritative, and the temporary file is cleaned up.

A test seam allows the unsupported-atomic-move condition to be exercised without touching a real Android Keystore or network.

## 6. Validation and remaining gate

Final source revision `6a5bb61c16f3c737897b1d0a1c6af76c25cc9658` passed Android Workbench run `50801985932` (run #515): Android host compilation succeeded without APK packaging, and the uploaded JUnit XML artifact `17437024526` reports **194 tests, 0 failures, 0 errors, 0 skipped** across 18 suites. The new atomic-move regression passed 1/1 and provider-settings store tests passed 5/5. Web Persistence run `50801985997` also completed successfully.

This is CI/JVM validation only. It does not prove physical-device Keystore/TEE behavior or device UI behavior; neither was tested in this slice. No APK was packaged, signed, installed, or published.

A later real credential-entry or provider-activation phase still requires separate owner approval after the account Free-tier/model limits and privacy controls are re-verified. A live request and INTERNET permission remain a separate gate.
