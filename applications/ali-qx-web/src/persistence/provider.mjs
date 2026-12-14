/**
 * Server-only storage-provider contract for ALI-QX Web.
 *
 * Every method receives ownerId from trusted server authentication context;
 * never accept it from a request body or query string.
 *
 * Signatures:
 * createProject(ownerId, { name, description, language })
 * listProjects(ownerId)
 * getProject(ownerId, projectId)
 * updateProject(ownerId, projectId, { expectedRevision, name?, description?, status? })
 * saveFiles(ownerId, projectId, { expectedRevision, files }) // files is the complete snapshot
 * getFiles(ownerId, projectId)
 * getRevisions(ownerId, projectId)
 * restoreRevision(ownerId, projectId, { revision, expectedRevision })
 * deleteProject(ownerId, projectId, { expectedRevision })\n * exportProject(ownerId, projectId) // portable current project snapshot and revision metadata
 *
 * Multi-file replacement, revision increment, and snapshot insertion must be
 * committed in one database transaction. Every query must be owner-scoped.
 */
const REQUIRED_METHODS = Object.freeze([
  "createProject", "listProjects", "getProject", "updateProject",
  "saveFiles", "getFiles", "getRevisions", "restoreRevision", "deleteProject", "exportProject"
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
