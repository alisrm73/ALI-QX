import readline from "node:readline";

const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2024-11-05",
  "2025-03-26",
  "2025-06-18"
]);
const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;

function writeMessage(output, message) {
  output.write(JSON.stringify(message) + "\n");
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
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

  let initialized = false;
  let closed = false;

  async function handle(message) {
    if (!message || typeof message !== "object" || Array.isArray(message) ||
        message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      if (message && Object.hasOwn(message, "id")) {
        writeMessage(output, rpcError(message.id, -32600, "Invalid JSON-RPC request"));
      }
      return;
    }
    const hasId = Object.hasOwn(message, "id");
    const id = hasId ? message.id : null;
    const params = message.params && typeof message.params === "object" &&
      !Array.isArray(message.params) ? message.params : {};

    try {
      if (message.method === "initialize") {
        const requested = params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requested)
          ? requested : "2024-11-05";
        writeMessage(output, {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: server.name, version: server.version }
          }
        });
        return;
      }

      if (message.method === "notifications/initialized") {
        initialized = true;
        return;
      }

      if (message.method === "ping") {
        if (hasId) writeMessage(output, { jsonrpc: "2.0", id, result: {} });
        return;
      }

      if (message.method === "tools/list") {
        if (!initialized) {
          if (hasId) writeMessage(output, rpcError(id, -32002, "Server has not received notifications/initialized"));
          return;
        }
        writeMessage(output, {
          jsonrpc: "2.0",
          id,
          result: { tools: server.listTools() }
        });
        return;
      }

      if (message.method === "tools/call") {
        if (!initialized) {
          writeMessage(output, rpcError(id, -32002, "Server has not received notifications/initialized"));
          return;
        }
        const name = params.name;
        if (typeof name !== "string" || name.length > 120) {
          writeMessage(output, rpcError(id, -32602, "tools/call requires a valid tool name"));
          return;
        }
        const toolResult = await server.callTool(name, params.arguments ?? {});
        writeMessage(output, { jsonrpc: "2.0", id, result: toolResult });
        return;
      }

      if (hasId) writeMessage(output, rpcError(id, -32601, "Method not found"));
    } catch (error) {
      onError(error);
      if (hasId) writeMessage(output, rpcError(id, -32603, "Internal MCP server error"));
    }
  }

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on("line", line => {
    if (Buffer.byteLength(line, "utf8") > MAX_MESSAGE_BYTES) {
      onError(new Error("MCP message exceeded the 2 MiB limit"));
      return;
    }
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      onError(new Error("Invalid JSON received on MCP stdio"));
      return;
    }
    void handle(message);
  });
  rl.on("close", () => { closed = true; });

  return Object.freeze({
    close() {
      if (!closed) rl.close();
    }
  });
}
