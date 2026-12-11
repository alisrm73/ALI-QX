# ALI-QX AI assistant — scoped MCP tools and approved repair

## Architecture

QX Studio's AI Assistant can advertise the tools returned by the dedicated
`createAIAssistantMCPServer()` facade through the Termux mobile MCP host.
The mobile request envelope selects this mode with `aiAssistant: true`.
It is separate from the existing `aiReadOnly: true` connectivity mode and
never wraps the unrestricted Workspace MCP tool set.

The Termux path configured in QX Studio must point to the current repository copy of `integrations/mcp-server/src/mobile-stdio.js`. A copied older Downloads version will not understand the `aiAssistant` envelope and will not expose the new facade. The app does not silently replace the user's configured path.

The assistant also retains the existing anonymous Mwmbl web-search tool.
The model endpoint, model name, and optional API key remain user-supplied and
are stored in Android secure storage. No model vendor, paid endpoint, account,
subscription, API key, or billing plan is selected by default.

## Model-callable QX tools

The fixed allowlist contains:

- `qx_environment_list`
- `qx_project_list`
- `qx_project_select`
- `qx_project_manifest_validate`
- `qx_project_diagnose`
- `qx_project_draft_create` — returns an in-memory draft; it does not persist it.
- `qx_project_review_submit` — performs QX Core review validation only.
- `qx_repair_propose` — creates a review-only proposal.
- `qx_repair_preview` — returns exact proposed changes and digest; it does not write.

When the validated QX Studio Workspace bridge is active, the assistant also receives only these four read-only workspace tools:

- `qx_workspace_project_list`
- `qx_workspace_entries`
- `qx_workspace_read`
- `qx_workspace_analyze`

These tools cannot create, replace, rename, or delete workspace files.

The AI facade also applies a conservative path denylist to workspace reads and
repair proposals/previews/execution. Common credential and signing locations
such as `.env*`, `.ssh`, `.aws`, credential/secret directories,
`key.properties`, `gradle.properties`, and private-key/keystore extensions
are blocked, and matching entries are hidden from the assistant's workspace
listing. This is a best-effort filename/path filter, not a complete secret
scanner; users must still avoid placing secrets in project workspaces or
sending sensitive project data to remote model endpoints.

`qx_repair_execute` is added to the advertised list only when all three of
these conditions hold:

1. A validated authenticated QX Studio loopback Workspace bridge is configured.
2. The Termux provider has the `workspace.write` capability through that bridge.
3. A trusted Android approval callback is available.

The facade does not expose `qx_project_approve`, `qx_smart_test`,
`qx_language_execute`, any Workspace tool beyond the four read-only tools listed
above, shell commands, arbitrary file operations, or connector-broker operations. Unknown tools are
rejected before dispatch.

## Write authorization

A model tool call is not itself user approval. The system prompt directs the
assistant to prepare and preview changes first. If it requests
`qx_repair_execute`, the existing Workspace bridge presents the exact project,
proposal, paths, modes, contents, and challenge in the native Android approval
dialog. The Android Keystore signs only after the user explicitly confirms.
QX Core then checks the approved project digest, proposal, exact change set,
workspace capability, and signature before applying the repair.

If the Workspace bridge, signer, project approval, digest, or signature is
missing or invalid, execution fails closed. Declining the native dialog applies
no files. The AI facade never receives the private signing key.

## Transport and audit

- Termux remains the execution host selected in QX Studio settings.
- Workspace access remains loopback-only and token-authenticated.
- Each mobile MCP request is bounded by the existing transport limit.
- MCP tool results forwarded into the model context are capped at 256 KiB; oversized results are replaced with a bounded error.
- Durable MCP audit remains required for every request.
- The assistant mode does not expose the unrestricted Workspace wrapper.
- The existing read-only facade remains unchanged and cannot execute repairs.

## Free-only and verification boundary

The Mwmbl search path is anonymous and does not require an API key. The chat
provider is deliberately not selected automatically: use only a genuinely
free compatible endpoint or a user-operated local model server. Remote model
endpoints must use HTTPS; HTTP is accepted only for loopback/local model
servers. A ChatGPT subscription is not an API key.

Automated tests cover the tool allowlist, denial of hidden tools, draft
non-persistence, and the conditional exposure of approval-gated repair.
Mocked provider tests do not prove a live model endpoint, live Mwmbl request,
or physical Android/Termux approval flow.

No APK/AAB is built by this change. The updated Flutter screen and bridge
require a later, separately approved app build and installation before they
appear on a device.
