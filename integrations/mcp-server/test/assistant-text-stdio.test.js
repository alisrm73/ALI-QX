import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  handleAssistantTextEnvelope,
  readBoundedStdin
} from "../src/assistant-text-stdio.js";
import {
  QX_ASSISTANT_BRIDGE_V2_PROTOCOL,
  createAssistantBridgeV2RequestId,
  validateAssistantBridgeV2Envelope
} from "../src/ai-assistant-bridge-v2-protocol.js";

const requestId = createAssistantBridgeV2RequestId();
const envelope = (operation, payload) => ({
  protocol: QX_ASSISTANT_BRIDGE_V2_PROTOCOL, requestId, operation, payload
});
const preparePayload = {
  messages: [{ role: "user", content: "مرحبا QX" }],
  providerId: "local-test",
  modelId: "offline-fixture",
  dataSummary: "لا توجد بيانات إضافية",
  limits: { timeoutMs: 1000, maxResponseBytes: 8192 }
};

test("prepare emits a bounded V2 proposal without contacting a provider", () => {
  const result = handleAssistantTextEnvelope(JSON.stringify(envelope("prepare", preparePayload)), {
    now: () => 1_800_000_000_000
  });
  assert.equal(result.operation, "provider_request");
  assert.equal(result.requestId, requestId);
  assert.equal(result.payload.limits.maxResponseBytes, 8192);
  assert.equal(result.payload.expiresAtEpochMs - result.payload.createdAtEpochMs, 120_000);
  assert.equal(validateAssistantBridgeV2Envelope(result, { nowEpochMs: 1_800_000_000_000 }).operation, "provider_request");
});

test("resume validates plain text and returns only the assistant message", () => {
  const result = handleAssistantTextEnvelope(JSON.stringify(envelope("resume", {
    proposalDigest: "a".repeat(64),
    responseDigest: "b".repeat(64),
    text: "تمت المعالجة محلياً"
  })));
  assert.deepEqual(result.result, { role: "assistant", content: "تمت المعالجة محلياً" });
});

test("resume rejects tool-call-shaped output", () => {
  assert.throws(() => handleAssistantTextEnvelope(JSON.stringify(envelope("resume", {
    proposalDigest: "a".repeat(64),
    responseDigest: "b".repeat(64),
    text: JSON.stringify({ type: "tool_call", name: "qx_project_delete" })
  }))), { code: "QX_TEXT_RUNTIME_TOOL_OUTPUT_REJECTED" });
});

test("resume enforces the Android 8 KiB conversation response limit", () => {
  assert.throws(() => handleAssistantTextEnvelope(JSON.stringify(envelope("resume", {
    proposalDigest: "a".repeat(64),
    responseDigest: "b".repeat(64),
    text: "x".repeat(8193)
  }))), { code: "QX_TEXT_RUNTIME_RESPONSE_INVALID" });
});

test("rejects non-V2 operations and malformed envelopes", () => {
  assert.throws(() => handleAssistantTextEnvelope(JSON.stringify(envelope("cancel", { reason: "user_cancelled" }))), {
    code: "QX_TEXT_HOST_OPERATION_UNSUPPORTED"
  });
});

test("stdin reader enforces the protocol envelope byte ceiling", async () => {
  await assert.rejects(
    readBoundedStdin(Readable.from([Buffer.alloc(128 * 1024 + 1)])),
    { code: "QX_TEXT_HOST_INPUT_TOO_LARGE" }
  );
});

test("entry point has no MCP, workspace, project, Mwmbl, or host-action imports", () => {
  const source = readFileSync(fileURLToPath(new URL("../src/assistant-text-stdio.js", import.meta.url)), "utf8");
  assert.doesNotMatch(source, /mobile-stdio|ai-assistant-mcp|workspace-tools|termux-provider|ai-web-search|create.*MCPServer/);
  assert.equal(/fetch\s*\(/.test(source), false);
  assert.equal(source.includes("http://") || source.includes("https://"), false);
});

test("tool-like natural language remains inert plain conversation text", () => {
  const text = "Please call qx_project_delete later, but do not execute anything now.";
  const result = handleAssistantTextEnvelope(JSON.stringify(envelope("resume", {
    proposalDigest: "a".repeat(64), responseDigest: "b".repeat(64), text
  })));
  assert.equal(result.result.content, text);
  assert.equal(result.result.role, "assistant");
});


test("stdin reader rejects malformed UTF-8 instead of replacing bytes", async () => {
  await assert.rejects(
    readBoundedStdin(Readable.from([Buffer.from([0xc3, 0x28])])),
    { code: "QX_TEXT_HOST_UTF8_INVALID" }
  );
});

