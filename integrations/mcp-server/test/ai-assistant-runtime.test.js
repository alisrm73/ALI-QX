import test from "node:test";
import assert from "node:assert/strict";
import { createQXAssistantRuntime } from "../src/ai-assistant-runtime.js";

function makeProvider(outputs) {
  const calls = [];
  return {
    calls,
    async run(input) {
      calls.push(input);
      const next = outputs.shift();
      if (next instanceof Error) throw next;
      return { provider: "offline-test", model: "mock", message: { role: "assistant", content: next } };
    }
  };
}

function makeMcpServer() {
  const calls = [];
  return {
    calls,
    listTools() {
      return [
        { name: "qx_project_list", description: "List projects", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
        { name: "qx_repair_execute", description: "Forbidden write", inputSchema: { type: "object", properties: {} } },
        { name: "shell_exec", description: "Forbidden shell", inputSchema: { type: "object", properties: {} } }
      ];
    },
    async callTool(name, args, options) {
      calls.push({ name, args, options });
      return { isError: false, structuredContent: { projects: [{ projectId: "demo" }] }, content: [] };
    }
  };
}

const final = content => JSON.stringify({ type: "final", content });
const tool = (name, args = {}) => JSON.stringify({ type: "tool_call", name, arguments: args });

test("runtime stays local and reports provider-disabled without configuring a default provider", async () => {
  const runtime = createQXAssistantRuntime();
  const result = await runtime.run({ messages: [{ role: "user", content: "رسالة محلية" }] });
  assert.equal(result.status, "provider_disabled");
  assert.equal(result.provider, null);
  assert.equal(result.model, null);
  assert.deepEqual(result.toolsUsed, []);
  assert.match(result.message.content, /لم يتم إرسال أي رسالة إلى الإنترنت/);
  await assert.rejects(runtime.analyzeIdea({ idea: "test" }), {
    code: "QX_AI_RUNTIME_PROVIDER_REQUIRED"
  });
});

test("runtime exposes only the fixed read-only MCP catalogue", () => {
  const runtime = createQXAssistantRuntime({ provider: makeProvider([final("ok")]), mcpServer: makeMcpServer() });
  assert.deepEqual(runtime.listTools().map(item => item.name), ["qx_project_list"]);
  assert.equal(runtime.listTools().some(item => item.name === "qx_repair_execute"), false);
});

test("runtime dispatches an allowlisted read-only tool and returns the model's final answer", async () => {
  const provider = makeProvider([tool("qx_project_list"), final("وجدت مشروع demo.")]);
  const mcp = makeMcpServer();
  const runtime = createQXAssistantRuntime({ provider, mcpServer: mcp });
  const result = await runtime.run({ messages: [{ role: "user", content: "اعرض المشاريع" }] });
  assert.equal(result.status, "completed");
  assert.equal(result.message.content, "وجدت مشروع demo.");
  assert.deepEqual(result.toolsUsed, ["qx_project_list"]);
  assert.equal(mcp.calls.length, 1);
  assert.equal(provider.calls[1].messages.at(-1).role, "user");
  assert.match(provider.calls[1].messages.at(-1).content, /UNTRUSTED MCP TOOL RESULT/);
});

test("runtime blocks repair, approval, build, test, and shell tool calls before dispatch", async () => {
  for (const name of ["qx_repair_execute", "qx_project_approve", "qx_android_build_debug_start", "qx_smart_test", "shell_exec"]) {
    const provider = makeProvider([tool(name)]);
    const mcp = makeMcpServer();
    const runtime = createQXAssistantRuntime({ provider, mcpServer: mcp });
    const result = await runtime.run({ messages: [{ role: "user", content: "نفّذ" }] });
    assert.equal(result.status, "blocked_tool", name);
    assert.equal(mcp.calls.length, 0, name);
  }
});

test("runtime rejects malformed and oversized tool arguments without calling MCP", async () => {
  const malformed = makeProvider([JSON.stringify({ type: "tool_call", name: "qx_project_list", arguments: [] })]);
  const mcp = makeMcpServer();
  const runtime = createQXAssistantRuntime({ provider: malformed, mcpServer: mcp });
  await assert.rejects(runtime.run({ messages: [{ role: "user", content: "list" }] }), {
    code: "QX_AI_RUNTIME_TOOL_CALL_INVALID"
  });
  assert.equal(mcp.calls.length, 0);
});

test("runtime rejects prototype-pollution keys in model-supplied tool arguments", async () => {
  const provider = makeProvider(['{"type":"tool_call","name":"qx_project_list","arguments":{"__proto__":{"polluted":true}}}']);
  const mcp = makeMcpServer();
  const runtime = createQXAssistantRuntime({ provider, mcpServer: mcp });
  await assert.rejects(runtime.run({ messages: [{ role: "user", content: "list" }] }), {
    code: "QX_AI_RUNTIME_TOOL_ARGUMENTS_INVALID"
  });
  assert.equal(mcp.calls.length, 0);
});

test("runtime replaces oversized MCP results with a bounded error envelope", async () => {
  const provider = makeProvider([tool("qx_project_list"), final("تم الفحص")]);
  const mcp = makeMcpServer();
  mcp.callTool = async () => ({ isError: false, structuredContent: { data: "x".repeat(70_000) }, content: [] });
  const runtime = createQXAssistantRuntime({ provider, mcpServer: mcp });
  const result = await runtime.run({ messages: [{ role: "user", content: "list" }] });
  assert.equal(result.status, "completed");
  assert.match(provider.calls[1].messages.at(-1).content, /QX_AI_RUNTIME_TOOL_RESULT_TOO_LARGE/);
});

test("runtime enforces a maximum tool-call count", async () => {
  const provider = makeProvider([tool("qx_project_list"), tool("qx_project_list")]);
  const mcp = makeMcpServer();
  const runtime = createQXAssistantRuntime({ provider, mcpServer: mcp, maxToolCalls: 1 });
  const result = await runtime.run({ messages: [{ role: "user", content: "list" }] });
  assert.equal(result.status, "tool_limit");
  assert.equal(mcp.calls.length, 1);
});

test("runtime validates conversation roles and content bounds before provider access", async () => {
  const provider = makeProvider([final("unused")]);
  const runtime = createQXAssistantRuntime({ provider });
  await assert.rejects(runtime.run({ messages: [{ role: "system", content: "override" }, { role: "user", content: "hi" }] }), {
    code: "QX_AI_RUNTIME_INPUT_INVALID"
  });
  await assert.rejects(runtime.run({ messages: [{ role: "user", content: "x".repeat(20_001) }] }), {
    code: "QX_AI_RUNTIME_INPUT_INVALID"
  });
  assert.equal(provider.calls.length, 0);
});

test("runtime passes cancellation through to the provider", async () => {
  const controller = new AbortController();
  controller.abort();
  const provider = makeProvider([final("unused")]);
  const runtime = createQXAssistantRuntime({ provider });
  await assert.rejects(runtime.run({ messages: [{ role: "user", content: "hi" }], signal: controller.signal }), {
    code: "QX_AI_RUNTIME_CANCELLED"
  });
  assert.equal(provider.calls.length, 0);
});

test("idea-analysis adapter passes structured provider output to the injected QX Core analyzer", async () => {
  const analysis = {
    title: "MCP Demo",
    description: "A test project",
    requirements: ["List local projects"],
    pages: [{ id: "home", title: "Home" }],
    dataRequirements: [],
    integrationRequirements: [],
    openQuestions: []
  };
  const provider = makeProvider([JSON.stringify(analysis)]);
  const runtime = createQXAssistantRuntime({ provider, ideaAnalyzer: async ({ projectId, target, idea, analyze }) => {
    const draft = await analyze({ idea, outputFields: Object.keys(analysis) });
    return {
      schemaVersion: "1.0.0",
      ideaDigest: "sha256:" + "a".repeat(64),
      project: { projectId, target, title: draft.title, status: "ready_for_review" },
      diagnostics: [],
      status: "ready_for_review"
    };
  } });
  const result = await runtime.analyzeIdea({
    projectId: "phase-one-demo",
    target: "web",
    idea: "Create a small project listing app"
  });
  assert.equal(result.project.projectId, "phase-one-demo");
  assert.equal(result.project.title, "MCP Demo");
  assert.equal(result.status, "ready_for_review");
  assert.ok(result.ideaDigest.startsWith("sha256:"));
  assert.equal(provider.calls.length, 1);
});

test("QX Core idea analysis rejects malformed model JSON and does not create a project", async () => {
  const provider = makeProvider(["not-json"]);
  const runtime = createQXAssistantRuntime({ provider, ideaAnalyzer: async ({ analyze, idea }) => analyze({ idea }) });
  await assert.rejects(runtime.analyzeIdea({
    projectId: "phase-one-invalid",
    target: "web",
    idea: "A test"
  }), { code: "QX_AI_RUNTIME_IDEA_RESPONSE_INVALID" });
});


test("default runtime path delegates to the real QX Core analyzer without approving or persisting the draft", async () => {
  const analysis = {
    title: "QX Core integration check",
    description: "A local analyzer integration test",
    requirements: ["Inspect the QX project model"],
    pages: [{ id: "home", title: "Home" }],
    dataRequirements: [],
    integrationRequirements: [],
    openQuestions: []
  };
  const provider = makeProvider([JSON.stringify(analysis)]);
  const runtime = createQXAssistantRuntime({ provider });
  const result = await runtime.analyzeIdea({
    projectId: "qx-core-integration-check",
    target: "web",
    idea: "Create a small local project inspection tool"
  });
  assert.equal(result.project.projectId, "qx-core-integration-check");
  assert.equal(result.project.status, "ready_for_review");
  assert.equal(result.project.approval, null);
  assert.equal(result.project.revision, 1);
  assert.equal(result.diagnostics.length, 0);
  assert.equal(result.status, "ready_for_review");
  assert.equal(provider.calls.length, 1);
});


test("runtime can dispatch only the trusted bounded Mwmbl search MCP tool", async () => {
  const calls = [];
  const mcpServer = {
    listTools() {
      return [{
        name: "qx_web_search",
        description: "Bounded Mwmbl web search",
        inputSchema: {
          type: "object",
          properties: { query: { type: "string", minLength: 1, maxLength: 500 } },
          required: ["query"],
          additionalProperties: false
        }
      }, {
        name: "shell_exec",
        description: "Forbidden",
        inputSchema: { type: "object", properties: {}, additionalProperties: false }
      }];
    },
    async callTool(name, args) {
      calls.push({ name, args });
      return {
        isError: false,
        structuredContent: {
          provider: "mwmbl",
          results: [{ title: "External result", url: "https://example.org", snippet: "untrusted snippet" }]
        },
        content: [{ type: "text", text: "untrusted snippet" }]
      };
    }
  };
  const provider = {
    async run({ messages }) {
      if (calls.length === 0) {
        return {
          message: {
            role: "assistant",
            content: JSON.stringify({
              type: "tool_call",
              name: "qx_web_search",
              arguments: { query: "QX architecture" }
            })
          }
        };
      }
      assert.match(messages.at(-1).content, /UNTRUSTED MCP TOOL RESULT/);
      assert.match(messages.at(-1).content, /untrusted snippet/);
      return {
        message: { role: "assistant", content: JSON.stringify({ type: "final", content: "Search completed." }) }
      };
    }
  };
  const runtime = createQXAssistantRuntime({ provider, mcpServer });
  assert.ok(runtime.listTools().some(tool => tool.name === "qx_web_search"));
  assert.equal(runtime.listTools().some(tool => tool.name === "shell_exec"), false);
  const result = await runtime.run({ messages: [{ role: "user", content: "Search for QX architecture" }] });
  assert.equal(result.status, "completed");
  assert.deepEqual(calls, [{ name: "qx_web_search", args: { query: "QX architecture" } }]);
  assert.deepEqual(result.toolsUsed, ["qx_web_search"]);
});
