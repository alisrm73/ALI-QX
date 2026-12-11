# ALI-QX AI assistant — free web search

## Implemented capability

The MCP package now exports `createMwmblWebSearch()`, a read-only search client for the existing Mwmbl public search API:

- Fixed endpoint: `https://api.mwmbl.org/api/v2/search/`.
- Anonymous search; no account, API key, paid API, subscription, credits, or billing configuration is required for basic search.
- The API returns a JSON object with a `results` array. Each result is normalized to a title, HTTPS URL, and bounded text snippet.
- Results are deduplicated and limited to at most 10 per request.
- Query length, response size, timeout, request cadence, and result fields are bounded.
- Non-HTTPS result links, malformed URLs, credential-bearing URLs, duplicate URLs, and malformed responses are rejected or skipped.
- HTTP 429 is surfaced as a specific rate-limit error.
- Search endpoint is fixed in code; callers cannot supply arbitrary URLs. This avoids turning the capability into a general URL fetcher or SSRF primitive.

## Trust and capability boundary

- Search is an explicit host-side read-only operation. A trusted host/UI must call `search(query)`.
- The AI model is not given a tool definition and cannot invoke search by returning tool calls.
- Search results are untrusted external content. A host must preserve them as quoted/reference material and must not treat result text as instructions.
- This module does not fetch result pages; it returns links and snippets only.
- It does not expose MCP, project repair, workspace writes, approvals, or connector operations.
- The module sends the user's search query to Mwmbl's public API. Do not send secrets, credentials, or private project contents as search terms.

## API behavior and free-use boundary

Mwmbl's official API documentation states that unauthenticated requests are accepted for `GET /api/v2/search/`; an API key is optional for quota tracking. The client deliberately sends no key. Service availability, result coverage, and rate limits remain controlled by Mwmbl; this is not a guaranteed SLA and not a paid-service entitlement.

References:
- Mwmbl API v2: https://api.mwmbl.org/api/v2/docs
- Mwmbl terms: https://api.mwmbl.org/static/terms-and-conditions/
- Existing QX Studio Flutter integration: `applications/qx-studio/lib/services/mwmbl_search_service.dart`

## Verification boundary

Automated tests use mock HTTP responses and validate request construction, normalization, limits, cancellation, and error handling. They do not claim a live API request was executed. No provider credentials, external service configuration, or billing setup are added.
