import test from "node:test";
import assert from "node:assert/strict";
import { createAIProviderRegistry } from "../src/ai-provider-registry.js";

test("AI provider registry starts empty and never selects a vendor by default", () => {
  const registry = createAIProviderRegistry();
  assert.deepEqual(registry.list(), []);
  assert.throws(() => registry.create("anything", {}), {
    code: "QX_AI_ADAPTER_NOT_FOUND"
  });
});

test("AI provider registry accepts independent native adapter implementations", async () => {
  const registry = createAIProviderRegistry({
    adapters: [{
      id: "custom-native",
      name: "Custom native API",
      create(config) {
        return {
          async run() {
            return { endpoint: config.endpoint, model: config.model };
          }
        };
      }
    }]
  });
  assert.deepEqual(registry.list(), [{ id: "custom-native", name: "Custom native API" }]);
  const provider = registry.create("custom-native", {
    endpoint: "https://provider.example.test",
    model: "model-a"
  });
  assert.deepEqual(await provider.run(), {
    endpoint: "https://provider.example.test",
    model: "model-a"
  });
});

test("AI provider registry rejects duplicate or malformed adapters", () => {
  const registry = createAIProviderRegistry();
  const adapter = { id: "vendor-x", create: () => ({ run: async () => ({}) }) };
  registry.register(adapter);
  assert.throws(() => registry.register(adapter), {
    code: "QX_AI_ADAPTER_DUPLICATE"
  });
  assert.throws(() => registry.register({ id: "Bad ID", create() {} }), {
    code: "QX_AI_ADAPTER_INVALID"
  });
});
