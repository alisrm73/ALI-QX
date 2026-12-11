import test from "node:test";
import assert from "node:assert/strict";
import {
  createDuckDuckGoWebSearchProvider,
  createSearXNGWebSearchProvider
} from "../src/web-search.js";

function htmlResponse(html, status = 200) {
  return { ok: status >= 200 && status < 300, status, async text() { return html; } };
}

function jsonResponse(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return payload; } };
}

test("DuckDuckGo provider performs a live HTML search request and returns source URLs", async () => {
  let requested;
  const provider = createDuckDuckGoWebSearchProvider({
    fetchImpl: async (url, options) => {
      requested = { url: String(url), options };
      return htmlResponse(`
        <a class="result__a" href="https://example.com/one">Example &amp; One</a>
        <a class="result__snippet">First useful snippet</a>
        <a class="result__a" href="https://example.org/two">Example Two</a>
        <div class="result__snippet">Second useful snippet</div>
      `);
    }
  });
  const result = await provider.search({ query: "ALI QX web search", limit: 2 });
  assert.match(requested.url, /^https:\/\/html\.duckduckgo\.com\/html\/\?q=/);
  assert.equal(requested.options.method, "GET");
  assert.equal(result.provider, "duckduckgo-html");
  assert.equal(result.results.length, 2);
  assert.equal(result.results[0].title, "Example & One");
  assert.equal(result.results[0].url, "https://example.com/one");
  assert.equal(result.results[0].snippet, "First useful snippet");
});

test("DuckDuckGo provider unwraps redirect links and rejects empty result pages", async () => {
  const redirect = "https://duckduckgo.com/l/?uddg=" + encodeURIComponent("https://example.net/page");
  const provider = createDuckDuckGoWebSearchProvider({
    fetchImpl: async () => htmlResponse(`<a class="result__a" href="${redirect}">Redirect result</a>`)
  });
  const result = await provider.search({ query: "test" });
  assert.equal(result.results[0].url, "https://example.net/page");

  const empty = createDuckDuckGoWebSearchProvider({
    fetchImpl: async () => htmlResponse("<html><body>No result markup</body></html>")
  });
  await assert.rejects(empty.search({ query: "test" }), { code: "QX_WEB_SEARCH_NO_RESULTS" });
});

test("SearXNG provider sends JSON search requests and normalizes results", async () => {
  let requested;
  const provider = createSearXNGWebSearchProvider({
    baseUrl: "https://search.example.test/",
    fetchImpl: async (url, options) => {
      requested = { url: new URL(url), options };
      return jsonResponse({
        results: [
          { title: "Result", url: "https://example.com", content: "Summary" },
          { title: "Unsafe", url: "javascript:alert(1)", content: "ignored" }
        ]
      });
    }
  });
  const result = await provider.search({ query: "latest QX", limit: 5 });
  assert.equal(requested.url.pathname, "/search");
  assert.equal(requested.url.searchParams.get("format"), "json");
  assert.equal(requested.url.searchParams.get("q"), "latest QX");
  assert.equal(result.provider, "searxng");
  assert.deepEqual(result.results, [{
    title: "Result",
    url: "https://example.com/",
    snippet: "Summary"
  }]);
});

test("web search validates queries, limits, and insecure remote SearXNG URLs", async () => {
  const provider = createDuckDuckGoWebSearchProvider({ fetchImpl: async () => htmlResponse("") });
  await assert.rejects(provider.search({ query: " " }), { code: "QX_WEB_SEARCH_QUERY_INVALID" });
  await assert.rejects(provider.search({ query: "test", limit: 11 }), { code: "QX_WEB_SEARCH_LIMIT_INVALID" });
  assert.throws(() => createSearXNGWebSearchProvider({
    baseUrl: "http://search.example.test"
  }), { code: "QX_WEB_SEARCH_CONFIG_INVALID" });
});


test("Mwmbl provider uses the same free anonymous API as QX Studio", async () => {
  let requested;
  const { createMwmblWebSearchProvider } = await import("../src/web-search.js");
  const provider = createMwmblWebSearchProvider({
    minRequestIntervalMs: 0,
    fetchImpl: async (url, options) => {
      requested = { url: String(url), options };
      return {
        ok: true,
        status: 200,
        async json() {
          return [{
            title: "Mwmbl result",
            url: "https://example.com/mwmbl",
            content: "Mwmbl search snippet"
          }];
        }
      };
    }
  });
  const result = await provider.search({ query: "ALI-QX", limit: 4 });
  assert.match(requested.url, /^https:\/\/api\.mwmbl\.org\/api\/v2\/search\/\?q=/);
  assert.equal(requested.options.headers.accept, "application/json");
  assert.equal(result.provider, "mwmbl");
  assert.equal(result.results[0].title, "Mwmbl result");
  assert.equal(result.results[0].snippet, "Mwmbl search snippet");
});
