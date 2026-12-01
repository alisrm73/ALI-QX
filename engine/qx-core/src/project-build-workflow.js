import { assertProjectApproved, QXProjectError } from "./project-model.js";
import { assertBuildPlanForProject } from "./build-plan.js";
import { buildWebProject } from "./web-backend.js";
import { generateQXSourceFromProject } from "./project-source-generator.js";
import { writeProjectFile } from "./project-workspace.js";
import { runProjectTestSuite } from "./project-test-suite.js";
import {
  runProjectSmartTestRunner,
  assertProjectSmartTestRunnerConfig
} from "./project-smart-test-runner.js";
import { createProjectDeliveryPackage } from "./project-delivery.js";
import { assertRequirementCoverageInput, createRequirementCoverageReport } from "./requirement-coverage.js";

const OUTPUTS = Object.freeze([
  Object.freeze({ artifactId: "web-index", path: "dist/index.html", file: "index.html" }),
  Object.freeze({ artifactId: "web-css", path: "dist/styles.css", file: "styles.css" }),
  Object.freeze({ artifactId: "web-app", path: "dist/app.js", file: "app.js" })
]);

function fail(code, message) {
  throw new QXProjectError(code, message);
}

function validateWritePermissions(permissions, project) {
  if (!Array.isArray(permissions) || permissions.length !== OUTPUTS.length) {
    fail("QX_WORKSPACE_PERMISSION_REQUIRED", "Exactly one explicit write permission is required for each generated web asset");
  }
  const byPath = new Map();
  for (const permission of permissions) {
    if (!permission || typeof permission !== "object" || Array.isArray(permission) ||
        Object.keys(permission).some(key => !["operation", "relativePath", "approvedProjectDigest", "mode"].includes(key)) ||
        permission.operation !== "write" ||
        !OUTPUTS.some(output => output.path === permission.relativePath) ||
        permission.approvedProjectDigest !== project.digest ||
        !["create", "replace"].includes(permission.mode) ||
        byPath.has(permission.relativePath)) {
      fail("QX_WORKSPACE_PERMISSION_REQUIRED", "Each generated asset requires one exact path-scoped create or replace permission for this approved project digest");
    }
    byPath.set(permission.relativePath, permission);
  }
  if (OUTPUTS.some(output => !byPath.has(output.path))) {
    fail("QX_WORKSPACE_PERMISSION_REQUIRED", "Write permissions must cover index.html, styles.css, and app.js");
  }
  return byPath;
}

/**
 * Runs the first integrated approved-manifest -> static-web -> test -> delivery path.
 * Workspace writes require explicit per-file permissions and existing parent directories.
 * Tests may use the legacy executeTest callback or explicit smart-runner capabilities and adapters.
 * Smart-runner failures, unavailable required capabilities, and cancellation block delivery.
 */
export async function runProjectBuildWorkflow({
  workspace,
  project,
  expectedProjectDigest,
  buildPlan,
  writePermissions,
  testCases,
  executeTest,
  testCapabilities,
  testExecutors,
  testTimeoutMs = 30000,
  signal,
  scope = "all",
  changedArtifactIds = [],
  requirementCoverage,
  lifecycleArtifacts
} = {}) {
  assertProjectApproved(project, { expectedDigest: expectedProjectDigest });
  if (project.target !== "web") {
    fail("QX_PROJECT_WORKFLOW_TARGET_UNSUPPORTED", "The static Web workflow requires a project approved for the Web target");
  }
  assertBuildPlanForProject(project, buildPlan);
  if (!workspace || typeof workspace !== "object") {
    fail("QX_WORKSPACE_CONFIG_INVALID", "An opened project workspace is required");
  }
  const permissions = validateWritePermissions(writePermissions, project);
  const smartRunnerRequested = testCapabilities !== undefined || testExecutors !== undefined;
  if (!Array.isArray(testCases) || testCases.length === 0 ||
      (!smartRunnerRequested && typeof executeTest !== "function")) {
    fail("QX_TEST_EXECUTOR_REQUIRED", "A non-empty test case list and an appropriate test executor are required before project files are written");
  }
  if (smartRunnerRequested) {
    if (testCapabilities === undefined || testExecutors === undefined) {
      fail("QX_SMART_TEST_CONFIG_REQUIRED", "testCapabilities and testExecutors must be supplied together");
    }
    assertProjectSmartTestRunnerConfig({
      capabilities: testCapabilities,
      executors: testExecutors,
      timeoutMs: testTimeoutMs,
      signal
    });
  } else if (testTimeoutMs !== 30000 || signal !== undefined) {
    fail("QX_SMART_TEST_CONFIG_REQUIRED", "testTimeoutMs and signal require smart test runner configuration");
  }
  if (scope !== "all" && scope !== "affected") {
    fail("QX_TEST_REPORT_INVALID", "scope must be all or affected");
  }
  if (!Array.isArray(changedArtifactIds)) {
    fail("QX_TEST_REPORT_INVALID", "changedArtifactIds must be an array");
  }
  if (requirementCoverage !== undefined) {
    assertRequirementCoverageInput(project, requirementCoverage, testCases);
  }
  const producedArtifacts = new Set(buildPlan.tasks.flatMap(task => task.outputs));
  if (OUTPUTS.some(output => !producedArtifacts.has(output.artifactId))) {
    fail("QX_PROJECT_WORKFLOW_PLAN_INVALID", "Build plan must declare web-index, web-css, and web-app as produced artifacts");
  }

  let generated;
  let webProject;

  if (lifecycleArtifacts !== undefined) {
    if (
      !lifecycleArtifacts ||
      typeof lifecycleArtifacts !== "object" ||
      !lifecycleArtifacts.generated ||
      !lifecycleArtifacts.qir ||
      !lifecycleArtifacts.webProject ||
      !lifecycleArtifacts.runtimeResult ||
      lifecycleArtifacts.generated.projectDigest !== project.digest
    ) {
      fail(
        "QX_PROJECT_WORKFLOW_LIFECYCLE_INVALID",
        "Precomputed lifecycle artifacts and successful runtime verification are required"
      );
    }

    generated = lifecycleArtifacts.generated;
    webProject = lifecycleArtifacts.webProject;
  } else {
    generated = generateQXSourceFromProject(project, {
      expectedProjectDigest
    });
    webProject = buildWebProject(generated.qxSource, {
      title: project.title,
      uiLock: generated.uiLock
    });
  }
  const writes = [];
  const fileDigests = {};
  for (const output of OUTPUTS) {
    const content = webProject.files[output.file];
    if (typeof content !== "string") {
      fail("QX_PROJECT_WORKFLOW_BUILD_INVALID", "Web backend did not produce the expected " + output.file + " asset");
    }
    const permission = permissions.get(output.path);
    const result = await writeProjectFile(workspace, {
      project,
      expectedProjectDigest,
      relativePath: output.path,
      content,
      permission
    });
    writes.push(result);
    fileDigests[output.path] = result.contentDigest;
  }

  let testReport;
  let smartTestReport = null;
  if (smartRunnerRequested) {
    const smartResult = await runProjectSmartTestRunner(project, buildPlan, {
      expectedProjectDigest,
      testCases,
      capabilities: testCapabilities,
      executors: testExecutors,
      fileDigests,
      scope,
      changedArtifactIds,
      timeoutMs: testTimeoutMs,
      signal
    });
    testReport = smartResult.testReport;
    smartTestReport = smartResult.smartTestReport;
  } else {
    testReport = await runProjectTestSuite(project, buildPlan, {
      expectedProjectDigest,
      testCases,
      executeTest,
      fileDigests,
      scope,
      changedArtifactIds
    });
  }
  const delivery = await createProjectDeliveryPackage(workspace, project, buildPlan, testReport, {
    expectedProjectDigest,
    deliverables: OUTPUTS.map(output => ({ path: output.path, required: true })),
    blockReasons: smartTestReport && smartTestReport.status !== "passed"
      ? ["Smart test runner status is " + smartTestReport.status]
      : []
  });

  const coverageReport = requirementCoverage === undefined ? null :
    createRequirementCoverageReport(project, buildPlan, testReport, delivery.report, {
      expectedProjectDigest,
      entries: requirementCoverage
    });
  const status = delivery.report.status !== "ready" ? "blocked" :
    coverageReport === null || coverageReport.status !== "covered" || project.openQuestions.length > 0
      ? "requires_requirement_review" : "ready";
  return Object.freeze({
    status,
    generated,
    webProject,
    writes: Object.freeze(writes),
    fileDigests: Object.freeze(fileDigests),
    testReport,
    smartTestReport,
    delivery,
    requirementCoverage: coverageReport
  });
}
