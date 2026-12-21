const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function normalizeEndpoint(value) {
  let url;
  try { url = new URL(value); }
  catch { fail("QX_AI_CONFIG_INVALID", "baseUrl must be an absolute HTTP(S) URL"); }
  if (!["http:", "https:"].includes(url.protocol) ||
      url.username || url.password || url.search || url.hash) {
    fail("QX_AI_CONFIG_INVALID", "baseUrl must not contain credentials, query, or fragment");
  }
  const loopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !loopback) {
    fail("QX_AI_CONFIG_INSECURE_ENDPOINT", "Remote AI endpoints must use HTTPS");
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
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 100) {
    fail("QX_AI_INPUT_INVALID", "messages must contain between 1 and 100 entries");
  }
  return messages.map((message, index) => {
    if (!isPlainObject(message) ||
        !["system", "developer", "user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        message.content.length > 100_000) {
      fail("QX_AI_INPUT_INVALID", "messages[" + index + "] has an unsupported role or content");
    }
    return { role: message.role, content: message.content };
  });
}

/**
 * OpenAI Chat Completions-compatible chat adapter.
 *
 * Deliberately has no MCP server, tool definitions, or tool dispatcher.
 * Tool access must be added later through a separately reviewed, explicit
 * allowlist; model output can never choose arbitrary QX capabilities here.
 */
export function createOpenAICompatibleAIProvider({
  baseUrl,
  apiKey,
  model,
  fetchImpl = globalThis.fetch,
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  chatCompletionsPath = "/chat/completions"
} = {}) {
  const endpoint = normalizeEndpoint(baseUrl);
  if (typeof model !== "string" || !model.trim() || model.length > 200) {
    fail("QX_AI_CONFIG_INVALID", "model must be a non-empty string of at most 200 characters");
  }
  if (apiKey !== undefined && apiKey !== null &&
      (typeof apiKey !== "string" || apiKey.length > 8192)) {
    fail("QX_AI_CONFIG_INVALID", "apiKey must be a string of at most 8192 characters");
  }
  if (typeof fetchImpl !== "function" || !isPlainObject(headers) ||
      Object.entries(headers).some(([key, value]) =>
        !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) ||
        typeof value !== "string" || value.length > 4096 ||
        /^(authorization|host|content-length)$/i.test(key))) {
    fail("QX_AI_CONFIG_INVALID", "fetchImpl or request headers are invalid");
  }
  const timeout = boundedInteger(timeoutMs, "timeoutMs", 1000, 300_000);
  if (typeof chatCompletionsPath !== "string" ||
      !chatCompletionsPath.startsWith("/") ||
      chatCompletionsPath.startsWith("//") ||
      chatCompletionsPath.includes("..") ||
      chatCompletionsPath.length > 256) {
    fail("QX_AI_CONFIG_INVALID", "chatCompletionsPath must be a bounded absolute path");
  }

  const requestUrl = endpoint + chatCompletionsPath;
  const providerHeaders = Object.freeze({ ...headers });

  return Object.freeze({
    id: "openai-compatible",
    model: model.trim(),
    endpoint: requestUrl,
    async run({ messages, signal } = {}) {
      const conversation = normalizeMessages(messages);
      if (signal?.aborted) {
        fail("QX_AI_REQUEST_CANCELLED", "AI request was cancelled");
      }
      const controller = new AbortController();
      const abort = () => controller.abort(signal?.reason);
      signal?.addEventListener("abort", abort, { once: true });
      const timeoutHandle = setTimeout(() => controller.abort(
        Object.assign(new Error("AI provider request timed out"), { code: "QX_AI_PROVIDER_TIMEOUT" })
      ), timeout);

      try {
        const requestHeaders = {
          "content-type": "application/json",
          accept: "application/json",
          ...providerHeaders
        };
        if (apiKey) requestHeaders.authorization = "Bearer " + apiKey;
        const response = await fetchImpl(requestUrl, {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify({ model: model.trim(), messages: conversation }),
          signal: controller.signal,
          redirect: "error"
        });
        if (response.redirected) {
          fail("QX_AI_PROVIDER_REDIRECT_REJECTED", "AI endpoint redirects are not permitted");
        }
        if (!response.ok) {
          const error = new Error("AI endpoint returned HTTP " + response.status);
          error.code = "QX_AI_PROVIDER_HTTP_" + response.status;
          throw error;
        }
        const contentType = response.headers?.get?.("content-type") ?? "";
        if (!/^application\\/(?:[a-z0-9.+-]+\\+)?json(?:\\s*;|\\s*$)/i.test(contentType)) {
          fail("QX_AI_PROVIDER_CONTENT_TYPE_INVALID", "AI endpoint must return a JSON content type");
        }
        const contentLength = response.headers?.get?.("content-length");
        if (contentLength !== null && contentLength !== undefined) {
          if (!/^\\d+$/.test(contentLength)) {
            fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned an invalid Content-Length");
          }
          if (Number(contentLength) > MAX_RESPONSE_BYTES) {
            fail("QX_AI_PROVIDER_RESPONSE_TOO_LARGE", "AI endpoint response exceeded the 1 MiB limit");
          }
        }
        if (!response.body || typeof response.body.getReader !== "function") {
          fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint response body is not stream-readable");
        }
        const reader = response.body.getReader();
        const chunks = [];
        let totalBytes = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = Buffer.from(value);
            totalBytes += chunk.length;
            if (totalBytes > MAX_RESPONSE_BYTES) {
              await reader.cancel().catch(() => {});
              fail("QX_AI_PROVIDER_RESPONSE_TOO_LARGE", "AI endpoint response exceeded the 1 MiB limit");
            }
            chunks.push(chunk);
          }
        } finally {
          reader.releaseLock();
        }
        let body;
        try { body = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
        catch { fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned invalid UTF-8"); }
        let payload;
        try { payload = body ? JSON.parse(body) : {}; }
        catch { fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint returned non-JSON content"); }
        const message = payload?.choices?.[0]?.message;
        if (!isPlainObject(message) || typeof message.content !== "string") {
          fail("QX_AI_PROVIDER_INVALID_RESPONSE", "AI endpoint did not return a text assistant message");
        }
        return Object.freeze({
          provider: "openai-compatible",
          model: model.trim(),
          message: Object.freeze({ role: "assistant", content: message.content }),
          usage: isPlainObject(payload.usage) ? Object.freeze({
            prompt_tokens: Number.isInteger(payload.usage.prompt_tokens) ? payload.usage.prompt_tokens : null,
            completion_tokens: Number.isInteger(payload.usage.completion_tokens) ? payload.usage.completion_tokens : null,
            total_tokens: Number.isInteger(payload.usage.total_tokens) ? payload.usage.total_tokens : null
          }) : null
        });
      } catch (error) {
        if (signal?.aborted) {
          fail("QX_AI_REQUEST_CANCELLED", "AI request was cancelled");
        }
        if (controller.signal.aborted) {
          fail("QX_AI_PROVIDER_TIMEOUT", "AI provider request timed out");
        }
        throw error;
      } finally {
        clearTimeout(timeoutHandle);
        signal?.removeEventListener("abort", abort);
      }
    }
  });
}
