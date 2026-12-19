import { createQXMCPServer } from "./index.js";
import { withQXWorkspaceTools } from "./workspace-tools.js";
import {
  filterSensitiveWorkspaceEntries,
  isSensitiveWorkspacePath
} from "./ai-assistant-mcp.js";

const ALLOWED_TOOL_NAMES = Object.freeze([
  "qx_environment_list",
  "qx_android_toolchain_probe",
  "qx_project_list",
  "qx_project_select",
  "qx_project_manifest_validate",
  "qx_project_diagnose"
]);
const WORKSPACE_READ_TOOL_NAMES = Object.freeze([
  "qx_workspace_project_list",
  "qx_workspace_entries",
  "qx_workspace_read",
  "qx_workspace_analyze"
]);
const ALLOWED_TOOL_SET = new Set([...ALLOWED_TOOL_NAMES, ...WORKSPACE_READ_TOOL_NAMES]);

function fail(message) {
  throw Object.assign(new Error(message), { code: "QX_AI_MCP_CONFIG_INVALID" });
}

function cloneAndFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(cloneAndFreeze));
  }
  if (value && typeof value === "object") {
    const copy = {};
    for (const [key, item] of Object.entries(value)) {
      copy[key] = cloneAndFreeze(item);
    }
    return Object.freeze(copy);
  }
  return value;
}

function deniedTool(name) {
  return {
    content: [{
      type: "text",
      text: JSON.stringify({
        code: "QX_AI_MCP_TOOL_NOT_ALLOWED",
        message: "The requested tool is not in the AI read-only MCP allowlist",
        toolName: String(name).slice(0, 120)
      })
    }],
    isError: true
  };
}

/**
 * Creates a deliberately narrow MCP facade for AI-assisted read-only context.
 *
 * The factory constructs its own core server without integration bindings or
 * approval callbacks. An optional authenticated local Workspace bridge adds
 * only four read-only workspace tools; no write or repair tool is exposed.
 */
export function createAIReadOnlyMCPServer({ providers = [], workspaceConfig = null } = {}) {
  const core = createQXMCPServer({ providers });
  const scoped = withQXWorkspaceTools(core, workspaceConfig);
  const allowedNames = [
    ...ALLOWED_TOOL_NAMES,
    ...(workspaceConfig ? WORKSPACE_READ_TOOL_NAMES : [])
  ];
  const definitions = scoped.listTools();
  if (!Array.isArray(definitions)) fail("The core MCP server did not return tool definitions");

  const definitionsByName = new Map(definitions.map(tool => [tool?.name, tool]));
  const missing = allowedNames.filter(name => !definitionsByName.has(name));
  if (missing.length > 0) {
    fail("The core MCP server is missing required read-only tools: " + missing.join(", "));
  }

  const tools = Object.freeze(allowedNames.map(name =>
    cloneAndFreeze(definitionsByName.get(name))
  ));

  return Object.freeze({
    name: "ali-qx-ai-readonly-mcp",
    version: "0.1.0",
    tools,
    listTools() {
      return tools;
    },
    listEnvironments() {
      return core.listEnvironments();
    },
    async callTool(name, args, options) {
      if (typeof name !== "string" ||
          !(ALLOWED_TOOL_NAMES.includes(name) ||
            (workspaceConfig && WORKSPACE_READ_TOOL_NAMES.includes(name)))) {
        return deniedTool(name);
      }
      if (name === "qx_workspace_read" && isSensitiveWorkspacePath(args?.path)) {
        return {
          content: [{ type: "text", text: JSON.stringify({
            code: "QX_AI_MCP_SENSITIVE_PATH_BLOCKED",
            message: "The AI read-only facade cannot read credential, secret, key, or internal metadata paths"
          }) }],
          isError: true
        };
      }
      const result = await scoped.callTool(name, args, options);
      return name === "qx_workspace_entries"
        ? filterSensitiveWorkspaceEntries(result)
        : result;
    }
  });
}

export { ALLOWED_TOOL_NAMES, WORKSPACE_READ_TOOL_NAMES };
