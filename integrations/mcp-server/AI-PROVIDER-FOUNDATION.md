# ALI-QX AI provider foundation

This is the provider-neutral foundation for the QX Studio AI assistant.

## Current implementation boundary

- The adapter registry starts empty. No AI vendor, endpoint, model, API key, or billing plan is selected by default.
- The OpenAI Chat Completions-compatible adapter accepts an endpoint and model only when a caller explicitly supplies them.
- Remote AI endpoints must use HTTPS. HTTP is accepted only for localhost/loopback model servers.
- API keys are supplied by the caller and sent only as an Authorization header; they are never logged or written to project files by this module.
- Conversation roles are restricted to system, developer, user, and assistant.
- AI responses are bounded to 1 MiB and the conversation to 100 messages.
- **No MCP server is accepted by the AI adapter. No tools are advertised or dispatched.** Project repair, workspace writes, approvals, and connector operations remain unreachable from AI model output.

## Free-only rollout

The AI foundation does not activate or select a hosted model provider. Before enabling a model provider in QX Studio, its ongoing use must be verified as genuinely free for the intended usage, or it must be a user-operated local model server. No paid API, subscription, credits, or billing setup is part of this phase.

A ChatGPT subscription/session is not an API key and is not reused as one.

## Phase status

1. **Chat provider foundation:** implemented in `ai-provider.js` and `ai-provider-registry.js`.
2. **Free web search:** implemented as the explicit, read-only Mwmbl client in `ai-web-search.js`; see [AI-WEB-SEARCH.md](./AI-WEB-SEARCH.md).
3. **Safe MCP read-only tools:** implemented as the fixed allowlist facade in `ai-readonly-mcp.js`; see [AI-READONLY-MCP.md](./AI-READONLY-MCP.md). The facade exposes only environment listing, project metadata listing, approved project-context selection, manifest validation, and diagnostics. Project mutation, repair, workspace access, shell/program execution, and smart tests are not exposed.
4. **QX Studio host connection:** implemented as an explicit `aiReadOnly` mode in the Termux mobile MCP envelope and a Settings-page connectivity check. The mobile host selects the read-only facade, strips `workspace.write` from provider capabilities, and skips the approval signer and workspace-tool wrapper in this mode. This connects QX Studio to the safe MCP context boundary only; it does not yet provide an AI chat screen or activate any model provider.

Search is a host-invoked capability, not a model tool. A trusted QX Studio host must explicitly call `search(query)`; search result text is untrusted external content. This phase does not automatically inject search results into model prompts or fetch result pages.

Automated tests use mock HTTP responses. They do not prove a live model provider connection or a live Mwmbl request.
