import { createServer } from "node:http";
import { performance } from "node:perf_hooks";

import { McpServer, fromJsonSchema } from "@modelcontextprotocol/server";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";

import {
  authorizeMcpTool,
  createBearerChallenge,
  createProtectedResourceMetadata
} from "./oauth-resource-server.js";

export const PRIVATE_HTTP_TOOL_ALLOWLIST = Object.freeze([
  "qx_environment_list",
  "qx_project_list",
  "qx_project_manifest_validate",
  "qx_project_diagnose"
]);

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function requestKey(actor, id) {
  return actor + ":" + typeof id + ":" + String(id);
}

function isJsonRpcId(value) {
  return (typeof value === "string" && value.length > 0 && value.length <= 128) ||
    (typeof value === "number" && Number.isSafeInteger(value));
}

function parseHostHeader(value) {
  if (typeof value !== "string" || value.length > 255) return null;
  try {
    const url = new URL("http://" + value);
    return { hostname: url.hostname, port: url.port };
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin, expectedPort) {
  if (origin === undefined) return true;
  if (typeof origin !== "string" || origin.length > 512) return false;
  try {
    const url = new URL(origin);
    return url.protocol === "http:" &&
      LOOPBACK_HOSTS.has(url.hostname) &&
      (url.port === String(expectedPort) || (url.port === "" && expectedPort === 80));
  } catch {
    return false;
  }
}

async function readJsonBody(request, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) fail("QX_MCP_HTTP_BODY_TOO_LARGE", "MCP HTTP request exceeds the configured body limit");
    chunks.push(chunk);
  }
  if (size === 0) return null;
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail("QX_MCP_HTTP_JSON_INVALID", "MCP HTTP request body is not valid JSON");
  }
  return { value, size };
}

function sendJson(response, statusCode, value, headers = {}) {
  if (response.headersSent || response.destroyed) return;
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  for (const [name, content] of Object.entries(headers)) response.setHeader(name, content);
  response.end(JSON.stringify(value));
}

function toolError(code, message, extra = {}) {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ code, message, ...extra }) }]
  };
}

function extractToolErrorCode(result) {
  if (typeof result?.structuredContent?.code === "string") return result.structuredContent.code;
  const text = result?.content?.find(item => item?.type === "text")?.text;
  if (typeof text === "string") {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed.code === "string") return parsed.code;
    } catch {}
  }
  return result?.isError === true ? "QX_MCP_TOOL_ERROR" : null;
}

function checkReadScope(principal) {
  if (!principal || principal.identityStatus !== "verified_human" ||
      !Array.isArray(principal.scopes) || !principal.scopes.includes("qx:read")) {
    fail("QX_MCP_SCOPE_INSUFFICIENT", "The authenticated principal lacks qx:read scope");
  }
}

function abortError(code, message) {
  return Object.assign(new Error(message), { code });
}

export function createQXStreamableHttpServer({
  server,
  oidcVerifier,
  resourceUrl,
  authorizationServerUrl,
  auditSink,
  requireAudit = true,
  allowedTools = PRIVATE_HTTP_TOOL_ALLOWLIST,
  host = "127.0.0.1",
  port = 8765,
  endpointPath = "/mcp",
  metadataPath = "/.well-known/oauth-protected-resource/mcp",
  maxBodyBytes = MAX_BODY_BYTES,
  maxToolExecutionMs = 120000,
  maxConcurrentRequests = 8,
  maxRequestsPerWindow = 60,
  rateWindowMs = 60000,
  clock = () => Date.now()
} = {}) {
  if (!server || typeof server.listTools !== "function" || typeof server.callTool !== "function") {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "A QX MCP server implementation is required");
  }
  if (!oidcVerifier || typeof oidcVerifier.verifyAuthorizationHeader !== "function") {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "An OIDC access-token verifier is required");
  }
  if (typeof requireAudit !== "boolean") {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "requireAudit must be a boolean");
  }
  if (requireAudit && typeof auditSink !== "function") {
    fail("QX_MCP_AUDIT_REQUIRED", "A durable audit sink is required before HTTP MCP can start");
  }
  if (typeof auditSink !== "function" && auditSink !== undefined) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "auditSink must be a function");
  }
  if (!LOOPBACK_HOSTS.has(host)) {
    fail("QX_MCP_HTTP_PUBLIC_BIND_DENIED", "Private MCP HTTP server may bind only to a loopback address");
  }
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "HTTP port must be between 0 and 65535");
  }
  if (typeof endpointPath !== "string" || !endpointPath.startsWith("/") || endpointPath.includes("?") || endpointPath.includes("#")) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "endpointPath must be an absolute path");
  }
  if (typeof metadataPath !== "string" || !metadataPath.startsWith("/") || metadataPath.includes("?") || metadataPath.includes("#") ||
      metadataPath === endpointPath) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "metadataPath must be an absolute path distinct from the MCP endpoint");
  }
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1024 || maxBodyBytes > MAX_BODY_BYTES) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "maxBodyBytes is outside the supported bound");
  }
  if (!Number.isSafeInteger(maxToolExecutionMs) || maxToolExecutionMs < 100 || maxToolExecutionMs > 300000) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "maxToolExecutionMs must be between 100 and 300000");
  }
  if (!Number.isSafeInteger(maxConcurrentRequests) || maxConcurrentRequests < 1 || maxConcurrentRequests > 32 ||
      !Number.isSafeInteger(maxRequestsPerWindow) || maxRequestsPerWindow < 1 || maxRequestsPerWindow > 1000 ||
      !Number.isSafeInteger(rateWindowMs) || rateWindowMs < 1000 || rateWindowMs > 3600000) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "HTTP concurrency or rate-limit configuration is invalid");
  }
  if (!Array.isArray(allowedTools) || allowedTools.length === 0 ||
      allowedTools.some(name => typeof name !== "string" || name.length > 128) ||
      new Set(allowedTools).size !== allowedTools.length) {
    fail("QX_MCP_HTTP_CONFIG_INVALID", "allowedTools must be a non-empty unique tool-name list");
  }

  const allowed = new Set(allowedTools);
  const knownTools = new Set(server.listTools().map(tool => tool.name));
  for (const name of allowed) {
    if (!knownTools.has(name)) fail("QX_MCP_HTTP_CONFIG_INVALID", "An allowlisted MCP tool is not registered: " + name);
  }

  const protectedResource = createProtectedResourceMetadata({
    resource: resourceUrl,
    authorizationServer: authorizationServerUrl
  });
  const activeRequests = new Map();
  const requestTimes = [];
  const httpServer = createServer();
  let listening = false;
  let actualPort = port;

  function consumeRateLimit() {
    const now = clock();
    while (requestTimes.length && requestTimes[0] <= now - rateWindowMs) requestTimes.shift();
    if (requestTimes.length >= maxRequestsPerWindow) return false;
    requestTimes.push(now);
    return true;
  }

  function metadataUrl() {
    return "http://127.0.0.1:" + actualPort + metadataPath;
  }

  function unauthorized(response) {
    const challenge = createBearerChallenge({
      resourceMetadataUrl: metadataUrl(),
      scopes: ["qx:read"]
    });
    sendJson(response, 401, { error: "unauthorized" }, {
      "www-authenticate": challenge
    });
  }

  async function audit(record) {
    if (!auditSink) return true;
    try {
      await auditSink(record);
      return true;
    } catch {
      return false;
    }
  }

  async function handle(request, response) {
    const hostInfo = parseHostHeader(request.headers.host);
    if (!hostInfo || !LOOPBACK_HOSTS.has(hostInfo.hostname)) {
      sendJson(response, 403, { error: "host_not_allowed" });
      return;
    }
    if (!isAllowedOrigin(request.headers.origin, actualPort)) {
      sendJson(response, 403, { error: "origin_not_allowed" });
      return;
    }

    const path = (request.url ?? "").split("?")[0];
    if (request.method === "GET" && path === metadataPath) {
      sendJson(response, 200, protectedResource);
      return;
    }
    if (request.method === "GET" && path === endpointPath) {
      sendJson(response, 405, { error: "method_not_allowed" }, { allow: "POST, DELETE" });
      return;
    }
    if (request.method === "DELETE" && path === endpointPath) {
      response.statusCode = 204;
      response.end();
      return;
    }
    if (request.method !== "POST" || path !== endpointPath) {
      sendJson(response, 404, { error: "not_found" });
      return;
    }

    if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
      sendJson(response, 415, { error: "content_type_must_be_application_json" });
      return;
    }

    let body;
    try {
      body = await readJsonBody(request, maxBodyBytes);
    } catch (error) {
      const tooLarge = error?.code === "QX_MCP_HTTP_BODY_TOO_LARGE";
      sendJson(response, tooLarge ? 413 : 400, { error: tooLarge ? "body_too_large" : "invalid_json" });
      return;
    }

    const authorization = request.headers.authorization;
    if (!body || !authorization) {
      unauthorized(response);
      return;
    }

    let principal;
    try {
      principal = await oidcVerifier.verifyAuthorizationHeader(authorization);
    } catch {
      unauthorized(response);
      return;
    }

    const message = body.value;
    if (!message || typeof message !== "object" || Array.isArray(message) ||
        message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      sendJson(response, 400, { error: "invalid_json_rpc_message" });
      return;
    }

    if (message.method === "notifications/initialized") {
      response.statusCode = 202;
      response.end();
      return;
    }

    if (message.method === "notifications/cancelled") {
      const targetId = message.params?.requestId;
      if (isJsonRpcId(targetId)) {
        const key = requestKey(principal.actor, targetId);
        const active = activeRequests.get(key);
        if (active && !active.controller.signal.aborted) {
          active.controller.abort(abortError("QX_MCP_REQUEST_CANCELLED", "Authenticated MCP client requested cancellation"));
        }
      }
      response.statusCode = 202;
      response.end();
      return;
    }

    if (!isJsonRpcId(message.id)) {
      sendJson(response, 400, { error: "request_id_required" });
      return;
    }

    if (message.method === "tools/call") {
      const toolName = message.params?.name;
      if (typeof toolName !== "string" || !allowed.has(toolName)) {
        sendJson(response, 403, { error: "tool_not_enabled_for_private_tunnel" });
        return;
      }
      try {
        authorizeMcpTool(principal, toolName);
      } catch {
        const ok = await audit({
          timestamp: new Date(clock()).toISOString(),
          actor: principal.actor,
          identityStatus: principal.identityStatus,
          requestId: message.id,
          method: message.method,
          toolName,
          phase: "denied",
          outcome: "denied",
          errorCode: "QX_MCP_TOOL_NOT_AUTHORIZED",
          requestBytes: body.size
        });
        sendJson(response, ok ? 403 : 503, { error: ok ? "forbidden" : "audit_unavailable" });
        return;
      }
    } else if (message.method === "tools/list" || message.method === "server/discover" ||
        message.method === "initialize" || message.method === "ping") {
      try {
        checkReadScope(principal);
      } catch {
        sendJson(response, 403, { error: "forbidden" });
        return;
      }
    } else {
      sendJson(response, 400, { error: "unsupported_mcp_method" });
      return;
    }

    if (!consumeRateLimit()) {
      sendJson(response, 429, { error: "rate_limited" }, { "retry-after": String(Math.ceil(rateWindowMs / 1000)) });
      return;
    }

    if (activeRequests.size >= maxConcurrentRequests) {
      sendJson(response, 429, { error: "too_many_active_requests" });
      return;
    }

    const key = requestKey(principal.actor, message.id);
    if (activeRequests.has(key)) {
      sendJson(response, 409, { error: "duplicate_active_request_id" });
      return;
    }

    const controller = new AbortController();
    const startedAt = clock();
    const startedPerf = performance.now();
    const deadlineTimer = setTimeout(() => {
      if (!controller.signal.aborted) {
        controller.abort(abortError("QX_MCP_REQUEST_DEADLINE_EXCEEDED", "MCP request exceeded its execution deadline"));
      }
    }, maxToolExecutionMs);

    activeRequests.set(key, { controller, principal });
    request.once("aborted", () => {
      if (!controller.signal.aborted) controller.abort(abortError("QX_MCP_REQUEST_CANCELLED", "HTTP client disconnected"));
    });
    response.once("close", () => {
      if (!response.writableEnded && !controller.signal.aborted) {
        controller.abort(abortError("QX_MCP_REQUEST_CANCELLED", "HTTP response closed before completion"));
      }
    });

    const mcpServer = new McpServer({
      name: server.name ?? "ALI-QX",
      version: server.version ?? "1.0.0"
    }, {
      supportedProtocolVersions: ["2026-07-28"]
    });

    for (const tool of server.listTools().filter(item => allowed.has(item.name))) {
      mcpServer.registerTool(tool.name, {
        title: tool.title ?? tool.name,
        description: tool.description ?? tool.name,
        inputSchema: fromJsonSchema(tool.inputSchema)
      }, async args => {
        if (controller.signal.aborted) {
          return toolError(controller.signal.reason?.code ?? "QX_MCP_REQUEST_CANCELLED", "MCP request was cancelled before tool execution");
        }

        const auditBase = {
          timestamp: new Date(clock()).toISOString(),
          actor: principal.actor,
          identityStatus: principal.identityStatus,
          requestId: message.id,
          method: "tools/call",
          toolName: tool.name,
          providerId: typeof args?.providerId === "string" ? args.providerId : null,
          projectId: typeof args?.projectId === "string" ? args.projectId : null,
          requestBytes: body.size
        };

        if (requireAudit && !(await audit({ ...auditBase, phase: "start", outcome: "started" }))) {
          return toolError("QX_MCP_AUDIT_START_FAILED", "Durable audit could not record the operation start; the tool was not executed");
        }

        let result;
        try {
          result = await server.callTool(tool.name, args, {
            signal: controller.signal,
            requestId: message.id,
            principal
          });
        } catch {
          result = toolError("QX_MCP_TOOL_FAILED", "MCP tool execution failed");
        }

        const elapsedMs = Math.max(0, Math.round(performance.now() - startedPerf));
        const abortCode = controller.signal.reason?.code;
        const outcome = abortCode === "QX_MCP_REQUEST_DEADLINE_EXCEEDED"
          ? "deadline_exceeded"
          : abortCode === "QX_MCP_REQUEST_CANCELLED" ? "cancelled"
            : result?.isError === true ? "tool_error" : "success";
        if (requireAudit && !(await audit({
          ...auditBase,
          timestamp: new Date(clock()).toISOString(),
          phase: "finish",
          outcome,
          durationMs: elapsedMs,
          errorCode: abortCode ?? extractToolErrorCode(result)
        }))) {
          return toolError("QX_MCP_AUDIT_FINISH_FAILED", "The operation may have completed, but its final audit record could not be persisted", {
            operationMayHaveCompleted: true
          });
        }
        return result;
      });
    }

    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(request, response, message);
    } catch {
      if (!response.headersSent && !response.destroyed) {
        sendJson(response, 500, { error: "mcp_transport_failed" });
      }
    } finally {
      clearTimeout(deadlineTimer);
      activeRequests.delete(key);
      try { await transport.close(); } catch {}
      try { await mcpServer.close?.(); } catch {}
    }
  }

  httpServer.on("request", (request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent && !response.destroyed) sendJson(response, 500, { error: "internal_server_error" });
    });
  });

  return Object.freeze({
    httpServer,
    get address() { return httpServer.address(); },
    get metadata() { return protectedResource; },
    get metadataPath() { return metadataPath; },
    async listen() {
      if (listening) return httpServer.address();
      await new Promise((resolve, reject) => {
        const onError = error => {
          httpServer.off("listening", onListening);
          reject(error);
        };
        const onListening = () => {
          httpServer.off("error", onError);
          resolve();
        };
        httpServer.once("error", onError);
        httpServer.once("listening", onListening);
        httpServer.listen(port, host);
      });
      const address = httpServer.address();
      if (!address || typeof address === "string") fail("QX_MCP_HTTP_LISTEN_FAILED", "Unexpected HTTP server address");
      actualPort = address.port;
      listening = true;
      return address;
    },
    async close() {
      for (const active of activeRequests.values()) {
        if (!active.controller.signal.aborted) {
          active.controller.abort(abortError("QX_MCP_REQUEST_CANCELLED", "Private MCP HTTP server is shutting down"));
        }
      }
      if (!listening) return;
      await new Promise((resolve, reject) => {
        httpServer.close(error => error ? reject(error) : resolve());
      });
      listening = false;
    }
  });
}
