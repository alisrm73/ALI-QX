const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_QUERY_LENGTH = 500;
const MAX_HTML_BYTES = 3 * 1024 * 1024;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function normalizeQuery(query) {
  if (typeof query !== "string" || !query.trim() || query.length > MAX_QUERY_LENGTH) {
    fail("QX_WEB_SEARCH_QUERY_INVALID", "query must be a non-empty string of at most 500 characters");
  }
  return query.trim();
}

function normalizeLimit(limit) {
  if (limit === undefined) return 5;
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    fail("QX_WEB_SEARCH_LIMIT_INVALID", "limit must be an integer between 1 and 10");
  }
  return limit;
}

function decodeHtml(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

function attribute(tag, name) {
  const match = tag.match(new RegExp("\\b" + name + "\\s*=\\s*(['\"])(.*?)\\1", "i"));
  return match?.[2] ?? "";
}

function unwrapDuckDuckGoUrl(raw) {
  let url;
  try { url = new URL(decodeHtml(raw), "https://duckduckgo.com"); }
  catch { return null; }
  const redirect = url.searchParams.get("uddg");
  if (redirect) {
    try { url = new URL(redirect); } catch { return null; }
  }
  if (!["http:", "https:"].includes(url.protocol)) return null;
  return url.toString();
}

function parseDuckDuckGoResults(html, limit) {
  const results = [];
  const anchors = [...html.matchAll(/<a\b[^>]*>/gi)];
  for (let index = 0; index < anchors.length && results.length < limit; index += 1) {
    const tag = anchors[index][0];
    const classes = attribute(tag, "class").split(/\s+/);
    if (!classes.includes("result__a")) continue;
    const href = unwrapDuckDuckGoUrl(attribute(tag, "href"));
    if (!href) continue;
    const start = anchors[index].index + tag.length;
    const close = html.indexOf("</a>", start);
    if (close < 0) continue;
    const title = decodeHtml(html.slice(start, close));
    if (!title) continue;
    const nextResult = html.indexOf("result__a", close);
    const section = html.slice(close, nextResult < 0 ? close + 8000 : nextResult);
    const snippetMatch = section.match(/<([a-z0-9]+)\b(?=[^>]*class=["'][^"']*\bresult__snippet\b[^"']*["'])[^>]*>([\s\S]*?)<\/\1>/i);
    const snippet = decodeHtml(snippetMatch?.[2] ?? "");
    if (results.some(item => item.url === href)) continue;
    results.push({ title: title.slice(0, 300), url: href, snippet: snippet.slice(0, 1500) });
  }
  return results;
}

function makeRequest(fetchImpl, timeoutMs) {
  return async function request(url, init, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("Web search timed out")), timeoutMs);
    try {
      const response = await fetchImpl(url, { ...init, signal: controller.signal });
      if (!response.ok) {
        const error = new Error("Web search endpoint returned HTTP " + response.status);
        error.code = "QX_WEB_SEARCH_HTTP_" + response.status;
        throw error;
      }
      return response;
    } catch (error) {
      if (controller.signal.aborted && !signal?.aborted) {
        const timeout = new Error("Web search request timed out");
        timeout.code = "QX_WEB_SEARCH_TIMEOUT";
        throw timeout;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  };
}

/**
 * Anonymous Mwmbl v2 provider, matching the search service already used by
 * QX Studio on Android. It is keyless and rate-limits requests per instance.
 */
export function createMwmblWebSearchProvider({
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  minRequestIntervalMs = 1000
} = {}) {
  if (typeof fetchImpl !== "function" ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000 ||
      !Number.isInteger(minRequestIntervalMs) || minRequestIntervalMs < 0 || minRequestIntervalMs > 10000) {
    fail("QX_WEB_SEARCH_CONFIG_INVALID", "Invalid fetchImpl, timeoutMs, or minRequestIntervalMs");
  }
  const request = makeRequest(fetchImpl, timeoutMs);
  let requestGate = Promise.resolve();
  let lastRequestStarted = 0;
  async function rateLimited(action) {
    const previous = requestGate;
    let release;
    requestGate = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      const remaining = minRequestIntervalMs - (Date.now() - lastRequestStarted);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      lastRequestStarted = Date.now();
      return await action();
    } finally {
      release();
    }
  }
  return Object.freeze({
    id: "mwmbl",
    async search({ query, limit, signal } = {}) {
      const normalizedQuery = normalizeQuery(query);
      const maxResults = normalizeLimit(limit);
      const url = "https://api.mwmbl.org/api/v2/search/?q=" + encodeURIComponent(normalizedQuery);
      const response = await rateLimited(() => request(url, {
        method: "GET",
        headers: {
          accept: "application/json",
          "user-agent": "ALI-QX/1.0 (QX Studio web search)"
        }
      }, signal));
      let payload;
      try { payload = await response.json(); }
      catch { fail("QX_WEB_SEARCH_INVALID_RESPONSE", "Mwmbl returned invalid JSON"); }
      const rawResults = Array.isArray(payload) ? payload : payload?.results;
      if (!Array.isArray(rawResults)) {
        fail("QX_WEB_SEARCH_INVALID_RESPONSE", "Mwmbl response is missing its results array");
      }
      const results = rawResults.slice(0, maxResults).flatMap(item => {
        if (!item || typeof item !== "object") return [];
        const title = String(item.title ?? "").trim();
        const rawUrl = String(item.url ?? "").trim();
        const snippet = String(item.content ?? item.snippet ?? item.extract ?? "").trim();
        let parsed;
        try { parsed = new URL(rawUrl); } catch { return []; }
        if (!title || parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return [];
        return [{ title: title.slice(0, 300), url: parsed.toString(), snippet: snippet.slice(0, 1500) }];
      });
      return Object.freeze({
        provider: "mwmbl",
        query: normalizedQuery,
        results,
        fetchedAt: new Date().toISOString()
      });
    }
  });
}

/**
 * Free, keyless web search using DuckDuckGo's public HTML results page.
 * This is an HTML integration, not an official stable search API; callers
 * should be able to replace it with a configured SearXNG/native provider.
 */
export function createDuckDuckGoWebSearchProvider({
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  if (typeof fetchImpl !== "function") fail("QX_WEB_SEARCH_CONFIG_INVALID", "fetchImpl must be a fetch-compatible function");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    fail("QX_WEB_SEARCH_CONFIG_INVALID", "timeoutMs must be between 1000 and 60000");
  }
  const request = makeRequest(fetchImpl, timeoutMs);
  return Object.freeze({
    id: "duckduckgo-html",
    async search({ query, limit, signal } = {}) {
      const normalizedQuery = normalizeQuery(query);
      const maxResults = normalizeLimit(limit);
      const url = "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(normalizedQuery);
      const response = await request(url, {
        method: "GET",
        headers: {
          accept: "text/html,application/xhtml+xml",
          "user-agent": "ALI-QX-WebSearch/1.0 (+https://github.com/alisrm73/ALI-QX)"
        }
      }, signal);
      const html = await response.text();
      if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) {
        fail("QX_WEB_SEARCH_RESPONSE_TOO_LARGE", "Search response exceeded the 3 MiB limit");
      }
      const results = parseDuckDuckGoResults(html, maxResults);
      if (!results.length) {
        fail("QX_WEB_SEARCH_NO_RESULTS", "The search engine returned no parseable web results");
      }
      return Object.freeze({
        provider: "duckduckgo-html",
        query: normalizedQuery,
        results,
        fetchedAt: new Date().toISOString()
      });
    }
  });
}

/**
 * Optional adapter for a user-controlled SearXNG instance. The instance must
 * have JSON output enabled. HTTP is accepted only for loopback.
 */
export function createSearXNGWebSearchProvider({
  baseUrl,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  let base;
  try { base = new URL(baseUrl); }
  catch { fail("QX_WEB_SEARCH_CONFIG_INVALID", "SearXNG baseUrl must be an absolute HTTP(S) URL"); }
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password ||
      base.search || base.hash ||
      (base.protocol !== "https:" && !["localhost", "127.0.0.1", "::1"].includes(base.hostname))) {
    fail("QX_WEB_SEARCH_CONFIG_INVALID", "SearXNG must use HTTPS except for a loopback instance");
  }
  if (typeof fetchImpl !== "function" || !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    fail("QX_WEB_SEARCH_CONFIG_INVALID", "Invalid fetchImpl or timeoutMs");
  }
  const request = makeRequest(fetchImpl, timeoutMs);
  const root = base.toString().replace(/\/+$/, "");
  return Object.freeze({
    id: "searxng",
    async search({ query, limit, signal } = {}) {
      const normalizedQuery = normalizeQuery(query);
      const maxResults = normalizeLimit(limit);
      const url = new URL(root + "/search");
      url.searchParams.set("q", normalizedQuery);
      url.searchParams.set("format", "json");
      url.searchParams.set("safesearch", "1");
      const response = await request(url, {
        method: "GET",
        headers: { accept: "application/json" }
      }, signal);
      let payload;
      try { payload = await response.json(); }
      catch { fail("QX_WEB_SEARCH_INVALID_RESPONSE", "SearXNG returned invalid JSON"); }
      if (!Array.isArray(payload?.results)) {
        fail("QX_WEB_SEARCH_INVALID_RESPONSE", "SearXNG response is missing its results array");
      }
      const results = payload.results.slice(0, maxResults).flatMap(item => {
        if (typeof item?.url !== "string" || typeof item?.title !== "string") return [];
        let parsed;
        try { parsed = new URL(item.url); } catch { return []; }
        if (!["http:", "https:"].includes(parsed.protocol)) return [];
        return [{
          title: item.title.slice(0, 300),
          url: parsed.toString(),
          snippet: String(item.content ?? "").slice(0, 1500)
        }];
      });
      return Object.freeze({
        provider: "searxng",
        query: normalizedQuery,
        results,
        fetchedAt: new Date().toISOString()
      });
    }
  });
}
