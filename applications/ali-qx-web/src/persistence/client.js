function createError(code, status) {
  const error = new Error(code || "PERSISTENCE_REQUEST_FAILED");
  error.code = code || "PERSISTENCE_REQUEST_FAILED";
  error.status = status;
  return error;
}

export function createPersistenceClient(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");

  async function request(path, method = "GET", body) {
    const response = await fetchImpl(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? { Accept: "application/json" } : {
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    let result;
    try { result = await response.json(); }
    catch { throw createError("INVALID_SERVER_RESPONSE", response.status); }
    if (!response.ok) throw createError(result?.error, response.status);
    return result;
  }

  const projectPath = (id) => "/api/projects/" + encodeURIComponent(id);

  return Object.freeze({
    async listProjects() {
      const result = await request("/api/projects");
      return result.projects;
    },
    async createProject(input) {
      const result = await request("/api/projects", "POST", input);
      return result.project;
    },
    async getProject(id) {
      const result = await request(projectPath(id));
      return result.project;
    },
    async updateProject(id, input) {
      const result = await request(projectPath(id), "PATCH", input);
      return result.project;
    },
    async deleteProject(id, expectedRevision) {
      const result = await request(projectPath(id), "DELETE", { expectedRevision });
      return result.deleted === true;
    },
    async exportProject(id) {
      const result = await request(projectPath(id) + "/export");
      return result.export;
    },
    async importProject(exported) {
      return request("/api/local/import", "POST", { export: exported });
    },
    async getFiles(id) {
      const result = await request(projectPath(id) + "/files");
      return result.files;
    },
    async saveFiles(id, input) {
      return request(projectPath(id) + "/files", "PUT", input);
    },
    async getRevisions(id) {
      const result = await request(projectPath(id) + "/revisions");
      return result.revisions;
    },
    async restoreRevision(id, revision, expectedRevision) {
      const result = await request(
        projectPath(id) + "/revisions/" + encodeURIComponent(revision) + "/restore",
        "POST",
        { expectedRevision }
      );
      return result.project;
    }
  });
}

export const persistenceClient = createPersistenceClient();
