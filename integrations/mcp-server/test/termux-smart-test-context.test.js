import test from "node:test";
import assert from "node:assert/strict";
import {
  approveProjectDraft,
  createProjectDraft,
  runProjectSmartTestRunner,
  submitProjectForReview
} from "../../../engine/qx-core/src/index.js";
import { createTermuxSmartTestContext } from "../src/termux-smart-test-context.js";

function approvedAndroidProject() {
  const draft = createProjectDraft({
    projectId: "termux-smart-test",
    target: "android",
    title: "Termux smart test",
    description: "A local Android project used to verify trusted QX smart tests.",
    requirements: ["Show the approved project title"],
    pages: [{ id: "home", title: "Home", description: "Project overview" }]
  });
  const review = submitProjectForReview(draft);
  assert.equal(review.diagnostics.length, 0);
  return approveProjectDraft(review.project, { approvedDigest: review.project.digest });
}

test("Termux smart test context executes real QX Core component, contract, integration, and project checks", async () => {
  const project = approvedAndroidProject();
  const context = createTermuxSmartTestContext(project);
  assert.equal(context.buildPlan.projectDigest, project.digest);
  assert.deepEqual(context.testCapabilities, ["component", "contract", "integration", "project"]);
  assert.deepEqual(context.testCases.map(item => item.level), [
    "component", "contract", "integration", "project"
  ]);

  const result = await runProjectSmartTestRunner(project, context.buildPlan, {
    expectedProjectDigest: project.digest,
    testCases: context.testCases,
    capabilities: context.testCapabilities,
    executors: context.testExecutors,
    timeoutMs: 30000
  });

  assert.equal(result.smartTestReport.status, "passed");
  assert.deepEqual(result.smartTestReport.summary, {
    total: 4,
    selected: 4,
    passed: 4,
    failed: 0,
    skipped: 0,
    cancelled: 0,
    notRun: 0,
    requiredUnsuccessful: 0
  });
});

test("Termux smart test context refuses unapproved or stale project manifests", () => {
  const project = approvedAndroidProject();
  assert.throws(() => createTermuxSmartTestContext({ ...project, status: "draft" }), {
    code: "QX_PROJECT_BUILD_NOT_APPROVED"
  });
});
