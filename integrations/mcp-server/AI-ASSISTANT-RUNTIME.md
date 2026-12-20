# ALI-QX Assistant Runtime — Phase 1

## Purpose

\`src/ai-assistant-runtime.js\` provides the provider-neutral orchestration layer for the ALI-QX engineering assistant. It is designed to run in the existing Node/Termux MCP environment and delegates project-idea validation to QX Core.

## Phase 1 boundary

- No provider, model, endpoint, API key, account, subscription, or billing plan is selected by default.
- The caller must inject a provider implementing \`run({ messages, signal })\`.
- No network, filesystem, shell, installation, or configuration access is implemented by this runtime.
- The model protocol is a bounded JSON text envelope (\`final\` or \`tool_call\`) so the existing text-only provider adapter remains compatible.
- Model-requested tools are filtered to a fixed observational allowlist. Project approval, draft/review mutation, repair, file writes, tests, build start, artifact transfer, shell execution, and connector operations are excluded.
- Tool arguments are limited to 16 KiB; tool results passed back to the model are limited to 64 KiB; tool calls and turns are bounded.
- Tool results are explicitly marked untrusted before being returned to the model.
- \`analyzeIdea()\` delegates to QX Core's \`analyzeProjectIdea()\`. It returns a QX Core reviewable project model and diagnostics; it does not persist files, approve the model, or write to a workspace.

## Local verification

The runtime tests use an injected mock provider and mock MCP server. They do not call an external model, make a live web request, or execute device-side Android operations.

## Deferred work

- Connect the runtime to the Android-native conversation UI through the existing Termux transport.
- Connect the existing Mwmbl search client through a separately bounded trusted host action.
- Select or activate a real provider only after free-use, privacy, and endpoint review and explicit owner approval.
- Expand the tool allowlist only through separate security review and tests.
