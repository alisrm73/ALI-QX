import { createHash, randomBytes } from "node:crypto";

export const QX_ASSISTANT_BRIDGE_V2_PROTOCOL = "qx-assistant-bridge-v2";
export const QX_ASSISTANT_BRIDGE_V2_MAX_BYTES = 128 * 1024;
export const QX_ASSISTANT_BRIDGE_V2_MAX_MESSAGES = 40;
export const QX_ASSISTANT_BRIDGE_V2_MAX_MESSAGE_CODE_POINTS = 20_000;
export const QX_ASSISTANT_BRIDGE_V2_MAX_TOTAL_MESSAGE_BYTES = 128 * 1024;
export const QX_ASSISTANT_BRIDGE_V2_MAX_RESPONSE_BYTES = 1024 * 1024;
export const QX_ASSISTANT_BRIDGE_V2_MAX_PENDING_MS = 120_000;
export const QX_ASSISTANT_BRIDGE_V2_MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;

const OPERATIONS = new Set(["prepare", "provider_request", "provider_response", "resume", "cancel", "status"]);
const PROVIDER_ID = /^[a-z][a-z0-9._-]{0,79}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{43}$/;
const STATES = new Set(["prepared", "awaiting_consent", "running", "completed", "denied", "cancelled", "expired", "failed"]);
const TERMINAL = new Set(["completed", "denied", "cancelled", "expired", "failed"]);
const TRANSITIONS = Object.freeze({
  prepared: new Set(["awaiting_consent", "cancelled", "expired", "failed"]),
  awaiting_consent: new Set(["running", "denied", "cancelled", "expired", "failed"]),
  running: new Set(["completed", "cancelled", "expired", "failed"]),
  completed: new Set(), denied: new Set(), cancelled: new Set(), expired: new Set(), failed: new Set()
});

function fail(code, message = code) {
  throw Object.assign(new Error(message), { code });
}
function object(value) { return value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype; }
function exactKeys(value, keys) {
  if (!object(value)) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
  const actual = Object.keys(value);
  if (actual.some(key => !keys.includes(key))) fail("QX_BRIDGE_V2_FIELD_NOT_ALLOWED");
  if (keys.some(key => !Object.hasOwn(value, key))) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
}
function validUnicode(value) {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xD800 && unit <= 0xDBFF) {
      const next = value.charCodeAt(++i);
      if (!(next >= 0xDC00 && next <= 0xDFFF)) return false;
    } else if (unit >= 0xDC00 && unit <= 0xDFFF) return false;
  }
  return true;
}
function string(value, max, { min = 0 } = {}) {
  if (typeof value !== "string" || !validUnicode(value)) fail(typeof value === "string" ? "QX_BRIDGE_V2_UTF8_INVALID" : "QX_BRIDGE_V2_PAYLOAD_INVALID");
  const count = Array.from(value).length;
  if (count < min || count > max) fail("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE");
  return value;
}
function integer(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
  return value;
}
function bytes(value) { return Buffer.byteLength(value, "utf8"); }
function validateRequestId(value) {
  if (typeof value !== "string" || !REQUEST_ID.test(value)) fail("QX_BRIDGE_V2_REQUEST_ID_INVALID");
  let decoded;
  try { decoded = Buffer.from(value, "base64url"); } catch { fail("QX_BRIDGE_V2_REQUEST_ID_INVALID"); }
  if (decoded.length !== 32 || decoded.toString("base64url") !== value) fail("QX_BRIDGE_V2_REQUEST_ID_INVALID");
  return value;
}
export function createAssistantBridgeV2RequestId() { return randomBytes(32).toString("base64url"); }

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > QX_ASSISTANT_BRIDGE_V2_MAX_MESSAGES) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
  let total = 0;
  for (const message of messages) {
    exactKeys(message, ["role", "content"]);
    if (message.role !== "user" && message.role !== "assistant") fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
    string(message.content, QX_ASSISTANT_BRIDGE_V2_MAX_MESSAGE_CODE_POINTS, { min: 1 });
    total += bytes(message.content);
    if (total > QX_ASSISTANT_BRIDGE_V2_MAX_TOTAL_MESSAGE_BYTES) fail("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE");
  }
}
function validateIdentity(providerId, modelId) {
  if (typeof providerId !== "string" || !PROVIDER_ID.test(providerId)) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
  string(modelId, 120, { min: 1 });
}
function validateLimits(limits) {
  exactKeys(limits, ["timeoutMs", "maxResponseBytes"]);
  integer(limits.timeoutMs, 1000, 60_000);
  integer(limits.maxResponseBytes, 1, QX_ASSISTANT_BRIDGE_V2_MAX_RESPONSE_BYTES);
}
function timestamp(value) { return integer(value, 1, QX_ASSISTANT_BRIDGE_V2_MAX_SAFE_INTEGER); }
function writeU32(value) {
  const b = Buffer.alloc(4); b.writeUInt32BE(value >>> 0); return b;
}
function writeU64(value) {
  const n = BigInt(value);
  return Buffer.concat([writeU32(Number((n >> 32n) & 0xffffffffn)), writeU32(Number(n & 0xffffffffn))]);
}
function writeString(value) {
  const b = Buffer.from(value, "utf8");
  return Buffer.concat([writeU32(b.length), b]);
}
function frame(kind, parts) {
  return Buffer.concat([Buffer.from("QX-AI-BRIDGE-V2\0" + kind + "\0", "ascii"), ...parts]);
}
export function assistantBridgeV2ProposalFrame(requestId, proposal) {
  return frame("proposal", [
    writeString(requestId), writeString(proposal.providerId), writeString(proposal.modelId),
    writeU32(proposal.messages.length),
    ...proposal.messages.flatMap(message => [writeString(message.role), writeString(message.content)]),
    writeString(proposal.dataSummary), writeU32(proposal.limits.timeoutMs),
    writeU32(proposal.limits.maxResponseBytes), writeU64(proposal.createdAtEpochMs),
    writeU64(proposal.expiresAtEpochMs)
  ]);
}
export function assistantBridgeV2ResponseFrame(requestId, response) {
  return frame("response", [
    writeString(requestId), writeString(response.proposalDigest), writeString(response.providerId),
    writeString(response.modelId), writeString(response.text), writeU64(response.receivedAtEpochMs)
  ]);
}
export function digestAssistantBridgeV2Proposal(requestId, proposal) {
  return createHash("sha256").update(assistantBridgeV2ProposalFrame(requestId, proposal)).digest("hex");
}
export function digestAssistantBridgeV2Response(requestId, response) {
  return createHash("sha256").update(assistantBridgeV2ResponseFrame(requestId, response)).digest("hex");
}

function validatePayload(operation, payload, requestId, options) {
  if (operation === "prepare") {
    exactKeys(payload, ["messages", "providerId", "modelId", "dataSummary", "limits"]);
    validateMessages(payload.messages); validateIdentity(payload.providerId, payload.modelId);
    string(payload.dataSummary, 2000); validateLimits(payload.limits);
  } else if (operation === "provider_request") {
    exactKeys(payload, ["providerId", "modelId", "messages", "dataSummary", "limits", "createdAtEpochMs", "expiresAtEpochMs", "proposalDigest"]);
    validateIdentity(payload.providerId, payload.modelId); validateMessages(payload.messages);
    string(payload.dataSummary, 2000); validateLimits(payload.limits);
    timestamp(payload.createdAtEpochMs); timestamp(payload.expiresAtEpochMs);
    if (payload.expiresAtEpochMs <= payload.createdAtEpochMs || payload.expiresAtEpochMs - payload.createdAtEpochMs > QX_ASSISTANT_BRIDGE_V2_MAX_PENDING_MS) fail("QX_BRIDGE_V2_TIME_INVALID");
    if (options.nowEpochMs !== undefined) {
      timestamp(options.nowEpochMs);
      if (options.nowEpochMs < payload.createdAtEpochMs - 5000) fail("QX_BRIDGE_V2_TIME_INVALID");
      if (options.nowEpochMs >= payload.expiresAtEpochMs) fail("QX_BRIDGE_V2_REQUEST_EXPIRED");
    }
    if (typeof payload.proposalDigest !== "string" || !DIGEST.test(payload.proposalDigest)) fail("QX_BRIDGE_V2_DIGEST_INVALID");
    if (digestAssistantBridgeV2Proposal(requestId, payload) !== payload.proposalDigest) fail("QX_BRIDGE_V2_DIGEST_MISMATCH");
  } else if (operation === "provider_response") {
    exactKeys(payload, ["providerId", "modelId", "proposalDigest", "text", "responseDigest", "receivedAtEpochMs"]);
    validateIdentity(payload.providerId, payload.modelId);
    if (typeof payload.proposalDigest !== "string" || !DIGEST.test(payload.proposalDigest) ||
        typeof payload.responseDigest !== "string" || !DIGEST.test(payload.responseDigest)) fail("QX_BRIDGE_V2_DIGEST_INVALID");
    string(payload.text, 20_000, { min: 1 });
    if (bytes(payload.text) > QX_ASSISTANT_BRIDGE_V2_MAX_RESPONSE_BYTES) fail("QX_BRIDGE_V2_RESPONSE_INVALID");
    timestamp(payload.receivedAtEpochMs);
    if (digestAssistantBridgeV2Response(requestId, payload) !== payload.responseDigest) fail("QX_BRIDGE_V2_DIGEST_MISMATCH");
  } else if (operation === "resume") {
    exactKeys(payload, ["proposalDigest", "responseDigest", "text"]);
    if (!DIGEST.test(payload.proposalDigest) || !DIGEST.test(payload.responseDigest)) fail("QX_BRIDGE_V2_DIGEST_INVALID");
    string(payload.text, 20_000, { min: 1 });
    if (bytes(payload.text) > QX_ASSISTANT_BRIDGE_V2_MAX_RESPONSE_BYTES) fail("QX_BRIDGE_V2_RESPONSE_INVALID");
  } else if (operation === "cancel") {
    exactKeys(payload, ["reason"]);
    if (!["user_cancelled", "activity_closed", "request_expired", "owner_shutdown"].includes(payload.reason)) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
  } else if (operation === "status") {
    exactKeys(payload, ["queryNonce"]);
    if (typeof payload.queryNonce !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(payload.queryNonce)) fail("QX_BRIDGE_V2_PAYLOAD_INVALID");
  }
}
export function validateAssistantBridgeV2Envelope(envelope, options = {}) {
  if (!object(envelope)) fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
  if (envelope.protocol !== QX_ASSISTANT_BRIDGE_V2_PROTOCOL) fail("QX_BRIDGE_V2_VERSION_UNSUPPORTED");
  if (typeof envelope.operation !== "string" || !OPERATIONS.has(envelope.operation)) fail("QX_BRIDGE_V2_OPERATION_UNSUPPORTED");
  if (Object.keys(envelope).some(key => !["protocol", "requestId", "operation", "payload"].includes(key))) fail("QX_BRIDGE_V2_FIELD_NOT_ALLOWED");
  if (Object.keys(envelope).length !== 4) fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
  validateRequestId(envelope.requestId);
  validatePayload(envelope.operation, envelope.payload, envelope.requestId, options);
  if (bytes(JSON.stringify(envelope)) > QX_ASSISTANT_BRIDGE_V2_MAX_BYTES) fail("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE");
  return Object.freeze({ protocol: envelope.protocol, requestId: envelope.requestId, operation: envelope.operation, payload: envelope.payload });
}

// A small recursive JSON scanner rejects duplicate keys before JSON.parse can discard them.
export function parseAssistantBridgeV2Envelope(rawJson, options = {}) {
  if (typeof rawJson !== "string" || bytes(rawJson) > QX_ASSISTANT_BRIDGE_V2_MAX_BYTES) fail("QX_BRIDGE_V2_PAYLOAD_TOO_LARGE");
  let index = 0;
  const ws = () => { while (/\s/.test(rawJson[index] || "") && index < rawJson.length) index++; };
  const parseString = () => {
    const start = index++;
    while (index < rawJson.length) {
      const c = rawJson[index++];
      if (c === "\\") { index++; continue; }
      if (c === '"') return JSON.parse(rawJson.slice(start, index));
    }
    fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
  };
  const value = () => {
    ws(); const c = rawJson[index];
    if (c === "{") {
      index++; ws(); const seen = new Set();
      if (rawJson[index] === "}") { index++; return; }
      while (index < rawJson.length) {
        ws(); if (rawJson[index] !== '"') fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
        const key = parseString(); if (seen.has(key)) fail("QX_BRIDGE_V2_DUPLICATE_JSON_KEY"); seen.add(key);
        ws(); if (rawJson[index++] !== ":") fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
        value(); ws(); const next = rawJson[index++]; if (next === "}") return; if (next !== ",") fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
      }
    } else if (c === "[") {
      index++; ws(); if (rawJson[index] === "]") { index++; return; }
      while (index < rawJson.length) { value(); ws(); const next = rawJson[index++]; if (next === "]") return; if (next !== ",") fail("QX_BRIDGE_V2_ENVELOPE_INVALID"); }
    } else if (c === '"') { parseString(); }
    else {
      const start = index; while (index < rawJson.length && !/[\s,}\]]/.test(rawJson[index])) index++;
      if (start === index) fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
      const token = rawJson.slice(start, index);
      if (!/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.test(token)) fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
    }
  };
  value(); ws(); if (index !== rawJson.length) fail("QX_BRIDGE_V2_ENVELOPE_INVALID");
  let parsed; try { parsed = JSON.parse(rawJson); } catch { fail("QX_BRIDGE_V2_ENVELOPE_INVALID"); }
  return validateAssistantBridgeV2Envelope(parsed, options);
}

export function validateAssistantBridgeV2Transition(from, to) {
  if (!STATES.has(from) || !STATES.has(to) || TERMINAL.has(from) || !TRANSITIONS[from].has(to)) fail("QX_BRIDGE_V2_STATE_INVALID");
  return true;
}
export function assistantBridgeV2IsTerminal(state) { return TERMINAL.has(state); }


/** Pure duplicate-ID decision; the caller supplies the durable record lookup result. */
export function assertAssistantBridgeV2RequestIsNew(requestId, proposalDigest, existingRecord = null) {
  validateRequestId(requestId);
  if (typeof proposalDigest !== "string" || !DIGEST.test(proposalDigest)) fail("QX_BRIDGE_V2_DIGEST_INVALID");
  if (existingRecord === null || existingRecord === undefined) return true;
  if (!object(existingRecord) || existingRecord.requestId !== requestId) fail("QX_BRIDGE_V2_REQUEST_CONFLICT");
  if (existingRecord.proposalDigest === proposalDigest) fail("QX_BRIDGE_V2_REQUEST_REPLAYED");
  fail("QX_BRIDGE_V2_REQUEST_CONFLICT");
}
