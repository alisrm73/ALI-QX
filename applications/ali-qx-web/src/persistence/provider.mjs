/**
 * Server-only storage-provider contract for ALI-QX Web.
 *
 * Every method receives workspaceId from trusted server configuration.
 * The web API supplies one fixed public workspace identifier; never accept
 * it from a request body or query string.
 *
 * Signatures:
 * createProject(workspaceId, { name, description, language })
 * listProjects(workspaceId)
 * getProject(workspaceId, projectId)
 * updateProject(workspaceId, projectId, { expectedRevision, name?, description?, status? })
 * saveFiles(workspaceId, projectId, { expectedRevision, files }) // files is the complete snapshot
 * getFiles(workspaceId, projectId)
 * getRevisions(workspaceId, projectId)
 * restoreRevision(workspaceId, projectId, { revision, expectedRevision })
 * deleteProject(workspaceId, projectId, { expectedRevision })
 * exportProject(workspaceId, projectId) // portable current project snapshot and revision metadata
 *
 * Multi-file replacement, revision increment, and snapshot insertion must be
 * committed in one database transaction. Every query must be scoped to the shared workspace.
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
