import { createServer } from "node:http";
import { Readable } from "node:stream";
import { homedir } from "node:os";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildWebProject, QXWebBuildError } from "../../engine/qx-core/src/web-backend.js";
import { createLocalPersistenceProvider } from "./src/persistence/local-provider.mjs";
import { createPersistenceHandler } from "../../netlify/functions/persistence-handler.mjs";
import { parse as parseQX } from "../../engine/qx-core/src/parser.js";
import { analyze as analyzeQX } from "../../engine/qx-core/src/semantic-analyzer.js";
import { lowerToQIR, validateQIR } from "../../engine/qx-core/src/qir.js";

const APP_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const PUBLISH_ROOT = resolve(APP_ROOT, "dist");
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_IMPORT_BYTES = 64 * 1024 * 1024;
const MAX_SOURCE_CHARS = 100_000;
const STATIC_FILES = new Set(["index.html", "styles.css", "src/app.js"]);
const CONTENT_TYPES = Object.freeze({
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8"
});

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'"
  };
}

function send(response, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body);
  response.writeHead(status, {
    ...securityHeaders(),
    "Content-Type": "application/octet-stream",
    "Content-Length": String(payload.length),
    ...headers
  });
  response.end(payload);
}

function sendJson(response, status, value) {
  send(response, status, JSON.stringify(value), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
}

async function readJson(request, maxBytes = MAX_JSON_BYTES) {
  const contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    const error = new Error("Content-Type must be application/json");
    error.status = 415;
    throw error;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) {
      request.resume();
      const error = new Error("Request body exceeds the configured limit");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("JSON body must be an object");
    }
    return value;
  } catch (error) {
    if (error.status) throw error;
    const invalid = new Error("Request body must contain valid JSON object data");
    invalid.status = 400;
    throw invalid;
  }
}

async function serveStatic(request, response, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
    return;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: "INVALID_PATH" });
    return;
  }

  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  if (!STATIC_FILES.has(relative)) {
    sendJson(response, 404, { error: "NOT_FOUND" });
    return;
  }
  let staticRoot = APP_ROOT;
  try {
    const publishInfo = await lstat(PUBLISH_ROOT);
    if (!publishInfo.isDirectory() || publishInfo.isSymbolicLink()) {
      sendJson(response, 404, { error: "NOT_FOUND" });
      return;
    }
    staticRoot = PUBLISH_ROOT;
  } catch (error) {
    if (error.code !== "ENOENT") {
      sendJson(response, 404, { error: "NOT_FOUND" });
      return;
    }
  }

  const candidate = resolve(staticRoot, relative);
  if (candidate !== staticRoot && !candidate.startsWith(staticRoot + sep)) {
    sendJson(response, 404, { error: "NOT_FOUND" });
    return;
  }

  try {
    const actual = await realpath(candidate);
    if (actual !== staticRoot && !actual.startsWith(staticRoot + sep)) {
      sendJson(response, 404, { error: "NOT_FOUND" });
      return;
    }
    const info = await stat(actual);
    if (!info.isFile()) {
      sendJson(response, 404, { error: "NOT_FOUND" });
      return;
    }
    const content = await readFile(actual);
    const headers = {
      "Content-Type": CONTENT_TYPES[extname(actual)] || "application/octet-stream",
      "Cache-Control": "no-cache"
    };
    if (request.method === "HEAD") {
      response.writeHead(200, { ...securityHeaders(), ...headers, "Content-Length": String(info.size) });
      response.end();
      return;
    }
    send(response, 200, content, headers);
  } catch {
    sendJson(response, 404, { error: "NOT_FOUND" });
  }
}

const CAPABILITIES = Object.freeze([
  Object.freeze({ id: "qx.analysis", state: "available", operation: "POST /api/qx/analyze" }),
  Object.freeze({ id: "qx.diagnostics", state: "available", operation: "POST /api/qx/analyze" }),
  Object.freeze({ id: "qx.web-build", state: "available", operation: "POST /api/qx/build" }),
  Object.freeze({ id: "qx.build-orchestrator", state: "engine_only", operation: null }),
  Object.freeze({ id: "qx.android-build", state: "host_unavailable", operation: null }),
  Object.freeze({ id: "qx.smart-tests", state: "engine_only", operation: null }),
  Object.freeze({ id: "qx.approved-repair", state: "engine_only", operation: null })
]);

async function handleApi(request, response, pathname, persistenceHandler, localProvider) {
  if (pathname === "/api/local/import") {
    if (request.method !== "POST") {
      sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
      return;
    }
    let input;
    try {
      input = await readJson(request, MAX_IMPORT_BYTES);
    } catch (error) {
      sendJson(response, error.status || 400, { error: "INVALID_REQUEST", message: error.message });
      return;
    }
    if (Object.keys(input).length !== 1 || !Object.hasOwn(input, "export")) {
      sendJson(response, 400, { error: "INVALID_PROJECT_EXPORT" });
      return;
    }
    try {
      const result = await localProvider.importProject("ali-qx-local-workspace", input.export);
      sendJson(response, 201, result);
    } catch (error) {
      const status = error.code === "PROJECT_NAME_CONFLICT" ? 409 :
        error.code === "LOCAL_STORE_LIMIT" ? 413 :
        error.code === "INVALID_PROJECT_EXPORT" ? 400 : 503;
      sendJson(response, status, { error: error.code || "LOCAL_IMPORT_FAILED" });
    }
    return;
  }

  if (pathname === "/api/capabilities") {
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
      return;
    }
    sendJson(response, 200, {
      schemaVersion: "1.0.0",
      capabilities: CAPABILITIES
    });
    return;
  }
  if (pathname === "/api/health") {
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
      return;
    }
    sendJson(response, 200, {
      status: "ok",
      service: "ali-qx-web",
      qxCore: "available",
      authentication: "disabled",
      persistence: "local",
      workspace: "owner-device",
      networkBinding: "loopback"
    });
    return;
  }

  if (pathname === "/api/projects" || pathname.startsWith("/api/projects/")) {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    const method = request.method || "GET";
    const hasBody = !["GET", "HEAD"].includes(method);
    try {
      const apiRequest = new Request(url, {
        method,
        headers: request.headers,
        ...(hasBody ? { body: Readable.toWeb(request), duplex: "half" } : {})
      });
      const apiResponse = await persistenceHandler(apiRequest);
      const payload = Buffer.from(await apiResponse.arrayBuffer());
      send(response, apiResponse.status, payload, Object.fromEntries(apiResponse.headers.entries()));
    } catch {
      sendJson(response, 500, { error: "LOCAL_PERSISTENCE_INTERNAL_ERROR" });
    }
    return;
  }

  if (pathname === "/api/qx/analyze") {
    if (request.method !== "POST") {
      sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
      return;
    }
    let input;
    try {
      input = await readJson(request);
    } catch (error) {
      sendJson(response, error.status || 400, { error: "INVALID_REQUEST", message: error.message });
      return;
    }
    if (Object.keys(input).some((key) => key !== "source") ||
        typeof input.source !== "string" ||
        input.source.length === 0 ||
        input.source.length > MAX_SOURCE_CHARS) {
      sendJson(response, 400, { error: "INVALID_ANALYSIS_INPUT" });
      return;
    }

    let ast;
    try {
      ast = parseQX(input.source);
    } catch (error) {
      sendJson(response, 422, {
        status: "invalid",
        phase: "parse",
        diagnostics: [{
          code: error.code || "QX_PARSE_ERROR",
          message: error.message,
          location: error.location || null
        }]
      });
      return;
    }

    let semantic;
    try {
      semantic = analyzeQX(ast);
    } catch {
      sendJson(response, 500, { error: "QX_ANALYSIS_INTERNAL_ERROR" });
      return;
    }
    if (!semantic.valid) {
      sendJson(response, 422, {
        status: "invalid",
        phase: "semantic",
        diagnostics: semantic.diagnostics.slice(0, 200)
      });
      return;
    }

    try {
      const qir = lowerToQIR(ast, semantic);
      const qirDiagnostics = validateQIR(qir);
      if (qirDiagnostics.length) {
        sendJson(response, 422, {
          status: "invalid",
          phase: "qir",
          diagnostics: qirDiagnostics.slice(0, 200)
        });
        return;
      }
      const statements = ast.body || [];
      const statementTypes = [...new Set(statements.map((node) => node.type))].sort();
      const instructionCount = [qir.initializer, ...(qir.functions || [])]
        .flatMap((fn) => fn.blocks || [])
        .reduce((total, block) => total + (block.instructions || []).length, 0);
      sendJson(response, 200, {
        status: "analyzed",
        syntax: {
          topLevelStatements: statements.length,
          statementTypes
        },
        semantic: {
          valid: true,
          symbols: (semantic.symbols || []).slice(0, 200),
          functions: (semantic.functions || []).slice(0, 200),
          moduleCount: (semantic.module_metadata || []).length,
          componentCount: (semantic.component_metadata || []).length,
          eventCount: (semantic.event_metadata || []).length,
          triggerCount: (semantic.trigger_metadata || []).length
        },
        qir: {
          valid: true,
          version: qir.version || "unknown",
          globalCount: (qir.globals || []).length,
          functionCount: (qir.functions || []).length,
          instructionCount
        },
        diagnostics: []
      });
    } catch (error) {
      sendJson(response, 422, {
        status: "invalid",
        phase: "qir-lowering",
        diagnostics: [{
          code: error.code || "QX_QIR_LOWERING_ERROR",
          message: error.message
        }]
      });
    }
    return;
  }

  if (pathname === "/api/qx/build") {
    if (request.method !== "POST") {
      sendJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
      return;
    }
    let input;
    try {
      input = await readJson(request);
    } catch (error) {
      sendJson(response, error.status || 400, { error: "INVALID_REQUEST", message: error.message });
      return;
    }

    const allowedKeys = new Set(["source", "title", "uiLock", "grantedPermissions"]);
    if (Object.keys(input).some((key) => !allowedKeys.has(key)) ||
        typeof input.source !== "string" ||
        input.source.length === 0 ||
        input.source.length > MAX_SOURCE_CHARS ||
        (input.title !== undefined && typeof input.title !== "string") ||
        (input.grantedPermissions !== undefined && !Array.isArray(input.grantedPermissions))) {
      sendJson(response, 400, { error: "INVALID_BUILD_INPUT" });
      return;
    }

    try {
      const result = buildWebProject(input.source, {
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.uiLock === undefined ? {} : { uiLock: input.uiLock }),
        ...(input.grantedPermissions === undefined ? {} : { grantedPermissions: input.grantedPermissions })
      });
      sendJson(response, 200, {
        status: "built",
        format: result.format,
        files: result.files,
        metadata: result.metadata
      });
    } catch (error) {
      if (error instanceof QXWebBuildError) {
        sendJson(response, 422, {
          error: error.code,
          message: error.message,
          diagnostics: error.diagnostics
        });
        return;
      }
      sendJson(response, 500, { error: "QX_BUILD_INTERNAL_ERROR" });
    }
    return;
  }

  sendJson(response, 404, { error: "NOT_FOUND" });
}

export function getLocalListenHost(value = process.env.HOST) {
  const host = value || "127.0.0.1";
  if (!["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("ALI-QX personal server must bind to loopback only.");
  }
  return host;
}

export function createAppServer({ dataDirectory } = {}) {
  const localDataDirectory = dataDirectory ||
    process.env.ALI_QX_DATA_DIR ||
    resolve(homedir(), ".ali-qx", "data");
  const localProvider = createLocalPersistenceProvider({ dataDirectory: localDataDirectory });
  const persistenceHandler = createPersistenceHandler({
    provider: localProvider,
    verifyRequestOrigin(request) {
      const origin = request.headers.get("origin");
      if (!origin) return;
      const host = request.headers.get("host");
      if (!host || new URL(origin).host !== host) {
        throw new Error("CROSS_ORIGIN_REQUEST_DENIED");
      }
    }
  });

  return createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (origin) {
      const host = request.headers.host;
      let originHost = "";
      try { originHost = new URL(origin).host; } catch {}
      if (!host || originHost !== host) {
        sendJson(response, 403, { error: "CROSS_ORIGIN_REQUEST_DENIED" });
        return;
      }
    }

    let url;
    try {
      url = new URL(request.url || "/", "http://localhost");
    } catch {
      sendJson(response, 400, { error: "INVALID_URL" });
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url.pathname, persistenceHandler, localProvider);
      return;
    }
    await serveStatic(request, response, url.pathname);
  });
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  const host = getLocalListenHost();
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  const serverInstance = createAppServer();
  serverInstance.listen(port, host, () => {
    process.stdout.write(`ALI-QX Web listening on http://${host}:${port}\n`);
  });
}
