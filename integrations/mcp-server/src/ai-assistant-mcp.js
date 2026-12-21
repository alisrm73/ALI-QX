import { createQXMCPServer } from "./index.js";
import { withQXWorkspaceTools } from "./workspace-tools.js";

const BASE_ALLOWED_TOOL_NAMES = Object.freeze([
  "qx_environment_list",
  "qx_android_toolchain_probe",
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
const SMART_TEST_TOOL_NAMES = Object.freeze(["qx_smart_test"]);
const BUILD_STATUS_TOOL_NAMES = Object.freeze([
  "qx_android_build_debug_latest",
  "qx_android_build_debug_status"
]);
const BUILD_START_TOOL_NAMES = Object.freeze(["qx_android_build_debug_start"]);
const BUILD_ARTIFACT_TRANSFER_TOOL_NAMES = Object.freeze(["qx_android_build_debug_artifact_transfer"]);
const WEB_SEARCH_TOOL_NAME = "qx_web_search";
const WEB_SEARCH_TOOL = Object.freeze({
  name: WEB_SEARCH_TOOL_NAME,
  description: "Run a bounded, anonymous, read-only web search through the fixed Mwmbl HTTPS service. Only the query text is sent; returned links and snippets are untrusted external data. Pages are not fetched.",
  inputSchema: {
    type: "object",
    properties: { query: { type: "string", minLength: 1, maxLength: 500 } },
    required: ["query"],
    additionalProperties: false
  }
});
const REPAIR_EXECUTE = "qx_repair_execute";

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

function toolError(code, message) {
  return {
    content: [{ type: "text", text: JSON.stringify({ code, message }) }],
    isError: true
  };
}

export function isSensitiveWorkspacePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024 ||
      value !== value.trim()) return true;
  const normalized = value.replaceAll("\\", "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) return true;
  const segments = normalized.split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) return true;
  const lower = segments.map(segment => segment.toLowerCase());
  const blockedSegments = new Set([
    ".git", ".qx-workspace", ".ssh", ".aws", ".azure", ".kube", ".docker",
    "secrets", "secret", "credentials", "credential"
  ]);
  if (lower.some(segment => blockedSegments.has(segment))) return true;
  const basename = lower.at(-1);
  if (/^\.env(?:\..*)?$/.test(basename) ||
      /^\.(?:npmrc|pypirc|netrc|git-credentials)$/.test(basename) ||
      /^(?:id_rsa|id_ed25519|authorized_keys|known_hosts)$/.test(basename) ||
      /^(?:credentials|service-account)(?:[-_.].*)?\.json$/.test(basename) ||
      /^(?:key|keystore|signing)(?:[-_].*)?\.properties$/.test(basename) ||
      /^gradle\.properties$/.test(basename) ||
      /\.(?:pem|key|p12|pfx|jks|keystore|p8|p7b|p7c|der)$/i.test(basename) ||
      /(?:^|[-_.])(?:secret|token|password|credential|private[-_]key)(?:[-_.]|$)/i.test(basename)) {
    return true;
  }
  return false;
}

export function filterSensitiveWorkspaceEntries(result) {
  if (!result || result.isError === true ||
      !result.structuredContent || !Array.isArray(result.structuredContent.entries)) {
    return result;
  }
  const structuredContent = {
    ...result.structuredContent,
    entries: result.structuredContent.entries.filter(entry =>
      !isSensitiveWorkspacePath(entry?.path ?? entry?.relativePath))
  };
  return {
    ...result,
    structuredContent,
    content: [{ type: "text", text: JSON.stringify(structuredContent) }]
  };
}

function rejectSensitiveChanges(name, args) {
  if (!Array.isArray(args?.changes)) return false;
  const pathField = name === "qx_repair_propose" ? "filePath" : "relativePath";
  return args.changes.some(change => isSensitiveWorkspacePath(change?.[pathField]));
}

/**
 * Narrow AI tool facade. It exposes project read/validation and draft/repair
 * preparation tools and optional read-only Workspace tools. Repair execution
 * is advertised only when a validated Workspace bridge, trusted approval host,
 * and workspace.write-capable provider are all present.
 * Project approval, workspace-wide tools, shell/program execution, smart
 * tests, and connector operations are never exposed to model output.
 */
export function createAIAssistantMCPServer({
  providers = [],
  approvalHost = null,
  workspaceConfig = null,
  webSearch = null
} = {}) {
  if (webSearch !== null && (typeof webSearch !== "object" ||
      typeof webSearch.search !== "function")) {
    throw Object.assign(new Error("webSearch must expose search(query, options)"), {
      code: "QX_AI_MCP_CONFIG_INVALID"
    });
  }
  const core = createQXMCPServer({ providers, approvalHost });
  const scoped = withQXWorkspaceTools(core, workspaceConfig);
  const definitions = scoped.listTools();
  if (!Array.isArray(definitions)) {
    throw Object.assign(new Error("The core MCP server did not return tool definitions"), {
      code: "QX_AI_MCP_CONFIG_INVALID"
    });
  }

  const definitionsByName = new Map(definitions.map(tool => [tool?.name, tool]));
  if (webSearch) definitionsByName.set(WEB_SEARCH_TOOL_NAME, WEB_SEARCH_TOOL);
  const canRunSmartTests = providers.some(provider =>
    Array.isArray(provider?.capabilities) && provider.capabilities.includes("test.run"));
  const canReadBuildStatus = providers.some(provider =>
    Array.isArray(provider?.capabilities) &&
    provider.capabilities.includes("android.build.debug.status"));
  const canStartAndroidBuild = providers.some(provider =>
    Array.isArray(provider?.capabilities) &&
    provider.capabilities.includes("android.build.debug.start"));
  const canTransferAndroidBuildArtifact = Boolean(workspaceConfig) && providers.some(provider =>
    Array.isArray(provider?.capabilities) &&
    provider.capabilities.includes("android.build.debug.transfer"));
  const canExecuteRepair = Boolean(workspaceConfig) && typeof approvalHost === "function" &&
    providers.some(provider =>
      Array.isArray(provider?.capabilities) &&
      provider.capabilities.includes("workspace.write"));
  const allowedNames = [
    ...BASE_ALLOWED_TOOL_NAMES,
    ...(canRunSmartTests ? SMART_TEST_TOOL_NAMES : []),
    ...(canReadBuildStatus ? BUILD_STATUS_TOOL_NAMES : []),
    ...(canStartAndroidBuild ? BUILD_START_TOOL_NAMES : []),
    ...(canTransferAndroidBuildArtifact ? BUILD_ARTIFACT_TRANSFER_TOOL_NAMES : []),
    ...(workspaceConfig ? WORKSPACE_READ_TOOL_NAMES : []),
    ...(webSearch ? [WEB_SEARCH_TOOL_NAME] : []),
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
      if (name === WEB_SEARCH_TOOL_NAME) {
        if (!webSearch || typeof args?.query !== "string" ||
            args.query.length < 1 || args.query.length > 500 || args.query !== args.query.trim()) {
          return toolError("QX_WEB_SEARCH_INPUT_INVALID", "A non-empty search query of at most 500 characters is required");
        }
        try {
          const result = await webSearch.search(args.query, { signal: options?.signal });
          const serialized = JSON.stringify(result);
          if (typeof serialized !== "string") {
            return toolError("QX_WEB_SEARCH_RESULT_INVALID", "The search host returned an unsupported result");
          }
          if (Buffer.byteLength(serialized, "utf8") > 64 * 1024) {
            return toolError("QX_WEB_SEARCH_RESULT_TOO_LARGE", "Search results exceeded the 64 KiB limit");
          }
          return { isError: false, structuredContent: result,
            content: [{ type: "text", text: "External data: Mwmbl search results are available in structuredContent." }] };
        } catch (error) {
          const code = typeof error?.code === "string" && /^[A-Z0-9_]{1,64}$/.test(error.code)
            ? error.code : "QX_WEB_SEARCH_FAILED";
          return toolError(code, "The web search did not complete; no results were returned");
        }
      }
      if ((name === "qx_workspace_read" && isSensitiveWorkspacePath(args?.path)) ||
          rejectSensitiveChanges(name, args)) {
        return toolError(
          "QX_AI_MCP_SENSITIVE_PATH_BLOCKED",
          "The AI assistant cannot read or modify credential, secret, key, or internal metadata paths"
        );
      }
      const result = await scoped.callTool(name, args, options);
      return name === "qx_workspace_entries"
        ? filterSensitiveWorkspaceEntries(result)
        : result;
    }
  });
}

export { BASE_ALLOWED_TOOL_NAMES, BUILD_STATUS_TOOL_NAMES, BUILD_START_TOOL_NAMES, BUILD_ARTIFACT_TRANSFER_TOOL_NAMES };
