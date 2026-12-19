import readline from "node:readline";

const PROTOCOL_VERSION = "2026-07-28";
const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_CONCURRENT_REQUESTS = 8;
const DEFAULT_MAX_REQUESTS_PER_WINDOW = 60;
const DEFAULT_RATE_WINDOW_MS = 60_000;
const DEFAULT_MAX_TOOL_EXECUTION_MS = 120_000;

function writeMessage(output, message) {
  output.write(JSON.stringify(message) + "\n");
}

function rpcError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  const response = { jsonrpc: "2.0", error };
  if (id !== undefined) response.id = id;
  return response;
}

function validRequestId(id) {
  return (typeof id === "string" && id.length > 0) ||
    Number.isSafeInteger(id);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function validateRequestMeta(params) {
  const meta = params?._meta;
  if (!isPlainObject(meta) ||
      typeof meta["io.modelcontextprotocol/protocolVersion"] !== "string" ||
      !isPlainObject(meta["io.modelcontextprotocol/clientCapabilities"])) {
    return { valid: false, error: "Every MCP request requires protocolVersion and clientCapabilities in params._meta" };
  }
  if (meta["io.modelcontextprotocol/protocolVersion"] !== PROTOCOL_VERSION) {
    return {
      valid: false,
      unsupported: true,
      error: "Unsupported MCP protocol version",
      data: { supportedVersions: [PROTOCOL_VERSION] }
    };
  }
  return { valid: true };
}

function boundedOption(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new TypeError(name + " must be an integer between " + min + " and " + max);
  }
  return value;
}

async function auditRecord(onAudit, onError, record, { required = false } = {}) {
  try {
    await onAudit(Object.freeze(record));
    return true;
  } catch (error) {
    try { onError(error); } catch { /* Keep the transport alive if the error hook fails. */ }
    return !required;
  }
}

export function createQXStdioTransport(server, {
  input = process.stdin,
  output = process.stdout,
  onError = error => process.stderr.write(String(error?.stack ?? error) + "\n"),
  onAudit = record => process.stderr.write("[QX-MCP-AUDIT] " + JSON.stringify(record) + "\n"),
  maxConcurrentRequests = DEFAULT_MAX_CONCURRENT_REQUESTS,
  maxRequestsPerWindow = DEFAULT_MAX_REQUESTS_PER_WINDOW,
  rateWindowMs = DEFAULT_RATE_WINDOW_MS,
  clock = () => Date.now(),
  maxToolExecutionMs = DEFAULT_MAX_TOOL_EXECUTION_MS,
  toolExecutionMsByName = Object.freeze({}),
  requireAudit = false
} = {}) {
  if (!server || typeof server.callTool !== "function" ||
      typeof server.listTools !== "function") {
    throw new TypeError("A QX MCP server instance is required");
  }
  if (typeof onError !== "function" || typeof onAudit !== "function" || typeof clock !== "function" ||
      typeof requireAudit !== "boolean") {
    throw new TypeError("onError, onAudit, and clock must be functions and requireAudit must be boolean");
  }

  boundedOption(maxConcurrentRequests, "maxConcurrentRequests", 1, 64);
  boundedOption(maxRequestsPerWindow, "maxRequestsPerWindow", 1, 10000);
  boundedOption(rateWindowMs, "rateWindowMs", 1000, 3600000);
  boundedOption(maxToolExecutionMs, "maxToolExecutionMs", 100, 300000);
  if (!isPlainObject(toolExecutionMsByName)) {
    throw new TypeError("toolExecutionMsByName must be a plain object");
  }
  const toolExecutionDeadlines = new Map();
  for (const [toolName, timeoutMs] of Object.entries(toolExecutionMsByName)) {
    if (!/^[a-z][a-z0-9_]{0,95}$/.test(toolName)) {
      throw new TypeError("toolExecutionMsByName contains an invalid tool name");
    }
    toolExecutionDeadlines.set(toolName,
      boundedOption(timeoutMs, "toolExecutionMsByName." + toolName, 100, 300000));
  }

  const serverInfo = { name: server.name, version: server.version };
  let activeRequests = 0;
  const activeRequestsById = new Map();
  let rateWindowStartedAt = clock();
  let requestsInWindow = 0;

  function consumeRateLimit(now) {
    if (now < rateWindowStartedAt || now - rateWindowStartedAt >= rateWindowMs) {
      rateWindowStartedAt = now;
      requestsInWindow = 0;
    }
    if (requestsInWindow >= maxRequestsPerWindow) return false;
    requestsInWindow += 1;
    return true;
  }

  function auditToolCall({ id, name, args, requestBytes, startedAt, outcome, errorCode, phase = "finish" }) {
    const endedAt = clock();
    const record = {
      timestamp: new Date(phase === "start" ? startedAt : endedAt).toISOString(),
      actor: "stdio-client",
      requestId: id,
      method: "tools/call",
      toolName: name,
      providerId: typeof args?.providerId === "string" ? args.providerId : null,
      projectId: typeof args?.projectId === "string" ? args.projectId : null,
      outcome,
      durationMs: phase === "start" ? 0 : Math.max(0, endedAt - startedAt),
      requestBytes,
      errorCode: errorCode ?? null
    };
    if (requireAudit) record.phase = phase;
    return auditRecord(onAudit, onError, record, { required: requireAudit });
  }

  function auditFailureResponse(id, phase, operationMayHaveCompleted = phase !== "start") {
    return rpcError(
      id,
      -32050,
      phase === "start"
        ? "Durable audit is unavailable; the tool was not executed"
        : "Durable audit finalization failed; the tool outcome may be unknown",
      {
        code: "QX_MCP_AUDIT_UNAVAILABLE",
        operationMayHaveCompleted
      }
    );
  }

  async function handle(message) {
    if (!message || typeof message !== "object" || Array.isArray(message) ||
        message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      if (message && Object.hasOwn(message, "id")) {
        writeMessage(output, rpcError(message.id, -32600, "Invalid JSON-RPC request"));
      } else {
        writeMessage(output, rpcError(undefined, -32600, "Invalid JSON-RPC request"));
      }
      return;
    }

    const hasId = Object.hasOwn(message, "id");
    const id = hasId ? message.id : undefined;
    if (hasId && !validRequestId(id)) {
      writeMessage(output, rpcError(undefined, -32600, "Request id must be a non-empty string or integer"));
      return;
    }

    if (hasId && activeRequestsById.has(id)) {
      writeMessage(output, rpcError(id, -32600, "Duplicate active JSON-RPC request id"));
      return;
    }

    // MCP cancellation is a notification and therefore has no JSON-RPC id.
    if (!hasId) {
      if (message.method === "notifications/cancelled") {
        const requestId = message.params?.requestId;
        const active = activeRequestsById.get(requestId);
        if (active && !active.controller.signal.aborted) {
          active.controller.abort(Object.assign(
            new Error(typeof message.params?.reason === "string"
              ? message.params.reason.slice(0, 500)
              : "MCP client requested cancellation"),
            { code: "QX_MCP_REQUEST_CANCELLED" }
          ));
        }
      }
      return;
    }

    const params = isPlainObject(message.params) ? message.params : {};
    const metaCheck = validateRequestMeta(params);
    if (!metaCheck.valid) {
      writeMessage(output, rpcError(
        id,
        metaCheck.unsupported ? -32022 : -32602,
        metaCheck.error,
        metaCheck.data
      ));
      return;
    }

    try {
      if (message.method === "server/discover") {
        writeMessage(output, {
          jsonrpc: "2.0",
          id,
          result: {
            resultType: "complete",
            supportedVersions: [PROTOCOL_VERSION],
            capabilities: { tools: { listChanged: false } },
            _meta: { "io.modelcontextprotocol/serverInfo": serverInfo },
            ttlMs: 0,
            cacheScope: "private"
          }
        });
        return;
      }

      if (message.method === "tools/list") {
        writeMessage(output, {
          jsonrpc: "2.0",
          id,
          result: {
            resultType: "complete",
            tools: server.listTools(),
            _meta: { "io.modelcontextprotocol/serverInfo": serverInfo },
            ttlMs: 0,
            cacheScope: "private"
          }
        });
        return;
      }

      if (message.method === "tools/call") {
        const name = params.name;
        if (typeof name !== "string" || name.length > 120) {
          writeMessage(output, rpcError(id, -32602, "tools/call requires a valid tool name"));
          return;
        }

        const rawArgs = params.arguments ?? {};
        const args = isPlainObject(rawArgs) ? rawArgs : {};
        const requestBytes = Buffer.byteLength(JSON.stringify(message), "utf8");
        const startedAt = clock();

        if (requireAudit) {
          const auditStarted = await auditToolCall({
            id, name, args, requestBytes, startedAt,
            outcome: "started", phase: "start"
          });
          if (!auditStarted) {
            writeMessage(output, auditFailureResponse(id, "start"));
            return;
          }
        }

        if (!consumeRateLimit(startedAt)) {
          const audited = await auditToolCall({ id, name, args, requestBytes, startedAt, outcome: "rate_limited", errorCode: "QX_MCP_RATE_LIMITED" });
          writeMessage(output, audited
            ? rpcError(id, -32029, "MCP tool request rate limit exceeded")
            : auditFailureResponse(id, "finish", false));
          return;
        }

        if (activeRequests >= maxConcurrentRequests) {
          const audited = await auditToolCall({ id, name, args, requestBytes, startedAt, outcome: "concurrency_limited", errorCode: "QX_MCP_CONCURRENCY_LIMITED" });
          writeMessage(output, audited
            ? rpcError(id, -32028, "MCP server is at its concurrent request limit")
            : auditFailureResponse(id, "finish", false));
          return;
        }

        activeRequests += 1;
        const controller = new AbortController();
        const executionDeadlineMs = toolExecutionDeadlines.get(name) ?? maxToolExecutionMs;
        const deadlineTimer = setTimeout(() => {
          if (!controller.signal.aborted) {
            controller.abort(Object.assign(
              new Error("MCP tool request exceeded its configured execution deadline"),
              { code: "QX_MCP_REQUEST_DEADLINE_EXCEEDED" }
            ));
          }
        }, executionDeadlineMs);
        activeRequestsById.set(id, {
          controller,
          toolName: name,
          deadlineAt: startedAt + executionDeadlineMs
        });
        try {
          const toolResult = await server.callTool(name, rawArgs, {
            signal: controller.signal,
            requestId: id,
            deadlineAt: startedAt + executionDeadlineMs
          });
          const isError = toolResult?.isError === true;
          const abortCode = controller.signal.reason?.code;
          const toolCode = toolResult?.structuredContent?.code;
          const toolCancelled = toolResult?.structuredContent?.status === "cancelled" ||
            abortCode === "QX_MCP_REQUEST_CANCELLED" ||
            toolCode === "QX_MCP_REQUEST_CANCELLED";
          const outcome = abortCode === "QX_MCP_REQUEST_DEADLINE_EXCEEDED"
            ? "deadline_exceeded"
            : toolCancelled ? "cancelled"
              : controller.signal.aborted ? "completed_after_abort"
                : isError ? "tool_error" : "success";
          const audited = await auditToolCall({
            id, name, args, requestBytes, startedAt,
            outcome,
            errorCode: abortCode ?? (isError ? toolCode ?? "QX_MCP_TOOL_ERROR" : null)
          });
          if (!audited) {
            writeMessage(output, auditFailureResponse(id, "finish"));
            return;
          }
          writeMessage(output, {
            jsonrpc: "2.0",
            id,
            result: {
              ...toolResult,
              resultType: "complete",
              _meta: { "io.modelcontextprotocol/serverInfo": serverInfo }
            }
          });
        } catch (error) {
          const audited = await auditToolCall({
            id, name, args, requestBytes, startedAt,
            outcome: "transport_error",
            errorCode: typeof error?.code === "string" ? error.code : "QX_MCP_TRANSPORT_ERROR"
          });
          if (!audited) {
            writeMessage(output, auditFailureResponse(id, "finish"));
            return;
          }
          throw error;
        } finally {
          clearTimeout(deadlineTimer);
          activeRequestsById.delete(id);
          activeRequests -= 1;
        }
        return;
      }

      writeMessage(output, rpcError(id, -32601, "Method not found"));
    } catch (error) {
      try { onError(error); } catch { /* Keep the transport alive if the error hook fails. */ }
      writeMessage(output, rpcError(id, -32603, "Internal MCP server error"));
    }
  }

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on("line", line => {
    if (Buffer.byteLength(line, "utf8") > MAX_MESSAGE_BYTES) {
      try { onError(new Error("MCP message exceeded the 2 MiB limit")); } catch {}
      writeMessage(output, rpcError(undefined, -32700, "Parse error"));
      return;
    }
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      try { onError(new Error("Invalid JSON received on MCP stdio")); } catch {}
      writeMessage(output, rpcError(undefined, -32700, "Parse error"));
      return;
    }
    void handle(message);
  });

  return Object.freeze({
    close() {
      rl.close();
      for (const active of activeRequestsById.values()) {
        if (!active.controller.signal.aborted) {
          active.controller.abort(Object.assign(
            new Error("MCP transport is shutting down"),
            { code: "QX_MCP_REQUEST_CANCELLED" }
          ));
        }
      }
    }
  });
}
