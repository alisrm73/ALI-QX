import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

const SCHEMA_VERSION = "1.0.0";
const MAX_STORE_BYTES = 64 * 1024 * 1024;
const MAX_REVISIONS_PER_PROJECT = 500;
const EMPTY_STORE = () => ({ schemaVersion: SCHEMA_VERSION, projects: [] });

function failure(code, message = code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function clone(value) {
  return structuredClone(value);
}

function projectSnapshot(project) {
  return {
    project: {
      name: project.name,
      description: project.description,
      language: project.language,
      status: project.status
    },
    files: clone(project.files)
  };
}

function summary(project) {
  const { files, revisions, ...metadata } = project;
  return clone(metadata);
}

function addRevision(project) {
  project.revisions.push({
    revision: project.revision,
    createdAt: project.updatedAt,
    snapshot: projectSnapshot(project)
  });
  if (project.revisions.length > MAX_REVISIONS_PER_PROJECT) {
    project.revisions.splice(0, project.revisions.length - MAX_REVISIONS_PER_PROJECT);
  }
}

function assertStore(value) {
  if (!value || value.schemaVersion !== SCHEMA_VERSION || !Array.isArray(value.projects)) {
    throw failure("LOCAL_STORE_CORRUPT", "Local project store has an unsupported or invalid format.");
  }
  const ids = new Set();
  for (const project of value.projects) {
    if (!project || typeof project.id !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(project.id) || ids.has(project.id) ||
        typeof project.name !== "string" || typeof project.description !== "string" ||
        typeof project.language !== "string" || !["active", "archived"].includes(project.status) ||
        !Number.isSafeInteger(project.revision) || project.revision < 1 ||
        typeof project.createdAt !== "string" || typeof project.updatedAt !== "string" ||
        !Array.isArray(project.files) || !Array.isArray(project.revisions)) {
      throw failure("LOCAL_STORE_CORRUPT", "A local project record failed integrity validation.");
    }
    ids.add(project.id);
    for (const file of project.files) {
      if (!file || typeof file.path !== "string" || typeof file.content !== "string") {
        throw failure("LOCAL_STORE_CORRUPT", "A local project file failed integrity validation.");
      }
    }
  }
  return value;
}

export function createLocalPersistenceProvider({ dataDirectory } = {}) {
  if (typeof dataDirectory !== "string" || !dataDirectory.trim()) {
    throw new TypeError("A local data directory is required.");
  }
  const root = path.resolve(dataDirectory);
  const storePath = path.join(root, "projects.json");
  let queue = Promise.resolve();

  function exclusive(work) {
    const result = queue.then(work, work);
    queue = result.catch(() => {});
    return result;
  }

  async function ensureRoot() {
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    const info = await fs.lstat(root);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw failure("LOCAL_STORE_UNSAFE", "Local data directory must be a real directory.");
    }
  }

  async function readStore() {
    await ensureRoot();
    let handle;
    try {
      handle = await fs.open(storePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_STORE_BYTES) {
        throw failure("LOCAL_STORE_UNSAFE", "Local project store is not a bounded regular file.");
      }
      const raw = await handle.readFile("utf8");
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch { throw failure("LOCAL_STORE_CORRUPT", "Local project store contains invalid JSON."); }
      return assertStore(parsed);
    } catch (error) {
      if (error.code === "ENOENT") return EMPTY_STORE();
      if (error.code === "ELOOP") throw failure("LOCAL_STORE_UNSAFE", "Symbolic-link project stores are not allowed.");
      throw error;
    } finally {
      await handle?.close();
    }
  }

  async function writeStore(store) {
    await ensureRoot();
    const payload = JSON.stringify(assertStore(store));
    const bytes = Buffer.byteLength(payload, "utf8");
    if (bytes > MAX_STORE_BYTES) {
      throw failure("LOCAL_STORE_LIMIT", "Local project data reached the configured storage limit.");
    }

    try {
      const current = await fs.lstat(storePath);
      if (current.isSymbolicLink() || !current.isFile()) {
        throw failure("LOCAL_STORE_UNSAFE", "Refusing to replace a non-regular local project store.");
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    const temporary = path.join(root, "projects." + randomUUID() + ".tmp");
    let handle;
    try {
      handle = await fs.open(temporary, "wx", 0o600);
      await handle.writeFile(payload, "utf8");
      await handle.sync();
      await handle.close();
      handle = null;
      await fs.rename(temporary, storePath);
      const directory = await fs.open(root, constants.O_RDONLY);
      try { await directory.sync(); } finally { await directory.close(); }
    } catch (error) {
      await handle?.close().catch(() => {});
      await fs.rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }

  function findProject(store, id) {
    return store.projects.find((project) => project.id === id) || null;
  }

  function assertRevision(project, expectedRevision) {
    if (project.revision !== expectedRevision) {
      throw failure("REVISION_CONFLICT", "Project revision does not match the current local revision.");
    }
  }

  const provider = {
    async listProjects() {
      return exclusive(async () => {
        const store = await readStore();
        return store.projects.map(summary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
    },

    async createProject(_workspaceId, input) {
      return exclusive(async () => {
        const store = await readStore();
        const now = new Date().toISOString();
        const project = {
          id: randomUUID(),
          name: input.name,
          description: input.description ?? "",
          language: input.language ?? "qx",
          status: "active",
          revision: 1,
          createdAt: now,
          updatedAt: now,
          files: [],
          revisions: []
        };
        addRevision(project);
        store.projects.push(project);
        await writeStore(store);
        return summary(project);
      });
    },

    async getProject(_workspaceId, id) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        return project ? summary(project) : null;
      });
    },

    async updateProject(_workspaceId, id, input) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        if (!project) return null;
        assertRevision(project, input.expectedRevision);
        for (const key of ["name", "description", "status"]) {
          if (input[key] !== undefined) project[key] = input[key];
        }
        project.revision += 1;
        project.updatedAt = new Date().toISOString();
        addRevision(project);
        await writeStore(store);
        return summary(project);
      });
    },

    async deleteProject(_workspaceId, id, input) {
      return exclusive(async () => {
        const store = await readStore();
        const index = store.projects.findIndex((project) => project.id === id);
        if (index < 0) return false;
        assertRevision(store.projects[index], input.expectedRevision);
        store.projects.splice(index, 1);
        await writeStore(store);
        return true;
      });
    },

    async exportProject(_workspaceId, id) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        if (!project) return null;
        return {
          format: "ALI_QX_PROJECT_EXPORT_V1",
          project: summary(project),
          files: clone(project.files),
          revisions: project.revisions.map(({ revision, createdAt }) => ({ revision, createdAt }))
        };
      });
    },

    async getFiles(_workspaceId, id) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        return project ? clone(project.files) : null;
      });
    },

    async saveFiles(_workspaceId, id, input) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        if (!project) return null;
        assertRevision(project, input.expectedRevision);
        project.files = clone(input.files);
        project.revision += 1;
        project.updatedAt = new Date().toISOString();
        addRevision(project);
        await writeStore(store);
        return { project: summary(project), files: clone(project.files) };
      });
    },

    async getRevisions(_workspaceId, id) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        return project ? project.revisions.slice().reverse().map(({ revision, createdAt }) => ({ revision, createdAt })) : null;
      });
    },

    async restoreRevision(_workspaceId, id, input) {
      return exclusive(async () => {
        const store = await readStore();
        const project = findProject(store, id);
        if (!project) return null;
        assertRevision(project, input.expectedRevision);
        const selected = project.revisions.find((item) => item.revision === input.revision);
        if (!selected?.snapshot?.project || !Array.isArray(selected.snapshot.files)) {
          throw failure("REVISION_NOT_FOUND", "Requested local project revision does not exist.");
        }
        Object.assign(project, selected.snapshot.project);
        project.files = clone(selected.snapshot.files);
        project.revision += 1;
        project.updatedAt = new Date().toISOString();
        addRevision(project);
        await writeStore(store);
        return summary(project);
      });
    }
  };

  return Object.freeze(provider);
}
