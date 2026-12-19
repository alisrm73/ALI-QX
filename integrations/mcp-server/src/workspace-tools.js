import { createConnection } from "node:net";

const MAX_ABSTRACT_RESPONSE_BYTES = 56 * 1024;\nconst MAX_ABSTRACT_REQUEST_BYTES = 128 * 1024;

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
    description: "Read one UTF-8 text file from a QX project workspace. The native Android bridge limits each mobile read to 20 KiB. Read-only.",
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

function abstractSocketRequest(socketPath, packet, { timeoutMs, signal }) {
  const packetBytes = Buffer.from(JSON.stringify(packet) + "\n", "utf8");
  if (packetBytes.length > MAX_ABSTRACT_REQUEST_BYTES) {
    return Promise.reject(Object.assign(
      new Error("Workspace bridge request exceeds its limit"),
      { code: "QX_WORKSPACE_REQUEST_TOO_LARGE" }
    ));
  }
  return new Promise((resolve, reject) => {
    const socket = createConnection({ path: socketPath });
    let received = Buffer.alloc(0);
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      socket.destroy();
      if (error) reject(error);
      else resolve(value);
    };
    const onAbort = () => finish(signal.reason ??
      Object.assign(new Error("Workspace bridge request was cancelled"), { name: "AbortError" }));
    const timer = setTimeout(() => finish(
      Object.assign(new Error("Workspace bridge request timed out"), { name: "TimeoutError", code: "ETIMEDOUT" })
    ), timeoutMs);
    timer.unref?.();
    socket.once("connect", () => {
      socket.write(packetBytes);
    });
    socket.on("data", chunk => {
      received = Buffer.concat([received, chunk]);
      if (received.length > MAX_ABSTRACT_RESPONSE_BYTES) {
        finish(Object.assign(new Error("Workspace bridge response exceeds its limit"), {
          code: "QX_WORKSPACE_RESPONSE_TOO_LARGE"
        }));
        return;
      }
      const delimiter = received.indexOf(10);
      if (delimiter < 0) return;
      try {
        finish(null, JSON.parse(received.subarray(0, delimiter).toString("utf8")));
      } catch {
        finish(Object.assign(new Error("Workspace bridge returned invalid JSON"), {
          code: "QX_WORKSPACE_BRIDGE_RESPONSE_INVALID"
        }));
      }
    });
    socket.once("end", () => {
      if (!settled) finish(Object.assign(new Error("Workspace bridge closed before returning a response"), {
        code: "QX_WORKSPACE_BRIDGE_RESPONSE_INVALID"
      }));
    });
    socket.once("error", error => finish(error));
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function createQXWorkspaceBridgeClient(config = {}) {
  const { endpoint, token, transport, socketPath } = config;
  const abstractTransport = transport === "abstract-unix";
  let base = null;
  if (abstractTransport) {
    if (typeof socketPath !== "string" ||
        !/^\0ali-qx-ws-[a-f0-9]{32}$/.test(socketPath) ||
        socketPath.length > 100 ||
        typeof token !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
      throw new TypeError("Workspace bridge must use a bounded authenticated abstract UNIX socket");
    }
  } else {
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
  }

  async function request(path, { method = "GET", body, timeoutMs = 10000, signal } = {}) {
    let value;
    if (abstractTransport) {
      const signals = [AbortSignal.timeout(timeoutMs)];
      if (signal) signals.push(signal);
      const combinedSignal = AbortSignal.any(signals);
      const response = await abstractSocketRequest(socketPath, {
        token, method, path, body: body ?? null
      }, { timeoutMs, signal: combinedSignal });
      const status = Number(response?.status);
      value = response?.body;
      if (!Number.isInteger(status) || status < 200 || status >= 300 ||
          !value || typeof value !== "object" || Array.isArray(value)) {
        const code = typeof value?.error === "string" ? value.error : "workspace_bridge_failed";
        throw Object.assign(new Error("QX Android workspace bridge request failed: " + code), { code });
      }
      return value;
    }

    const signals = [AbortSignal.timeout(timeoutMs)];
    if (signal) signals.push(signal);
    const response = await fetch(new URL(path, base), {
      method,
      headers: {
        authorization: "Bearer " + token,
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.any(signals),
      redirect: "error"
    });
    value = await response.json().catch(() => null);
    if (!response.ok || !value || typeof value !== "object" || Array.isArray(value)) {
      const code = typeof value?.error === "string" ? value.error : "workspace_bridge_failed";
      throw Object.assign(new Error("QX Studio workspace bridge request failed: " + code), { code });
    }
    return value;
  }

  const bridgeConfig = abstractTransport
    ? Object.freeze({ transport, socketPath, token })
    : Object.freeze({ endpoint: base.href, token });

  return Object.freeze({
    config: bridgeConfig,
    listProjects: ({ signal } = {}) => request("/v1/projects", { signal }),
    entries: (projectId, { signal } = {}) => request("/v1/projects/" + encodeURIComponent(projectId) + "/entries", { signal }),
    read: (projectId, filePath, { signal } = {}) => request(
      "/v1/projects/" + encodeURIComponent(projectId) + "/file?path=" + encodeURIComponent(filePath),
      { signal }
    ),
    analyze: (projectId, { signal } = {}) => request("/v1/projects/" + encodeURIComponent(projectId) + "/analysis", { signal }),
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
    async requestApproval(packet, { signal } = {}) {
      const value = await request("/v1/approval/request", {
        method: "POST",
        body: packet,
        timeoutMs: 115000,
        signal
      });
      if (typeof value.approved !== "boolean" ||
          (value.approved && typeof value.signature !== "string")) {
        throw Object.assign(new Error("QX Studio returned an invalid approval response"), {
          code: "QX_APPROVAL_RESPONSE_INVALID"
        });
      }
      return value;
    },
    applyRepairFile(projectId, change, approval, { signal } = {}) {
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
        timeoutMs: 30000,
        signal
      });
    }
  });
}

export function withQXWorkspaceTools(server, config = null) {
  const client = config ? createQXWorkspaceBridgeClient(config) : null;

  async function callWorkspaceTool(name, args, { signal } = {}) {
    if (!client) {
      return toolError("QX_WORKSPACE_BRIDGE_DISABLED",
        "The optional QX Studio workspace bridge is disabled or unavailable");
    }
    try {
      let value;
      if (name === "qx_workspace_project_list") value = await client.listProjects({ signal });
      else if (name === "qx_workspace_entries") {
        value = await client.entries(args.projectId, { signal });
      } else if (name === "qx_workspace_read") {
        value = await client.read(args.projectId, args.path, { signal });
      } else if (name === "qx_workspace_analyze") {
        value = await client.analyze(args.projectId, { signal });
      } else {
        return toolError("QX_WORKSPACE_TOOL_NOT_FOUND", "Unknown workspace tool");
      }
      if (name === "qx_workspace_read") {
        return {
          content: [{ type: "text", text: value.content }],
          structuredContent: {
            path: value.path,
            contentDigest: value.contentDigest,
            sizeBytes: value.sizeBytes
          },
          isError: false
        };
      }
      if (name === "qx_workspace_entries") {
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              project: value.project,
              entryCount: Array.isArray(value.entries) ? value.entries.length : 0
            })
          }],
          structuredContent: value,
          isError: false
        };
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
    async callTool(name, args, options = {}) {
      if (workspaceNames.has(name)) return callWorkspaceTool(name, args ?? {}, options);
      return server.callTool(name, args, options);
    }
  });
}
