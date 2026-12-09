import { chmod, lstat, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { createQXMCPServer } from "./index.js";
import { createTermuxProjectProvider } from "./termux-provider.js";
import { createQXStdioTransport } from "./stdio-transport.js";

export const PRIVATE_TUNNEL_TOOL_ALLOWLIST = Object.freeze([
  "qx_language_execute",
  "qx_project_manifest_validate",
  "qx_environment_list",
  "qx_project_list",
  "qx_project_select",
  "qx_project_diagnose"
]);

function registryError(code, message) {
  return Object.assign(new Error(message), { code });
}

export async function preparePrivateTermuxRegistry(homeDirectory = homedir()) {
  const home = resolve(homeDirectory);
  const homeInfo = await lstat(home);
  if (homeInfo.isSymbolicLink() || !homeInfo.isDirectory()) {
    throw registryError("QX_TUNNEL_REGISTRY_HOME_UNSAFE", "Termux home must be a real directory");
  }

  let current = home;
  for (const segment of [".local", "share", "ali-qx", "approved-projects"]) {
    current = join(current, segment);
    try {
      await mkdir(current, { mode: 0o700 });
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    const info = await lstat(current);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw registryError("QX_TUNNEL_REGISTRY_UNSAFE", "Private Termux registry path contains a non-directory or symbolic link");
    }
  }

  await chmod(current, 0o700);
  return current;
}

export function createPrivateTunnelMcpServer({ registryRoot } = {}) {
  if (typeof registryRoot !== "string" || registryRoot.length === 0) {
    throw new TypeError("An initialized private Termux registry is required");
  }
  const core = createQXMCPServer({
    providers: [createTermuxProjectProvider({ registryRoot })]
  });
  const allowed = new Set(PRIVATE_TUNNEL_TOOL_ALLOWLIST);
  const tools = core.listTools().filter(tool => allowed.has(tool.name));

  return Object.freeze({
    name: core.name,
    version: core.version,
    listTools() {
      return tools;
    },
    async callTool(name, args, options) {
      if (!allowed.has(name)) {
        return {
          isError: true,
          content: [{ type: "text", text: "This tool is not enabled on the private-tunnel baseline." }],
          structuredContent: { code: "QX_MCP_TUNNEL_TOOL_NOT_ALLOWED" }
        };
      }
      return core.callTool(name, args, options);
    }
  });
}

export async function startPrivateTunnelStdio({
  input = process.stdin,
  output = process.stdout,
  onError,
  onAudit
} = {}) {
  const registryRoot = await preparePrivateTermuxRegistry();
  const server = createPrivateTunnelMcpServer({ registryRoot });
  return createQXStdioTransport(server, {
    input,
    output,
    ...(onError ? { onError } : {}),
    ...(onAudit ? { onAudit } : {})
  });
}

async function main() {
  await startPrivateTunnelStdio();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write("[ALI-QX private MCP] " + String(error?.code ?? "START_FAILED") + ": " +
      String(error?.message ?? "Unable to start private MCP server") + "\n");
    process.exitCode = 1;
  });
}
