import { createHash } from "node:crypto";

export const QX_ASSISTANT_BRIDGE_PROTOCOL = "qx-assistant-bridge-v1";
export const QX_ASSISTANT_BRIDGE_MAX_BYTES = 128 * 1024;
export const QX_ASSISTANT_BRIDGE_MAX_MESSAGES = 40;
export const QX_ASSISTANT_BRIDGE_MAX_MESSAGE_CHARS = 20_000;
export const QX_ASSISTANT_BRIDGE_MAX_RESPONSE_BYTES = 1024 * 1024;
export const QX_ASSISTANT_BRIDGE_MAX_TIMEOUT_MS = 60_000;

const OPERATIONS = new Set(["prepare", "provider_request", "provider_response", "cancel", "status"]);
const REQUEST_ID = /^[A-Za-z0-9_-]{16,80}$/;
const PROVIDER_ID = /^[a-z][a-z0-9._-]{0,79}$/;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (isObject(value)) {
    return "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + canonical(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function digestBridgePayload(payload) {
  if (!isObject(payload)) fail("QX_BRIDGE_PAYLOAD_INVALID", "Bridge payload must be an object");
  return createHash("sha256").update(canonical(payload), "utf8").digest("hex");
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 ||
      messages.length > QX_ASSISTANT_BRIDGE_MAX_MESSAGES) {
    fail("QX_BRIDGE_MESSAGES_INVALID", "Bridge messages must contain 1 to 40 entries");
  }
  for (const message of messages) {
    if (!isObject(message) || !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        message.content.length < 1 ||
        message.content.length > QX_ASSISTANT_BRIDGE_MAX_MESSAGE_CHARS) {
      fail("QX_BRIDGE_MESSAGE_INVALID", "Bridge message is invalid");
    }
  }
}

function validatePayload(operation, payload) {
  if (!isObject(payload)) fail("QX_BRIDGE_PAYLOAD_INVALID", "Bridge payload must be an object");
  const keys = Object.keys(payload);
  const allowKeys = (...allowed) => {
    if (keys.some(key => !allowed.includes(key))) {
      fail("QX_BRIDGE_FIELD_NOT_ALLOWED", "Bridge payload contains an unsupported field");
    }
  };

  if (operation === "prepare") {
    allowKeys("messages");
    validateMessages(payload.messages);
  } else if (operation === "provider_request") {
    allowKeys("providerId", "modelId", "messages", "dataSummary", "limits", "payloadDigest");
    if (typeof payload.providerId !== "string" || !PROVIDER_ID.test(payload.providerId) ||
        typeof payload.modelId !== "string" || payload.modelId.length < 1 || payload.modelId.length > 120 ||
        typeof payload.dataSummary !== "string" || payload.dataSummary.length > 2000 ||
        !isObject(payload.limits) ||
        Object.keys(payload.limits).some(key => !["timeoutMs", "maxResponseBytes", "maxCompletionTokens"].includes(key)) ||
        !Number.isInteger(payload.limits.timeoutMs) || payload.limits.timeoutMs < 1000 ||
        payload.limits.timeoutMs > QX_ASSISTANT_BRIDGE_MAX_TIMEOUT_MS ||
        !Number.isInteger(payload.limits.maxResponseBytes) || payload.limits.maxResponseBytes < 1 ||
        payload.limits.maxResponseBytes > QX_ASSISTANT_BRIDGE_MAX_RESPONSE_BYTES ||
        !Number.isInteger(payload.limits.maxCompletionTokens) || payload.limits.maxCompletionTokens < 1 ||
        payload.limits.maxCompletionTokens > 256 ||
        typeof payload.payloadDigest !== "string" || !/^[a-f0-9]{64}$/.test(payload.payloadDigest)) {
      fail("QX_BRIDGE_PROVIDER_REQUEST_INVALID", "Provider request proposal is invalid");
    }
    validateMessages(payload.messages);
    const digestInput = {
      providerId: payload.providerId,
      modelId: payload.modelId,
      messages: payload.messages,
      dataSummary: payload.dataSummary,
      limits: payload.limits
    };
    if (digestBridgePayload(digestInput) !== payload.payloadDigest) {
      fail("QX_BRIDGE_DIGEST_MISMATCH", "Provider request payload digest does not match");
    }
  } else if (operation === "provider_response") {
    allowKeys("providerId", "modelId", "text", "payloadDigest");
    if (typeof payload.providerId !== "string" || !PROVIDER_ID.test(payload.providerId) ||
        typeof payload.modelId !== "string" || payload.modelId.length < 1 || payload.modelId.length > 120 ||
        typeof payload.text !== "string" || payload.text.length > QX_ASSISTANT_BRIDGE_MAX_MESSAGE_CHARS ||
        typeof payload.payloadDigest !== "string" || !/^[a-f0-9]{64}$/.test(payload.payloadDigest)) {
      fail("QX_BRIDGE_PROVIDER_RESPONSE_INVALID", "Provider response is invalid");
    }
  } else {
    allowKeys();
  }
}

export function validateAssistantBridgeEnvelope(envelope) {
  if (!isObject(envelope) ||
      envelope.protocol !== QX_ASSISTANT_BRIDGE_PROTOCOL ||
      typeof envelope.requestId !== "string" || !REQUEST_ID.test(envelope.requestId) ||
      typeof envelope.operation !== "string" || !OPERATIONS.has(envelope.operation)) {
    fail("QX_BRIDGE_ENVELOPE_INVALID", "Assistant bridge envelope is invalid");
  }
  const allowedEnvelopeKeys = ["protocol", "requestId", "operation", "payload"];
  if (Object.keys(envelope).some(key => !allowedEnvelopeKeys.includes(key))) {
    fail("QX_BRIDGE_FIELD_NOT_ALLOWED", "Assistant bridge envelope contains an unsupported field");
  }
  validatePayload(envelope.operation, envelope.payload);
  const bytes = Buffer.byteLength(JSON.stringify(envelope), "utf8");
  if (bytes > QX_ASSISTANT_BRIDGE_MAX_BYTES) {
    fail("QX_BRIDGE_ENVELOPE_TOO_LARGE", "Assistant bridge envelope exceeds 128 KiB");
  }
  return Object.freeze({
    protocol: envelope.protocol,
    requestId: envelope.requestId,
    operation: envelope.operation,
    payload: envelope.payload
  });
}
