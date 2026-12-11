import test from "node:test";
import assert from "node:assert/strict";
import { createOpenAICompatibleAIProvider } from "../src/ai-provider.js";
import { createAIProviderRegistry } from "../src/ai-provider-registry.js";

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, async text() { return JSON.stringify(payload); } };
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
