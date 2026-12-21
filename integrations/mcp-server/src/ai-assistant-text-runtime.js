const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 20_000;
const MAX_TOTAL_MESSAGE_BYTES = 128 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_TIMEOUT_MS = 60_000;
const PROVIDER_ID = /^[a-z][a-z0-9._-]{0,79}$/;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function utf8Bytes(value) {
  return Buffer.byteLength(value, "utf8");
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) {
    fail("QX_TEXT_RUNTIME_INPUT_INVALID", "messages must contain between 1 and 40 entries");
  }

  let totalBytes = 0;
  const normalized = messages.map((message, index) => {
    if (!isPlainObject(message) || !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" || message.content.length < 1 ||
        message.content.length > MAX_MESSAGE_CHARS) {
      fail("QX_TEXT_RUNTIME_INPUT_INVALID", "messages[" + index + "] has an unsupported role or content");
    }
    totalBytes += utf8Bytes(message.content);
    return Object.freeze({ role: message.role, content: message.content });
  });

  if (totalBytes > MAX_TOTAL_MESSAGE_BYTES) {
    fail("QX_TEXT_RUNTIME_INPUT_TOO_LARGE", "Conversation exceeds the 128 KiB UTF-8 limit");
  }
  if (!normalized.some(message => message.role === "user")) {
    fail("QX_TEXT_RUNTIME_INPUT_INVALID", "at least one user message is required");
  }
  return Object.freeze(normalized);
}

function normalizeProviderIdentity(providerId, modelId) {
  if (typeof providerId !== "string" || !PROVIDER_ID.test(providerId) ||
      typeof modelId !== "string" || modelId.length < 1 || modelId.length > 120) {
    fail("QX_TEXT_RUNTIME_PROVIDER_INVALID", "Provider and model identifiers are invalid");
  }
  return Object.freeze({ providerId, modelId });
}

function normalizeLimits(limits = {}) {
  if (!isPlainObject(limits) ||
      Object.keys(limits).some(key => !["timeoutMs", "maxResponseBytes"].includes(key))) {
    fail("QX_TEXT_RUNTIME_LIMITS_INVALID", "Only timeoutMs and maxResponseBytes are supported");
  }
  const timeoutMs = limits.timeoutMs ?? 30_000;
  const maxResponseBytes = limits.maxResponseBytes ?? MAX_RESPONSE_BYTES;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > MAX_TIMEOUT_MS ||
      !Number.isInteger(maxResponseBytes) || maxResponseBytes < 1 ||
      maxResponseBytes > MAX_RESPONSE_BYTES) {
    fail("QX_TEXT_RUNTIME_LIMITS_INVALID", "Provider limits exceed the supported bounds");
  }
  return Object.freeze({ timeoutMs, maxResponseBytes });
}

function rejectToolProtocolText(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return;
  let parsed;
  try { parsed = JSON.parse(trimmed); }
  catch { return; }
  if (!isPlainObject(parsed)) return;
  if (parsed.type === "tool_call" || parsed.type === "function_call" ||
      Array.isArray(parsed.tool_calls) || parsed.function_call !== undefined) {
    fail("QX_TEXT_RUNTIME_TOOL_OUTPUT_REJECTED", "Text-only assistant responses cannot contain tool calls");
  }
}

export function createQXTextAssistantRuntime() {
  if (arguments.length !== 0) {
    fail("QX_TEXT_RUNTIME_CONFIG_INVALID", "Text-only runtime accepts no MCP server, provider, or host-action dependencies");
  }

  return Object.freeze({
    prepare({ messages, providerId, modelId, dataSummary = "", limits } = {}) {
      if (typeof dataSummary !== "string" || dataSummary.length > 2_000) {
        fail("QX_TEXT_RUNTIME_SUMMARY_INVALID", "dataSummary must be a string of at most 2000 characters");
      }
      const identity = normalizeProviderIdentity(providerId, modelId);
      const boundedMessages = normalizeMessages(messages);
      const boundedLimits = normalizeLimits(limits);
      return Object.freeze({
        ...identity,
        messages: boundedMessages,
        dataSummary,
        limits: boundedLimits
      });
    },

    validateResponse({ text, maxResponseBytes = MAX_RESPONSE_BYTES } = {}) {
      if (!Number.isInteger(maxResponseBytes) || maxResponseBytes < 1 ||
          maxResponseBytes > MAX_RESPONSE_BYTES || typeof text !== "string" ||
          text.length < 1 || utf8Bytes(text) > maxResponseBytes ||
          text.length > MAX_MESSAGE_CHARS) {
        fail("QX_TEXT_RUNTIME_RESPONSE_INVALID", "Provider response is empty, invalid, or exceeds its byte limit");
      }
      rejectToolProtocolText(text);
      return Object.freeze({ role: "assistant", content: text });
    }
  });
}
