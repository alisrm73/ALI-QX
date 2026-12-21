import test from "node:test";
import assert from "node:assert/strict";
import { createQXTextAssistantRuntime } from "../src/ai-assistant-text-runtime.js";

const messages = [{ role: "user", content: "أجب عن هذا السؤال" }];

test("text-only runtime prepares a bounded proposal without invoking any provider", () => {
  const runtime = createQXTextAssistantRuntime();
  const proposal = runtime.prepare({
    messages,
    providerId: "example.local",
    modelId: "text-model",
    dataSummary: "Selected conversation only"
  });
  assert.equal(proposal.providerId, "example.local");
  assert.equal(proposal.modelId, "text-model");
  assert.deepEqual(proposal.messages, messages);
  assert.deepEqual(proposal.limits, { timeoutMs: 30_000, maxResponseBytes: 1024 * 1024 });
  assert.equal(Object.isFrozen(proposal), true);
  assert.equal(Object.isFrozen(proposal.messages), true);
});

test("text-only runtime cannot be constructed with MCP, provider, or host dependencies", () => {
  assert.throws(() => createQXTextAssistantRuntime({
    listTools() { throw new Error("must never be called"); },
    callTool() { throw new Error("must never be called"); }
  }), { code: "QX_TEXT_RUNTIME_CONFIG_INVALID" });
});

test("text-only response validator accepts bounded plain assistant text", () => {
  const runtime = createQXTextAssistantRuntime();
  assert.deepEqual(runtime.validateResponse({ text: "هذه إجابة نصية عادية." }), {
    role: "assistant",
    content: "هذه إجابة نصية عادية."
  });
});

test("text-only response validator rejects tool-call and function-call envelopes", () => {
  const runtime = createQXTextAssistantRuntime();
  for (const text of [
    JSON.stringify({ type: "tool_call", name: "qx_project_list", arguments: {} }),
    JSON.stringify({ type: "function_call", name: "shell_exec", arguments: "{}" }),
    JSON.stringify({ tool_calls: [{ type: "function", function: { name: "qx_repair_execute" } }] }),
    JSON.stringify({ function_call: { name: "shell_exec" } })
  ]) {
    assert.throws(() => runtime.validateResponse({ text }), {
      code: "QX_TEXT_RUNTIME_TOOL_OUTPUT_REJECTED"
    });
  }
});

test("text-only runtime rejects unsupported roles and malformed message objects", () => {
  const runtime = createQXTextAssistantRuntime();
  for (const invalid of [
    [{ role: "system", content: "system prompt" }, ...messages],
    [{ role: "tool", content: "tool result" }, ...messages],
    [{ role: "user", content: 42 }],
    [{ role: "user", content: "x".repeat(20_001) }]
  ]) {
    assert.throws(() => runtime.prepare({
      messages: invalid,
      providerId: "example.local",
      modelId: "text-model"
    }), { code: "QX_TEXT_RUNTIME_INPUT_INVALID" });
  }
});

test("text-only runtime enforces total UTF-8 conversation bytes", () => {
  const runtime = createQXTextAssistantRuntime();
  assert.throws(() => runtime.prepare({
    messages: Array.from({ length: 7 }, () => ({ role: "user", content: "ع".repeat(19_000) })),
    providerId: "example.local",
    modelId: "text-model"
  }), { code: "QX_TEXT_RUNTIME_INPUT_TOO_LARGE" });
});

test("text-only runtime validates provider identity, summary, and limits", () => {
  const runtime = createQXTextAssistantRuntime();
  const base = { messages, providerId: "example.local", modelId: "text-model" };
  assert.throws(() => runtime.prepare({ ...base, providerId: "Groq!" }), {
    code: "QX_TEXT_RUNTIME_PROVIDER_INVALID"
  });
  assert.throws(() => runtime.prepare({ ...base, dataSummary: "x".repeat(2_001) }), {
    code: "QX_TEXT_RUNTIME_SUMMARY_INVALID"
  });
  assert.throws(() => runtime.prepare({ ...base, limits: { timeoutMs: 90_000 } }), {
    code: "QX_TEXT_RUNTIME_LIMITS_INVALID"
  });
  assert.throws(() => runtime.prepare({ ...base, limits: { allowTools: true } }), {
    code: "QX_TEXT_RUNTIME_LIMITS_INVALID"
  });
});

test("text-only response validator enforces UTF-8 response byte bounds", () => {
  const runtime = createQXTextAssistantRuntime();
  assert.throws(() => runtime.validateResponse({ text: "ع".repeat(10), maxResponseBytes: 10 }), {
    code: "QX_TEXT_RUNTIME_RESPONSE_INVALID"
  });
  assert.throws(() => runtime.validateResponse({ text: "" }), {
    code: "QX_TEXT_RUNTIME_RESPONSE_INVALID"
  });
});

test("text-only runtime requires at least one user message", () => {
  const runtime = createQXTextAssistantRuntime();
  assert.throws(() => runtime.prepare({
    messages: [{ role: "assistant", content: "hello" }],
    providerId: "example.local",
    modelId: "text-model"
  }), { code: "QX_TEXT_RUNTIME_INPUT_INVALID" });
});
