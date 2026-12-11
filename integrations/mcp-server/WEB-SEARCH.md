# Live web search for ALI-QX

ALI-QX exposes `qx_web_search` as a real MCP tool. AI clients discover it through `listTools` and can call it during an answer, so web retrieval is independent of the selected AI model.

## Default free provider

The MCP server enables the same keyless Mwmbl v2 API already used by the QX Studio Android Search page by default:

```js
import { createQXMCPServer } from "@ali-qx/mcp-bridge";

const server = createQXMCPServer();
const search = await server.callTool("qx_web_search", {
  query: "latest Android developer documentation",
  limit: 5
});
```

The default provider makes an outbound HTTPS request to Mwmbl's anonymous v2 search API and returns structured titles, source URLs, and snippets. It requires no API key or account, applies a one-second minimum interval between requests, and shares the same endpoint already exercised by the Android app. DuckDuckGo HTML remains available as an optional fallback adapter; because it parses HTML rather than a versioned API, it is less stable.

## Optional SearXNG provider

A user-controlled SearXNG instance can replace the default provider. Its JSON output must be enabled in the instance configuration.

```js
import { createQXMCPServer } from "@ali-qx/mcp-bridge";
import { createSearXNGWebSearchProvider } from "@ali-qx/mcp-bridge/web-search";

const server = createQXMCPServer({
  webSearchProvider: createSearXNGWebSearchProvider({
    baseUrl: process.env.ALI_QX_SEARXNG_URL
  })
});
```

SearXNG is free and open source; hosting it still requires an always-reachable machine/server. Remote endpoints must use HTTPS. No paid search API or API key is required by the default provider.

## AI + search together

The provider-neutral AI adapter exposes every MCP tool returned by the supplied server, including `qx_web_search`. Therefore a compatible model can request a live search, receive the result URLs/snippets, and use those sources to ground its response. The AI host must actually call `ai.run(...)` and pass the QX MCP server; exposing a tool alone does not start a model session.

## Limits and honest verification

- Search is real network retrieval. The default Mwmbl API is documented by the app's existing service contract; optional DuckDuckGo HTML parsing is less stable.
- Search results are not full-page extraction. Opening and extracting full article text is a separate capability.
- The model still needs a configured API endpoint/model/key, or a reachable local model endpoint.
- Unit tests mock network responses. They verify HTTP request construction, HTML parsing, URL normalization, SearXNG JSON handling, and MCP tool exposure; they do not prove that DuckDuckGo is reachable from a particular phone/network.
- No live AI provider or live search request is claimed until the app/Termux runtime performs an end-to-end request.
- No ChatGPT connection, public tunnel, or paid service is enabled by this package.
