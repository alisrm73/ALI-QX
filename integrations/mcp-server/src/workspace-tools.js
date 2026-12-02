const WORKSPACE_TOOLS = Object.freeze([
  {
    name: "qx_workspace_project_list",
    description: "List QX Studio projects available through the optional local read-only workspace bridge.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "qx_workspace_entries",
    description: "List files and folders in one QX Studio project workspace. Read-only.",
    inputSchema: {
      type: "object",
      properties: { projectId: { type: "string", minLength: 1, maxLength: 128 } },
      required: ["projectId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_workspace_read",
    description: "Read one UTF-8 text file (up to the QX Studio 1 MiB editor limit) from a QX Studio project workspace. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        path: { type: "string", minLength: 1, maxLength: 1024 }
      },
      required: ["projectId", "path"],
      additionalProperties: false
    }
  },
  {
    name: "qx_workspace_analyze",
    description: "Return file counts, sizes, extensions, and web-entry-file indicators for one QX Studio workspace. Read-only.",
    inputSchema: {
      type: "object",
      properties: { projectId: { type: "string", minLength: 1, maxLength: 128 } },
      required: ["projectId"],
      additionalProperties: false
    }
  }
]);

function toolError(code, message) {
  return {
    content: [{ type: "text", text: JSON.stringify({ code, message }) }],
    isError: true
  };
}

function createWorkspaceClient({ endpoint, token }) {
  let base;
  try { base = new URL(endpoint); } catch {
    throw new TypeError("Workspace bridge endpoint is invalid");
  }
  if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" ||
      !Number.isInteger(Number(base.port)) || Number(base.port) < 1 ||
      Number(base.port) > 65535 || base.pathname !== "/" ||
      base.username || base.password || base.search || base.hash ||
      typeof token !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
    throw new TypeError("Workspace bridge must use an authenticated IPv4 loopback endpoint");
  }

  async function get(path) {
    const response = await fetch(new URL(path, base), {
      method: "GET",
      headers: { authorization: "Bearer " + token, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
      redirect: "error"
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || typeof body !== "object" || Array.isArray(body)) {
      const code = typeof body?.error === "string" ? body.error : "workspace_bridge_failed";
      throw Object.assign(new Error("QX Studio workspace read request failed: " + code), { code });
    }
    return body;
  }

  return Object.freeze({
    listProjects: () => get("/v1/projects"),
    entries: projectId => get("/v1/projects/" + encodeURIComponent(projectId) + "/entries"),
    read: (projectId, filePath) => get(
      "/v1/projects/" + encodeURIComponent(projectId) + "/file?path=" + encodeURIComponent(filePath)
    ),
    analyze: projectId => get("/v1/projects/" + encodeURIComponent(projectId) + "/analysis")
  });
}

export function withQXWorkspaceTools(server, config = null) {
  const client = config ? createWorkspaceClient(config) : null;

  async function callWorkspaceTool(name, args) {
    if (!client) {
      return toolError("QX_WORKSPACE_BRIDGE_DISABLED",
        "The optional QX Studio workspace bridge is disabled or unavailable");
    }
    try {
      let value;
      if (name === "qx_workspace_project_list") value = await client.listProjects();
      else if (name === "qx_workspace_entries") {
        value = await client.entries(args.projectId);
      } else if (name === "qx_workspace_read") {
        value = await client.read(args.projectId, args.path);
      } else if (name === "qx_workspace_analyze") {
        value = await client.analyze(args.projectId);
      } else {
        return toolError("QX_WORKSPACE_TOOL_NOT_FOUND", "Unknown workspace tool");
      }
      return {
        content: [{ type: "text", text: JSON.stringify(value) }],
        structuredContent: value,
        isError: false
      };
    } catch (error) {
      return toolError(
        typeof error?.code === "string" ? error.code : "QX_WORKSPACE_READ_FAILED",
        typeof error?.message === "string" ? error.message.slice(0, 1000) : "Workspace read failed"
      );
    }
  }

  const workspaceNames = new Set(WORKSPACE_TOOLS.map(tool => tool.name));
  return Object.freeze({
    name: server.name,
    version: server.version,
    listTools() {
      return client ? [...server.listTools(), ...WORKSPACE_TOOLS] : server.listTools();
    },
    async callTool(name, args) {
      if (workspaceNames.has(name)) return callWorkspaceTool(name, args ?? {});
      return server.callTool(name, args);
    }
  });
}
