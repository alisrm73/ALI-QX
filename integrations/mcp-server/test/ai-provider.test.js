import test from "node:test";
import assert from "node:assert/strict";
import { createOpenAICompatibleAIProvider } from "../src/ai-provider.js";

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(payload); }
  };
}

test("configurable API adapter maps MCP tools and completes a tool-call round trip", async () => {
  const requests = [];
  let calls = 0;
  const mcpServer = {
    listTools() {
      return [{
        name: "qx_environment_list",
        description: "List QX environments",
        inputSchema: { type: "object", properties: {}, additionalProperties: false }
      }];
    },
    async callTool(name, args) {
      assert.equal(name, "qx_environment_list");
      assert.deepEqual(args, {});
      calls += 1;
      return { structuredContent: [{ id: "local", capabilities: ["project.list"] }] };
    }
  };
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test/v1/",
    apiKey: "test-secret",
    model: "test-model",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (requests.length === 1) {
        return jsonResponse({
          choices: [{
            message: {
              role: "assistant",
              content: null,
              tool_calls: [{
                id: "call_1",
                type: "function",
                function: { name: "qx_environment_list", arguments: "{}" }
              }]
            }
          }]
        });
      }
      return jsonResponse({
        choices: [{ message: { role: "assistant", content: "QX environment found." } }]
      });
    }
  });

  const result = await provider.run({
    mcpServer,
    messages: [{ role: "user", content: "List my QX environments." }]
  });

  assert.equal(result.message.content, "QX environment found.");
  assert.equal(result.rounds, 1);
  assert.equal(calls, 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, "https://api.example.test/v1/chat/completions");
  assert.equal(requests[0].options.headers.authorization, "Bearer test-secret");
  const firstBody = JSON.parse(requests[0].options.body);
  assert.equal(firstBody.model, "test-model");
  assert.equal(firstBody.tools[0].function.name, "qx_environment_list");
  const secondBody = JSON.parse(requests[1].options.body);
  assert.equal(secondBody.messages.at(-1).role, "tool");
  assert.match(secondBody.messages.at(-1).content, /project\.list/);
});

test("supports a custom API-compatible endpoint and custom request headers without an API key", async () => {
  let request;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "http://127.0.0.1:8080/custom",
    chatCompletionsPath: "/v1/chat/completions",
    model: "local-model",
    headers: { "x-api-key": "local-secret" },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return jsonResponse({ choices: [{ message: { role: "assistant", content: "ok" } }] });
    }
  });
  const result = await provider.run({
    mcpServer: { listTools: () => [], callTool: async () => { throw new Error("not called"); } },
    messages: [{ role: "user", content: "hello" }]
  });
  assert.equal(result.message.content, "ok");
  assert.equal(request.url, "http://127.0.0.1:8080/custom/v1/chat/completions");
  assert.equal(request.options.headers["x-api-key"], "local-secret");
  assert.equal(request.options.headers.authorization, undefined);
});

test("rejects insecure non-local endpoints and invalid provider settings", () => {
  assert.throws(
    () => createOpenAICompatibleAIProvider({ baseUrl: "http://api.example.test", model: "m" }),
    { code: "QX_AI_CONFIG_INSECURE_ENDPOINT" }
  );
  assert.throws(
    () => createOpenAICompatibleAIProvider({ baseUrl: "https://api.example.test", model: "" }),
    { code: "QX_AI_CONFIG_INVALID" }
  );
});

test("rejects malformed tool arguments from a provider before invoking MCP", async () => {
  let called = false;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test/v1",
    model: "test-model",
    fetchImpl: async () => jsonResponse({
      choices: [{
        message: {
          role: "assistant",
          tool_calls: [{
            id: "call_bad",
            function: { name: "qx_environment_list", arguments: "{not-json" }
          }]
        }
      }]
    })
  });
  await assert.rejects(
    provider.run({
      mcpServer: {
        listTools: () => [{
          name: "qx_environment_list",
          inputSchema: { type: "object" }
        }],
        callTool: async () => { called = true; }
      },
      messages: [{ role: "user", content: "run" }]
    }),
    { code: "QX_AI_PROVIDER_INVALID_RESPONSE" }
  );
  assert.equal(called, false);
});

test("does not dispatch a tool that the MCP server did not advertise", async () => {
  let called = false;
  const provider = createOpenAICompatibleAIProvider({
    baseUrl: "https://api.example.test/v1",
    model: "test-model",
    fetchImpl: async () => jsonResponse({
      choices: [{
        message: {
          role: "assistant",
          tool_calls: [{
            id: "call_unknown",
            type: "function",
            function: { name: "hidden_tool", arguments: "{}" }
          }]
        }
      }]
    })
  });
  await assert.rejects(
    provider.run({
      mcpServer: {
        listTools: () => [{
          name: "qx_environment_list",
          inputSchema: { type: "object" }
        }],
        callTool: async () => { called = true; }
      },
      messages: [{ role: "user", content: "run" }]
    }),
    { code: "QX_AI_PROVIDER_INVALID_RESPONSE" }
  );
  assert.equal(called, false);
});
