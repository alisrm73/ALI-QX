# ALI-QX AI provider foundation

This is the provider-neutral foundation for the QX Studio AI assistant.

## Current implementation boundary

- The adapter registry starts empty. No AI vendor, endpoint, model, API key, or billing plan is selected by default.
- The OpenAI Chat Completions-compatible adapter accepts an endpoint and model only when a caller explicitly supplies them.
- Remote AI endpoints must use HTTPS. HTTP is accepted only for localhost/loopback model servers.
- API keys are supplied by the caller and sent only as an Authorization header; they are never logged or written to project files by this module.
- Conversation roles are restricted to system, developer, user, and assistant.
- AI responses are bounded to 1 MiB and the conversation to 100 messages.
- The Node-side text adapter remains provider-neutral. QX Studio's Dart assistant performs model tool-calling through a separate fixed MCP facade; model output cannot select arbitrary MCP methods.

## Free-only rollout

The AI foundation does not activate or select a hosted model provider. Before enabling a model provider in QX Studio, its ongoing use must be verified as genuinely free for the intended usage, or it must be a user-operated local model server. No paid API, subscription, credits, or billing setup is part of this phase.

A ChatGPT subscription/session is not an API key and is not reused as one.

## Phase status

1. **Chat provider foundation:** implemented in `ai-provider.js` and `ai-provider-registry.js`.
2. **Free web search:** implemented as the explicit, read-only Mwmbl client in `ai-web-search.js`; see [AI-WEB-SEARCH.md](./AI-WEB-SEARCH.md).
3. **Safe MCP read-only tools:** implemented as the fixed allowlist facade in `ai-readonly-mcp.js`; see [AI-READONLY-MCP.md](./AI-READONLY-MCP.md). The facade exposes only environment listing, project metadata listing, approved project-context selection, manifest validation, and diagnostics. Project mutation, repair, workspace access, shell/program execution, and smart tests are not exposed.
4. **QX Studio host connection:** implemented as an explicit `aiReadOnly` mode in the Termux mobile MCP envelope and a Settings-page connectivity check. This mode remains read-only and strips `workspace.write`.
5. **AI assistant tool routing:** implemented in `ai-assistant-mcp.js` and the QX Studio assistant screen. The separate `aiAssistant` host mode advertises the fixed project read/draft/review/repair-preparation allowlist. It advertises `qx_repair_execute` only when the authenticated Workspace bridge and trusted Android approval callback are available. See [AI-ASSISTANT-MCP.md](./AI-ASSISTANT-MCP.md).

The QX Studio AI Assistant may invoke the existing Mwmbl search through its explicit `qx_web_search` function tool. Search results are untrusted external content and are passed to the model as bounded result snippets and source URLs; the search client does not fetch arbitrary result pages.

Automated tests use mock HTTP responses and local MCP fixtures. They do not prove a live model provider connection, live Mwmbl request, or physical Android/Termux approval flow.
