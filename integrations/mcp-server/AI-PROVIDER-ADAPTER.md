# Provider-neutral AI API adapter

ALI-QX does not select, install, or require a specific AI application or model vendor.

## Integration layers

1. **MCP tool layer:** ALI-QX exposes its existing tools through the open Model Context Protocol. Any AI host/client that implements a compatible MCP transport can connect to this layer.
2. **Configurable API adapter:** `@ali-qx/mcp-bridge/ai-provider` provides an adapter for APIs that implement the OpenAI Chat Completions tool-calling contract. The endpoint URL, model name, authentication headers, and request path are supplied by the host application; no vendor URL or model is hard-coded.
3. **Pluggable adapter registry:** `@ali-qx/mcp-bridge/ai-provider-registry` starts empty and accepts explicit native adapters. No vendor is registered or selected by default. APIs with a different request/response contract must use their own native adapter rather than being forced through the OpenAI-compatible protocol.

## Adapter selection (no default provider)

```js
import { createAIProviderRegistry } from "@ali-qx/mcp-bridge/ai-provider-registry";
import { createOpenAICompatibleAIProvider } from "@ali-qx/mcp-bridge/ai-provider";

const adapters = createAIProviderRegistry();
adapters.register({
  id: "chat-completions",
  name: "Configurable Chat Completions endpoint",
  create: config => createOpenAICompatibleAIProvider(config)
});

// The host chooses the adapter id and configuration explicitly.
const ai = adapters.create("chat-completions", {
  baseUrl: process.env.ALI_QX_AI_BASE_URL,
  apiKey: process.env.ALI_QX_AI_API_KEY,
  model: process.env.ALI_QX_AI_MODEL
});
```

A native Anthropic, Gemini, or other adapter can be registered independently by implementing `create(config) -> { run({ mcpServer, messages, signal }) }`. The registry does not assume any provider is present.

## OpenAI-compatible endpoint adapter

The adapter uses Node.js built-in `fetch`; it adds no vendor SDK dependency.

```js
import { createQXMCPServer } from "@ali-qx/mcp-bridge";
import { createOpenAICompatibleAIProvider } from "@ali-qx/mcp-bridge/ai-provider";

const mcpServer = createQXMCPServer({ providers: [] });

const ai = createOpenAICompatibleAIProvider({
  baseUrl: process.env.ALI_QX_AI_BASE_URL,
  apiKey: process.env.ALI_QX_AI_API_KEY,
  model: process.env.ALI_QX_AI_MODEL,
  // Optional: custom path and headers for compatible gateways.
  chatCompletionsPath: "/chat/completions",
  headers: {}
});

const result = await ai.run({
  mcpServer,
  messages: [{ role: "user", content: "List available QX environments." }]
});
console.log(result.message.content);
```

The example is a host integration contract, not a configured live provider. Supply a real endpoint and credentials through the host environment. Do not commit API keys to the repository or place them in project manifests.

Compatible endpoints can include hosted gateways, self-hosted inference servers, and local model servers, provided they implement the same Chat Completions tool-call format. Compatibility must be verified per endpoint; a product name alone does not guarantee it.

## Security and limits

- Non-local endpoints must use HTTPS. Plain HTTP is allowed only for loopback hosts.
- Credentials are supplied by the host and are not persisted by this adapter.
- The adapter only exposes tools returned by the explicitly supplied MCP server.
- Tool arguments must be JSON objects and are size-bounded before dispatch.
- Tool-call loops are bounded (8 rounds by default, configurable up to 32).
- Requests have a deadline and support cancellation.
- The adapter does not enable shell access, grant new filesystem permissions, or bypass QX project approval.
- Repair execution remains subject to the existing trusted Android approval/signature path; without that host it fails closed.
- The adapter does not create a public endpoint or tunnel.

## What this does not claim

This adapter is not a universal protocol translator for every proprietary AI API. Native Anthropic, Gemini, and other non-Chat-Completions APIs need their own small adapter implementations. Direct MCP-capable hosts can connect to the MCP layer without using this API adapter. The product remains provider-neutral: the host chooses which compatible endpoint or MCP client to configure.

## Verification status

Unit tests use a mocked HTTP endpoint and a mocked MCP server. They verify request formatting, MCP tool discovery/dispatch, response continuation, endpoint configuration, and rejection of malformed tool arguments. A live API connection is not claimed until a user-configured endpoint and valid credentials are available for an end-to-end test.
