/**
 * Server-only storage-provider contract for ALI-QX Web.
 * ownerId must come from trusted authentication context, never from client input.
 * Implementations must scope every query by ownerId and transact multi-file saves.
 */
const REQUIRED_METHODS = Object.freeze([
  "createProject", "listProjects", "getProject", "updateProject",
  "saveFiles", "getFiles", "getRevisions", "restoreRevision", "deleteProject"
]);

export class PersistenceProvider {
  constructor() {
    if (new.target === PersistenceProvider) {
      throw new TypeError("PersistenceProvider is an abstract contract.");
    }
  }

  static assert(provider) {
    if (!provider || typeof provider !== "object") {
      throw new TypeError("A persistence provider is required.");
    }
    const missing = REQUIRED_METHODS.filter((method) => typeof provider[method] !== "function");
    if (missing.length) {
      throw new TypeError("Persistence provider is missing: " + missing.join(", "));
    }
    return provider;
  }
}

export const PERSISTENCE_METHODS = REQUIRED_METHODS;
