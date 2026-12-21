import test from "node:test";
import assert from "node:assert/strict";
import { createOpenAICompatibleAIProvider } from "../src/ai-provider.js";
import { createAIProviderRegistry } from "../src/ai-provider-registry.js";

function response(payload, status = 200, {
  contentType = "application/json",
  contentLength,
  redirected = false
} = {}) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const bytes = Buffer.from(body, "utf8");
  const headers = new Map([["content-type", contentType]]);
  if (contentLength !== undefined) headers.set("content-length", String(contentLength));
  return {
    ok: status >= 200 && status < 300,
    status,
    redirected,
    headers: { get(name) { return headers.get(String(name).toLowerCase()) ?? null; } },
    body: new ReadableStream({
      start(controller) { controller.enqueue(bytes); controller.close(); }
    })
  };
}

test("AI provider registry starts empty and never chooses a vendor", () => {
  const registry = createAIProviderRegistry();
  assert.deepEqual(registry.list(), []);
  assert.throws(() => registry.create("openai-compatible", {}), { code: "QX_AI_ADAPTER_NOT_FOUND" });
});

test("chat adapter sends only conversation messages and never exposes MCP tools", async () => {
  let request;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test/v1/",
    model: "test-model",
    apiKey: "test-secret",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({ choices: [{ message: { role: "assistant", content: "Hello" } }] });
    }
  });
  const result = await provider.run({ messages: [{ role: "user", content: "Hi" }] });
  assert.equal(result.message.content, "Hello");
  assert.equal(request.url, "https://api.example.test/v1/chat/completions");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(Object.keys(body).sort(), ["messages", "model"]);
  assert.equal(request.options.headers.authorization, "Bearer test-secret");
  assert.equal(request.options.redirect, "error");
});

test("chat adapter rejects remote HTTP and malformed configuration", () => {
  assert.throws(() => createOpenAICompatibleAIProvider({
    baseUrl: "http://api.example.test", model: "m"
  }), { code: "QX_AI_CONFIG_INSECURE_ENDPOINT" });
  assert.throws(() => createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test", model: ""
  }), { code: "QX_AI_CONFIG_INVALID" });
});

test("chat adapter allows local HTTP endpoints only", async () => {
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "local-model",
    fetchImpl: async () => response({ choices: [{ message: { role: "assistant", content: "local" } }] })
  });
  assert.equal((await provider.run({ messages: [{ role: "user", content: "test" }] })).message.content, "local");
});

test("chat adapter rejects tool-role and oversized conversations before network access", async () => {
  let called = false;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test",
    model: "m",
    fetchImpl: async () => { called = true; return response({}); }
  });
  await assert.rejects(provider.run({ messages: [{ role: "tool", content: "qx_repair_execute" }] }), {
    code: "QX_AI_INPUT_INVALID"
  });
  await assert.rejects(provider.run({ messages: Array.from({ length: 101 }, () => ({ role: "user", content: "x" })) }), {
    code: "QX_AI_INPUT_INVALID"
  });
  assert.equal(called, false);
});

test("chat adapter rejects malformed provider tool-call shaped responses", async () => {
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test",
    model: "m",
    fetchImpl: async () => response({ choices: [{ message: {
      role: "assistant", content: null,
      tool_calls: [{ id: "call", function: { name: "qx_repair_execute", arguments: "{}" } }]
    } }] })
  });
  await assert.rejects(provider.run({ messages: [{ role: "user", content: "do it" }] }), {
    code: "QX_AI_PROVIDER_INVALID_RESPONSE"
  });
});

test("registry rejects duplicate adapters and providers without run()", () => {
  const registry = createAIProviderRegistry();
  const adapter = { id: "custom", name: "Custom", create: () => ({ run: async () => ({}) }) };
  registry.register(adapter);
  assert.throws(() => registry.register(adapter), { code: "QX_AI_ADAPTER_DUPLICATE" });
  const brokenRegistry = createAIProviderRegistry({ adapters: [{ id: "broken", create: () => ({}) }] });
  assert.throws(() => brokenRegistry.create("broken"), { code: "QX_AI_ADAPTER_INVALID" });
});

test("chat adapter rejects redirects and non-JSON content types before parsing", async () => {
  for (const result of [
    response({ choices: [{ message: { role: "assistant", content: "x" } }] }, 200, { redirected: true }),
    response("<html>redirected</html>", 200, { contentType: "text/html" })
  ]) {
    const provider = createOpenAICompatibleAIProvider({
      baseUrl: "https://api.example.test",
      model: "m",
      fetchImpl: async () => result
    });
    await assert.rejects(provider.run({ messages: [{ role: "user", content: "test" }] }), error => [
      "QX_AI_PROVIDER_REDIRECT_REJECTED",
      "QX_AI_PROVIDER_CONTENT_TYPE_INVALID"
    ].includes(error.code));
  }
});

test("chat adapter rejects oversized Content-Length before reading the response body", async () => {
  let reads = 0;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test",
    model: "m",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      redirected: false,
      headers: { get(name) { return name === "content-type" ? "application/json" : "1048577"; } },
      body: { getReader() { reads++; throw new Error("must not read"); } }
    })
  });
  await assert.rejects(provider.run({ messages: [{ role: "user", content: "test" }] }), {
    code: "QX_AI_PROVIDER_RESPONSE_TOO_LARGE"
  });
  assert.equal(reads, 0);
});

test("chat adapter cancels a streamed response immediately when it exceeds 1 MiB", async () => {
  let cancelled = false;
  const oversized = new Uint8Array(1024 * 1024 + 1);
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test",
    model: "m",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      redirected: false,
      headers: { get(name) { return name === "content-type" ? "application/json" : null; } },
      body: new ReadableStream({
        start(controller) { controller.enqueue(oversized); },
        cancel() { cancelled = true; }
      })
    })
  });
  await assert.rejects(provider.run({ messages: [{ role: "user", content: "test" }] }), {
    code: "QX_AI_PROVIDER_RESPONSE_TOO_LARGE"
  });
  assert.equal(cancelled, true);
});

test("chat adapter rejects malformed UTF-8 response bytes", async () => {
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test",
    model: "m",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      redirected: false,
      headers: { get(name) { return name === "content-type" ? "application/json" : null; } },
      body: new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array([0xc3, 0x28])); controller.close(); }
      })
    })
  });
  await assert.rejects(provider.run({ messages: [{ role: "user", content: "test" }] }), {
    code: "QX_AI_PROVIDER_INVALID_RESPONSE"
  });
});

test("chat adapter propagates caller cancellation to the provider fetch", async () => {
  const controller = new AbortController();
  let observedSignal;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test",
    model: "m",
    fetchImpl: async (_url, options) => {
      observedSignal = options.signal;
      return new Promise((resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      });
    }
  });
  const pending = provider.run({
    messages: [{ role: "user", content: "test" }],
    signal: controller.signal
  });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending, { code: "QX_AI_REQUEST_CANCELLED" });
  assert.equal(observedSignal.aborted, true);
});

