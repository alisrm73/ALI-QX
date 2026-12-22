import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createQXWorkspaceBridgeClient, withQXWorkspaceTools } from "../src/workspace-tools.js";

const token = "a".repeat(43);

async function withWorkspaceServer(run) {
  const requests = [];
  const httpServer = createServer(async (request, response) => {
    requests.push({
      method: request.method,
      path: request.url,
      authorization: request.headers.authorization
    });
    response.setHeader("content-type", "application/json");
    if (request.url === "/v1/approval/public-key") {
      response.end(JSON.stringify({ publicKey: "-----BEGIN PUBLIC KEY-----\ntest\n-----END PUBLIC KEY-----" }));
    } else if (request.url === "/v1/approval/request" && request.method === "POST") {
      let body = "";
      for await (const chunk of request) body += chunk;
      response.end(JSON.stringify({
        approved: true,
        signature: "test-signature",
        received: JSON.parse(body).serializedChallenge
      }));
    } else if (request.url === "/v1/projects") {
      response.end(JSON.stringify({ projects: [{ id: "p1", name: "Test" }] }));
    } else if (request.url === "/v1/projects/p1/entries") {
      response.end(JSON.stringify({ entries: [{ path: "index.html", directory: false }] }));
    } else if (request.url === "/v1/projects/p1/file?path=index.html") {
      response.end(JSON.stringify({ path: "index.html", content: "<h1>Test</h1>" }));
    } else if (request.url === "/v1/projects/p1/analysis") {
      response.end(JSON.stringify({ analysis: { fileCount: 1 } }));
    } else {
      response.statusCode = 404;
      response.end(JSON.stringify({ error: "not_found" }));
    }
  });
  await new Promise(resolve => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address();
  try {
    await run({ endpoint: "http://127.0.0.1:" + address.port, requests });
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise((resolve, reject) =>
      httpServer.close(error => error ? reject(error) : resolve())
    );
  }
}

function coreServer() {
  return {
    name: "test-core",
    version: "1.0.0",
    listTools: () => [{ name: "qx_environment_list" }],
    async callTool(name) {
      return { isError: false, structuredContent: { coreTool: name } };
    }
  };
}

test("workspace tools stay absent when the optional bridge is disabled", async () => {
  const server = withQXWorkspaceTools(coreServer());
  assert.deepEqual(server.listTools().map(tool => tool.name), ["qx_environment_list"]);
  const response = await server.callTool("qx_workspace_project_list", {});
  assert.equal(response.isError, true);
  assert.match(response.content[0].text, /QX_WORKSPACE_BRIDGE_DISABLED/);
});

test("workspace tools use authenticated loopback GET requests only", async () => {
  await withWorkspaceServer(async ({ endpoint, requests }) => {
    const server = withQXWorkspaceTools(coreServer(), { endpoint, token });
    const names = server.listTools().map(tool => tool.name);
    assert.ok(names.includes("qx_workspace_project_list"));
    assert.ok(names.includes("qx_workspace_entries"));
    assert.ok(names.includes("qx_workspace_read"));
    assert.ok(names.includes("qx_workspace_analyze"));

    const projects = await server.callTool("qx_workspace_project_list", {});
    assert.deepEqual(projects.structuredContent.projects, [{ id: "p1", name: "Test" }]);
    const entries = await server.callTool("qx_workspace_entries", { projectId: "p1" });
    assert.equal(entries.structuredContent.entries[0].path, "index.html");
    assert.match(entries.content[0].text, /"entryCount":1/);
    const file = await server.callTool("qx_workspace_read", {
      projectId: "p1", path: "index.html"
    });
    assert.equal(file.content[0].text, "<h1>Test</h1>");
    assert.equal(file.structuredContent.path, "index.html");
    const analysis = await server.callTool("qx_workspace_analyze", { projectId: "p1" });
    assert.equal(analysis.structuredContent.analysis.fileCount, 1);

    assert.equal(requests.length, 4);
    assert.ok(requests.every(item => item.method === "GET"));
    assert.ok(requests.every(item => item.authorization === "Bearer " + token));
  });
});


test("workspace tools use a per-session authenticated abstract UNIX socket", async () => {
  const socketPath = "\0ali-qx-ws-" + "b".repeat(32);
  const requests = [];
  const socketServer = createNetServer(socket => {
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk.toString("utf8");
      const delimiter = buffer.indexOf("\n");
      if (delimiter < 0) return;
      const request = JSON.parse(buffer.slice(0, delimiter));
      requests.push(request);
      let body;
      if (request.path === "/v1/projects") {
        body = { projects: [{ id: "p1", name: "Native project" }] };
      } else if (request.path === "/v1/projects/p1/entries") {
        body = { project: { id: "p1", name: "Native project" }, entries: [{ path: "main.qx", directory: false }] };
      } else if (request.path === "/v1/projects/p1/file?path=main.qx") {
        body = { path: "main.qx", content: "print(1)\n", contentDigest: "sha256:" + "a".repeat(64), sizeBytes: 9 };
      } else if (request.path === "/v1/projects/p1/analysis") {
        body = { analysis: { fileCount: 1, directoryCount: 0, totalBytes: 9 } };
      } else {
        socket.end(JSON.stringify({ status: 404, body: { error: "not_found" } }) + "\n");
        return;
      }
      socket.end(JSON.stringify({ status: 200, body }) + "\n");
    });
  });
  await new Promise(resolve => socketServer.listen(socketPath, resolve));
  try {
    const server = withQXWorkspaceTools(coreServer(), {
      transport: "abstract-unix", socketPath, token
    });
    const projects = await server.callTool("qx_workspace_project_list", {});
    assert.deepEqual(projects.structuredContent.projects, [{ id: "p1", name: "Native project" }]);
    const entries = await server.callTool("qx_workspace_entries", { projectId: "p1" });
    assert.equal(entries.structuredContent.entries[0].path, "main.qx");
    const file = await server.callTool("qx_workspace_read", { projectId: "p1", path: "main.qx" });
    assert.equal(file.content[0].text, "print(1)\n");
    assert.equal(file.structuredContent.contentDigest, "sha256:" + "a".repeat(64));
    const analysis = await server.callTool("qx_workspace_analyze", { projectId: "p1" });
    assert.equal(analysis.structuredContent.analysis.fileCount, 1);
    assert.equal(requests.length, 4);
    assert.ok(requests.every(item => item.token === token && item.method === "GET"));
  } finally {
    await new Promise((resolve, reject) =>
      socketServer.close(error => error ? reject(error) : resolve())
    );
  }
});

test("APK transfer streams raw bytes over the authenticated abstract socket and validates the receipt", async () => {
  const socketPath = "\0ali-qx-ws-" + "c".repeat(32);
  const root = await mkdtemp(path.join(tmpdir(), "qx-apk-transfer-"));
  const artifactPath = path.join(root, "sample.apk");
  const bytes = Buffer.from("bounded apk fixture bytes");
  await writeFile(artifactPath, bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const jobId = "12345678-1234-4234-8234-123456789012";
  const metadata = {
    jobId,
    projectId: "project-android",
    projectDigest: "sha256:" + "a".repeat(64),
    sizeBytes: bytes.length,
    sha256,
    signatureVerified: true,
    zipalignVerified: true
  };
  let receivedHeader = "";
  const receivedChunks = [];
  const socketServer = createNetServer(socket => {
    let headerComplete = false;
    socket.on("data", chunk => {
      if (!headerComplete) {
        const delimiter = chunk.indexOf(10);
        if (delimiter < 0) {
          receivedHeader += chunk.toString("utf8");
          return;
        }
        receivedHeader += chunk.subarray(0, delimiter).toString("utf8");
        headerComplete = true;
        const remainder = chunk.subarray(delimiter + 1);
        if (remainder.length) receivedChunks.push(Buffer.from(remainder));
      } else {
        receivedChunks.push(Buffer.from(chunk));
      }
    });
    socket.on("end", () => {
      const packet = JSON.parse(receivedHeader);
      const transferred = Buffer.concat(receivedChunks);
      assert.equal(packet.token, token);
      assert.equal(packet.method, "PUT");
      assert.equal(packet.path, "/v1/build-artifacts/receive");
      assert.deepEqual(packet.body, metadata);
      assert.deepEqual(transferred, bytes);
      socket.end(JSON.stringify({
        status: 200,
        body: {
          jobId, projectId: metadata.projectId, projectDigest: metadata.projectDigest,
          fileName: jobId + ".apk", sizeBytes: bytes.length, sha256,
          signatureVerified: true, zipalignVerified: true
        }
      }) + "\n");
    });
  });
  await new Promise(resolve => socketServer.listen(socketPath, resolve));
  try {
    const bridge = createQXWorkspaceBridgeClient({
      transport: "abstract-unix", socketPath, token
    });
    const receipt = await bridge.sendBuildArtifact(artifactPath, metadata);
    assert.equal(receipt.jobId, jobId);
    assert.equal(receipt.sha256, sha256);
    assert.equal(receipt.sizeBytes, bytes.length);
  } finally {
    await new Promise((resolve, reject) =>
      socketServer.close(error => error ? reject(error) : resolve())
    );
    await rm(root, { recursive: true, force: true });
  }
});

test("workspace bridge rejects non-loopback or unauthenticated configuration", () => {
  assert.throws(() => withQXWorkspaceTools(coreServer(), {
    endpoint: "http://localhost:4321", token
  }), /authenticated IPv4 loopback endpoint/);
  assert.throws(() => withQXWorkspaceTools(coreServer(), {
    endpoint: "http://127.0.0.1:4321", token: "short"
  }), /authenticated IPv4 loopback endpoint/);
});

test("approval bridge fetches the native public key and returns the signed host decision", async () => {
  await withWorkspaceServer(async ({ endpoint, requests }) => {
    const bridge = createQXWorkspaceBridgeClient({ endpoint, token });
    const publicKey = await bridge.approvalPublicKey();
    assert.match(publicKey, /BEGIN PUBLIC KEY/);

    const decision = await bridge.requestApproval({
      project: { projectId: "p1", title: "Test", digest: "sha256:" + "a".repeat(64) },
      proposal: { id: "qxrepair:" + "b".repeat(64), risk: "low" },
      changes: [{
        relativePath: "index.html",
        mode: "replace",
        content: "<h1>Updated</h1>",
        expectedContentDigest: "sha256:" + "c".repeat(64)
      }],
      serializedChallenge: "{\"challengeId\":\"test\"}"
    });
    assert.equal(decision.approved, true);
    assert.equal(decision.signature, "test-signature");
    assert.equal(decision.received, "{\"challengeId\":\"test\"}");
    assert.deepEqual(requests.map(item => [item.method, item.path]), [
      ["GET", "/v1/approval/public-key"],
      ["POST", "/v1/approval/request"]
    ]);
    assert.ok(requests.every(item => item.authorization === "Bearer " + token));
  });
});


test("workspace bridge propagates caller cancellation to an in-flight HTTP request", async () => {
  let requestSeen = false;
  const httpServer = createServer((request, response) => {
    requestSeen = true;
    response.setHeader("content-type", "application/json");
    const timer = setTimeout(() => {
      if (!response.destroyed) response.end(JSON.stringify({ projects: [] }));
    }, 1000);
    request.on("close", () => clearTimeout(timer));
  });
  await new Promise(resolve => httpServer.listen(0, "127.0.0.1", resolve));
  const address = httpServer.address();
  const controller = new AbortController();
  const bridge = createQXWorkspaceBridgeClient({
    endpoint: "http://127.0.0.1:" + address.port,
    token
  });
  try {
    const pending = bridge.listProjects({ signal: controller.signal });
    await new Promise(resolve => setTimeout(resolve, 20));
    controller.abort();
    await assert.rejects(pending, error => error.name === "AbortError" || error.name === "TimeoutError");
    assert.equal(requestSeen, true);
  } finally {
    httpServer.closeAllConnections?.();
    await new Promise((resolve, reject) =>
      httpServer.close(error => error ? reject(error) : resolve())
    );
  }
});

 
test("workspace tools use an authenticated IPv4 loopback socket", async () => {
  const requests = [];
  const server = createNetServer(socket => {
    let buffer = "";
    socket.on("data", chunk => {
      buffer += chunk.toString("utf8");
      const delimiter = buffer.indexOf("\n");
      if (delimiter < 0) return;
      const request = JSON.parse(buffer.slice(0, delimiter));
      requests.push(request);
      const body = request.path === "/v1/projects"
        ? { projects: [{ id: "p1", name: "Loopback project" }] }
        : { error: "not_found" };
      socket.end(JSON.stringify({ status: request.path === "/v1/projects" ? 200 : 404, body }) + "\n");
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const bridge = createQXWorkspaceBridgeClient({
      transport: "tcp-loopback", host: "127.0.0.1", port: server.address().port, token
    });
    const result = await bridge.listProjects();
    assert.deepEqual(result.projects, [{ id: "p1", name: "Loopback project" }]);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].token, token);
    assert.equal(requests[0].method, "GET");
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("APK transfer streams verified bytes over authenticated IPv4 loopback", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "qx-apk-tcp-"));
  const artifactPath = path.join(root, "sample.apk");
  const bytes = Buffer.from("bounded apk fixture bytes over loopback");
  await writeFile(artifactPath, bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const jobId = "12345678-1234-4234-8234-123456789012";
  const metadata = {
    jobId, projectId: "project-android", projectDigest: "sha256:" + "a".repeat(64),
    sizeBytes: bytes.length, sha256, signatureVerified: true, zipalignVerified: true
  };
  let header = "";
  const chunks = [];
  const server = createNetServer(socket => {
    let complete = false;
    socket.on("data", chunk => {
      if (!complete) {
        const delimiter = chunk.indexOf(10);
        if (delimiter < 0) { header += chunk.toString("utf8"); return; }
        header += chunk.subarray(0, delimiter).toString("utf8");
        complete = true;
        if (chunk.length > delimiter + 1) chunks.push(Buffer.from(chunk.subarray(delimiter + 1)));
      } else chunks.push(Buffer.from(chunk));
    });
    socket.on("end", () => {
      const packet = JSON.parse(header);
      const transferred = Buffer.concat(chunks);
      assert.equal(packet.token, token);
      assert.equal(packet.method, "PUT");
      assert.equal(packet.path, "/v1/build-artifacts/receive");
      assert.deepEqual(packet.body, metadata);
      assert.deepEqual(transferred, bytes);
      socket.end(JSON.stringify({ status: 200, body: {
        jobId, projectId: metadata.projectId, projectDigest: metadata.projectDigest,
        fileName: jobId + ".apk", sizeBytes: bytes.length, sha256,
        signatureVerified: true, zipalignVerified: true
      } }) + "\n");
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const bridge = createQXWorkspaceBridgeClient({
      transport: "tcp-loopback", host: "127.0.0.1", port: server.address().port, token
    });
    const receipt = await bridge.sendBuildArtifact(artifactPath, metadata);
    assert.equal(receipt.jobId, jobId);
    assert.equal(receipt.sha256, sha256);
    assert.equal(receipt.sizeBytes, bytes.length);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(root, { recursive: true, force: true });
  }
});
