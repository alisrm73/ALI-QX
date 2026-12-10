import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createAndroidBuildHost } from "../src/android-build-host.js";

async function fixture(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "qx-android-host-"));
  const workspaceDirectory = path.join(root, "workspace");
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const apkBytes = Buffer.from("ALI-QX real APK bytes for host hash verification");
  const calls = [];
  const spawnProcess = (command, args, spawnOptions) => {
    calls.push({ command, args: [...args], shell: spawnOptions.shell });
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;

    queueMicrotask(async () => {
      if (args[0] === "-version") {
        child.stderr.write(`openjdk version "${options.javaMajor ?? 21}.0.1"\n`);
        child.emit("close", 0, null);
        return;
      }
      if (args[0] === "--version") {
        child.stdout.write(`Gradle ${options.gradleVersion ?? "9.9.2"}\n`);
        child.emit("close", 0, null);
        return;
      }
      if (args.includes("assembleDebug")) {
        if (!options.omitApk) {
          const output = path.join(
            spawnOptions.cwd,
            "app", "build", "outputs", "apk", "debug"
          );
          await fs.mkdir(output, { recursive: true });
          await fs.writeFile(path.join(output, "app-debug.apk"), apkBytes);
        }
        child.stdout.write("BUILD SUCCESSFUL\n");
        child.emit("close", 0, null);
        return;
      }
      child.stderr.write("Unexpected test command");
      child.emit("close", 2, null);
    });
    return child;
  };

  const host = createAndroidBuildHost({
    workspaceDirectory,
    gradleExecutable: "gradle-test",
    javaExecutable: "java-test",
    spawnProcess,
    ...options.hostOptions
  });

  const projectDigest = "sha256:" + "b".repeat(64);
  const androidProject = {
    format: "QX_ANDROID_PROJECT_V1",
    projectDigest,
    files: {
      "settings.gradle.kts": "rootProject.name = \"ALI-QX-Android\"\n",
      "app/build.gradle.kts": 'plugins { id("com.android.application") version "9.5.1" }\n',
      "app/src/main/AndroidManifest.xml": "<manifest />\n"
    }
  };

  return {
    host,
    root,
    workspaceDirectory,
    projectDigest,
    androidProject,
    apkBytes,
    calls
  };
}

test("Android build host writes safely and hashes the APK bytes it actually receives", async t => {
  const state = await fixture(t);
  const written = await state.host.writeProject({
    projectDigest: state.projectDigest,
    androidProject: state.androidProject
  });

  const result = await state.host.buildApk({
    projectDirectory: written.projectDirectory,
    projectDigest: state.projectDigest,
    gradleArgs: ["--no-daemon", "--stacktrace", "assembleDebug"]
  });

  assert.equal(result.apkSize, state.apkBytes.length);
  assert.equal(
    result.apkSha256,
    createHash("sha256").update(state.apkBytes).digest("hex")
  );
  assert.equal(result.gradleVersion, "9.9.2");
  assert.equal(result.javaMajor, 21);
  assert.equal(result.gradleSource, "system-gradle");
  assert.ok(state.calls.every(call => call.shell === false));
  assert.deepEqual(state.calls.at(-1).args, [
    "--no-daemon", "--stacktrace", "assembleDebug"
  ]);
});

test("Android build host rejects path traversal before writing generated content", async t => {
  const state = await fixture(t);
  const malicious = {
    ...state.androidProject,
    files: { "../outside.txt": "must not be written" }
  };

  await assert.rejects(
    state.host.writeProject({
      projectDigest: state.projectDigest,
      androidProject: malicious
    }),
    error => error.code === "QX_ANDROID_PROJECT_PATH_INVALID"
  );
  await assert.rejects(
    fs.access(path.join(state.root, "outside.txt"))
  );
});

test("Android build host refuses a Java version incompatible with generated sources", async t => {
  const state = await fixture(t, { javaMajor: 17 });
  const written = await state.host.writeProject({
    projectDigest: state.projectDigest,
    androidProject: state.androidProject
  });

  await assert.rejects(
    state.host.buildApk({
      projectDirectory: written.projectDirectory,
      projectDigest: state.projectDigest,
      gradleArgs: ["--no-daemon", "--stacktrace", "assembleDebug"]
    }),
    error => error.code === "QX_ANDROID_JAVA_VERSION_UNSUPPORTED"
  );
  assert.equal(state.calls.some(call => call.args.includes("assembleDebug")), false);
});

test("Android build host rejects a Gradle version that differs from the generated project requirement", async t => {
  const state = await fixture(t, { gradleVersion: "8.10.2" });
  const written = await state.host.writeProject({
    projectDigest: state.projectDigest,
    androidProject: state.androidProject
  });

  await assert.rejects(
    state.host.buildApk({
      projectDirectory: written.projectDirectory,
      projectDigest: state.projectDigest,
      gradleArgs: ["--no-daemon", "--stacktrace", "assembleDebug"]
    }),
    error => error.code === "QX_ANDROID_GRADLE_VERSION_UNSUPPORTED"
  );
  assert.equal(state.calls.some(call => call.args.includes("assembleDebug")), false);
});

test("Android build host refuses to build an APK that was not produced", async t => {
  const state = await fixture(t, { omitApk: true });
  const written = await state.host.writeProject({
    projectDigest: state.projectDigest,
    androidProject: state.androidProject
  });

  await assert.rejects(
    state.host.buildApk({
      projectDirectory: written.projectDirectory,
      projectDigest: state.projectDigest,
      gradleArgs: ["--no-daemon", "--stacktrace", "assembleDebug"]
    }),
    error => error.code === "QX_ANDROID_APK_MISSING"
  );
});

test("Android build host does not accept a project directory it did not create", async t => {
  const state = await fixture(t);
  const foreignDirectory = path.join(state.root, "foreign-project");
  await fs.mkdir(foreignDirectory);

  await assert.rejects(
    state.host.buildApk({
      projectDirectory: foreignDirectory,
      projectDigest: state.projectDigest,
      gradleArgs: ["--no-daemon", "--stacktrace", "assembleDebug"]
    }),
    error => error.code === "QX_ANDROID_PROJECT_DIRECTORY_UNTRUSTED"
  );
});
