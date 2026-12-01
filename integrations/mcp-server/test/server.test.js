import test from "node:test";
import assert from "node:assert/strict";
import {
  approveProjectDraft,
  createProjectDraft,
  submitProjectForReview
} from "../../../engine/qx-core/src/index.js";
import { createQXMCPServer } from "../src/index.js";

function approvedProject(projectId = "mcp-test-project") {
  const draft = createProjectDraft({
    projectId,
    target: "web",
    title: "MCP test project",
    description: "Project used to verify the MCP bridge contract",
    requirements: ["A home page is available"],
    pages: [{ id: "home", title: "Home" }]
  });
  const review = submitProjectForReview(draft);
  assert.equal(review.diagnostics.length, 0);
  return approveProjectDraft(review.project, {
    approvedDigest: review.project.digest
  });
}

test("environment list is empty unless providers are explicitly registered", async () => {
  const server = createQXMCPServer();
  const response = await server.callTool("qx_environment_list", {});
  assert.equal(response.isError, false);
  assert.deepEqual(response.structuredContent, []);
});

test("diagnostic tool delegates to QX Core and does not require an environment", async () => {
  const server = createQXMCPServer();
  const response = await server.callTool("qx_project_diagnose", {
    message: "Parser rejected an unexpected token",
    phase: "parser",
    source: "mcp-test",
    certainty: "confirmed"
  });
  assert.equal(response.isError, false);
  assert.equal(response.structuredContent.phase, "parser");
  assert.match(response.structuredContent.id, /^qxdiag:[a-f0-9]{64}$/);
});

test("optional provider can list and explicitly select an approved project", async () => {
  const project = approvedProject();
  const provider = {
    id: "test-provider",
    name: "Test provider",
    capabilities: ["project.list", "project.open"],
    async listProjects() {
      return [{ projectId: project.projectId, title: project.title }];
    },
    async openProject(projectId) {
      assert.equal(projectId, project.projectId);
      return { project };
    }
  };
  const server = createQXMCPServer({ providers: [provider] });
  const list = await server.callTool("qx_project_list", { providerId: "test-provider" });
  assert.equal(list.isError, false);
  assert.equal(list.structuredContent.length, 1);

  const selected = await server.callTool("qx_project_select", {
    providerId: "test-provider",
    projectId: project.projectId
  });
  assert.equal(selected.isError, false);
  assert.equal(selected.structuredContent.projectDigest, project.digest);
});

test("repair proposal is review-only and is bound to the selected project digest", async () => {
  const project = approvedProject("mcp-proposal-project");
  let openCount = 0;
  const provider = {
    id: "test-provider",
    name: "Test provider",
    capabilities: ["project.open"],
    async listProjects() { return [{ projectId: project.projectId }]; },
    async openProject() { openCount += 1; return { project }; }
  };
  const server = createQXMCPServer({ providers: [provider] });
  await server.callTool("qx_project_select", {
    providerId: "test-provider",
    projectId: project.projectId
  });
  const diagnostic = await server.callTool("qx_project_diagnose", {
    message: "A test diagnostic",
    phase: "test",
    source: "mcp-test",
    certainty: "confirmed"
  });
  const proposal = await server.callTool("qx_repair_propose", {
    providerId: "test-provider",
    projectId: project.projectId,
    diagnostic: diagnostic.structuredContent,
    basis: "A deterministic test proposal",
    changes: [{
      filePath: "src/example.js",
      scope: "Update one bounded source file",
      rationale: "The test fixture requires a proposed change"
    }],
    tests: [{ name: "example-test", purpose: "Verify the proposed behavior" }]
  });
  assert.equal(proposal.isError, false);
  assert.equal(proposal.structuredContent.projectDigest, project.digest);
  assert.equal(proposal.structuredContent.application, "not_applied");
  assert.equal(proposal.structuredContent.status, "proposed");
  assert.equal(openCount, 2, "each project request must resolve its own context");
});

test("repair preview validates exact proposed changes without writing", async () => {
  const project = approvedProject("mcp-preview-project");
  const provider = {
    id: "test-provider",
    name: "Test provider",
    capabilities: ["project.open"],
    async listProjects() { return [{ projectId: project.projectId }]; },
    async openProject() { return { project }; }
  };
  const server = createQXMCPServer({ providers: [provider] });
  await server.callTool("qx_project_select", {
    providerId: "test-provider",
    projectId: project.projectId
  });
  const diagnostic = await server.callTool("qx_project_diagnose", {
    message: "A preview diagnostic",
    phase: "test",
    source: "mcp-test",
    certainty: "confirmed"
  });
  const proposal = await server.callTool("qx_repair_propose", {
    providerId: "test-provider",
    projectId: project.projectId,
    diagnostic: diagnostic.structuredContent,
    basis: "A deterministic preview proposal",
    changes: [{
      filePath: "src/preview.js",
      scope: "Add one test fixture file",
      rationale: "Preview must be bound to the proposal"
    }],
    tests: [{ name: "preview-test", purpose: "Verify preview data" }]
  });
  const preview = await server.callTool("qx_repair_preview", {
    providerId: "test-provider",
    projectId: project.projectId,
    proposal: proposal.structuredContent,
    changes: [{
      relativePath: "src/preview.js",
      mode: "create",
      content: "export const preview = true;\\n",
      expectedContentDigest: null
    }]
  });
  assert.equal(preview.isError, false);
  assert.equal(preview.structuredContent.writesFiles, false);
  assert.equal(preview.structuredContent.approvalRequested, false);
  assert.equal(preview.structuredContent.changes[0].relativePath, "src/preview.js");
  assert.match(preview.structuredContent.changesDigest, /^sha256:[a-f0-9]{64}$/);
});

test("repair execution fails closed without a trusted approval host", async () => {
  const project = approvedProject("mcp-no-approval-project");
  const provider = {
    id: "test-provider",
    name: "Test provider",
    capabilities: ["project.open", "workspace.write"],
    async listProjects() { return [{ projectId: project.projectId }]; },
    async openProject() { return { project, workspace: {} }; }
  };
  const server = createQXMCPServer({ providers: [provider] });
  await server.callTool("qx_project_select", {
    providerId: "test-provider",
    projectId: project.projectId
  });
  const diagnostic = await server.callTool("qx_project_diagnose", {
    message: "A test diagnostic",
    phase: "test",
    source: "mcp-test",
    certainty: "confirmed"
  });
  const proposal = await server.callTool("qx_repair_propose", {
    providerId: "test-provider",
    projectId: project.projectId,
    diagnostic: diagnostic.structuredContent,
    basis: "A deterministic test proposal",
    changes: [{
      filePath: "src/example.js",
      scope: "Update one bounded source file",
      rationale: "The test fixture requires a proposed change"
    }],
    tests: [{ name: "example-test", purpose: "Verify the proposed behavior" }]
  });
  const response = await server.callTool("qx_repair_execute", {
    providerId: "test-provider",
    projectId: project.projectId,
    proposal: proposal.structuredContent,
    changes: [{
      relativePath: "src/example.js",
      mode: "create",
      content: "export const example = true;\n",
      expectedContentDigest: null
    }]
  });
  assert.equal(response.isError, true);
  assert.equal(response.structuredContent, undefined);
  const payload = JSON.parse(response.content[0].text);
  assert.equal(payload.code, "QX_MCP_TRUSTED_APPROVAL_HOST_REQUIRED");
});
