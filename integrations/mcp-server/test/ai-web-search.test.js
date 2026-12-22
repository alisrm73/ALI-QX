import test from "node:test";
import assert from "node:assert/strict";
import { createMwmblWebSearch } from "../src/ai-web-search.js";

const MAX_RESPONSE_BYTES = 1024 * 1024;

function response(payload, status = 200, headers = {}) {
  const body = payload === null ? null
    : typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Response(body, { status, headers });
}

function createSearch(fetchImpl, options = {}) {
  return createMwmblWebSearch({
    fetchImpl,
    minRequestIntervalMs: 0,
    ...options
  });
}

test("Mwmbl search sends a bounded query to the fixed anonymous HTTPS endpoint", async () => {
  let request;
  const search = createSearch(async (url, options) => {
    request = { url: new URL(url), options };
    return response({
      query: "QX Studio",
      results: [{
        title: "QX Studio documentation",
        url: "https://example.org/qx",
        content: "Project documentation"
      }]
    });
  });

  const result = await search.search(" QX Studio ");
  assert.equal(request.url.origin, "https://api.mwmbl.org");
  assert.equal(request.url.pathname, "/api/v2/search/");
  assert.equal(request.url.searchParams.get("q"), "QX Studio");
  assert.equal(request.options.method, "GET");
  assert.equal(request.options.headers.accept, "application/json");
  assert.equal(request.options.headers.authorization, undefined);
  assert.equal(result.provider, "mwmbl");
  assert.equal(result.attribution, "Mwmbl");
  assert.deepEqual(result.results, [{
    title: "QX Studio documentation",
    url: "https://example.org/qx",
    snippet: "Project documentation"
  }]);
});

test("search rejects empty, non-string, and oversized queries before network access", async () => {
  let called = false;
  const search = createSearch(async () => {
    called = true;
    return response({ results: [] });
  });
  await assert.rejects(search.search("  "), { code: "QX_WEB_SEARCH_INPUT_INVALID" });
  await assert.rejects(search.search(42), { code: "QX_WEB_SEARCH_INPUT_INVALID" });
  await assert.rejects(search.search("x".repeat(501)), { code: "QX_WEB_SEARCH_INPUT_INVALID" });
  assert.equal(called, false);
});

test("search keeps only unique HTTPS results and bounds their fields", async () => {
  const search = createSearch(async () => response({ results: [
    { title: "Unsafe", url: "javascript:alert(1)", content: "ignored" },
    { title: "HTTP", url: "http://example.org", content: "ignored" },
    { title: "Credentials", url: "https://user:pass@example.org", content: "ignored" },
    { title: "Long URL", url: "https://example.org/" + "a".repeat(300), content: "ignored" },
    { title: "Good", url: "https://example.org/a", content: "x".repeat(2000) },
    { title: "Good duplicate", url: "https://example.org/a", content: "duplicate" },
    { title: "Second", url: "https://example.org/b", content: "second" }
  ] }), { maxResults: 2 });

  const result = await search.search("safe links");
  assert.equal(result.resultCount, 2);
  assert.equal(result.results[0].title, "Good");
  assert.equal(result.results[0].snippet.length, 100);
  assert.equal(result.results[1].title, "Second");
});

test("search reports Mwmbl rate limiting and HTTP failures", async () => {
  const limited = createSearch(async () => response({}, 429));
  await assert.rejects(limited.search("rate limit"), {
    code: "QX_WEB_SEARCH_RATE_LIMITED"
  });
  const failed = createSearch(async () => response({}, 503));
  await assert.rejects(failed.search("server error"), {
    code: "QX_WEB_SEARCH_HTTP_ERROR"
  });
});

test("search rejects malformed JSON and unsupported response shapes", async () => {
  const malformed = createSearch(async () => response("{not-json"));
  await assert.rejects(malformed.search("malformed"), {
    code: "QX_WEB_SEARCH_INVALID_RESPONSE"
  });
  const unsupported = createSearch(async () => response({ items: [] }));
  await assert.rejects(unsupported.search("unsupported"), {
    code: "QX_WEB_SEARCH_INVALID_RESPONSE"
  });
});

test("search supports pre-aborted requests without network access", async () => {
  let called = false;
  const search = createSearch(async () => {
    called = true;
    return response({ results: [] });
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(search.search("cancel", { signal: controller.signal }), {
    code: "QX_WEB_SEARCH_CANCELLED"
  });
  assert.equal(called, false);
});

test("search enforces configuration bounds", () => {
  assert.throws(() => createMwmblWebSearch({ maxResults: 11 }), {
    code: "QX_WEB_SEARCH_CONFIG_INVALID"
  });
  assert.throws(() => createMwmblWebSearch({ timeoutMs: 100 }), {
    code: "QX_WEB_SEARCH_CONFIG_INVALID"
  });
});

test("search maps its request timeout to a stable error", async () => {
  const search = createSearch((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  }), { timeoutMs: 1000 });
  await assert.rejects(search.search("timeout"), {
    code: "QX_WEB_SEARCH_TIMEOUT"
  });
});

test("search stops streaming and cancels the body when the byte limit is crossed", async () => {
  let pulls = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array(pulls === 1 ? 700 * 1024 : 400 * 1024));
    },
    cancel() {
      cancelled = true;
    }
  }, { highWaterMark: 0 });
  const search = createSearch(async () => new Response(body));

  await assert.rejects(search.search("large streamed response"), {
    code: "QX_WEB_SEARCH_RESPONSE_TOO_LARGE"
  });
  assert.equal(pulls, 2);
  assert.equal(cancelled, true);
});

test("search rejects an oversized declared content length before reading the body", async () => {
  let pulls = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new TextEncoder().encode("{"));
    },
    cancel() {
      cancelled = true;
    }
  }, { highWaterMark: 0 });
  const search = createSearch(async () => new Response(body, {
    headers: { "content-length": String(MAX_RESPONSE_BYTES + 1) }
  }));

  await assert.rejects(search.search("declared oversized response"), {
    code: "QX_WEB_SEARCH_RESPONSE_TOO_LARGE"
  });
  assert.equal(pulls, 0);
  assert.equal(cancelled, true);
});

test("search rejects a response without a readable stream body", async () => {
  const search = createSearch(async () => response(null, 204));
  await assert.rejects(search.search("missing body"), {
    code: "QX_WEB_SEARCH_INVALID_RESPONSE"
  });
});

test("search rejects invalid UTF-8 response bytes", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([0xc3, 0x28]));
      controller.close();
    }
  });
  const search = createSearch(async () => new Response(body));
  await assert.rejects(search.search("invalid utf8"), {
    code: "QX_WEB_SEARCH_INVALID_RESPONSE"
  });
});
