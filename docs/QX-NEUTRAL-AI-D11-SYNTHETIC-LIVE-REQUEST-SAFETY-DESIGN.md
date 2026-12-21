# ALI-QX — D11 First Synthetic Live-Request Safety Design

**Date:** 2026-12-21  
**Repository:** `alisrm73/ALI-QX`  
**Base branch:** `main`  
**Design baseline:** `16190ef784a6b107cf14bf7d6d053fd8b10fef87`  
**Status:** OWNER APPROVED — D11-A/B offline implementation only. D11-C live activation remains separately gated and unauthorized.

## 1. Purpose and strict scope

D11 defines the safety conditions for a possible first, isolated synthetic request to one optional provider. The first candidate remains Groq GPT-OSS 120B only as a replaceable test candidate; QX remains provider-neutral and local-first.

This document is a design proposal only. It does not activate a provider, register a production provider, enter or validate a credential, add Android INTERNET permission, perform DNS/TLS/network activity, or authorize sending any data. Any implementation slice and any live request require separate explicit owner approval.

## 2. Verified baseline and open blockers

The D10 closeout commit is `16190ef784a6b107cf14bf7d6d053fd8b10fef87`. The current app is local-only:

- MainActivity uses the local-only coordinator.
- Production composition injects neither a broker nor a consent authorizer.
- Android manifest has no INTERNET permission.
- No provider is registered or active.
- No real API key or provider request has been used.

Current transport source review found two limitations that must be addressed or explicitly bounded before a live request:

1. `AndroidProviderHttpTransport` applies connect/read timeouts and checks the monotonic deadline around I/O, but its `outputStream.write(body)` and `flush()` calls can block within the call. `HttpsURLConnection` exposes connect/read timeouts, not a dedicated write-timeout setter.
2. The Authorization header is built as an immutable Kotlin `String`. JVM immutable strings cannot be reliably zeroized. The implementation must minimize copies and lifetime and must not claim guaranteed erasure.

The Android API reference documents connect and read timeouts and the output stream separately; it does not expose a write-timeout property. This is why a request deadline check before a blocking write is insufficient by itself.

## 3. Non-negotiable invariants

1. QX Core, MCP and Termux never receive provider credentials or perform provider HTTPS calls.
2. The provider remains optional, replaceable and non-authoritative; no Groq-specific branch is added to QX Core or shared conversation semantics.
3. Local-only mode remains the default and continues to work without INTERNET permission or credentials.
4. The first trial is a separate one-shot test surface, not normal assistant chat.
5. The outbound payload is one fixed synthetic prompt only. No chat history, prior messages, project names/files, tool results, attachments, clipboard contents, account data or personal data may be included.
6. No retroactive sending, automatic retries, automatic fallback, streaming, tools/function calls, batch processing or background requests.
7. Consent is explicit, request-scoped and bound to the exact immutable provider, model, destination, prompt bytes, request limits and digest.
8. Credential lookup occurs only after consent. Credential material stays inside the Android process and is never placed in an Intent, saved state, preferences, logs, analytics, crash reports, conversation storage, MCP envelope or QX Core.
9. Any denial, timeout, cancellation, lifecycle loss, stale request, invalid configuration, missing credential, quota ambiguity or transport error fails closed.
10. No paid plan, payment method, upgrade, top-up, new dependency or paid quota is allowed.
11. No provider becomes active for ordinary chat as a result of a successful synthetic test.
12. Provider removal deletes only its provider-scoped metadata/credential; shared broker, transport, local conversations and other providers remain intact.

## 4. Proposed D11 slices

### D11-A — offline transport and credential-lifetime hardening

No real network access. Use fake connections, fake clocks, fake cancellation and fake credential stores only.

**Request deadline and write cancellation proposal**

- Keep the existing 120-second upper request lifetime and existing bounded request body.
- Write the request body in small bounded chunks (proposed maximum 4 KiB per write), checking cancellation and remaining monotonic deadline before and after each chunk.
- Register one request-scoped watchdog before opening/using the connection. On cancellation or deadline expiry, it must mark the request terminal and call `disconnect()` on the active connection.
- Ensure the watchdog is always cancelled and joined/released in `finally`; no timer/thread is left behind.
- Ensure all connect, write, response-code and read phases share one monotonic deadline; do not reset the deadline per phase.
- A timeout or cancellation must not be translated into a generic retryable error. No retry is performed.
- Add deterministic tests for a blocked/failing write fake, cancellation during a write, deadline expiry during a write, connection disconnect, no response parsing after timeout, and no late conversation append.

**Important limitation:** fake tests can verify control flow but cannot prove that every Android TLS/socket implementation interrupts a blocked write when `disconnect()` is called. If the behavior cannot be demonstrated on the supported physical Android environment using a local controlled test endpoint, the live request remains blocked. Do not claim a hard write-time bound based only on chunking or a watchdog.

**Credential lifetime proposal**

- Keep credential loading after the consent grant only.
- Do not store plaintext credential in a long-lived field, provider descriptor, request envelope, UI state or persisted object.
- Keep the immutable header String's scope as narrow as the current HTTP API permits; avoid logging, formatting, copying, retaining or including it in exception messages.
- Clear any mutable byte/character buffers in `finally` and release request references promptly.
- Document explicitly that the header String itself cannot be reliably zeroized; do not claim otherwise.
- Add tests proving denial does not load a credential and that no credential value appears in logs/errors/serialized request data.

### D11-B — one-shot synthetic trial gate (still offline until separately approved)

- Add a dedicated test-only action, separate from normal chat send.
- Use one fixed, reviewed, synthetic Arabic prompt with no personal or project context. Proposed example: `اكتب جملة عربية قصيرة تشرح معنى الطاقة المتجددة.`
- The request must contain exactly one user message and no previous assistant/user messages.
- Display the exact provider, model, endpoint identity (host/path), prompt, response cap, timeout, and privacy/cost disclosure before consent.
- Require a second explicit action after the consent preview; closing or navigating away cancels the request.
- Permit at most one outbound attempt for the trial. No automatic retry after timeout, 429, network ambiguity or server error. A retry requires a new owner decision and fresh consent.
- Bound the request body to the existing 128 KiB maximum, but set a much smaller fixed trial prompt cap (proposed 512 UTF-8 bytes).
- Bound the response to 16 KiB for this trial. If the provider API supports a documented output-token limit for the selected model, set a conservative limit (proposed 256 tokens); local byte limits remain mandatory even if the provider ignores that field.
- Do not persist the synthetic trial as a conversation message or feed it to the assistant runtime. Show the result only in a clearly marked trial result view; do not reuse it as context for later chat.
- No streaming, tool calls, attachments, search results, project context, or model reasoning fields. The Groq GPT-OSS descriptor must keep reasoning disabled and tool choice disabled, with no tools array.
- No automatic fallback to OpenRouter or any other provider.

### D11-C — live request is a separate approval gate

Even after D11-A/B implementation and offline tests pass, no live request is allowed until the owner separately approves all of the following:

1. Enable the narrowly scoped Android INTERNET permission and any required network configuration.
2. Confirm in the authenticated provider console that the account is actually on Free tier, has no payment method/paid upgrade, and show the exact current model-specific quota and remaining limits.
3. Reconfirm the account-level ZDR state immediately before the request. Prior screenshots are historical evidence, not current verification. If ZDR or account tier cannot be verified, do not send.
4. Confirm the exact trusted endpoint, model availability, model request fields and response schema from current official documentation.
5. Review the final consent screen and exact synthetic prompt.
6. Confirm the one-shot request cap and no-retry behavior.
7. Approve the specific live request explicitly. Approval of D11 design or offline implementation is not approval for this gate.

## 5. Cost, quota and privacy safeguards

- Groq's current public Free Plan table lists `openai/gpt-oss-120b` and `openai/gpt-oss-20b` at 10 RPM, 100 RPD, 8,000 TPM and 200,000 TPD as base limits. The authenticated organization Limits page is authoritative and may differ.
- The app-side one-shot cap is a safety limit, not a substitute for checking the provider account's actual quota.
- Never add a payment method, upgrade to Developer, buy credits, enable paid features or rely on a trial credit.
- Do not retry 429 or ambiguous network failures automatically; stop and report a bounded local error.
- Groq documents default non-retention of inference content with possible temporary reliability/abuse logging unless ZDR applies; usage metadata remains. Account-level ZDR must be checked directly immediately before any live request.
- No personal or project content is permitted in the first trial even if ZDR is enabled.

Official references reviewed 2026-12-21:
- Android URLConnection API: https://developer.android.com/reference/java/net/URLConnection
- Android HttpsURLConnection API: https://developer.android.com/reference/javax/net/ssl/HttpsURLConnection
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Groq data controls: https://console.groq.com/docs/your-data
- Groq billing FAQ: https://console.groq.com/docs/billing-faqs
- Groq GPT-OSS model documentation: https://console.groq.com/docs/model/openai/gpt-oss-120b

## 6. Required offline acceptance tests

D11-A/B implementation may be considered ready for owner review only when all applicable tests pass on the exact final commit:

- local-only mode performs no credential read and no transport call;
- consent denial/dismissal/lifecycle cancellation happens before credential load;
- consent digest binds the exact provider/model/endpoint/prompt/limits;
- modified prompt, endpoint, model or limits invalidate consent;
- request contains exactly one synthetic user message and no history/tool/file data;
- request and response UTF-8 byte caps are enforced;
- connect, write, response-code and read phases obey the same monotonic deadline;
- cancellation/deadline during write closes the connection and prevents response parsing;
- late callbacks/results cannot update UI or append to chat;
- no automatic retry/fallback on any failure;
- provider response is strict JSON, one assistant text result, no tool calls/reasoning leakage, exact model identity, bounded bytes and strict UTF-8;
- credential does not appear in logs, errors, persistence, intents or protocol envelopes;
- immutable header String limitation is documented without claiming zeroization;
- successful fake trial output is isolated from chat history and assistant context;
- provider candidate removal cancels pending work and preserves shared state;
- all existing Android, QX Core and Web Persistence validations pass.

A passing JVM/CI suite is necessary but not sufficient for live use. Physical-device Keystore and local controlled transport behavior must be separately assessed before the live gate.

## 7. Explicit exclusions

D11 design does not authorize implementation, INTERNET permission, DNS/TLS/network access, real credential entry/use, live Groq/OpenRouter calls, normal-chat provider activation, account setting changes, payment details, paid services/dependencies/quota, automatic failover, sending chat history, QX Core/MCP/Termux provider networking, APK packaging/signing/install, W3 or Netlify changes.

## 8. Owner review requested

Please review this design as a proposal. The requested decision is limited to whether D11-A/B may be implemented offline with fake-only tests. A yes decision does **not** authorize D11-C, INTERNET permission, real credentials, account changes, or any live request.


## 9. D11-A/B offline implementation and verification (2026-12-21)

**Owner approval:** D11-A/B approved for offline implementation and fake-only validation. No approval was given for D11-C.

**Implementation commits on `main`:**
- `4e054089f7bc1dd68d885bb88056a12e04c8c970` — initial D11 transport/credential/trial-gate implementation.
- `91dfe6013686ee420f6d62957be48092801b2b78` — migrate existing broker fixtures to mutable credential buffers.
- `c56a98d9a044953537c4ddf0ef8dd3c46ef5c67b` — compiler correction for watchdog imports and explicit mutable-character decoding.

**Implemented:**
- A request-scoped scheduled watchdog shares the monotonic request deadline, cancels the request and disconnects the active connection on deadline expiry. Request writes are split into at most 4 KiB chunks with cancellation/deadline checks before and after each chunk and after flush.
- Timeout is preserved as a timeout through the broker instead of being collapsed into a generic transport failure. Cancellation during a write is preserved as cancellation.
- Credential loading for the broker now returns a mutable `CharArray`; decrypted plaintext bytes and decoder backing characters are cleared, and the broker clears the request credential array in `finally`. The legacy String accessor remains for compatibility but the broker factory now uses `loadChars`.
- The HTTP Authorization header still requires an immutable String inside `HttpsURLConnection`. Its lifetime is kept to the header-setting operation; guaranteed zeroization of that String is **not** claimed.
- Consent review now includes the exact endpoint identity when present, and that endpoint identity is included in the proposal digest.
- Added `AndroidSyntheticProviderTrialGate`: fixed Groq candidate/model/endpoint, one fixed synthetic Arabic user message, 512-byte prompt cap, 30-second timeout, 16 KiB response cap, random canonical 43-character request ID, exact-preview comparison, digest binding and one-shot confirmation. The gate itself has no broker, credential, transport, persistence, UI or network dependency; it only creates a proposal.
- The trial gate is not wired to MainActivity or ordinary chat. No production action or provider activation was added. The existing consent presenter renders the endpoint identity when a proposal includes it. No provider response is stored in chat history.

**Validation:**
- Initial Android Workbench runs `50837070063` and `50837327821` failed during Kotlin compilation because the new watchdog imports were missing. The imports and decoder handling were corrected in `c56a98d9`; assertions were not weakened.
- Final Android Workbench run `50837510658`: **SUCCESS**. Android host compilation passed without APK packaging. Inspected JUnit artifact `17452469077`: **20 suites, 214 tests, 0 failures, 0 errors, 0 skipped**.
- New synthetic trial gate tests: 5/5. HTTP transport tests: 14/14, including blocked-write timeout/disconnect and cancellation-during-write. Credential store tests: 11/11, including mutable load buffer.
- Web Persistence run `50837510755`: **SUCCESS**, 55/55.
- All implementation commits are directly on `main`; no merge was required.

**Known limits before any live request:**
- Fake blocked-write tests prove the watchdog calls disconnect and that the fake write returns; they do not prove every physical Android TLS/socket implementation interrupts a blocked write. A local controlled physical-device transport test remains required before D11-C.
- The immutable Authorization header String cannot be reliably zeroized.
- The local 16 KiB response cap is enforced; no provider-specific output-token field was added in this offline slice. Confirm current Groq API support and decide the token cap during the separate D11-C review.
- The preview gate is internal and has no MainActivity UI entry point. This is intentional for the offline-only scope; it cannot send anything by itself.

**Not performed:** no INTERNET permission, DNS/TLS/network activity, real Groq/OpenRouter request, real credential entry/use, provider registration/activation, account/ZDR/quota/billing change, paid service/dependency/quota, APK packaging/signing/install, physical-device test, W3 or Netlify change.

**Status:** D11-A/B offline implementation and CI validation are complete. D11-C remains blocked pending separate owner approval and the listed privacy, quota, endpoint, physical-device and consent reviews.
