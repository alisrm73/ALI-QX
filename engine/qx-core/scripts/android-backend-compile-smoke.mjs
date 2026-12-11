import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import {
  createProjectDraft,
  submitProjectForReview,
  approveProjectDraft
} from "../src/project-model.js";
import { generateQXSourceFromProject } from "../src/project-source-generator.js";
import {
  compileQXSource,
  generateWebAssets
} from "../src/web-backend.js";
import { generateAndroidProject } from "../src/android-backend.js";
import { createAndroidBuildHost } from "../src/android-build-host.js";

function command(commandName, args, options = {}) {
  const result = spawnSync(commandName, args, {
    encoding: "utf8",
    shell: false,
    timeout: 20 * 60 * 1000,
    maxBuffer: 8 * 1024 * 1024,
    ...options
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      commandName + " failed (" + result.status + ")\n" +
      (result.stdout ?? "") + "\n" + (result.stderr ?? "")
    );
  }
  return (result.stdout ?? "") + "\n" + (result.stderr ?? "");
}

const javaVersion = command("java", ["-version"]);
assert.match(javaVersion, /(?:version\s+["']21|openjdk\s+21)/i,
  "Android generated-project compile requires Java 21");

const gradleVersion = command("gradle", ["--version"]);
assert.match(gradleVersion, /Gradle 9\.9\.2\b/,
  "Android generated-project compile requires Gradle 9.9.2");

const draft = createProjectDraft({
  projectId: "android-backend-compile-validation",
  target: "android",
  title: "ALI-QX Android Backend Compile Validation",
  description: "Compile-only validation of the generated Android host project",
  requirements: ["Display a local ALI-QX verification screen"],
  pages: [{
    id: "home",
    title: "Home",
    description: "Generated Web assets embedded in the Android host"
  }]
});
const reviewed = submitProjectForReview(draft).project;
const project = approveProjectDraft(reviewed, {
  approvedDigest: reviewed.digest
});

const generated = generateQXSourceFromProject(project, {
  expectedProjectDigest: project.digest
});
const qir = compileQXSource(generated.qxSource);
const webProject = await generateWebAssets(qir, {
  title: project.title,
  uiLock: generated.uiLock
});
const androidProject = generateAndroidProject({
  project,
  projectDigest: project.digest,
  webProject
});

const workspaceDirectory = path.join(
  process.env.RUNNER_TEMP || os.tmpdir(),
  "ali-qx-android-backend-compile-validation"
);
const host = createAndroidBuildHost({ workspaceDirectory });
const written = await host.writeProject({
  projectDigest: project.digest,
  androidProject
});

const gradleOutput = command("gradle", [
  "--no-daemon",
  "--stacktrace",
  ":app:compileDebugKotlin"
], { cwd: written.projectDirectory });

const apkOutput = path.join(
  written.projectDirectory,
  "app",
  "build",
  "outputs",
  "apk"
);
let apkProduced = false;
try {
  await import("node:fs/promises").then(({ default: fs }) => fs.access(apkOutput));
  apkProduced = true;
} catch {
  // The compile-only gate must not package an APK.
}
assert.equal(apkProduced, false,
  "Compile-only validation unexpectedly produced an APK");

console.log(JSON.stringify({
  status: "success",
  target: "ALI-QX generated Android project",
  projectFormat: androidProject.format,
  generatedFileCount: written.fileCount,
  java: "21",
  gradle: "9.9.2",
  task: ":app:compileDebugKotlin",
  apkProduced: false,
  gradleOutputTail: gradleOutput.slice(-5000)
}, null, 2));
