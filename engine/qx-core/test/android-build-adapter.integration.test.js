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
import { createBuildOrchestrator } from "../src/build-orchestrator.js";
import { createAndroidBuildAdapter } from "../src/android-build-adapter.js";
import { createProjectLifecycleHost } from "../src/project-lifecycle-host.js";
import { compileQXSource } from "../src/web-backend.js";
import { runQIRAsync } from "../src/vm.js";

async function fixture(t, suffix, buildResultOverrides = {}) {
  const temp = await fs.mkdtemp(
    path.join(os.tmpdir(), `qx-android-${suffix}-`)
  );

  t.after(() => fs.rm(temp, { recursive: true, force: true }));

  const projectRoot = path.join(temp, "android-project");

  const draft = createProjectDraft({
    projectId: `android-${suffix}`,
    target: "android",
    title: "ALI-QX Android Integration",
    description: "Android lifecycle integration verification",
    requirements: ["Display the project overview"],
    pages: [{
      id: "home",
      title: "Home",
      description: "Welcome to ALI-QX Android"
    }]
  });

  const reviewed = submitProjectForReview(draft).project;
  const project = approveProjectDraft(reviewed, {
    approvedDigest: reviewed.digest
  });

  const buildPlan = createBuildPlan(project, {
    externalInputs: ["approved-manifest"],
    tasks: [{
      id: "android-build",
      dependsOn: [],
      inputs: ["approved-manifest"],
      outputs: ["android-apk"]
    }]
  });

  const calls = {
    writes: 0,
    builds: 0
  };

  const adapter = createAndroidBuildAdapter({
    async writeProject({ androidProject }) {
      calls.writes += 1;

      await fs.mkdir(projectRoot, { recursive: true });

      for (const [relativePath, content] of Object.entries(
        androidProject.files
      )) {
        const destination = path.resolve(projectRoot, relativePath);

        assert.ok(
          destination.startsWith(projectRoot + path.sep),
          "Generated Android path must remain inside project directory"
        );

        await fs.mkdir(path.dirname(destination), { recursive: true });
        await fs.writeFile(destination, content, "utf8");
      }

      return { projectDirectory: projectRoot };
    },

    async buildApk({ projectDirectory, gradleArgs }) {
      calls.builds += 1;

      assert.equal(projectDirectory, projectRoot);
      assert.ok(gradleArgs.includes("assembleDebug"));

      const manifest = await fs.readFile(
        path.join(
          projectRoot,
          "app/src/main/AndroidManifest.xml"
        ),
        "utf8"
      );

      const gradle = await fs.readFile(
        path.join(projectRoot, "app/build.gradle.kts"),
        "utf8"
      );

      assert.match(manifest, /usesCleartextTraffic="false"/);
      assert.match(manifest, /allowBackup="false"/);
      assert.match(gradle, /minSdk = 24/);
      assert.match(gradle, /targetSdk = 37/);

      return {
        apkPath: path.join(
          projectRoot,
          "app/build/outputs/apk/debug/app-debug.apk"
        ),
        apkSha256: "a".repeat(64),
        apkSize: 1024,
        apkSignatureVerified: true,
        apkZipalignVerified: true,
        ...buildResultOverrides
      };
    }
  });

  return { project, buildPlan, adapter, calls, projectRoot };
}

test("Android lifecycle: compile, build, run, package and version", async t => {
  const state = await fixture(t, "success");

  const orchestrator = createBuildOrchestrator({
    adapters: { android: state.adapter }
  });

  const result = await orchestrator.run({
    project: state.project,
    buildPlan: state.buildPlan
  });

  assert.deepEqual(result.completedPhases, [
    "compile",
    "build",
    "run",
    "package",
    "version"
  ]);

  assert.equal(result.results.compile.compiled, true);
  assert.match(result.results.compile.qirDigest, /^[a-f0-9]{64}$/);

  assert.equal(
    result.results.build.format,
    "QX_ANDROID_PROJECT_V1"
  );
  assert.ok(result.results.build.fileCount >= 6);

  assert.equal(result.results.run.runtimeCompleted, true);

  assert.equal(result.results.package.status, "ready");
  assert.match(
    result.results.package.apkSha256,
    /^[a-f0-9]{64}$/
  );
  assert.match(
    result.results.package.packageDigest,
    /^[a-f0-9]{64}$/
  );

  assert.match(
    result.results.version.versionId,
    /^qxv1-android-/
  );
  assert.equal(
    result.results.version.projectDigest,
    state.project.digest
  );

  assert.equal(result.results.version.format, "QX_ANDROID_VERSION_V1");
  assert.equal(result.results.version.apkSha256, result.results.package.apkSha256);
  assert.equal(result.results.version.apkSize, result.results.package.apkSize);
  assert.equal(result.results.version.apkSignatureVerified, true);
  assert.equal(result.results.version.apkZipalignVerified, true);
  assert.equal(result.results.version.packageDigest, result.results.package.packageDigest);
  assert.match(result.results.version.versionDigest, /^[a-f0-9]{64}$/);
  assert.match(result.results.version.versionId, new RegExp(
    "^qxv1-android-" + result.results.version.versionDigest + "$"
  ));

  assert.equal(state.calls.writes, 1);
  assert.equal(state.calls.builds, 1);

  for (const relativePath of [
    "settings.gradle.kts",
    "app/build.gradle.kts",
    "app/src/main/AndroidManifest.xml",
    "app/src/main/assets/www/index.html",
    "app/src/main/assets/www/styles.css",
    "app/src/main/assets/www/app.js"
  ]) {
    const file = await fs.readFile(
      path.join(state.projectRoot, relativePath),
      "utf8"
    );
    assert.ok(file.length > 0, `${relativePath} must exist`);
  }

  assert.equal(result.completedPhases.includes("deploy"), false);
});

test("Android RUN failure prevents APK packaging and versioning", async t => {
  const state = await fixture(t, "run-failure");

  const failingAdapter = {
    ...state.adapter,
    async run() {
      throw new Error("ANDROID_RUNTIME_FORCED_FAILURE");
    }
  };

  const orchestrator = createBuildOrchestrator({
    adapters: { android: failingAdapter }
  });

  await assert.rejects(
    orchestrator.run({
      project: state.project,
      buildPlan: state.buildPlan
    }),
    error => error.code === "QX_BUILD_PHASE_FAILED"
  );

  assert.equal(state.calls.writes, 1);
  assert.equal(state.calls.builds, 0);
});

test("Android package rejects APK artifacts without successful signature and alignment verification", async t => {
  const state = await fixture(t, "verification-failure", {
    apkSignatureVerified: false
  });
  const orchestrator = createBuildOrchestrator({
    adapters: { android: state.adapter }
  });

  await assert.rejects(
    orchestrator.run({
      project: state.project,
      buildPlan: state.buildPlan
    }),
    error => error.code === "QX_BUILD_PHASE_FAILED"
  );
  assert.equal(state.calls.builds, 1);
});

test("Android APK build failure prevents version creation", async t => {
  const state = await fixture(t, "package-failure");

  const failingAdapter = createAndroidBuildAdapter({
    writeProject: async args => state.adapter.build({
      project: args.project,
      previousResults: {
        compile: {
          artifactRef: "invalid-reference"
        }
      }
    }),
    buildApk: async () => {
      throw new Error("ANDROID_GRADLE_FORCED_FAILURE");
    }
  });

  // Use the real adapter with a failing APK host while preserving
  // the normal project writer.
  const normalAdapter = state.adapter;

  const adapterWithFailingApk = createAndroidBuildAdapter({
    writeProject: async ({ project, projectDigest, androidProject }) => {
      const root = state.projectRoot;
      await fs.mkdir(root, { recursive: true });

      for (const [relativePath, content] of Object.entries(
        androidProject.files
      )) {
        const destination = path.resolve(root, relativePath);
        assert.ok(destination.startsWith(root + path.sep));
        await fs.mkdir(path.dirname(destination), { recursive: true });
        await fs.writeFile(destination, content, "utf8");
      }

      return { projectDirectory: root };
    },
    buildApk: async () => {
      throw new Error("ANDROID_GRADLE_FORCED_FAILURE");
    }
  });

  const orchestrator = createBuildOrchestrator({
    adapters: { android: adapterWithFailingApk }
  });

  await assert.rejects(
    orchestrator.run({
      project: state.project,
      buildPlan: state.buildPlan
    }),
    error => error.code === "QX_BUILD_PHASE_FAILED"
  );

  assert.equal(typeof normalAdapter.compile, "function");
  assert.equal(typeof failingAdapter.build, "function");
});


test("Android VM lifecycle delegates all five phases through the approved host", async t => {
  const state = await fixture(t, "vm-lifecycle-success");
  const orchestrator = createBuildOrchestrator({
    adapters: { android: state.adapter }
  });
  const projectLifecycleHost = createProjectLifecycleHost({
    orchestrator,
    project: state.project,
    buildPlan: state.buildPlan
  });
  const qir = compileQXSource([
    "⬢⃝()",
    "⬟()",
    "⬤()",
    "⬣⃝()",
    "⬦()"
  ].join("\n"));

  const vmResult = await runQIRAsync(qir, { projectLifecycleHost });

  assert.deepEqual(vmResult.projectLifecycle.completedPhases, [
    "compile",
    "build",
    "run",
    "package",
    "version"
  ]);
  assert.equal(
    vmResult.projectLifecycle.projectDigest,
    state.project.digest
  );
  assert.equal(
    vmResult.projectLifecycle.buildPlanDigest,
    state.buildPlan.digest
  );
  assert.equal(vmResult.projectLifecycle.sourceLocations.length, 5);
  assert.equal(vmResult.projectLifecycle.target, "android");
  assert.equal(vmResult.projectLifecycle.results.build.format,
    "QX_ANDROID_PROJECT_V1");
  assert.equal(vmResult.projectLifecycle.results.package.status, "ready");
  assert.match(
    vmResult.projectLifecycle.results.version.versionId,
    /^qxv1-android-/
  );
  assert.equal(state.calls.writes, 1);
  assert.equal(state.calls.builds, 1);
  assert.equal(
    vmResult.projectLifecycle.completedPhases.includes("deploy"),
    false
  );
});

test("Android VM lifecycle rejects DEPLOY without host authorization before side effects", async t => {
  const state = await fixture(t, "vm-lifecycle-deploy-denied");
  const orchestrator = createBuildOrchestrator({
    adapters: { android: state.adapter }
  });
  const projectLifecycleHost = createProjectLifecycleHost({
    orchestrator,
    project: state.project,
    buildPlan: state.buildPlan
  });
  const qir = compileQXSource([
    "⬢⃝()",
    "⬟()",
    "⬤()",
    "⬣⃝()",
    "⬦()",
    "⬥()"
  ].join("\n"));

  await assert.rejects(
    runQIRAsync(qir, { projectLifecycleHost }),
    error => error.code === "QX_BUILD_DEPLOY_NOT_AUTHORIZED"
  );

  assert.equal(state.calls.writes, 0);
  assert.equal(state.calls.builds, 0);
});
