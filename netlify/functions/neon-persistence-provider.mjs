import { randomUUID } from "node:crypto";
import { PersistenceProvider } from "../../applications/ali-qx-web/src/persistence/provider.mjs";

function projectRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    language: row.language,
    status: row.status,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function databaseError(error) {
  if (error?.code === "23505" || error?.code === "23503" || error?.code === "23514") {
    const mapped = new Error("Invalid persistence data");
    mapped.code = "INVALID_INPUT";
    return mapped;
  }
  return error;
}

export function createNeonPersistenceProvider({ pool }) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool is required.");
  }

  async function transaction(ownerId, work) {
    if (typeof ownerId !== "string" || !ownerId.trim()) {
      const error = new Error("Authenticated owner context is required.");
      error.code = "OWNER_CONTEXT_REQUIRED";
      throw error;
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.owner_id', $1, true)", [ownerId]);
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch {}
      throw databaseError(error);
    } finally {
      client.release();
    }
  }

  async function lockProject(client, ownerId, projectId) {
    const result = await client.query(
      "SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE id = $1 AND owner_id = $2 FOR UPDATE",
      [projectId, ownerId]
    );
    return result.rows[0] || null;
  }

  async function snapshotFiles(client, ownerId, projectId) {
    const result = await client.query(
      "SELECT path, content FROM qx_project_files WHERE project_id = $1 AND owner_id = $2 ORDER BY path",
      [projectId, ownerId]
    );
    return result.rows.map((row) => ({ path: row.path, content: row.content }));
  }

  async function insertRevision(client, ownerId, project, revision, files) {
    const snapshot = {
      project: {
        name: project.name,
        description: project.description,
        language: project.language,
        status: project.status
      },
      files
    };
    await client.query(
      "INSERT INTO qx_project_revisions (project_id, owner_id, revision, snapshot) VALUES ($1, $2, $3, $4::jsonb)",
      [project.id, ownerId, revision, JSON.stringify(snapshot)]
    );
  }

  const provider = {
    async createProject(ownerId, input) {
      const id = randomUUID();
      return transaction(ownerId, async (client) => {
        const result = await client.query(
          "INSERT INTO qx_projects (id, owner_id, name, description, language) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, description, language, status, revision, created_at, updated_at",
          [id, ownerId, input.name, input.description, input.language]
        );
        await insertRevision(client, ownerId, result.rows[0], 1, []);
        return projectRow(result.rows[0]);
      });
    },

    async listProjects(ownerId) {
      return transaction(ownerId, async (client) => {
        const result = await client.query(
          "SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE owner_id = $1 ORDER BY updated_at DESC, id",
          [ownerId]
        );
        return result.rows.map(projectRow);
      });
    },

    async getProject(ownerId, projectId) {
      return transaction(ownerId, async (client) => {
        const result = await client.query(
          "SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE id = $1 AND owner_id = $2",
          [projectId, ownerId]
        );
        return projectRow(result.rows[0]);
      });
    },

    async updateProject(ownerId, projectId, input) {
      return transaction(ownerId, async (client) => {
        const current = await lockProject(client, ownerId, projectId);
        if (!current) return null;
        if (current.revision !== input.expectedRevision) {
          const error = new Error("Project revision conflict");
          error.code = "REVISION_CONFLICT";
          throw error;
        }
        const updated = await client.query(
          "UPDATE qx_projects SET name = COALESCE($3, name), description = COALESCE($4, description), status = COALESCE($5, status), revision = revision + 1, updated_at = now() WHERE id = $1 AND owner_id = $2 RETURNING id, name, description, language, status, revision, created_at, updated_at",
          [projectId, ownerId, input.name ?? null, input.description ?? null, input.status ?? null]
        );
        const files = await snapshotFiles(client, ownerId, projectId);
        await insertRevision(client, ownerId, updated.rows[0], updated.rows[0].revision, files);
        return projectRow(updated.rows[0]);
      });
    },

    async saveFiles(ownerId, projectId, input) {
      return transaction(ownerId, async (client) => {
        const current = await lockProject(client, ownerId, projectId);
        if (!current) return null;
        if (current.revision !== input.expectedRevision) {
          const error = new Error("Project revision conflict");
          error.code = "REVISION_CONFLICT";
          throw error;
        }
        await client.query(
          "DELETE FROM qx_project_files WHERE project_id = $1 AND owner_id = $2",
          [projectId, ownerId]
        );
        for (const file of input.files) {
          await client.query(
            "INSERT INTO qx_project_files (project_id, owner_id, path, content) VALUES ($1, $2, $3, $4)",
            [projectId, ownerId, file.path, file.content]
          );
        }
        const updated = await client.query(
          "UPDATE qx_projects SET revision = revision + 1, updated_at = now() WHERE id = $1 AND owner_id = $2 RETURNING id, name, description, language, status, revision, created_at, updated_at",
          [projectId, ownerId]
        );
        const files = await snapshotFiles(client, ownerId, projectId);
        await insertRevision(client, ownerId, updated.rows[0], updated.rows[0].revision, files);
        return { project: projectRow(updated.rows[0]), files };
      });
    },

    async getFiles(ownerId, projectId) {
      return transaction(ownerId, async (client) => {
        const project = await client.query(
          "SELECT id FROM qx_projects WHERE id = $1 AND owner_id = $2",
          [projectId, ownerId]
        );
        if (!project.rows[0]) return null;
        return snapshotFiles(client, ownerId, projectId);
      });
    },

    async getRevisions(ownerId, projectId) {
      return transaction(ownerId, async (client) => {
        const project = await client.query(
          "SELECT id FROM qx_projects WHERE id = $1 AND owner_id = $2",
          [projectId, ownerId]
        );
        if (!project.rows[0]) return null;
        const result = await client.query(
          "SELECT revision, created_at FROM qx_project_revisions WHERE project_id = $1 AND owner_id = $2 ORDER BY revision DESC",
          [projectId, ownerId]
        );
        return result.rows.map((row) => ({ revision: row.revision, createdAt: row.created_at }));
      });
    },

    async restoreRevision(ownerId, projectId, input) {
      return transaction(ownerId, async (client) => {
        const current = await lockProject(client, ownerId, projectId);
        if (!current) return null;
        if (current.revision !== input.expectedRevision) {
          const error = new Error("Project revision conflict");
          error.code = "REVISION_CONFLICT";
          throw error;
        }
        const selected = await client.query(
          "SELECT snapshot FROM qx_project_revisions WHERE project_id = $1 AND owner_id = $2 AND revision = $3",
          [projectId, ownerId, input.revision]
        );
        if (!selected.rows[0]) {
          const error = new Error("Revision not found");
          error.code = "REVISION_NOT_FOUND";
          throw error;
        }
        const snapshot = selected.rows[0].snapshot;
        const files = snapshot?.files;
        const metadata = snapshot?.project;
        if (!Array.isArray(files) || !metadata ||
            typeof metadata.name !== "string" ||
            typeof metadata.description !== "string" ||
            typeof metadata.language !== "string" ||
            !["active", "archived"].includes(metadata.status)) {
          const error = new Error("Invalid stored revision");
          error.code = "INVALID_INPUT";
          throw error;
        }
        await client.query(
          "DELETE FROM qx_project_files WHERE project_id = $1 AND owner_id = $2",
          [projectId, ownerId]
        );
        for (const file of files) {
          await client.query(
            "INSERT INTO qx_project_files (project_id, owner_id, path, content) VALUES ($1, $2, $3, $4)",
            [projectId, ownerId, file.path, file.content]
          );
        }
        const updated = await client.query(
          "UPDATE qx_projects SET name = $3, description = $4, language = $5, status = $6, revision = revision + 1, updated_at = now() WHERE id = $1 AND owner_id = $2 RETURNING id, name, description, language, status, revision, created_at, updated_at",
          [projectId, ownerId, metadata.name, metadata.description, metadata.language, metadata.status]
        );
        const currentFiles = await snapshotFiles(client, ownerId, projectId);
        await insertRevision(client, ownerId, updated.rows[0], updated.rows[0].revision, currentFiles);
        return projectRow(updated.rows[0]);
      });
    },

    async exportProject(ownerId, projectId) {
      return transaction(ownerId, async (client) => {
      const result = await client.query(
        "SELECT p.id, p.name, p.description, p.language, p.status, p.revision, p.created_at, p.updated_at, COALESCE((SELECT jsonb_agg(jsonb_build_object('path', f.path, 'content', f.content) ORDER BY f.path) FROM qx_project_files f WHERE f.project_id = p.id AND f.owner_id = p.owner_id), '[]'::jsonb) AS files, COALESCE((SELECT jsonb_agg(jsonb_build_object('revision', r.revision, 'createdAt', r.created_at) ORDER BY r.revision DESC) FROM qx_project_revisions r WHERE r.project_id = p.id AND r.owner_id = p.owner_id), '[]'::jsonb) AS revisions FROM qx_projects p WHERE p.id = $1 AND p.owner_id = $2",
        [projectId, ownerId]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        format: "ALI_QX_PROJECT_EXPORT_V1",
        exportedAt: new Date().toISOString(),
        project: projectRow(row),
        files: row.files,
        revisions: row.revisions
      };
      });
    },

    async deleteProject(ownerId, projectId, input) {
      return transaction(ownerId, async (client) => {
        const current = await lockProject(client, ownerId, projectId);
        if (!current) return false;
        if (current.revision !== input.expectedRevision) {
          const error = new Error("REVISION_CONFLICT");
          error.code = "REVISION_CONFLICT";
          throw error;
        }
        await client.query(
          "DELETE FROM qx_projects WHERE id = $1 AND owner_id = $2",
          [projectId, ownerId]
        );
        return true;
      });
    }
  };

  return PersistenceProvider.assert(provider);
}
