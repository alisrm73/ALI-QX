const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_QUERY_LENGTH = 500;
const MAX_TITLE_LENGTH = 300;
const MAX_SNIPPET_LENGTH = 1_200;
const SEARCH_URL = "https://api.mwmbl.org/api/v2/search/";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function boundedInteger(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail("QX_WEB_SEARCH_CONFIG_INVALID",
      name + " must be an integer between " + min + " and " + max);
  }
  return value;
}

function normalizeQuery(value) {
  if (typeof value !== "string") {
    fail("QX_WEB_SEARCH_INPUT_INVALID", "query must be a string");
  }
  const query = value.trim();
  if (!query || query.length > MAX_QUERY_LENGTH) {
    fail("QX_WEB_SEARCH_INPUT_INVALID",
      "query must contain between 1 and " + MAX_QUERY_LENGTH + " characters");
  }
  return query;
}

async function cancelResponseBody(response) {
  try {
    await response.body?.cancel?.();
  } catch {
    // The response is already closed or its transport has failed.
  }
}

async function readBoundedResponseBody(response) {
  const declaredLength = response.headers?.get?.("content-length");
  if (typeof declaredLength === "string" && /^\d+$/.test(declaredLength) &&
      Number(declaredLength) > MAX_RESPONSE_BYTES) {
    await cancelResponseBody(response);
    fail("QX_WEB_SEARCH_RESPONSE_TOO_LARGE",
      "Mwmbl response exceeded the 1 MiB limit");
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    fail("QX_WEB_SEARCH_INVALID_RESPONSE",
      "Mwmbl response did not provide a readable body");
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) {
        fail("QX_WEB_SEARCH_INVALID_RESPONSE",
          "Mwmbl response contained an invalid body chunk");
      }
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RESPONSE_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // Preserve the stable size-limit error if cancellation also fails.
        }
        fail("QX_WEB_SEARCH_RESPONSE_TOO_LARGE",
          "Mwmbl response exceeded the 1 MiB limit");
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // A failed stream may already have released its reader.
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    fail("QX_WEB_SEARCH_INVALID_RESPONSE",
      "Mwmbl returned content that was not valid UTF-8");
  }
}

function normalizeResults(payload, maxResults) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      !Array.isArray(payload.results)) {
    fail("QX_WEB_SEARCH_INVALID_RESPONSE",
      "Mwmbl returned an unsupported search response");
  }

  const results = [];
  const seen = new Set();
  for (const item of payload.results) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const title = typeof item.title === "string"
      ? item.title.trim().slice(0, MAX_TITLE_LENGTH) : "";
    const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
    const snippetValue = typeof item.content === "string" ? item.content
      : typeof item.snippet === "string" ? item.snippet : "";
    const snippet = snippetValue.trim().slice(0, MAX_SNIPPET_LENGTH);

    let url;
    try { url = new URL(rawUrl); } catch { continue; }
    if (!title || url.protocol !== "https:" || !url.hostname ||
        url.username || url.password || url.href.length > 2048) continue;

    const canonicalUrl = url.toString();
    if (seen.has(canonicalUrl)) continue;
    seen.add(canonicalUrl);
    results.push(Object.freeze({ title, url: canonicalUrl, snippet }));
    if (results.length >= maxResults) break;
  }
  return Object.freeze(results);
}

/**
 * Read-only, anonymous web search using the existing Mwmbl public API.
 *
 * The endpoint is fixed to prevent arbitrary URL fetching/SSRF. No API key,
 * account, provider selection, MCP server, or model tool dispatcher is used.
 * Call search() explicitly from a trusted host action; model output cannot
 * invoke this service.
 */
export function createMwmblWebSearch({
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxResults = 8,
  minRequestIntervalMs = 1_000
} = {}) {
  if (typeof fetchImpl !== "function") {
    fail("QX_WEB_SEARCH_CONFIG_INVALID", "fetchImpl must be a function");
  }
  const timeout = boundedInteger(timeoutMs, "timeoutMs", 1000, 60_000);
  const resultLimit = boundedInteger(maxResults, "maxResults", 1, 10);
  const interval = boundedInteger(minRequestIntervalMs,
    "minRequestIntervalMs", 0, 60_000);

  let requestGate = Promise.resolve();
  let lastRequestStarted = 0;

  async function runRateLimited(action, signal) {
    const previous = requestGate;
    let release;
    requestGate = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      if (signal?.aborted) {
        fail("QX_WEB_SEARCH_CANCELLED", "Web search was cancelled");
      }
      const remaining = interval - (Date.now() - lastRequestStarted);
      if (lastRequestStarted && remaining > 0) {
        await new Promise((resolve, reject) => {
          const cleanup = () => signal?.removeEventListener("abort", abort);
          const timer = setTimeout(() => {
            cleanup();
            resolve();
          }, remaining);
          const abort = () => {
            clearTimeout(timer);
            cleanup();
            reject(Object.assign(new Error("Web search was cancelled"), {
              code: "QX_WEB_SEARCH_CANCELLED"
            }));
          };
          signal?.addEventListener("abort", abort, { once: true });
          if (signal?.aborted) abort();
        });
      }
      if (signal?.aborted) {
        fail("QX_WEB_SEARCH_CANCELLED", "Web search was cancelled");
      }
      lastRequestStarted = Date.now();
      return await action();
    } finally {
      release();
    }
  }

  return Object.freeze({
    id: "mwmbl",
    name: "Mwmbl",
    async search(rawQuery, { signal } = {}) {
      const query = normalizeQuery(rawQuery);
      if (signal?.aborted) {
        fail("QX_WEB_SEARCH_CANCELLED", "Web search was cancelled");
      }

      return runRateLimited(async () => {
        const controller = new AbortController();
        const abort = () => controller.abort(signal?.reason);
        signal?.addEventListener("abort", abort, { once: true });
        const timeoutHandle = setTimeout(() => controller.abort(
          Object.assign(new Error("Mwmbl search timed out"), {
            code: "QX_WEB_SEARCH_TIMEOUT"
          })
        ), timeout);

        try {
          const url = new URL(SEARCH_URL);
          url.searchParams.set("q", query);
          const response = await fetchImpl(url.toString(), {
            method: "GET",
            headers: {
              accept: "application/json",
              "user-agent": "ALI-QX/1.0 (free read-only web search)"
            },
            signal: controller.signal
          });
          if (response.status === 429) {
            await cancelResponseBody(response);
            fail("QX_WEB_SEARCH_RATE_LIMITED",
              "Mwmbl temporarily rate-limited this search");
          }
          if (!response.ok) {
            const status = response.status;
            await cancelResponseBody(response);
            fail("QX_WEB_SEARCH_HTTP_ERROR",
              "Mwmbl returned HTTP " + status);
          }

          const body = await readBoundedResponseBody(response);
          let payload;
          try { payload = body ? JSON.parse(body) : null; }
          catch {
            fail("QX_WEB_SEARCH_INVALID_RESPONSE",
              "Mwmbl returned non-JSON content");
          }
          const results = normalizeResults(payload, resultLimit);
          return Object.freeze({
            provider: "mwmbl",
            query,
            results,
            resultCount: results.length,
            attribution: "Mwmbl"
          });
        } catch (error) {
          if (signal?.aborted) {
            fail("QX_WEB_SEARCH_CANCELLED", "Web search was cancelled");
          }
          if (controller.signal.aborted) {
            fail("QX_WEB_SEARCH_TIMEOUT", "Mwmbl search timed out");
          }
          throw error;
        } finally {
          clearTimeout(timeoutHandle);
          signal?.removeEventListener("abort", abort);
        }
      }, signal);
    }
  });
}
