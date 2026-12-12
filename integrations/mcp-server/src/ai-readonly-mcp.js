import { createQXMCPServer } from "./index.js";

const ALLOWED_TOOL_NAMES = Object.freeze([
  "qx_environment_list",
  "qx_android_toolchain_probe",
  "qx_project_list",
  "qx_project_select",
  "qx_project_manifest_validate",
  "qx_project_diagnose"
]);
const ALLOWED_TOOL_SET = new Set(ALLOWED_TOOL_NAMES);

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
 * The factory constructs its own core server without integration bindings,
 * approval callbacks, or workspace capabilities. The returned object never
 * exposes the underlying server, and every call is checked against the fixed
 * allowlist before delegation.
 */
export function createAIReadOnlyMCPServer({ providers = [] } = {}) {
  const core = createQXMCPServer({ providers });
  const definitions = core.listTools();
  if (!Array.isArray(definitions)) fail("The core MCP server did not return tool definitions");

  const definitionsByName = new Map(definitions.map(tool => [tool?.name, tool]));
  const missing = ALLOWED_TOOL_NAMES.filter(name => !definitionsByName.has(name));
  if (missing.length > 0) {
    fail("The core MCP server is missing required read-only tools: " + missing.join(", "));
  }

  const tools = Object.freeze(ALLOWED_TOOL_NAMES.map(name =>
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
      if (typeof name !== "string" || !ALLOWED_TOOL_SET.has(name)) {
        return deniedTool(name);
      }
      return core.callTool(name, args, options);
    }
  });
}

export { ALLOWED_TOOL_NAMES };
