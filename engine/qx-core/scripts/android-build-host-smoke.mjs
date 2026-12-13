import os from "node:os";
import path from "node:path";

import {
  createProjectDraft,
  submitProjectForReview,
  approveProjectDraft
} from "../src/project-model.js";
import { createBuildPlan } from "../src/build-plan.js";
import { createAndroidBuildRuntime } from "../src/android-build-runtime.js";

const draft = createProjectDraft({
  projectId: "android-build-host-smoke",
  target: "android",
  title: "ALI-QX Android Host Verification",
  description: "Real Gradle build-host verification on the current machine",
  requirements: ["Display a local ALI-QX verification screen"],
  pages: [{
    id: "home",
    title: "Host Verification",
    description: "The Android build host generated this local application."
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

const workspaceDirectory = path.join(
  os.homedir(),
  "ALI-QX-Android-Builds"
);
const runtime = createAndroidBuildRuntime({ workspaceDirectory });
const result = await runtime.run({ project, buildPlan });
const packaged = result.results.package;

if (result.status !== "completed" ||
    result.completedPhases.join(",") !==
      "compile,build,run,package,version" ||
    packaged.status !== "ready" ||
    packaged.apkSignatureVerified !== true ||
    packaged.apkZipalignVerified !== true ||
    !Number.isSafeInteger(packaged.apkSize) || packaged.apkSize <= 0 ||
    !/^[a-f0-9]{64}$/.test(packaged.apkSha256 ?? "")) {
  throw new Error("QX_ANDROID_HOST_SMOKE_VERIFICATION_FAILED");
}

console.log(JSON.stringify({
  status: result.status,
  target: result.target,
  completedPhases: result.completedPhases,
  apkPath: packaged.apkPath,
  apkSize: packaged.apkSize,
  apkSha256: packaged.apkSha256,
  apkSignatureVerified: packaged.apkSignatureVerified,
  apkZipalignVerified: packaged.apkZipalignVerified,
  gradlePluginVersion: packaged.gradlePluginVersion,
  gradleVersion: packaged.gradleVersion,
  javaMajor: packaged.javaMajor,
  gradleSource: packaged.gradleSource
}, null, 2));
