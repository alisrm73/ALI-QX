const PROTOCOL_VERSION = "2026-07-28";
const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;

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
    (Number.isSafeInteger(id) && id >= 0);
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

export function createQXStdioTransport(server, {
  input = process.stdin,
  output = process.stdout,
  onError = error => process.stderr.write(String(error?.stack ?? error) + "\n")
} = {}) {
  if (!server || typeof server.callTool !== "function" ||
      typeof server.listTools !== "function") {
    throw new TypeError("A QX MCP server instance is required");
  }

  const serverInfo = { name: server.name, version: server.version };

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
      writeMessage(output, rpcError(id, -32600, "Request id must be a non-empty string or non-negative safe integer"));
      return;
    }

    // Notifications are one-way. This server currently has no notification
    // features; cancellation is acknowledged by stopping no work because all
    // current tool operations are awaited synchronously within their request.
    if (!hasId) return;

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
        const toolResult = await server.callTool(name, params.arguments ?? {});
        writeMessage(output, {
          jsonrpc: "2.0",
          id,
          result: {
            ...toolResult,
            resultType: "complete",
            _meta: { "io.modelcontextprotocol/serverInfo": serverInfo }
          }
        });
        return;
      }

      writeMessage(output, rpcError(id, -32601, "Method not found"));
    } catch (error) {
      onError(error);
      writeMessage(output, rpcError(id, -32603, "Internal MCP server error"));
    }
  }

  const { createInterface } = await import("node:readline");
  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on("line", line => {
    if (Buffer.byteLength(line, "utf8") > MAX_MESSAGE_BYTES) {
      onError(new Error("MCP message exceeded the 2 MiB limit"));
      writeMessage(output, rpcError(undefined, -32700, "Parse error"));
      return;
    }
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      onError(new Error("Invalid JSON received on MCP stdio"));
      writeMessage(output, rpcError(undefined, -32700, "Parse error"));
      return;
    }
    void handle(message);
  });

  return Object.freeze({
    close() {
      rl.close();
    }
  });
}
