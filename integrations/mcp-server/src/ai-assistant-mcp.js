import { createQXMCPServer } from "./index.js";
import { withQXWorkspaceTools } from "./workspace-tools.js";

const BASE_ALLOWED_TOOL_NAMES = Object.freeze([
  "qx_environment_list",
  "qx_project_list",
  "qx_project_select",
  "qx_project_manifest_validate",
  "qx_project_diagnose",
  "qx_project_draft_create",
  "qx_project_review_submit",
  "qx_repair_propose",
  "qx_repair_preview"
]);
const WORKSPACE_READ_TOOL_NAMES = Object.freeze([
  "qx_workspace_project_list",
  "qx_workspace_entries",
  "qx_workspace_read",
  "qx_workspace_analyze"
]);
const REPAIR_EXECUTE = "qx_repair_execute";
const ALLOWED_TOOL_SET = new Set([...BASE_ALLOWED_TOOL_NAMES, ...WORKSPACE_READ_TOOL_NAMES, REPAIR_EXECUTE]);

function cloneAndFreeze(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(cloneAndFreeze));
  if (value && typeof value === "object") {
    const copy = {};
    for (const [key, item] of Object.entries(value)) copy[key] = cloneAndFreeze(item);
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
        message: "The requested tool is not in the AI assistant allowlist",
        toolName: String(name).slice(0, 120)
      })
    }],
    isError: true
  };
}

/**
 * Narrow AI tool facade. It exposes project read/validation and draft/repair
 * preparation tools. Repair execution is advertised only when a trusted
 * approval host and a workspace.write-capable provider are both present.
 * Project approval, workspace-wide tools, shell/program execution, smart
 * tests, and connector operations are never exposed to model output.
 */
export function createAIAssistantMCPServer({
  providers = [],
  approvalHost = null,
  workspaceConfig = null
} = {}) {
  const core = createQXMCPServer({ providers, approvalHost });
  const scoped = withQXWorkspaceTools(core, workspaceConfig);
  const definitions = scoped.listTools();
  if (!Array.isArray(definitions)) {
    throw Object.assign(new Error("The core MCP server did not return tool definitions"), {
      code: "QX_AI_MCP_CONFIG_INVALID"
    });
  }

  const definitionsByName = new Map(definitions.map(tool => [tool?.name, tool]));
  const canExecuteRepair = typeof approvalHost === "function" &&
    providers.some(provider =>
      Array.isArray(provider?.capabilities) &&
      provider.capabilities.includes("workspace.write"));
  const allowedNames = [
    ...BASE_ALLOWED_TOOL_NAMES,
    ...(workspaceConfig ? WORKSPACE_READ_TOOL_NAMES : []),
    ...(canExecuteRepair ? [REPAIR_EXECUTE] : [])
  ];
  const missing = allowedNames.filter(name => !definitionsByName.has(name));
  if (missing.length) {
    throw Object.assign(new Error("The core MCP server is missing required AI tools: " + missing.join(", ")), {
      code: "QX_AI_MCP_CONFIG_INVALID"
    });
  }
  const tools = Object.freeze(allowedNames.map(name =>
    cloneAndFreeze(definitionsByName.get(name))
  ));
  const allowed = new Set(allowedNames);

  return Object.freeze({
    name: "ali-qx-ai-assistant-mcp",
    version: "0.1.0",
    tools,
    listTools() { return tools; },
    listEnvironments() { return core.listEnvironments(); },
    async callTool(name, args, options) {
      if (typeof name !== "string" || !allowed.has(name)) {
        return deniedTool(name);
      }
      return scoped.callTool(name, args, options);
    }
  });
}

export { BASE_ALLOWED_TOOL_NAMES };
