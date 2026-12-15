import { PersistenceProvider } from "../../applications/ali-qx-web/src/persistence/provider.mjs";

const API_PREFIX = "/api/projects";
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_FILES_PER_SAVE = 100;
const MAX_FILE_BYTES = 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Cache-Control": "no-store"
});

function response(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...HEADERS, "Content-Type": "application/json; charset=utf-8" }
  });
}

function fail(status, code) {
  const error = new Error(code);
  error.status = status;
  error.code = code;
  return error;
}

async function readBody(request) {
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
    throw fail(415, "CONTENT_TYPE_MUST_BE_JSON");
  }
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) throw fail(413, "REQUEST_TOO_LARGE");
  if (!request.body) throw fail(400, "INVALID_JSON_BODY");
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw fail(413, "REQUEST_TOO_LARGE");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not-object");
    return value;
  } catch {
    throw fail(400, "INVALID_JSON_BODY");
  }
}

function exactKeys(value, allowed) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function validateName(value) {
  return typeof value === "string" && value.trim().length > 0 &&
    value.trim().length <= 120 && value === value.trim();
}

function validateDescription(value) {
  return typeof value === "string" && value.length <= 2000;
}

function validateRevision(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function validatePath(value) {
  if (typeof value !== "string" || value.length < 1 || value.length > 1024) return false;
  if (value.startsWith("/") || value.includes("\\") || value.includes("\0")) return false;
  const segments = value.split("/");
  return segments.every((part) => part && part !== "." && part !== "..");
}

function validateFiles(files) {
  if (!Array.isArray(files) || files.length > MAX_FILES_PER_SAVE) return false;
  const paths = new Set();
  for (const file of files) {
    if (!file || typeof file !== "object" || Array.isArray(file) ||
        !exactKeys(file, ["path", "content"]) ||
        !validatePath(file.path) ||
        typeof file.content !== "string" ||
        new TextEncoder().encode(file.content).byteLength > MAX_FILE_BYTES ||
        paths.has(file.path)) return false;
    paths.add(file.path);
  }
  return true;
}

function providerError(error) {
  if (error?.code === "PROJECT_NOT_FOUND") return response(404, { error: "PROJECT_NOT_FOUND" });
  if (error?.code === "REVISION_NOT_FOUND") return response(404, { error: "REVISION_NOT_FOUND" });
  if (error?.code === "REVISION_CONFLICT") return response(409, { error: "REVISION_CONFLICT" });
  if (error?.code === "INVALID_INPUT") return response(400, { error: "INVALID_INPUT" });
  return response(503, { error: "PERSISTENCE_UNAVAILABLE" });
}

export function createPersistenceHandler({ getUser, getIdentityConfig, verifyRequestOrigin, provider }) {
  if (typeof getUser !== "function" ||
      typeof getIdentityConfig !== "function" ||
      typeof verifyRequestOrigin !== "function") {
    throw new TypeError("Trusted authentication adapters are required.");
  }

  return async function handler(request) {
    let url;
    try { url = new URL(request.url); }
    catch { return response(400, { error: "INVALID_URL" }); }

    if (!url.pathname.startsWith(API_PREFIX)) return response(404, { error: "NOT_FOUND" });
    if (!getIdentityConfig()) return response(503, { error: "AUTHENTICATION_NOT_CONFIGURED" });

    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) || request.headers.get("origin")) {
      try { verifyRequestOrigin(request); }
      catch { return response(403, { error: "CROSS_ORIGIN_REQUEST_DENIED" }); }
    }

    let user;
    try { user = await getUser(request); }
    catch { return response(503, { error: "AUTHENTICATION_UNAVAILABLE" }); }
    if (!user) return response(401, { error: "AUTHENTICATION_REQUIRED" });
    const roles = Array.isArray(user.roles) ? user.roles : [];
    if (!roles.includes("member")) return response(403, { error: "INSUFFICIENT_ROLE" });
    if (typeof user.id !== "string" || !user.id.trim()) return response(403, { error: "INVALID_AUTHENTICATED_IDENTITY" });

    if (!provider) return response(503, { error: "PERSISTENCE_NOT_CONFIGURED" });
    try { PersistenceProvider.assert(provider); }
    catch { return response(503, { error: "PERSISTENCE_NOT_CONFIGURED" }); }

    const ownerId = user.id;

    try {
      const segments = url.pathname.slice(API_PREFIX.length).split("/").filter(Boolean).map((part) => {
        try { return decodeURIComponent(part); } catch { throw fail(400, "INVALID_PATH"); }
      });
      if (segments.length === 0) {
        if (request.method === "GET") {
          const projects = await provider.listProjects(ownerId);
          return response(200, { projects });
        }
        if (request.method === "POST") {
          const input = await readBody(request);
          if (!exactKeys(input, ["name", "description", "language"]) ||
              !validateName(input.name) ||
              (input.description !== undefined && !validateDescription(input.description)) ||
              (input.language !== undefined && (typeof input.language !== "string" || input.language.length > 32))) {
            throw fail(400, "INVALID_PROJECT_INPUT");
          }
          const project = await provider.createProject(ownerId, {
            name: input.name,
            description: input.description ?? "",
            language: input.language ?? "qx"
          });
          return response(201, { project });
        }
        return response(405, { error: "METHOD_NOT_ALLOWED" });
      }

      const projectId = segments[0];
      if (!UUID.test(projectId)) throw fail(400, "INVALID_PROJECT_ID");

      if (segments.length === 1) {
        if (request.method === "GET") {
          const project = await provider.getProject(ownerId, projectId);
          return project ? response(200, { project }) : response(404, { error: "PROJECT_NOT_FOUND" });
        }
        if (request.method === "PATCH") {
          const input = await readBody(request);
          if (!exactKeys(input, ["name", "description", "status", "expectedRevision"]) ||
              !validateRevision(input.expectedRevision) ||
              (input.name !== undefined && !validateName(input.name)) ||
              (input.description !== undefined && !validateDescription(input.description)) ||
              (input.status !== undefined && !["active", "archived"].includes(input.status)) ||
              !["name", "description", "status"].some((key) => input[key] !== undefined)) {
            throw fail(400, "INVALID_PROJECT_UPDATE");
          }
          const project = await provider.updateProject(ownerId, projectId, input);
          return project ? response(200, { project }) : response(404, { error: "PROJECT_NOT_FOUND" });
        }
        if (request.method === "DELETE") {
          const input = await readBody(request);
          if (!exactKeys(input, ["expectedRevision"]) || !validateRevision(input.expectedRevision)) {
            throw fail(400, "INVALID_DELETE_INPUT");
          }
          const deleted = await provider.deleteProject(ownerId, projectId, input);
          return deleted ? response(200, { deleted: true }) : response(404, { error: "PROJECT_NOT_FOUND" });
        }
        return response(405, { error: "METHOD_NOT_ALLOWED" });
      }

      if (segments.length === 2 && segments[1] === "export" && request.method === "GET") {
        const exported = await provider.exportProject(ownerId, projectId);
        return exported ? response(200, { export: exported }) : response(404, { error: "PROJECT_NOT_FOUND" });
      }

      if (segments.length === 2 && segments[1] === "files") {
        if (request.method === "GET") {
          const files = await provider.getFiles(ownerId, projectId);
          return files === null ? response(404, { error: "PROJECT_NOT_FOUND" }) : response(200, { files });
        }
        if (request.method === "PUT") {
          const input = await readBody(request);
          if (!exactKeys(input, ["files", "expectedRevision"]) ||
              !validateRevision(input.expectedRevision) || !validateFiles(input.files)) {
            throw fail(400, "INVALID_FILE_SAVE");
          }
          const result = await provider.saveFiles(ownerId, projectId, input);
          return result ? response(200, result) : response(404, { error: "PROJECT_NOT_FOUND" });
        }
        return response(405, { error: "METHOD_NOT_ALLOWED" });
      }

      if (segments.length === 2 && segments[1] === "revisions" && request.method === "GET") {
        const revisions = await provider.getRevisions(ownerId, projectId);
        return revisions === null ? response(404, { error: "PROJECT_NOT_FOUND" }) : response(200, { revisions });
      }

      if (segments.length === 4 && segments[1] === "revisions" &&
          segments[3] === "restore" && request.method === "POST") {
        const revision = Number(segments[2]);
        const input = await readBody(request);
        if (!validateRevision(revision) || !exactKeys(input, ["expectedRevision"]) ||
            !validateRevision(input.expectedRevision)) throw fail(400, "INVALID_RESTORE_INPUT");
        const project = await provider.restoreRevision(ownerId, projectId, { revision, expectedRevision: input.expectedRevision });
        return project ? response(200, { project }) : response(404, { error: "PROJECT_NOT_FOUND" });
      }

      return response(404, { error: "NOT_FOUND" });
    } catch (error) {
      if (error?.status) return response(error.status, { error: error.code || "INVALID_REQUEST" });
      return providerError(error);
    }
  };
}
