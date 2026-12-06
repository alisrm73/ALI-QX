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

export function createQXWorkspaceBridgeClient({ endpoint, token }) {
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

  async function request(path, { method = "GET", body, timeoutMs = 10000 } = {}) {
    const response = await fetch(new URL(path, base), {
      method,
      headers: {
        authorization: "Bearer " + token,
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error"
    });
    const value = await response.json().catch(() => null);
    if (!response.ok || !value || typeof value !== "object" || Array.isArray(value)) {
      const code = typeof value?.error === "string" ? value.error : "workspace_bridge_failed";
      throw Object.assign(new Error("QX Studio workspace bridge request failed: " + code), { code });
    }
    return value;
  }

  return Object.freeze({
    config: Object.freeze({ endpoint: base.href, token }),
    listProjects: () => request("/v1/projects"),
    entries: projectId => request("/v1/projects/" + encodeURIComponent(projectId) + "/entries"),
    read: (projectId, filePath) => request(
      "/v1/projects/" + encodeURIComponent(projectId) + "/file?path=" + encodeURIComponent(filePath)
    ),
    analyze: projectId => request("/v1/projects/" + encodeURIComponent(projectId) + "/analysis"),
    async approvalPublicKey() {
      const value = await request("/v1/approval/public-key");
      if (typeof value.publicKey !== "string" || value.publicKey.length === 0 ||
          value.publicKey.length > 16 * 1024) {
        throw Object.assign(new Error("QX Studio did not provide a valid Ed25519 public key"), {
          code: "QX_APPROVAL_PUBLIC_KEY_INVALID"
        });
      }
      return value.publicKey;
    },
    async requestApproval(packet) {
      const value = await request("/v1/approval/request", {
        method: "POST",
        body: packet,
        timeoutMs: 115000
      });
      if (typeof value.approved !== "boolean" ||
          (value.approved && typeof value.signature !== "string")) {
        throw Object.assign(new Error("QX Studio returned an invalid approval response"), {
          code: "QX_APPROVAL_RESPONSE_INVALID"
        });
      }
      return value;
    },
    applyRepairFile(projectId, change, approval) {
      return request("/v1/projects/" + encodeURIComponent(projectId) + "/repair-file", {
        method: "POST",
        body: {
          challengeId: approval.challengeId,
          signature: approval.signature,
          projectDigest: approval.projectDigest,
          relativePath: change.relativePath,
          mode: change.mode,
          content: change.content,
          expectedContentDigest: change.expectedContentDigest
        },
        timeoutMs: 30000
      });
    }
  });
}

export function withQXWorkspaceTools(server, config = null) {
  const client = config ? createQXWorkspaceBridgeClient(config) : null;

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
