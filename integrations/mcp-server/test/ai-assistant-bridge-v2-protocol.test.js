import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  QX_ASSISTANT_BRIDGE_V2_PROTOCOL,
  createAssistantBridgeV2RequestId,
  assistantBridgeV2ProposalFrame,
  assistantBridgeV2ResponseFrame,
  digestAssistantBridgeV2Proposal,
  digestAssistantBridgeV2Response,
  parseAssistantBridgeV2Envelope,
  validateAssistantBridgeV2Envelope,
  validateAssistantBridgeV2Transition,
  assistantBridgeV2IsTerminal,
  assertAssistantBridgeV2RequestIsNew
} from "../src/ai-assistant-bridge-v2-protocol.js";

const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("../../../applications/ali-qx-android/app/src/test/resources/assistant-bridge-v2-fixtures.json", import.meta.url)), "utf8"));
const envelope = (operation, payload, requestId = fixture.requestId) => ({
  protocol: QX_ASSISTANT_BRIDGE_V2_PROTOCOL, requestId, operation, payload
});

test("Node matches shared proposal and response frame bytes and SHA-256 golden digests", () => {
  assert.equal(assistantBridgeV2ProposalFrame(fixture.requestId, fixture.proposal).toString("hex"), fixture.proposalFrameHex);
  assert.equal(digestAssistantBridgeV2Proposal(fixture.requestId, fixture.proposal), fixture.proposal.proposalDigest);
  assert.equal(assistantBridgeV2ResponseFrame(fixture.requestId, fixture.response).toString("hex"), fixture.responseFrameHex);
  assert.equal(digestAssistantBridgeV2Response(fixture.requestId, fixture.response), fixture.response.responseDigest);
});

test("accepts bounded prepare and provider request envelopes", () => {
  const { proposalDigest, ...proposal } = fixture.proposal;
  assert.equal(validateAssistantBridgeV2Envelope(envelope("provider_request", fixture.proposal)).operation, "provider_request");
  assert.equal(validateAssistantBridgeV2Envelope(envelope("prepare", {
    messages: proposal.messages, providerId: proposal.providerId, modelId: proposal.modelId,
    dataSummary: proposal.dataSummary, limits: proposal.limits
  })).operation, "prepare");
});

test("accepts correlated response, stateless resume, cancel, and status schemas", () => {
  assert.equal(validateAssistantBridgeV2Envelope(envelope("provider_response", fixture.response)).operation, "provider_response");
  assert.equal(validateAssistantBridgeV2Envelope(envelope("resume", {
    proposalDigest: fixture.response.proposalDigest, responseDigest: fixture.response.responseDigest, text: fixture.response.text
  })).operation, "resume");
  assert.equal(validateAssistantBridgeV2Envelope(envelope("cancel", { reason: "user_cancelled" })).operation, "cancel");
  assert.equal(validateAssistantBridgeV2Envelope(envelope("status", { queryNonce: "0123456789abcdef" })).operation, "status");
});

test("creates canonical 32-byte random request identifiers", () => {
  const id = createAssistantBridgeV2RequestId();
  assert.match(id, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(id, createAssistantBridgeV2RequestId());
});

test("rejects unknown version, operation, fields, and malformed request IDs", () => {
  assert.throws(() => validateAssistantBridgeV2Envelope({ ...envelope("status", { queryNonce: "0123456789abcdef" }), protocol: "qx-assistant-bridge-v1" }), { code: "QX_BRIDGE_V2_VERSION_UNSUPPORTED" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("run", {})), { code: "QX_BRIDGE_V2_OPERATION_UNSUPPORTED" });
  assert.throws(() => validateAssistantBridgeV2Envelope({ ...envelope("status", { queryNonce: "0123456789abcdef" }), apiKey: "secret" }), { code: "QX_BRIDGE_V2_FIELD_NOT_ALLOWED" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("status", { queryNonce: "0123456789abcdef" }, "*".repeat(43))), { code: "QX_BRIDGE_V2_REQUEST_ID_INVALID" });
});

test("rejects duplicate JSON keys at envelope and nested payload levels", () => {
  const prefix = `{"protocol":"qx-assistant-bridge-v2","requestId":"${fixture.requestId}","operation":"status","payload":`;
  assert.throws(() => parseAssistantBridgeV2Envelope(prefix + '{"queryNonce":"0123456789abcdef","queryNonce":"fedcba9876543210"}}'), { code: "QX_BRIDGE_V2_DUPLICATE_JSON_KEY" });
  assert.throws(() => parseAssistantBridgeV2Envelope(`{"protocol":"qx-assistant-bridge-v2","protocol":"qx-assistant-bridge-v2","requestId":"${fixture.requestId}","operation":"status","payload":{"queryNonce":"0123456789abcdef"}}`), { code: "QX_BRIDGE_V2_DUPLICATE_JSON_KEY" });
});

test("rejects altered proposal, response and identity digests", () => {
  const altered = structuredClone(fixture.proposal);
  altered.messages[0].content = "Changed";
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("provider_request", altered)), { code: "QX_BRIDGE_V2_DIGEST_MISMATCH" });
  const alteredResponse = { ...fixture.response, text: "tampered" };
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("provider_response", alteredResponse)), { code: "QX_BRIDGE_V2_DIGEST_MISMATCH" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("provider_response", fixture.response, createAssistantBridgeV2RequestId())), { code: "QX_BRIDGE_V2_DIGEST_MISMATCH" });
});

test("enforces aggregate UTF-8 bytes, code points, and response bytes", () => {
  const payload = {
    messages: Array.from({ length: 7 }, () => ({ role: "user", content: "ع".repeat(19_000) })),
    providerId: "local.example", modelId: "m", dataSummary: "",
    limits: { timeoutMs: 1000, maxResponseBytes: 1024 }
  };
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("prepare", payload)), { code: "QX_BRIDGE_V2_PAYLOAD_TOO_LARGE" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("resume", {
    proposalDigest: "a".repeat(64), responseDigest: "b".repeat(64), text: "🌍".repeat(300_000)
  })), { code: "QX_BRIDGE_V2_PAYLOAD_TOO_LARGE" });
});

test("enforces pending lifetime, expiry, and clock rollback tolerance", () => {
  const { proposalDigest, ...proposal } = fixture.proposal;
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("provider_request", { ...proposal, expiresAtEpochMs: proposal.createdAtEpochMs + 120001, proposalDigest }), { nowEpochMs: proposal.createdAtEpochMs }), { code: "QX_BRIDGE_V2_TIME_INVALID" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("provider_request", fixture.proposal), { nowEpochMs: fixture.proposal.expiresAtEpochMs }), { code: "QX_BRIDGE_V2_REQUEST_EXPIRED" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("provider_request", fixture.proposal), { nowEpochMs: fixture.proposal.createdAtEpochMs - 5001 }), { code: "QX_BRIDGE_V2_TIME_INVALID" });
});

test("state machine allows only declared transitions and immutable terminal states", () => {
  for (const [from, to] of [["prepared", "awaiting_consent"], ["awaiting_consent", "running"], ["running", "completed"], ["running", "cancelled"]]) {
    assert.equal(validateAssistantBridgeV2Transition(from, to), true);
  }
  for (const [from, to] of [["prepared", "completed"], ["completed", "running"], ["denied", "cancelled"], ["running", "awaiting_consent"], ["unknown", "failed"]]) {
    assert.throws(() => validateAssistantBridgeV2Transition(from, to), { code: "QX_BRIDGE_V2_STATE_INVALID" });
  }
  assert.equal(assistantBridgeV2IsTerminal("completed"), true);
  assert.equal(assistantBridgeV2IsTerminal("running"), false);
});

test("rejects forbidden credential and tool-shaped fields", () => {
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("cancel", { reason: "user_cancelled", apiKey: "secret" })), { code: "QX_BRIDGE_V2_FIELD_NOT_ALLOWED" });
  assert.throws(() => validateAssistantBridgeV2Envelope(envelope("resume", {
    proposalDigest: "a".repeat(64), responseDigest: "b".repeat(64), text: "ok", tool_calls: []
  })), { code: "QX_BRIDGE_V2_FIELD_NOT_ALLOWED" });
});


test("rejects duplicate request IDs as replay or conflicting content", () => {
  const digest = fixture.proposal.proposalDigest;
  assert.equal(assertAssistantBridgeV2RequestIsNew(fixture.requestId, digest), true);
  assert.throws(() => assertAssistantBridgeV2RequestIsNew(fixture.requestId, digest, {
    requestId: fixture.requestId, proposalDigest: digest
  }), { code: "QX_BRIDGE_V2_REQUEST_REPLAYED" });
  assert.throws(() => assertAssistantBridgeV2RequestIsNew(fixture.requestId, "f".repeat(64), {
    requestId: fixture.requestId, proposalDigest: digest
  }), { code: "QX_BRIDGE_V2_REQUEST_CONFLICT" });
});
