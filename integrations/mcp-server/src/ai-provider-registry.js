function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function validateAdapter(adapter) {
  if (!adapter || typeof adapter !== "object" || Array.isArray(adapter) ||
      typeof adapter.id !== "string" ||
      !/^[a-z][a-z0-9._-]{0,79}$/.test(adapter.id) ||
      typeof adapter.create !== "function") {
    fail("QX_AI_ADAPTER_INVALID", "An AI adapter requires a stable id and create(config) function");
  }
  return adapter;
}

/**
 * Explicit registry for AI API adapters. It intentionally starts empty:
 * no vendor, endpoint, model, or credential is selected by default.
 */
export function createAIProviderRegistry({ adapters = [] } = {}) {
  if (!Array.isArray(adapters) || adapters.length > 32) {
    fail("QX_AI_ADAPTER_INVALID", "adapters must be an array of at most 32 entries");
  }
  const registered = new Map();
  const registry = Object.freeze({
    register(adapter) {
      validateAdapter(adapter);
      if (registered.has(adapter.id)) {
        fail("QX_AI_ADAPTER_DUPLICATE", "AI adapter is already registered: " + adapter.id);
      }
      registered.set(adapter.id, adapter);
      return registry;
    },
    list() {
      return [...registered.values()].map(adapter => ({
        id: adapter.id,
        name: typeof adapter.name === "string" ? adapter.name : adapter.id
      }));
    },
    create(id, config) {
      const adapter = registered.get(id);
      if (!adapter) {
        fail("QX_AI_ADAPTER_NOT_FOUND", "No AI adapter is registered for: " + String(id).slice(0, 80));
      }
      const provider = adapter.create(config);
      if (!provider || typeof provider.run !== "function") {
        fail("QX_AI_ADAPTER_INVALID", "AI adapter " + id + " did not return a provider with run()");
      }
      return provider;
    }
  });
  for (const adapter of adapters) registry.register(adapter);
  return registry;
}
