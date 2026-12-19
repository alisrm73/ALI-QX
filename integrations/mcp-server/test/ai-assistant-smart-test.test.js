import test from "node:test";
import assert from "node:assert/strict";
import {
  approveProjectDraft,
  createProjectDraft,
  submitProjectForReview
} from "../../../engine/qx-core/src/index.js";
import { createAIAssistantMCPServer } from "../src/ai-assistant-mcp.js";
import { createTermuxSmartTestContext } from "../src/termux-smart-test-context.js";

test("AI assistant exposes and runs smart tests only through the trusted local provider", async () => {
  const draft = createProjectDraft({
    projectId: "assistant-smart-test",
    target: "android",
    title: "Assistant smart test",
    description: "A project for local smart test integration coverage.",
    requirements: ["Render the project overview"],
    pages: [{ id: "home", title: "Home", description: "Overview" }]
  });
  const review = submitProjectForReview(draft);
  const project = approveProjectDraft(review.project, { approvedDigest: review.project.digest });
  const context = createTermuxSmartTestContext(project);
  const provider = {
    id: "termux-local",
    name: "Termux local provider",
    capabilities: ["project.list", "project.open", "test.run"],
    async listProjects() { return [{ projectId: project.projectId, title: project.title }]; },
    async openProject(projectId) {
      assert.equal(projectId, project.projectId);
      return { project };
    },
    async createSmartTestContext(selectedProject) {
      assert.equal(selectedProject.digest, project.digest);
      return context;
    }
  };
  const server = createAIAssistantMCPServer({ providers: [provider] });
  assert.ok(server.listTools().some(tool => tool.name === "qx_smart_test"));

  const result = await server.callTool("qx_smart_test", {
    providerId: "termux-local",
    projectId: project.projectId
  });
  assert.equal(result.isError, false);
  assert.equal(result.structuredContent.smartTestReport.status, "passed");
  assert.equal(result.structuredContent.smartTestReport.summary.passed, 4);
});

test("AI assistant refuses a test.run provider without a trusted context factory", async () => {
  const provider = {
    id: "termux-local",
    name: "Termux local provider",
    capabilities: ["project.list", "project.open", "test.run"],
    async listProjects() { return []; },
    async openProject() { return {}; }
  };
  assert.throws(() => createAIAssistantMCPServer({ providers: [provider] }), {
    code: "QX_MCP_PROVIDER_INVALID"
  });
});
