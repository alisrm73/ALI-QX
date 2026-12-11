# ALI-QX AI assistant — read-only MCP boundary

## Implemented capability

`createAIReadOnlyMCPServer()` creates a dedicated MCP facade with a fixed, code-owned allowlist:

- `qx_environment_list`: list explicitly registered environment providers and declared capabilities.
- `qx_project_list`: list bounded project metadata from one explicitly selected trusted provider.
- `qx_project_select`: open and validate the explicitly named QX-approved project context; no selection is persisted.
- `qx_project_manifest_validate`: validate a supplied project manifest and digest using QX Core transition checks.
- `qx_project_diagnose`: normalize an already-known error into a bounded diagnostic; it does not scan files.

The factory constructs its own QX MCP core with providers only. It does not accept or forward integration broker bindings, approval callbacks, workspace handles, or repair capabilities. The returned facade exposes no reference to the underlying unrestricted MCP server. Every tool call is checked against the fixed allowlist before delegation.

## Explicitly unavailable

The AI-facing facade does not expose:

- Project draft creation, revision, review submission, or approval.
- Repair proposal, repair preview, or repair execution.
- Workspace read/write or file-system tools.
- Shell or arbitrary QX program execution.
- Smart test execution or arbitrary provider operations.
- Broker-backed connector operations.

Unknown and blocked tool names return `QX_AI_MCP_TOOL_NOT_ALLOWED` without reaching the core server.

## Trust boundary

- Providers are trusted host-owned dependencies. Their `listProjects` and `openProject` implementations must be read-only and must return only the project metadata/context intended for this host.
- A project is still required to pass the existing QX Core approval and digest checks before `qx_project_select` returns its context.
- The allowlist is not a substitute for provider trust, project approval, or host identity verification.
- The current chat adapter still does not advertise model-callable tools and does not dispatch model-generated tool calls. QX Studio now has an explicit Termux host mode for this facade: its Settings page can invoke `mobile-stdio.js` with `aiReadOnly: true`, which selects this facade instead of the unrestricted MCP server and does not attach the workspace-tool wrapper. The provider's `workspace.write` capability is removed before it enters the facade. This is a host connectivity path, not yet an AI chat UI or model connection; model output cannot choose arbitrary MCP methods.
- No external AI provider, endpoint, API key, account, subscription, credits, or billing configuration is activated by this phase.

## Verification boundary

The automated tests verify the exact allowlist, frozen tool definitions, allowed read-only delegation, denial-before-dispatch for mutating/executing/unknown methods, and that broker bindings supplied as extra options are not activated. These are local unit-test contracts; they do not prove that a QX Studio UI has connected this facade or that a live provider is configured.
