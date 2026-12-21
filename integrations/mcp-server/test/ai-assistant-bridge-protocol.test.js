import test from "node:test";
import assert from "node:assert/strict";
import {
  QX_ASSISTANT_BRIDGE_MAX_BYTES,
  QX_ASSISTANT_BRIDGE_PROTOCOL,
  digestBridgePayload,
  validateAssistantBridgeEnvelope
} from "../src/ai-assistant-bridge-protocol.js";

const requestId = "12345678-1234-4234-8234-123456789abc";
const messages = [{ role: "user", content: "hello" }];

function envelope(operation, payload = {}) {
  return { protocol: QX_ASSISTANT_BRIDGE_PROTOCOL, requestId, operation, payload };
}

test("accepts a bounded local prepare envelope", () => {
  const result = validateAssistantBridgeEnvelope(envelope("prepare", { messages }));
  assert.equal(result.operation, "prepare");
  assert.equal(result.requestId, requestId);
});

test("accepts status, cancel, and provider response envelopes", () => {
  for (const operation of ["status", "cancel"]) {
    assert.equal(validateAssistantBridgeEnvelope(envelope(operation)).operation, operation);
  }
  const payload = { providerId: "vendor.example", modelId: "model-1", text: "answer", payloadDigest: "a".repeat(64) };
  assert.equal(validateAssistantBridgeEnvelope(envelope("provider_response", payload)).operation, "provider_response");
});

test("validates provider request digest over canonical approved payload", () => {
  const core = {
    providerId: "vendor.example",
    modelId: "model-1",
    messages,
    dataSummary: "One user message",
    limits: { timeoutMs: 30000, maxResponseBytes: 1024 * 1024, maxCompletionTokens: 256 }
  };
  const payload = { ...core, payloadDigest: digestBridgePayload(core) };
  assert.equal(validateAssistantBridgeEnvelope(envelope("provider_request", payload)).operation, "provider_request");
});

test("canonical digest is independent of object key insertion order", () => {
  assert.equal(digestBridgePayload({ b: 2, a: 1 }), digestBridgePayload({ a: 1, b: 2 }));
});

test("rejects unknown protocol versions", () => {
  assert.throws(() => validateAssistantBridgeEnvelope({ ...envelope("status"), protocol: "qx-assistant-bridge-v2" }), { code: "QX_BRIDGE_ENVELOPE_INVALID" });
});

test("rejects unknown operations", () => {
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("execute")), { code: "QX_BRIDGE_ENVELOPE_INVALID" });
});

test("rejects malformed and short request identifiers", () => {
  assert.throws(() => validateAssistantBridgeEnvelope({ ...envelope("status"), requestId: "short" }), { code: "QX_BRIDGE_ENVELOPE_INVALID" });
});

test("rejects unexpected envelope fields including credential fields", () => {
  assert.throws(() => validateAssistantBridgeEnvelope({ ...envelope("status"), apiKey: "secret" }), { code: "QX_BRIDGE_FIELD_NOT_ALLOWED" });
});

test("rejects credential-bearing provider payloads", () => {
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("provider_request", {
    providerId: "vendor", modelId: "m", messages, dataSummary: "", limits: { timeoutMs: 1000, maxResponseBytes: 100, maxCompletionTokens: 256 },
    payloadDigest: "a".repeat(64), apiKey: "secret"
  })), { code: "QX_BRIDGE_FIELD_NOT_ALLOWED" });
});

test("rejects system messages and invalid roles", () => {
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("prepare", { messages: [{ role: "system", content: "x" }] })), { code: "QX_BRIDGE_MESSAGE_INVALID" });
});

test("rejects oversized message content", () => {
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("prepare", { messages: [{ role: "user", content: "x".repeat(20001) }] })), { code: "QX_BRIDGE_MESSAGE_INVALID" });
});

test("rejects excessive message count", () => {
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("prepare", { messages: Array.from({ length: 41 }, () => messages[0]) })), { code: "QX_BRIDGE_MESSAGES_INVALID" });
});

test("rejects provider request digest mismatch", () => {
  const core = { providerId: "vendor", modelId: "m", messages, dataSummary: "", limits: { timeoutMs: 1000, maxResponseBytes: 1024, maxCompletionTokens: 256 } };
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("provider_request", { ...core, payloadDigest: "0".repeat(64) })), { code: "QX_BRIDGE_DIGEST_MISMATCH" });
});

test("rejects invalid provider request limits", () => {
  const core = { providerId: "vendor", modelId: "m", messages, dataSummary: "", limits: { timeoutMs: 60001, maxResponseBytes: 1024, maxCompletionTokens: 256 } };
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("provider_request", { ...core, payloadDigest: digestBridgePayload(core) })), { code: "QX_BRIDGE_PROVIDER_REQUEST_INVALID" });
});

test("rejects oversized bridge envelope", () => {
  const oversized = envelope("prepare", { messages: Array.from({ length: 8 }, () => ({ role: "user", content: "x".repeat(20000) })) });
  assert.throws(() => validateAssistantBridgeEnvelope(oversized), { code: "QX_BRIDGE_ENVELOPE_TOO_LARGE" });
});

test("rejects null and non-object payloads", () => {
  assert.throws(() => validateAssistantBridgeEnvelope(envelope("status", null)), { code: "QX_BRIDGE_PAYLOAD_INVALID" });
});
