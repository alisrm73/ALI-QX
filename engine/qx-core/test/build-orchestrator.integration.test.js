import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  createProjectDraft,
  submitProjectForReview,
  approveProjectDraft
} from "../src/project-model.js";

import { createBuildPlan } from "../src/build-plan.js";
import {
  openProjectWorkspace,
  readProjectFile
} from "../src/project-workspace.js";

import { createBuildOrchestrator } from "../src/build-orchestrator.js";
import { createProjectLifecycleHost } from "../src/project-lifecycle-host.js";
import { compileQXSource } from "../src/web-backend.js";
import { runQIRAsync } from "../src/vm.js";
import { createWebBuildAdapter } from "../src/web-build-adapter.js";

async function fixture(t, suffix) {
  const temp = await fs.mkdtemp(
    path.join(os.tmpdir(), "qx-group12-" + suffix + "-")
  );

  t.after(() => fs.rm(temp, { recursive: true, force: true }));

  const root = path.join(temp, "project");
  await fs.mkdir(root);
  await fs.mkdir(path.join(root, "dist"));

  const draft = createProjectDraft({
    projectId: "group12-" + suffix,
    target: "web",
    title: "Group 12 Integration",
    description: "Integrated Web lifecycle verification",
    requirements: ["Display the project overview"],
    pages: [{
      id: "home",
      title: "Home",
      description: "Welcome to Group 12"
    }]
  });

  const reviewed = submitProjectForReview(draft).project;
  const project = approveProjectDraft(reviewed, {
    approvedDigest: reviewed.digest
  });

  const buildPlan = createBuildPlan(project, {
    externalInputs: ["approved-manifest"],
    tasks: [{
      id: "static-web-build",
      dependsOn: [],
      inputs: ["approved-manifest"],
      outputs: ["web-index", "web-css", "web-app"]
    }]
  });

  const workspace = await openProjectWorkspace({
    root,
    projectId: project.projectId
  });

  const writePermissions = [
    "dist/index.html",
    "dist/styles.css",
    "dist/app.js"
  ].map(relativePath => ({
    operation: "write",
    relativePath,
    approvedProjectDigest: project.digest,
    mode: "create"
  }));

  const testCases = [{
    id: "group12.web-smoke",
    level: "project",
    title: "Group 12 generated Web assets",
    required: true,
    artifactIds: ["web-index", "web-css", "web-app"]
  }];

  return {
    project,
    buildPlan,
    workspace,
    writePermissions,
    testCases
  };
}

test("Group 12 real Web lifecycle: compile, build, run, package, version and failure isolation", async t => {
  // SUCCESS PATH: real project, real QIR compiler, real Web backend and real VM.
  const good = await fixture(t, "success");

  const adapter = createWebBuildAdapter({
    workspace: good.workspace,
    writePermissions: good.writePermissions,
    testCases: good.testCases,

    executeTest: async ({ fileDigests }) => {
      for (const relativePath of [
        "dist/index.html",
        "dist/styles.css",
        "dist/app.js"
      ]) {
        assert.ok(fileDigests[relativePath]);

        const file = await readProjectFile(good.workspace, {
          project: good.project,
          expectedProjectDigest: good.project.digest,
          relativePath
        });

        assert.ok(file.size > 0);
        assert.equal(
          file.contentDigest,
          fileDigests[relativePath]
        );
      }

      return {
        status: "passed",
        summary: "All generated Web assets verified"
      };
    }
  });

  const orchestrator = createBuildOrchestrator({
    adapters: { web: adapter }
  });

  const result = await orchestrator.run({
    project: good.project,
    buildPlan: good.buildPlan
  });

  assert.deepEqual(result.completedPhases, [
    "compile",
    "build",
    "run",
    "package",
    "version"
  ]);

  assert.equal(result.results.compile.projectDigest, good.project.digest);
  assert.equal(result.results.compile.compiled, true);
  assert.match(result.results.compile.qirDigest, /^[a-f0-9]{64}$/);

  assert.equal(
    result.results.build.format,
    "QX_WEB_PROJECT_V1"
  );
  assert.deepEqual(result.results.build.assetNames, [
    "app.js",
    "index.html",
    "styles.css"
  ]);

  assert.equal(result.results.run.runtimeCompleted, true);
  assert.ok(result.results.run.outputCount >= 1);

  assert.equal(result.results.package.status, "ready");
  assert.equal(result.results.package.testStatus, "passed");
  assert.match(result.results.package.packageDigest, /^sha256:[a-f0-9]{64}$/);

  assert.match(result.results.version.versionId, /^qxv1-/);
  assert.equal(
    result.results.version.projectDigest,
    good.project.digest
  );
  assert.ok(result.results.version.versionDigest);

  assert.equal(result.completedPhases.includes("deploy"), false);

  // FAILURE PATH: fail RUN and prove PACKAGE never writes or delivers.
  const bad = await fixture(t, "run-failure");

  const realAdapter = createWebBuildAdapter({
    workspace: bad.workspace,
    writePermissions: bad.writePermissions,
    testCases: bad.testCases,
    executeTest: async () => ({
      status: "passed",
      summary: "Must never be reached"
    })
  });

  let packageInvoked = false;

  const failingAdapter = {
    ...realAdapter,

    async run() {
      throw new Error("INTEGRATION_FORCED_RUN_FAILURE");
    },

    async package(context) {
      packageInvoked = true;
      return realAdapter.package(context);
    }
  };

  const failingOrchestrator = createBuildOrchestrator({
    adapters: { web: failingAdapter }
  });

  await assert.rejects(
    failingOrchestrator.run({
      project: bad.project,
      buildPlan: bad.buildPlan
    }),
    error => error.code === "QX_BUILD_PHASE_FAILED"
  );

  assert.equal(packageInvoked, false);

  for (const relativePath of [
    "dist/index.html",
    "dist/styles.css",
    "dist/app.js"
  ]) {
    await assert.rejects(
      readProjectFile(bad.workspace, {
        project: bad.project,
        expectedProjectDigest: bad.project.digest,
        relativePath
      }),
      { code: "QX_WORKSPACE_FILE_MISSING" }
    );
  }

  console.log("GROUP12_REAL_WEB_LIFECYCLE_INTEGRATION_PASS");
});


test("Group 12 VM lifecycle delegates to the approved project build orchestrator", async t => {
  const good = await fixture(t, "vm-orchestrator-bridge");
  const adapter = createWebBuildAdapter({
    workspace: good.workspace,
    writePermissions: good.writePermissions,
    testCases: good.testCases,
    executeTest: async () => ({
      status: "passed",
      summary: "VM lifecycle bridge assets verified"
    })
  });
  const orchestrator = createBuildOrchestrator({
    adapters: { web: adapter }
  });
  const projectLifecycleHost = createProjectLifecycleHost({
    orchestrator,
    project: good.project,
    buildPlan: good.buildPlan
  });
  const module = compileQXSource([
    "⬢⃝()",
    "⬟()",
    "⬤()",
    "⬣⃝()",
    "⬦()"
  ].join("\n"));

  const result = await runQIRAsync(module, { projectLifecycleHost });

  assert.deepEqual(result.projectLifecycle.completedPhases, [
    "compile", "build", "run", "package", "version"
  ]);
  assert.equal(result.projectLifecycle.projectDigest, good.project.digest);
  assert.equal(result.projectLifecycle.buildPlanDigest, good.buildPlan.digest);
  assert.equal(result.projectLifecycle.sourceLocations.length, 5);
  assert.equal(result.projectLifecycle.results.package.status, "ready");
  assert.equal(result.projectLifecycle.results.package.testStatus, "passed");
  assert.match(result.projectLifecycle.results.version.versionId, /^qxv1-/);
});

test("VM lifecycle bridge keeps deployment fail-closed without host authorization", async t => {
  const good = await fixture(t, "vm-orchestrator-deploy-denied");
  const adapter = createWebBuildAdapter({
    workspace: good.workspace,
    writePermissions: good.writePermissions,
    testCases: good.testCases,
    executeTest: async () => ({
      status: "passed",
      summary: "Must not run before deployment authorization"
    })
  });
  const orchestrator = createBuildOrchestrator({
    adapters: { web: adapter }
  });
  const projectLifecycleHost = createProjectLifecycleHost({
    orchestrator,
    project: good.project,
    buildPlan: good.buildPlan
  });
  const module = compileQXSource([
    "⬢⃝()",
    "⬟()",
    "⬤()",
    "⬣⃝()",
    "⬦()",
    "⬥()"
  ].join("\n"));

  await assert.rejects(
    runQIRAsync(module, { projectLifecycleHost }),
    { code: "QX_BUILD_DEPLOY_NOT_AUTHORIZED" }
  );

  for (const relativePath of [
    "dist/index.html",
    "dist/styles.css",
    "dist/app.js"
  ]) {
    await assert.rejects(
      readProjectFile(good.workspace, {
        project: good.project,
        expectedProjectDigest: good.project.digest,
        relativePath
      }),
      { code: "QX_WORKSPACE_FILE_MISSING" }
    );
  }
});
