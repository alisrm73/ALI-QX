import test from "node:test";
import assert from "node:assert/strict";
import {
  approveProjectDraft,
  createProjectDraft,
  submitProjectForReview
} from "../../../engine/qx-core/src/index.js";
import { createQXMCPServer, formatRepairExecutionReport } from "../src/index.js";

test("repair execution report renders partial outcomes and remaining paths for humans", () => {
  const report = {
    status: "partial",
    writes: [{ relativePath: "lib/first.dart" }],
    fileEvidence: [
      { relativePath: "lib/first.dart", status: "applied" },
      { relativePath: "lib/second.dart", status: "failed" },
      { relativePath: "lib/third.dart", status: "not_run" }
    ],
    failure: { code: "QX_WORKSPACE_WRITE_FAILED", message: "Disk write failed" },
    remainingPaths: ["lib/third.dart"]
  };

  const text = formatRepairExecutionReport(report);
  assert.match(text, /الحالة \/ Status: جزئي \/ Partial/);
  assert.match(text, /lib\/first\.dart: طُبّق \/ Applied/);
  assert.match(text, /lib\/second\.dart: فشل \/ Failed/);
  assert.match(text, /lib\/third\.dart: لم يُنفّذ \/ Not run/);
  assert.match(text, /QX_WORKSPACE_WRITE_FAILED/);
  assert.match(text, /المسارات المتبقية \/ Remaining paths/);
});

function approvedProject(projectId = "mcp-test-project", target = "web") {
  const draft = createProjectDraft({
    projectId,
    target,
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

test("Android Debug build MCP tools start and read a project-scoped asynchronous job", async () => {
  const project = approvedProject("mcp-android-build-project", "android");
  const jobId = "123e4567-e89b-42d3-a456-426614174000";
  let startCalls = 0;
  const provider = {
    id: "test-termux",
    name: "Test Termux",
    capabilities: [
      "project.list", "project.open",
      "android.build.debug.start", "android.build.debug.status"
    ],
    async listProjects() { return []; },
    async openProject(projectId) {
      assert.equal(projectId, project.projectId);
      return { project };
    },
    async startAndroidBuild({ project: approved, expectedProjectDigest }) {
      startCalls += 1;
      assert.equal(approved.digest, project.digest);
      assert.equal(expectedProjectDigest, project.digest);
      return {
        jobId,
        projectId: project.projectId,
        projectDigest: project.digest,
        status: "queued"
      };
    },
    async getAndroidBuildJob({ jobId: requestedJobId, projectId }) {
      assert.equal(requestedJobId, jobId);
      assert.equal(projectId, project.projectId);
      return {
        schemaVersion: "QX_ANDROID_BUILD_JOB_V1",
        jobId,
        projectId,
        projectDigest: project.digest,
        status: "building",
        message: "Gradle is building the Debug APK"
      };
    },
    async getLatestAndroidBuildJob({ projectId }) {
      assert.equal(projectId, project.projectId);
      return {
        schemaVersion: "QX_ANDROID_BUILD_JOB_V1",
        jobId,
        projectId,
        projectDigest: project.digest,
        status: "building",
        message: "Gradle is building the Debug APK"
      };
    }
  };
  const server = createQXMCPServer({ providers: [provider] });
  const started = await server.callTool("qx_android_build_debug_start", {
    providerId: "test-termux",
    projectId: project.projectId,
    expectedProjectDigest: project.digest
  });
  assert.equal(started.isError, false);
  assert.equal(started.structuredContent.status, "queued");
  assert.equal(started.structuredContent.jobId, jobId);
  assert.equal(startCalls, 1);

  const status = await server.callTool("qx_android_build_debug_status", {
    providerId: "test-termux",
    projectId: project.projectId,
    jobId
  });
  assert.equal(status.isError, false);
  assert.equal(status.structuredContent.status, "building");

  const latest = await server.callTool("qx_android_build_debug_latest", {
    providerId: "test-termux",
    projectId: project.projectId
  });
  assert.equal(latest.isError, false);
  assert.equal(latest.structuredContent.job.jobId, jobId);
});

test("APK artifact transfer requires an approved Android digest and exact verified artifact metadata", async () => {
  const project = approvedProject("mcp-android-artifact-transfer", "android");
  const jobId = "123e4567-e89b-42d3-a456-426614174000";
  const sha256 = "b".repeat(64);
  let transferCalls = 0;
  const provider = {
    id: "test-termux",
    name: "Test Termux",
    capabilities: ["project.list", "project.open", "android.build.debug.transfer"],
    async listProjects() { return []; },
    async openProject(projectId) {
      assert.equal(projectId, project.projectId);
      return { project };
    },
    async transferAndroidBuildArtifact(args) {
      transferCalls += 1;
      assert.equal(args.project.digest, project.digest);
      assert.equal(args.expectedProjectDigest, project.digest);
      assert.equal(args.jobId, jobId);
      assert.equal(args.expectedArtifactSha256, sha256);
      assert.equal(args.expectedArtifactSize, 4096);
      return {
        jobId, projectId: project.projectId, projectDigest: project.digest,
        fileName: jobId + ".apk", sizeBytes: 4096, sha256,
        signatureVerified: true, zipalignVerified: true
      };
    }
  };
  const server = createQXMCPServer({ providers: [provider] });
  const result = await server.callTool("qx_android_build_debug_artifact_transfer", {
    providerId: provider.id,
    projectId: project.projectId,
    jobId,
    expectedProjectDigest: project.digest,
    expectedArtifactSha256: sha256,
    expectedArtifactSize: 4096
  });
  assert.equal(result.isError, false, JSON.stringify(result));
  assert.equal(result.structuredContent.fileName, jobId + ".apk");
  assert.equal(transferCalls, 1);

  const stale = await server.callTool("qx_android_build_debug_artifact_transfer", {
    providerId: provider.id,
    projectId: project.projectId,
    jobId,
    expectedProjectDigest: "sha256:" + "c".repeat(64),
    expectedArtifactSha256: sha256,
    expectedArtifactSize: 4096
  });
  assert.equal(stale.isError, true);
  assert.equal(transferCalls, 1);
});

test("Android Debug build MCP tool rejects stale digests and non-Android projects", async () => {
  let startCalls = 0;
  const android = approvedProject("mcp-android-stale", "android");
  const web = approvedProject("mcp-web-build", "web");
  const provider = {
    id: "test-termux",
    name: "Test Termux",
    capabilities: ["project.list", "project.open", "android.build.debug.start"],
    async listProjects() { return []; },
    async openProject(projectId) {
      return { project: projectId === android.projectId ? android : web };
    },
    async startAndroidBuild() {
      startCalls += 1;
      return {};
    }
  };
  const server = createQXMCPServer({ providers: [provider] });
  const stale = await server.callTool("qx_android_build_debug_start", {
    providerId: "test-termux",
    projectId: android.projectId,
    expectedProjectDigest: "sha256:" + "0".repeat(64)
  });
  assert.equal(stale.isError, true);
  assert.equal(JSON.parse(stale.content[0].text).code, "QX_MCP_PROJECT_DIGEST_MISMATCH");

  const wrongTarget = await server.callTool("qx_android_build_debug_start", {
    providerId: "test-termux",
    projectId: web.projectId,
    expectedProjectDigest: web.digest
  });
  assert.equal(wrongTarget.isError, true);
  assert.equal(JSON.parse(wrongTarget.content[0].text).code, "QX_ANDROID_BUILD_TARGET_UNSUPPORTED");
  assert.equal(startCalls, 0);
});

test("Android toolchain probe delegates only to providers declaring the inspection capability", async () => {
  const report = {
    schemaVersion: "QX_ANDROID_TOOLCHAIN_V1",
    providerId: "test-termux",
    ready: true,
    checks: [{ name: "java", status: "available", required: true, detected: 21, reason: null }]
  };
  let receivedRequireNdk = false;
  const provider = {
    id: "test-termux",
    name: "Test Termux",
    capabilities: ["project.list", "project.open", "android.toolchain.inspect"],
    async listProjects() { return []; },
    async openProject() { throw new Error("not used"); },
    async inspectAndroidToolchain({ requireNdk }) {
      receivedRequireNdk = requireNdk;
      return report;
    }
  };
  const server = createQXMCPServer({ providers: [provider] });
  const response = await server.callTool("qx_android_toolchain_probe", {
    providerId: "test-termux",
    requireNdk: true
  });

  assert.equal(response.isError, false);
  assert.deepEqual(response.structuredContent, report);
  assert.equal(receivedRequireNdk, true);

  const unavailable = await server.callTool("qx_android_toolchain_probe", {
    providerId: "test-termux"
  });
  assert.equal(unavailable.isError, false);
});

test("Android toolchain probe rejects providers that do not declare the capability", async () => {
  const provider = {
    id: "read-only-test",
    name: "Read-only test",
    capabilities: ["project.list", "project.open"],
    async listProjects() { return []; },
    async openProject() { return {}; }
  };
  const server = createQXMCPServer({ providers: [provider] });
  const response = await server.callTool("qx_android_toolchain_probe", {
    providerId: "read-only-test"
  });
  assert.equal(response.isError, true);
  assert.equal(JSON.parse(response.content[0].text).code, "QX_MCP_CAPABILITY_UNAVAILABLE");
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


test("QX project lifecycle tools delegate draft, review, and approval to QX Core", async () => {
  const server = createQXMCPServer();
  const draftResponse = await server.callTool("qx_project_draft_create", {
    projectId: "studio-lifecycle-project",
    target: "web",
    title: "Studio lifecycle",
    description: "A project created through the QX Studio bridge",
    requirements: ["A home page is required"],
    pages: [{ id: "home", title: "Home" }]
  });
  assert.equal(draftResponse.isError, false);
  const draft = draftResponse.structuredContent;
  assert.equal(draft.status, "draft");
  assert.match(draft.digest, /^sha256:[a-f0-9]{64}$/);

  const reviewResponse = await server.callTool("qx_project_review_submit", {
    project: draft
  });
  assert.equal(reviewResponse.isError, false);
  const review = reviewResponse.structuredContent;
  assert.equal(review.project.status, "ready_for_review");
  assert.deepEqual(review.diagnostics, []);

  const blocked = await server.callTool("qx_project_approve", {
    project: review.project,
    approvedDigest: "sha256:stale"
  });
  assert.equal(blocked.isError, true);

  const approvedResponse = await server.callTool("qx_project_approve", {
    project: review.project,
    approvedDigest: review.project.digest
  });
  assert.equal(approvedResponse.isError, false);
  assert.equal(approvedResponse.structuredContent.status, "approved");
  assert.equal(approvedResponse.structuredContent.approval.digest,
    approvedResponse.structuredContent.digest);

  const validated = await server.callTool("qx_project_manifest_validate", {
    project: approvedResponse.structuredContent
  });
  assert.equal(validated.isError, false);
  assert.equal(validated.structuredContent.valid, true);
});

test("QX project lifecycle tools revise existing manifests and reject stale approvals", async () => {
  const server = createQXMCPServer();
  const first = await server.callTool("qx_project_draft_create", {
    projectId: "studio-revision-project",
    target: "web",
    title: "Revision test",
    description: "Initial project description",
    requirements: ["Initial requirement"],
    pages: [{ id: "home", title: "Home" }]
  });
  assert.equal(first.isError, false);

  const revised = await server.callTool("qx_project_draft_create", {
    projectId: "studio-revision-project",
    target: "web",
    title: "Revision test",
    description: "Updated project description",
    requirements: ["Initial requirement", "Second requirement"],
    pages: [{ id: "home", title: "Home" }],
    existingProject: first.structuredContent
  });
  assert.equal(revised.isError, false);
  assert.equal(revised.structuredContent.revision, 2);
  assert.equal(revised.structuredContent.status, "draft");
  assert.notEqual(revised.structuredContent.digest, first.structuredContent.digest);

  const staleReview = await server.callTool("qx_project_review_submit", {
    project: first.structuredContent
  });
  assert.equal(staleReview.isError, false);
  const staleApproval = await server.callTool("qx_project_approve", {
    project: staleReview.structuredContent.project,
    approvedDigest: revised.structuredContent.digest
  });
  assert.equal(staleApproval.isError, true);
});


test("QX language execution runs parsed source through semantic analysis, QIR, and VM", async () => {
  const server = createQXMCPServer();
  const response = await server.callTool("qx_language_execute", {
    source: 'DATA.CREATE(total, 2 + 3)\nUI.TEXT("Executed")'
  });
  assert.equal(response.isError, false);
  assert.equal(response.structuredContent.ok, true);
  assert.equal(response.structuredContent.phase, "executed");
  assert.equal(response.structuredContent.execution.globals.total, 5);
  assert.deepEqual(response.structuredContent.execution.outputs.map(item => item.value), ["Executed"]);
  assert.equal(response.structuredContent.writesFiles, false);
  assert.equal(response.structuredContent.usesExternalProviders, false);
});

test("QX language execution returns a structured parser error for malformed source", async () => {
  const server = createQXMCPServer();
  const response = await server.callTool("qx_language_execute", {
    source: "DATA.CREATE(value,"
  });
  assert.equal(response.isError, false);
  assert.equal(response.structuredContent.ok, false);
  assert.equal(response.structuredContent.phase, "parser");
  assert.equal(typeof response.structuredContent.error.code, "string");
});

test("QX language execution stops before QIR when semantic diagnostics are present", async () => {
  const server = createQXMCPServer();
  const response = await server.callTool("qx_language_execute", {
    source: "DATA.CREATE(value, NULL)"
  });
  assert.equal(response.isError, false);
  assert.equal(response.structuredContent.ok, false);
  assert.equal(response.structuredContent.phase, "semantic");
  assert.ok(response.structuredContent.diagnostics.length > 0);
});

test("QX language execution rejects empty and oversized source", async () => {
  const server = createQXMCPServer();
  const empty = await server.callTool("qx_language_execute", { source: "  " });
  assert.equal(empty.isError, true);
  assert.equal(JSON.parse(empty.content[0].text).code, "QX_LANGUAGE_INPUT_INVALID");

  const oversized = await server.callTool("qx_language_execute", {
    source: " ".repeat(100001)
  });
  assert.equal(oversized.isError, true);
  assert.equal(JSON.parse(oversized.content[0].text).code, "QX_LANGUAGE_INPUT_INVALID");
});
