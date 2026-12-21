# ALI-QX — D5 Free AI Provider Evaluation

**Date:** 2026-12-21  
**Status:** Research complete; candidate recommendation only. No provider selected or activated.

## 1. Scope and hard boundaries

This evaluation is limited to public documentation and source-level compatibility review. It does not authorize or perform account creation, provider selection, credential entry, provider registration, network requests from QX, Android INTERNET permission, production transport, APK packaging, or installation. No paid plan, payment method, top-up, or quota purchase is permitted.

QX remains provider-neutral. Any provider is optional and replaceable; local-only operation remains the default.

## 2. Current QX compatibility findings

Reviewed on `main`:

- `integrations/mcp-server/src/ai-provider.js` — blob SHA `e9d8c5a67128baf2a8f950ebc40e22a106b0f257`.
- `integrations/mcp-server/src/ai-provider-registry.js` — blob SHA `dbd3e4b6806706170fbae8f0e7bdf847ec3d4483`.
- `docs/QX-NEUTRAL-AI-PROVIDER-BRIDGE-SPEC.md` — blob SHA `f2a49ea03f69758f5c3d73456bc97c4aab0fe5d7`.

The existing Node adapter is OpenAI Chat Completions-compatible, accepts a configurable HTTPS base URL and model ID, and validates text-only assistant output. Groq documents `POST https://api.groq.com/openai/v1/chat/completions`; OpenRouter documents the OpenAI-compatible `/chat/completions` API. Thus both wire formats are compatible in principle with the adapter's URL shape.

**Critical architecture constraint:** the current Node adapter performs `fetch` itself and accepts an injected API key. The approved QX bridge specification says Android Provider Broker alone owns remote credentials and outbound HTTPS; credentials must never cross Android→Termux. Therefore the Node adapter cannot be connected directly to a live provider with a key without violating the approved custody boundary. A future implementation must keep the secret and network request inside the Android broker, or refactor the shared adapter into a credential-free request/response formatter plus a native Android HTTPS transport. This is a separate design/implementation gate; do not pass a key into Termux/Node.

The provider registry remains empty by default. No source code was changed during this evaluation.

## 3. Candidate A — Groq (preferred candidate for a later, separately approved trial)

### Cost and limits

Groq's official Free Plan table currently lists `openai/gpt-oss-120b` and `openai/gpt-oss-20b` at 10 requests/minute, 100 requests/day, 8,000 tokens/minute, and 200,000 tokens/day. These are organization-level limits and the exact account limit shown in the Groq Console is authoritative. The model catalogue also publishes metered Developer-tier prices; upgrading to Developer requires a payment method and causes usage billing. The project must remain on Free tier and must not add a payment method or upgrade.

### Privacy

Groq says inference inputs/outputs are not retained by default, but may be temporarily logged for reliability or abuse monitoring for up to 30 days. Groq documents that all customers can enable Zero Data Retention (ZDR), which disables this reliability/abuse content retention. Usage metadata is still retained. If customer data is retained, Groq documents GCP storage in the United States. For any future use, ZDR must be confirmed enabled before sending anything; do not send private conversations if the control cannot be verified.

### Model suitability

Groq's `openai/gpt-oss-120b` model page reports a 131,072-token context window and multilingual capability across 81+ languages. This is vendor-published model information, not an independent Arabic quality test. A future trial should use synthetic, non-personal Arabic/English prompts and measure instruction following, Arabic fluency, latency, refusals, response limits, and error handling. No such trial was performed here.

### Compatibility

The documented Groq endpoint and model naming fit the current OpenAI-compatible request shape. No API request was made to verify runtime behavior.

## 4. Candidate B — OpenRouter free models (secondary, privacy-limited candidate)

- Official free-model pages list 25+ free models and a free-model cap of 20 requests/minute and 50 requests/day. Failed attempts count toward the daily cap. The 1,000/day ceiling requires at least USD 10 in purchased credits and is expressly excluded by the zero-cost rule.
- The Free plan does not include Data Policy-Based Routing or EU in-region routing. OpenRouter is a proxy and forwards prompts to downstream model providers; each provider has its own logging/retention policy. The free plan therefore does not give QX the same enforceable privacy-routing controls as paid plans.
- The free-model catalogue changes dynamically; some models/providers may have distinct training/retention policies. Do not use the automatic `openrouter/free` router for private conversation data.
- The OpenAI-compatible chat endpoint fits the current adapter shape in principle, but the free plan's privacy controls make it a weaker choice for QX.

## 5. Recommendation

**Recommend Groq as the first candidate for a future, isolated compatibility trial, not as the selected/default QX provider.** Conditions before any live trial:

1. Owner separately approves Groq as a temporary test provider.
2. Confirm account is on the Free tier, no payment method/upgrade/top-up is added, and the account's exact limits are visible.
3. Confirm ZDR is enabled and record the data-control state; if not verifiable, do not send conversation content.
4. Complete a separate architecture design that keeps credentials and outbound HTTPS entirely in Android, never Termux/Node.
5. Keep provider disabled by default; require per-request consent showing exact provider, model, and outbound text; no prior-message retroactive send.
6. Use only synthetic, non-sensitive test prompts at first. No personal conversations, project files, tool outputs, workspace data, or sensitive information.
7. Add spend/cost fail-closed safeguards and verify local-only fallback before any activation.

OpenRouter remains a secondary candidate only if its free-tier privacy/routing limitations can be addressed without paying. Under the currently documented Free plan, it is not recommended for QX private conversation content.

## 6. Sources (official)

- Groq rate limits: https://console.groq.com/docs/rate-limits
- Groq data controls and retention: https://console.groq.com/docs/your-data
- Groq billing tiers: https://console.groq.com/docs/billing-faqs
- Groq GPT-OSS 120B model details: https://console.groq.com/docs/model/openai/gpt-oss-120b
- Groq Chat Completions API: https://console.groq.com/docs/api-reference
- OpenRouter free models and limits: https://openrouter.ai/collections/free-models
- OpenRouter FAQ and provider logging: https://openrouter.ai/docs/faq
- OpenRouter plan feature matrix: https://openrouter.ai/pricing
- OpenRouter provider logging policies: https://openrouter.ai/docs/guides/privacy/provider-logging

## 7. Work performed and remaining decision

- Public documentation and the existing QX adapter/registry/spec were reviewed.
- No account was accessed or created; no API key or credential was created, viewed, stored, or used.
- No live API/network request was made.
- No source code, permission, dependency, build, APK, device, or provider registry change was made.
- No tests were run; this was research and documentation only.
- Research result before owner decision: Groq was the preferred conditional candidate; OpenRouter was secondary with material Free-plan privacy limitations.
- Owner decision (2026-12-21): Groq is selected only as the first optional candidate for a future synthetic-data trial; OpenRouter remains a replaceable alternative. This is not provider registration, activation, credential authorization, or permission to send live data.


## 8. Owner decision and removability requirement (2026-12-21)

- Groq is the first candidate only because its direct OpenAI-compatible API and ongoing Free-plan limits appear suitable for a bounded trial. Its exact account quota and ZDR state remain unverified; model availability and limits can change.
- Keep the implementation deliberately thin: no Groq SDK, no Groq-specific code in QX Core, no provider-specific branches in the conversation runtime, and no provider-specific persistence. Reuse the existing generic Android broker and AndroidProviderHttpTransport.
- The only provider-specific pieces should be the exact trusted endpoint/model descriptor and provider-scoped credential. Removal means disable the descriptor and delete that provider's credential only. Replacing it with OpenRouter must reuse the same provider-neutral contract and require fresh user consent; no automatic cross-provider fallback.
- Current official Groq free-plan table lists openai/gpt-oss-120b and openai/gpt-oss-20b at 10 RPM, 100 RPD, 8K TPM, and 200K TPD as base limits, while the account's exact limits must be checked in Console. Groq's model catalogue lists these as production models, but prices shown for paid tiers do not mean the Free plan is billable; do not upgrade or add a payment method. Sources: https://console.groq.com/docs/rate-limits and https://console.groq.com/docs/models.
- Groq billing documentation says moving to Developer tier requires a valid payment method and usage is billed; therefore keep the account on Free and do not enter payment details or upgrade. Source: https://console.groq.com/docs/billing-faqs.
- Groq's current public docs describe ZDR eligibility/settings, but account-level activation must be verified directly before any data is sent. No account was accessed in this review. Source: https://console.groq.com/docs/your-data.
- No source code, provider descriptor, account, credential, INTERNET permission, APK, or network request was created or changed by this owner decision. A live trial still requires separate explicit approval after exact account quota, ZDR, model/endpoint and disclosure review.
