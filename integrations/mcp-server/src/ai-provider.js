const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_TOOL_ROUNDS = 8;
const MAX_TOOL_ARGUMENT_BYTES = 2 * 1024 * 1024;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function normalizeBaseUrl(value) {
  let url;
  try { url = new URL(value); }
  catch { fail("QX_AI_CONFIG_INVALID", "baseUrl must be an absolute HTTP(S) URL"); }
  if (!["http:", "https:"].includes(url.protocol) ||
      url.username || url.password || url.search || url.hash) {
    fail("QX_AI_CONFIG_INVALID", "baseUrl must be an HTTP(S) origin/path without credentials, query, or fragment");
  }
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !localHost) {
    fail("QX_AI_CONFIG_INSECURE_ENDPOINT", "Non-local AI endpoints must use HTTPS");
  }
  return url.toString().replace(/\/+$/, "");
}

function boundedInteger(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail("QX_AI_CONFIG_INVALID", name + " must be an integer between " + min + " and " + max);
  }
  return value;
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 200) {
    fail("QX_AI_INPUT_INVALID", "messages must contain between 1 and 200 entries");
  }
  return messages.map((message, index) => {
    if (!isPlainObject(message) ||
        !["system", "developer", "user", "assistant"].includes(message.role) ||
        !(typeof message.content === "string" || message.content === null)) {
      fail("QX_AI_INPUT_INVALID", "messages[" + index + "] has an unsupported role or content");
    }
    const normalized = { role: message.role, content: message.content };
    if (message.name !== undefined) normalized.name = String(message.name).slice(0, 64);
    return normalized;
  });
}

function serializeToolResult(result) {
  if (result?.structuredContent !== undefined) {
    return JSON.stringify(result.structuredContent);
  }
  if (Array.isArray(result?.content)) {
    return result.content.map(item => {
      if (item?.type === "text") return item.text;
      return JSON.stringify(item);
    }).join("\n");
  }
  return JSON.stringify(result ?? null);
}

/**
 * Creates a configurable adapter for APIs implementing the OpenAI Chat
 * Completions tool-calling contract. No vendor SDK or vendor-specific runtime
 * is required; the caller supplies the endpoint, model, and optional key.
 *
 * The supplied MCP server is the tool boundary. This adapter never grants
 * permissions beyond the tools exposed by that server.
 */
export function createOpenAICompatibleAIProvider({
  baseUrl,
  apiKey,
  model,
  fetchImpl = globalThis.fetch,
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxToolRounds = DEFAULT_MAX_TOOL_ROUNDS,
  chatCompletionsPath = "/chat/completions"
} = {}) {
  const endpoint = normalizeBaseUrl(baseUrl);
  if (typeof model !== "string" || !model.trim() || model.length > 200) {
    fail("QX_AI_CONFIG_INVALID", "model must be a non-empty string of at most 200 characters");
  }
  if (apiKey !== undefined && apiKey !== null &&
      (typeof apiKey !== "string" || apiKey.length > 8192)) {
    fail("QX_AI_CONFIG_INVALID", "apiKey must be a string of at most 8192 characters");
  }
  if (typeof fetchImpl !== "function") {
    fail("QX_AI_CONFIG_INVALID", "fetchImpl must be a fetch-compatible function");
  }
  if (!isPlainObject(headers) ||
      Object.entries(headers).some(([key, value]) =>
        !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) ||
        typeof value !== "string" || value.length > 4096 ||
        /^(authorization|host|content-length)$/i.test(key))) {
    fail("QX_AI_CONFIG_INVALID", "headers must contain safe string header values");
  }
  const timeout = boundedInteger(timeoutMs, "timeoutMs", 1000, 300000);
  const rounds = boundedInteger(maxToolRounds, "maxToolRounds", 0, 32);
  if (typeof chatCompletionsPath !== "string" ||
      !chatCompletionsPath.startsWith("/") ||
      chatCompletionsPath.startsWith("//") ||
      chatCompletionsPath.includes("..") ||
      chatCompletionsPath.length > 256) {
    fail("QX_AI_CONFIG_INVALID", "chatCompletionsPath must be a bounded absolute path");
  }

  const requestUrl = endpoint + chatCompletionsPath;
  const providerHeaders = Object.freeze({ ...headers });

  async function request(messages, tools, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timeoutHandle = setTimeout(() => controller.abort(
      new Error("AI provider request timed out")
    ), timeout);

    try {
      const requestHeaders = {
        "content-type": "application/json",
        ...providerHeaders
      };
      if (apiKey) requestHeaders.authorization = "Bearer " + apiKey;
      const response = await fetchImpl(requestUrl, {
        method: "POST",
        headers: requestHeaders,
        body: JSON.stringify({
          model: model.trim(),
          messages,
          ...(tools.length ? {
            tools,
            tool_choice: "auto"
          } : {})
        }),
        signal: controller.signal
      });
      const body = await response.text();
      let payload;
      try { payload = body ? JSON.parse(body) : {}; }
      catch { fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned non-JSON content"); }
      if (!response.ok) {
        const message = typeof payload?.error?.message === "string"
          ? payload.error.message.slice(0, 1000)
          : "AI endpoint returned HTTP " + response.status;
        const error = new Error(message);
        error.code = "QX_AI_PROVIDER_HTTP_" + response.status;
        throw error;
      }
      const choice = payload?.choices?.[0];
      if (!isPlainObject(choice) || !isPlainObject(choice.message)) {
        fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint did not return a Chat Completions choice");
      }
      return choice.message;
    } catch (error) {
      if (controller.signal.aborted && !signal?.aborted) {
        const timeoutError = new Error("AI provider request timed out");
        timeoutError.code = "QX_AI_PROVIDER_TIMEOUT";
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timeoutHandle);
      signal?.removeEventListener("abort", abort);
    }
  }

  return Object.freeze({
    id: "openai-compatible",
    model: model.trim(),
    endpoint: requestUrl,
    async run({ mcpServer, messages, signal } = {}) {
      if (!mcpServer || typeof mcpServer.listTools !== "function" ||
          typeof mcpServer.callTool !== "function") {
        fail("QX_AI_MCP_SERVER_REQUIRED", "A QX MCP server instance is required");
      }
      const conversation = normalizeMessages(messages);
      const definitions = mcpServer.listTools();
      if (!Array.isArray(definitions) || definitions.length > 128) {
        fail("QX_AI_MCP_TOOLS_INVALID", "MCP server returned an invalid or oversized tool list");
      }
      const allowedToolNames = new Set(definitions.map(tool => tool?.name).filter(name => typeof name === "string"));
      const tools = definitions.map(tool => {
        if (!isPlainObject(tool) || typeof tool.name !== "string" ||
            !isPlainObject(tool.inputSchema)) {
          fail("QX_AI_MCP_TOOLS_INVALID", "MCP tool definitions must include a name and inputSchema");
        }
        return {
          type: "function",
          function: {
            name: tool.name,
            description: String(tool.description ?? "").slice(0, 2000),
            parameters: tool.inputSchema
          }
        };
      });

      for (let round = 0; round <= rounds; round += 1) {
        if (signal?.aborted) {
          const error = new Error("AI request was cancelled");
          error.code = "QX_AI_REQUEST_CANCELLED";
          throw error;
        }
        const assistantMessage = await request(conversation, tools, signal);
        const toolCalls = assistantMessage.tool_calls ?? [];
        if (!Array.isArray(toolCalls) || toolCalls.length > 32) {
          fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned an invalid tool_calls list");
        }
        if (toolCalls.length === 0) {
          return Object.freeze({
            provider: "openai-compatible",
            model: model.trim(),
            message: assistantMessage,
            rounds: round
          });
        }
        if (round === rounds) {
          fail("QX_AI_TOOL_ROUND_LIMIT", "AI provider exceeded the configured tool-call round limit");
        }

        conversation.push({
          role: "assistant",
          content: assistantMessage.content ?? null,
          tool_calls: toolCalls
        });

        for (const call of toolCalls) {
          const name = call?.function?.name;
          const rawArguments = call?.function?.arguments;
          if (call?.type !== "function" || typeof call.id !== "string" || !call.id ||
              typeof name !== "string" || !allowedToolNames.has(name) ||
              typeof rawArguments !== "string" ||
              Buffer.byteLength(rawArguments, "utf8") > MAX_TOOL_ARGUMENT_BYTES) {
            fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned an unknown tool or invalid/oversized tool arguments");
          }
          let args;
          try { args = JSON.parse(rawArguments); }
          catch { fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned malformed tool arguments"); }
          if (!isPlainObject(args)) {
            fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI tool arguments must be a JSON object");
          }
          const result = await mcpServer.callTool(name, args, { signal });
          conversation.push({
            role: "tool",
            tool_call_id: String(call.id ?? "").slice(0, 200),
            content: serializeToolResult(result)
          });
        }
      }
      fail("QX_AI_TOOL_ROUND_LIMIT", "AI provider tool-call round limit reached");
    }
  });
}
