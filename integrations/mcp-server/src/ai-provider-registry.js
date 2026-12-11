function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function validateAdapter(adapter) {
  if (adapter === null || typeof adapter !== "object" ||
      Array.isArray(adapter) ||
      typeof adapter.id !== "string" ||
      !/^[a-z][a-z0-9._-]{0,79}$/.test(adapter.id) ||
      typeof adapter.create !== "function") {
    fail("QX_AI_ADAPTER_INVALID", "An AI adapter requires a stable id and create(config) function");
  }
  return adapter;
}

/**
 * Explicit registry for native or compatible AI API adapters.
 * It intentionally starts empty: ALI-QX never chooses a vendor by default.
 */
export function createAIProviderRegistry({ adapters = [] } = {}) {
  if (!Array.isArray(adapters)) {
    fail("QX_AI_ADAPTER_INVALID", "adapters must be an array");
  }
  const registered = new Map();

  function register(adapter) {
    validateAdapter(adapter);
    if (registered.has(adapter.id)) {
      fail("QX_AI_ADAPTER_DUPLICATE", "AI adapter is already registered: " + adapter.id);
    }
    registered.set(adapter.id, adapter);
    return registry;
  }

  const registry = Object.freeze({
    register,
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

  for (const adapter of adapters) register(adapter);

  return registry;
}
