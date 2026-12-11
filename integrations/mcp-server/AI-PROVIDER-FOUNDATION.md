# ALI-QX AI provider foundation

This is the provider-neutral foundation for the QX Studio AI assistant.

## Current implementation boundary

- The adapter registry starts empty. No vendor, endpoint, model, API key, or billing plan is selected by default.
- The OpenAI Chat Completions-compatible adapter accepts an endpoint and model only when a caller explicitly supplies them.
- Remote endpoints must use HTTPS. HTTP is accepted only for localhost/loopback model servers.
- API keys are supplied by the caller and sent only as an Authorization header; they are never logged or written to project files by this module.
- Conversation roles are restricted to system, developer, user, and assistant.
- Responses are bounded to 1 MiB and the conversation to 100 messages.
- **No MCP server is accepted by the adapter. No tools are advertised or dispatched.** In particular, project repair, workspace writes, approvals, and connector operations are unreachable from AI model output.

## Free-only rollout

This foundation does not activate or select a hosted provider. Before enabling a provider in QX Studio, its ongoing use must be verified as genuinely free for the intended usage, or it must be a user-operated local model server. No paid API, subscription, credits, or billing setup is part of this phase.

A ChatGPT subscription/session is not an API key and is not reused as one.

## Next stages

1. Add the user-facing chat experience on top of this provider-neutral interface.
2. Add the existing free web-search service as a narrowly scoped, read-only capability.
3. Only after separate security review, consider a fixed allowlist of safe read-only MCP tools. Mutating project tools and repair execution remain unavailable to the AI assistant; explicit human approval stays outside model control.

Automated tests use mock HTTP responses. They do not prove a live provider connection or that any external provider is free.
