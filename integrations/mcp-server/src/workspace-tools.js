import { createConnection } from "node:net";
import { createReadStream } from "node:fs";
import { constants as fsConstants } from "node:fs";
import { lstat, open as openFile, realpath } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const MAX_ABSTRACT_RESPONSE_BYTES = 56 * 1024;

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

function socketRequest(connectOptions, packet, { timeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(connectOptions);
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
      socket.write(JSON.stringify(packet) + "\n");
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

async function sendBuildArtifactOverSocket(connectOptions, token, artifactPath, metadata, { signal, timeoutMs = 300000 } = {}) {
  if (typeof artifactPath !== "string" || !path.isAbsolute(artifactPath) ||
      !metadata || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(metadata.jobId ?? "") ||
      typeof metadata.projectId !== "string" || metadata.projectId.length < 1 ||
      metadata.projectId.length > 128 || !/^sha256:[0-9a-f]{64}$/.test(metadata.projectDigest ?? "") ||
      !Number.isSafeInteger(metadata.sizeBytes) || metadata.sizeBytes < 1 ||
      metadata.sizeBytes > 150 * 1024 * 1024 || !/^[0-9a-f]{64}$/.test(metadata.sha256 ?? "") ||
      metadata.signatureVerified !== true || metadata.zipalignVerified !== true) {
    throw Object.assign(new Error("Build artifact transfer metadata is invalid"), {
      code: "QX_ANDROID_ARTIFACT_METADATA_INVALID"
    });
  }
  const before = await lstat(artifactPath);
  if (!before.isFile() || before.isSymbolicLink() || before.size !== metadata.sizeBytes) {
    throw Object.assign(new Error("Build artifact must be a regular file with the declared size"), {
      code: "QX_ANDROID_ARTIFACT_FILE_INVALID"
    });
  }
  const canonical = await realpath(artifactPath);
  if (canonical !== path.resolve(artifactPath)) {
    throw Object.assign(new Error("Build artifact path must not resolve through a symbolic link"), {
      code: "QX_ANDROID_ARTIFACT_PATH_UNSAFE"
    });
  }
  const handle = await openFile(canonical, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  const opened = await handle.stat();
  if (!opened.isFile() || opened.size !== metadata.sizeBytes ||
      opened.dev !== before.dev || opened.ino !== before.ino) {
    await handle.close();
    throw Object.assign(new Error("Build artifact changed while it was being opened"), {
      code: "QX_ANDROID_ARTIFACT_CONCURRENT_CHANGE"
    });
  }

  return await new Promise((resolve, reject) => {
    const socket = createConnection(connectOptions);
    const hash = createHash("sha256");
    let stream = null;
    let received = Buffer.alloc(0);
    let settled = false;
    const finish = async (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      stream?.destroy();
      socket.destroy();
      await handle.close().catch(() => {});
      if (error) reject(error);
      else resolve(value);
    };
    const onAbort = () => finish(signal.reason ??
      Object.assign(new Error("Build artifact transfer was cancelled"), { name: "AbortError" }));
    const timer = setTimeout(() => finish(
      Object.assign(new Error("Build artifact transfer timed out"), { name: "TimeoutError", code: "ETIMEDOUT" })
    ), timeoutMs);
    timer.unref?.();

    socket.once("connect", () => {
      socket.write(JSON.stringify({
        token,
        method: "PUT",
        path: "/v1/build-artifacts/receive",
        body: metadata
      }) + "\n");
      stream = createReadStream(null, { fd: handle.fd, autoClose: false });
      stream.on("data", chunk => hash.update(chunk));
      stream.once("error", error => finish(error));
      stream.once("end", async () => {
        try {
          const finalInfo = await handle.stat();
          const actual = hash.digest("hex");
          if (finalInfo.size !== metadata.sizeBytes ||
              finalInfo.dev !== opened.dev || finalInfo.ino !== opened.ino ||
              actual !== metadata.sha256) {
            throw Object.assign(new Error("Build artifact bytes changed or failed SHA-256 verification"), {
              code: "QX_ANDROID_ARTIFACT_DIGEST_MISMATCH"
            });
          }
          socket.end();
        } catch (error) {
          finish(error);
        }
      });
      stream.pipe(socket, { end: false });
    });
    socket.on("data", chunk => {
      received = Buffer.concat([received, chunk]);
      if (received.length > MAX_ABSTRACT_RESPONSE_BYTES) {
        finish(Object.assign(new Error("Build artifact receipt exceeds its response limit"), {
          code: "QX_WORKSPACE_RESPONSE_TOO_LARGE"
        }));
        return;
      }
      const delimiter = received.indexOf(10);
      if (delimiter < 0) return;
      try {
        if (delimiter !== received.length - 1) {
          throw Object.assign(new Error("Android app returned trailing bytes after the APK receipt"), {
            code: "QX_ANDROID_ARTIFACT_RECEIPT_INVALID"
          });
        }
        const response = JSON.parse(received.subarray(0, delimiter).toString("utf8"));
        const body = response?.body;
        const expectedReceiptKeys = ["jobId", "projectId", "projectDigest", "fileName",
          "sizeBytes", "sha256", "signatureVerified", "zipalignVerified"];
        if (response?.status !== 200 || !body ||
            Object.keys(body).sort().join(",") !== expectedReceiptKeys.sort().join(",") ||
            body.jobId !== metadata.jobId ||
            body.projectId !== metadata.projectId || body.projectDigest !== metadata.projectDigest ||
            body.sizeBytes !== metadata.sizeBytes || body.sha256 !== metadata.sha256 ||
            body.signatureVerified !== true || body.zipalignVerified !== true ||
            body.fileName !== metadata.jobId + ".apk") {
          throw Object.assign(new Error("Android app returned an invalid APK receipt"), {
            code: typeof body?.error === "string" ? body.error : "QX_ANDROID_ARTIFACT_RECEIPT_INVALID"
          });
        }
        finish(null, body);
      } catch (error) {
        finish(error);
      }
    });
    socket.once("end", () => {
      if (!settled) finish(Object.assign(new Error("Android app closed before confirming the APK receipt"), {
        code: "QX_ANDROID_ARTIFACT_RECEIPT_MISSING"
      }));
    });
    socket.once("error", error => finish(error));
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function createQXWorkspaceBridgeClient(config = {}) {
  const { endpoint, token, transport, socketPath, host, port } = config;
  const abstractTransport = transport === "abstract-unix";
  const tcpTransport = transport === "tcp-loopback";
  const socketTransport = abstractTransport || tcpTransport;
  let base = null;
  if (abstractTransport) {
    if (typeof socketPath !== "string" ||
        !/^\0ali-qx-ws-[a-f0-9]{32}$/.test(socketPath) ||
        socketPath.length > 100 ||
        typeof token !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
      throw new TypeError("Workspace bridge must use a bounded authenticated abstract UNIX socket");
    }
  } else if (tcpTransport) {
    if (host !== "127.0.0.1" || !Number.isInteger(port) || port < 1 || port > 65535 ||
        typeof token !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
      throw new TypeError("Workspace bridge must use an authenticated IPv4 loopback socket");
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
    if (socketTransport) {
      const signals = [AbortSignal.timeout(timeoutMs)];
      if (signal) signals.push(signal);
      const combinedSignal = AbortSignal.any(signals);
      const response = await socketRequest(abstractTransport ? { path: socketPath } : { host, port }, {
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
    : tcpTransport
      ? Object.freeze({ transport, host, port, token })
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
    },
    sendBuildArtifact(artifactPath, metadata, { signal } = {}) {
      if (!socketTransport) {
        throw Object.assign(new Error("APK transfer requires the authenticated local socket bridge"), {
          code: "QX_ANDROID_ARTIFACT_TRANSPORT_UNAVAILABLE"
        });
      }
      return sendBuildArtifactOverSocket(abstractTransport ? { path: socketPath } : { host, port },
        token, artifactPath, metadata, { signal });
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
