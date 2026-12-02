import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { withQXWorkspaceTools } from "../src/workspace-tools.js";

const token = "a".repeat(43);

async function withWorkspaceServer(run) {
  const requests = [];
  const httpServer = createServer((request, response) => {
    requests.push({
      method: request.method,
      path: request.url,
      authorization: request.headers.authorization
    });
    response.setHeader("content-type", "application/json");
    if (request.url === "/v1/projects") {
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
    const file = await server.callTool("qx_workspace_read", {
      projectId: "p1", path: "index.html"
    });
    assert.equal(file.structuredContent.content, "<h1>Test</h1>");
    const analysis = await server.callTool("qx_workspace_analyze", { projectId: "p1" });
    assert.equal(analysis.structuredContent.analysis.fileCount, 1);

    assert.equal(requests.length, 4);
    assert.ok(requests.every(item => item.method === "GET"));
    assert.ok(requests.every(item => item.authorization === "Bearer " + token));
  });
});

test("workspace bridge rejects non-loopback or unauthenticated configuration", () => {
  assert.throws(() => withQXWorkspaceTools(coreServer(), {
    endpoint: "http://localhost:4321", token
  }), /authenticated IPv4 loopback endpoint/);
  assert.throws(() => withQXWorkspaceTools(coreServer(), {
    endpoint: "http://127.0.0.1:4321", token: "short"
  }), /authenticated IPv4 loopback endpoint/);
});
