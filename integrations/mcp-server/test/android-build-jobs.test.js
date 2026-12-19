import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  createProjectDraft,
  submitProjectForReview,
  approveProjectDraft
} from "../../../engine/qx-core/src/index.js";
import {
  createAndroidBuildJobStore,
  executeAndroidBuildJob
} from "../src/android-build-jobs.js";

function approvedAndroidProject(projectId = "android-job-test") {
  const draft = createProjectDraft({
    projectId,
    target: "android",
    title: "Android job test",
    description: "Approved Android project for build job tests",
    requirements: ["Build a home screen"],
    pages: [{ id: "home", title: "Home" }]
  });
  const reviewed = submitProjectForReview(draft).project;
  return approveProjectDraft(reviewed, { approvedDigest: reviewed.digest });
}

async function fixture(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "qx-android-job-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const jobRoot = path.join(root, "jobs");
  const workerScriptPath = path.join(root, "android-build-worker.js");
  await fs.writeFile(workerScriptPath, "// test worker");
  const calls = [];
  const spawnProcess = (command, args, spawnOptions) => {
    calls.push({ command, args, spawnOptions });
    const child = new EventEmitter();
    child.unref = () => { child.unrefCalled = true; };
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
  const store = createAndroidBuildJobStore({
    jobRoot,
    workerScriptPath,
    spawnProcess,
    env: { PATH: "/test/bin" }
  });
  return { root, jobRoot, store, calls, project: approvedAndroidProject(), ...options };
}

test("read-only latest-job lookup does not create a missing job store", async t => {
  const state = await fixture(t);
  assert.equal(await state.store.getLatest({ projectId: state.project.projectId }), null);
  await assert.rejects(fs.lstat(state.jobRoot), { code: "ENOENT" });
});

test("read-only job status lookup does not create a missing job store", async t => {
  const state = await fixture(t);
  await assert.rejects(state.store.get({
    jobId: "123e4567-e89b-42d3-a456-426614174000",
    projectId: state.project.projectId
  }), { code: "QX_ANDROID_JOB_NOT_FOUND" });
  await assert.rejects(fs.lstat(state.jobRoot), { code: "ENOENT" });
});

test("Android build job store starts a detached worker and persists a private queued job", async t => {
  const state = await fixture(t);
  const job = await state.store.start({
    project: state.project,
    expectedProjectDigest: state.project.digest
  });

  assert.equal(job.status, "queued");
  assert.equal(job.projectId, state.project.projectId);
  assert.match(job.jobId, /^[0-9a-f-]{36}$/);
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0].spawnOptions.detached, true);
  assert.equal(state.calls[0].spawnOptions.shell, false);
  assert.deepEqual(state.calls[0].args, [
    state.calls[0].args[0],
    path.join(state.jobRoot, job.jobId)
  ]);
  assert.equal(state.calls[0].spawnOptions.stdio, "ignore");

  const jobDirectory = path.join(state.jobRoot, job.jobId);
  const jobInfo = await fs.stat(path.join(jobDirectory, "job.json"));
  const statusInfo = await fs.stat(path.join(jobDirectory, "status.json"));
  assert.equal(jobInfo.mode & 0o777, 0o600);
  assert.equal(statusInfo.mode & 0o777, 0o600);
  assert.equal((await state.store.get({
    jobId: job.jobId,
    projectId: state.project.projectId
  })).status, "queued");
});

test("Android build job store rejects web projects and stale project digests before spawning", async t => {
  const state = await fixture(t);
  const webDraft = createProjectDraft({
    projectId: "web-job-test",
    target: "web",
    title: "Web project",
    description: "Not an Android project",
    requirements: ["A page"],
    pages: [{ id: "home", title: "Home" }]
  });
  const webReview = submitProjectForReview(webDraft).project;
  const webProject = approveProjectDraft(webReview, { approvedDigest: webReview.digest });

  await assert.rejects(state.store.start({
    project: webProject,
    expectedProjectDigest: webProject.digest
  }), { code: "QX_ANDROID_BUILD_TARGET_UNSUPPORTED" });
  await assert.rejects(state.store.start({
    project: state.project,
    expectedProjectDigest: "sha256:" + "0".repeat(64)
  }), { code: "QX_PROJECT_BUILD_NOT_APPROVED" });
  assert.equal(state.calls.length, 0);
});

test("Android build job status is scoped to the matching project and rejects symlinked job directories", async t => {
  const state = await fixture(t);
  const job = await state.store.start({
    project: state.project,
    expectedProjectDigest: state.project.digest
  });
  await assert.rejects(state.store.get({
    jobId: job.jobId,
    projectId: "another-project"
  }), { code: "QX_ANDROID_JOB_NOT_FOUND" });

  const otherId = "123e4567-e89b-42d3-a456-426614174000";
  await fs.symlink(state.jobRoot, path.join(state.jobRoot, otherId), "dir");
  await assert.rejects(state.store.get({
    jobId: otherId,
    projectId: state.project.projectId
  }), { code: "QX_ANDROID_JOB_NOT_FOUND" });
});

test("APK artifact path is restricted to the matching generated Android build workspace", async t => {
  const state = await fixture(t);
  const job = await state.store.start({
    project: state.project,
    expectedProjectDigest: state.project.digest
  });
  const workspaceRoot = path.join(path.dirname(state.jobRoot), "android-builds");
  const generatedDirectory = "android-" + state.project.digest.slice(0, 16) +
    "-" + "123e4567-e89b-42d3-a456-426614174000";
  const artifactPath = path.join(
    workspaceRoot, generatedDirectory, "app", "build", "outputs", "apk", "debug", "app-debug.apk"
  );
  await fs.mkdir(path.dirname(artifactPath), { recursive: true });
  const bytes = Buffer.from("verified apk bytes");
  await fs.writeFile(artifactPath, bytes);
  const statusPath = path.join(state.jobRoot, job.jobId, "status.json");
  const initial = await state.store.get({ jobId: job.jobId, projectId: state.project.projectId });
  const completed = {
    ...initial,
    status: "succeeded",
    artifact: {
      path: artifactPath,
      size: bytes.length,
      sha256: (await import("node:crypto")).createHash("sha256").update(bytes).digest("hex"),
      packageDigest: (await import("node:crypto")).createHash("sha256").update(JSON.stringify({
        projectDigest: state.project.digest,
        apkSha256: (await import("node:crypto")).createHash("sha256").update(bytes).digest("hex")
      })).digest("hex"),
      signatureVerified: true,
      zipalignVerified: true
    }
  };
  await fs.writeFile(statusPath, JSON.stringify(completed));
  assert.equal(await state.store.getArtifactPath({
    jobId: job.jobId, projectId: state.project.projectId
  }), artifactPath);

  const outsidePath = path.join(state.root, "outside.apk");
  await fs.writeFile(outsidePath, bytes);
  await fs.writeFile(statusPath, JSON.stringify({
    ...completed,
    artifact: { ...completed.artifact, path: outsidePath }
  }));
  await assert.rejects(state.store.getArtifactPath({
    jobId: job.jobId, projectId: state.project.projectId
  }), { code: "QX_ANDROID_ARTIFACT_PATH_UNSAFE" });
});

test("Android build job store recovers the latest job for a project without exposing other projects", async t => {
  const state = await fixture(t);
  const job = await state.store.start({
    project: state.project,
    expectedProjectDigest: state.project.digest
  });
  const latest = await state.store.getLatest({ projectId: state.project.projectId });
  assert.equal(latest.jobId, job.jobId);
  assert.equal(latest.status, "queued");
  assert.equal(await state.store.getLatest({ projectId: "unrelated-project" }), null);
});

test("Android build worker records a successful APK result after all lifecycle phases", async t => {
  const state = await fixture(t);
  const job = await state.store.start({
    project: state.project,
    expectedProjectDigest: state.project.digest
  });
  const jobDirectory = path.join(state.jobRoot, job.jobId);
  let runtimeOptions;
  const report = {
    ready: true,
    checks: [
      { name: "android-sdk", status: "available", detected: "/termux/opt/android-sdk" },
      { name: "java", status: "available", detected: { path: "/termux/opt/openjdk/bin/java" } },
      { name: "gradle", status: "available", detected: { path: "/termux/bin/gradle" } },
      { name: "android-build-tools", status: "available", detected: { path: "/termux/opt/android-sdk/build-tools/36.0.0" } }
    ]
  };
  const runtimeResult = {
    status: "completed",
    target: "android",
    completedPhases: ["compile", "build", "run", "package", "version"],
    results: {
      package: {
        status: "ready",
        apkPath: "/termux/builds/android-job-test/app-debug.apk",
        apkSize: 1024,
        apkSha256: "a".repeat(64),
        apkSignatureVerified: true,
        apkZipalignVerified: true,
        packageDigest: "b".repeat(64),
        gradleVersion: "9.9.4",
        javaMajor: 21,
        gradleSource: "system-gradle"
      }
    }
  };

  const result = await executeAndroidBuildJob({
    jobDirectory,
    env: { PATH: "/termux/bin" },
    probe: async () => report,
    runtimeFactory: options => {
      runtimeOptions = options;
      return { async run({ project, buildPlan }) {
        assert.equal(project.digest, state.project.digest);
        assert.equal(buildPlan.projectDigest, state.project.digest);
        return runtimeResult;
      } };
    }
  });

  assert.equal(result.status, "succeeded");
  assert.equal(result.artifact.sha256, "a".repeat(64));
  assert.equal(result.artifact.size, 1024);
  assert.equal(runtimeOptions.gradleExecutable, "/termux/bin/gradle");
  assert.equal(runtimeOptions.javaExecutable, "/termux/opt/openjdk/bin/java");
  assert.equal(runtimeOptions.env.ANDROID_HOME, "/termux/opt/android-sdk");
  assert.equal(runtimeOptions.env.QX_ANDROID_AAPT2,
    "/termux/opt/android-sdk/build-tools/36.0.0/aapt2");
  assert.equal((await state.store.get({
    jobId: job.jobId,
    projectId: state.project.projectId
  })).status, "succeeded");
});

test("Android build worker fails closed when the toolchain probe is not ready", async t => {
  const state = await fixture(t);
  const job = await state.store.start({
    project: state.project,
    expectedProjectDigest: state.project.digest
  });
  const result = await executeAndroidBuildJob({
    jobDirectory: path.join(state.jobRoot, job.jobId),
    probe: async () => ({
      ready: false,
      checks: [{
        name: "java", status: "missing", required: true,
        reason: "JDK not found"
      }]
    }),
    runtimeFactory: () => {
      throw new Error("Runtime must not be created for an unready host");
    }
  });

  assert.equal(result.status, "failed");
  assert.equal(result.errorCode, "QX_ANDROID_TOOLCHAIN_NOT_READY");
  assert.match(result.message, /JDK not found/);
});
