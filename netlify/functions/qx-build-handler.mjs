const QX_WEB_BACKEND_URL = new URL("../../engine/qx-core/src/web-backend.js", import.meta.url);

let qxWebBackendPromise;
function loadQxWebBackend() {
  qxWebBackendPromise ||= import(QX_WEB_BACKEND_URL.href);
  return qxWebBackendPromise;
}

const MAX_JSON_BYTES = 1024 * 1024;
const MAX_SOURCE_CHARS = 100_000;
const HEALTH_PATH = "/api/health";
const SESSION_PATH = "/api/auth/session";
const BUILD_PATH = "/api/qx/build";

const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'"
});

function jsonResponse(status, value, extraHeaders = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

function requestError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function readJson(request) {
  const contentType = String(request.headers.get("content-type") || "")
    .split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw requestError(415, "Content-Type must be application/json");
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES) {
    throw requestError(413, "Request body exceeds the 1 MiB limit");
  }
  if (!request.body) {
    throw requestError(400, "Request body must contain valid JSON object data");
  }

  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_JSON_BYTES) {
        await reader.cancel();
        throw requestError(413, "Request body exceeds the 1 MiB limit");
      }
      chunks.push(value);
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
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("JSON body must be an object");
    }
    return value;
  } catch {
    throw requestError(400, "Request body must contain valid JSON object data");
  }
}

function validateBuildInput(input) {
  const allowedKeys = new Set(["source", "title", "uiLock", "grantedPermissions"]);
  return !Object.keys(input).some((key) => !allowedKeys.has(key)) &&
    typeof input.source === "string" &&
    input.source.length > 0 &&
    input.source.length <= MAX_SOURCE_CHARS &&
    (input.title === undefined || typeof input.title === "string") &&
    (input.grantedPermissions === undefined || Array.isArray(input.grantedPermissions));
}

export function createQxBuildHandler({ getUser, getIdentityConfig, verifyRequestOrigin, isPersistenceConfigured = () => false }) {
  if (typeof getUser !== "function" ||
      typeof getIdentityConfig !== "function" ||
      typeof verifyRequestOrigin !== "function" ||
      typeof isPersistenceConfigured !== "function") {
    throw new TypeError("Authentication adapters are required.");
  }

  return async function handler(request) {
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return jsonResponse(400, { error: "INVALID_URL" });
    }

    const origin = request.headers.get("origin");
    if (origin) {
      try {
        if (new URL(origin).origin !== url.origin) {
          return jsonResponse(403, { error: "CROSS_ORIGIN_REQUEST_DENIED" });
        }
      } catch {
        return jsonResponse(403, { error: "CROSS_ORIGIN_REQUEST_DENIED" });
      }
    }

    const identityConfigured = Boolean(getIdentityConfig());

    if (url.pathname === HEALTH_PATH) {
      if (request.method !== "GET") {
        return jsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      }
      return jsonResponse(200, {
        status: "ok",
        service: "ali-qx-web",
        qxCore: "available",
        authentication: identityConfigured ? "configured" : "not-configured",
        persistence: isPersistenceConfigured() ? "configured" : "not-configured"
      });
    }

    if (url.pathname === SESSION_PATH) {
      if (request.method !== "GET") return jsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
      if (!identityConfigured) return jsonResponse(503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      let sessionUser;
      try { sessionUser = await getUser(request); }
      catch { return jsonResponse(503, { error: "AUTHENTICATION_UNAVAILABLE" }); }
      if (!sessionUser) return jsonResponse(401, { error: "AUTHENTICATION_REQUIRED" });
      const sessionRoles = Array.isArray(sessionUser.roles) ? sessionUser.roles : [];
      if (!sessionRoles.includes("member")) return jsonResponse(403, { error: "INSUFFICIENT_ROLE" });
      const bearer = /^Bearer\s+([^\s]+)$/i.exec(request.headers.get("authorization") || "");
      if (!bearer) return jsonResponse(401, { error: "AUTHENTICATION_REQUIRED" });
      return jsonResponse(200, {
        user: { id: sessionUser.id, email: sessionUser.email }
      }, {
        "Set-Cookie": "ali_qx_access=" + encodeURIComponent(bearer[1]) +
          "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800"
      });
    }

    if (url.pathname !== BUILD_PATH) {
      return jsonResponse(404, { error: "NOT_FOUND" });
    }
    if (request.method !== "POST") {
      return jsonResponse(405, { error: "METHOD_NOT_ALLOWED" });
    }
    if (!identityConfigured) {
      return jsonResponse(503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
    }

    try {
      verifyRequestOrigin(request);
    } catch {
      return jsonResponse(403, { error: "CROSS_ORIGIN_REQUEST_DENIED" });
    }

    let user;
    try {
      user = await getUser(request);
    } catch {
      return jsonResponse(503, { error: "AUTHENTICATION_UNAVAILABLE" });
    }
    if (!user) {
      return jsonResponse(401, { error: "AUTHENTICATION_REQUIRED" });
    }

    const roles = Array.isArray(user.roles) ? user.roles : [];

    if (!roles.includes("member")) {
      return jsonResponse(403, { error: "INSUFFICIENT_ROLE" });
    }

    let input;
    try {
      input = await readJson(request);
    } catch (error) {
      return jsonResponse(error.status || 400, {
        error: "INVALID_REQUEST",
        message: error.message
      });
    }

    if (!validateBuildInput(input)) {
      return jsonResponse(400, { error: "INVALID_BUILD_INPUT" });
    }

    let backend;
    try {
      backend = await loadQxWebBackend();
    } catch {
      return jsonResponse(500, { error: "QX_BUILD_INTERNAL_ERROR" });
    }

    const { buildWebProject, QXWebBuildError } = backend;
    try {
      const result = buildWebProject(input.source, {
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.uiLock === undefined ? {} : { uiLock: input.uiLock }),
        ...(input.grantedPermissions === undefined
          ? {}
          : { grantedPermissions: input.grantedPermissions })
      });
      return jsonResponse(200, {
        status: "built",
        format: result.format,
        files: result.files,
        metadata: result.metadata
      });
    } catch (error) {
      if (error instanceof QXWebBuildError) {
        return jsonResponse(422, {
          error: error.code,
          message: error.message,
          diagnostics: error.diagnostics
        });
      }
      return jsonResponse(500, { error: "QX_BUILD_INTERNAL_ERROR" });
    }
  };
}
