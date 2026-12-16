import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { inspectAndroidToolchain } from "../src/android-toolchain.js";

async function fixture(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "qx-android-toolchain-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const prefix = path.join(root, "data", "data", "com.termux", "files", "usr");
  await fs.mkdir(prefix, { recursive: true });
  const javaHome = path.join(root, "jdk");
  const javaPath = path.join(javaHome, "bin", "java");
  const gradlePath = path.join(root, "bin", "gradle");
  const sdk = path.join(prefix, "opt", "android-sdk");
  const buildTools = path.join(sdk, "build-tools", "36.0.0");
  await fs.mkdir(path.dirname(javaPath), { recursive: true });
  await fs.mkdir(path.dirname(gradlePath), { recursive: true });
  await fs.mkdir(path.join(sdk, "platforms", "android-37.1"), { recursive: true });
  await fs.mkdir(buildTools, { recursive: true });
  await fs.writeFile(javaPath, "");
  await fs.writeFile(gradlePath, "");
  await fs.writeFile(path.join(sdk, "platforms", "android-37.1", "android.jar"), "jar");
  for (const name of ["aapt2", "apksigner", "zipalign"]) {
    await fs.writeFile(path.join(buildTools, name), "");
    await fs.chmod(path.join(buildTools, name), 0o755);
  }
  await fs.chmod(javaPath, 0o755);
  await fs.chmod(gradlePath, 0o755);

  const calls = [];
  const spawnProcess = (command, args, spawnOptions) => {
    calls.push({ command, args: [...args], shell: spawnOptions.shell });
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    queueMicrotask(() => {
      if (args[0] === "-version") {
        child.stderr.write(`openjdk version "${options.javaMajor ?? 21}.0.1"\n`);
      } else if (args[0] === "--version") {
        child.stdout.write(`Gradle ${options.gradleVersion ?? "9.9.4"}\n`);
      } else {
        child.stderr.write("unexpected command");
        child.emit("close", 2, null);
        return;
      }
      child.emit("close", 0, null);
    });
    return child;
  };

  const env = {
    PATH: path.join(root, "bin"),
    PREFIX: prefix,
    JAVA_HOME: javaHome,
    GRADLE_BIN: gradlePath,
    ANDROID_HOME: sdk,
    ANDROID_SDK_ROOT: sdk
  };
  return {
    root, env, calls, spawnProcess,
    async probe(extra = {}) {
      return inspectAndroidToolchain({
        env, nodeVersion: "v22.4.0", platform: "linux", arch: "arm64",
        spawnProcess, ...extra
      });
    }
  };
}

test("Android toolchain probe reports a compatible Termux build host without changing it", async t => {
  const state = await fixture(t);
  const report = await state.probe();

  assert.equal(report.schemaVersion, "QX_ANDROID_TOOLCHAIN_V1");
  assert.equal(report.providerId, "termux-local");
  assert.equal(report.ready, true);
  assert.deepEqual(report.checks.filter(item => item.required && item.status !== "available"), []);
  assert.equal(report.checks.find(item => item.name === "android-ndk").required, false);
  assert.ok(state.calls.every(call => call.shell === false));
  assert.deepEqual(state.calls.map(call => call.args[0]), ["-version", "--version"]);
});

test("Android toolchain probe reports an incompatible Gradle version", async t => {
  const state = await fixture(t, { gradleVersion: "9.5.0" });
  const report = await state.probe();

  assert.equal(report.ready, false);
  assert.equal(report.checks.find(item => item.name === "gradle").status, "incompatible");
  assert.match(report.checks.find(item => item.name === "gradle").reason, /9\.9\.4/);
});

test("Android toolchain probe requires the pinned Android SDK Build Tools version", async t => {
  const state = await fixture(t);
  const buildToolsRoot = path.join(state.env.ANDROID_HOME, "build-tools");
  const current = path.join(buildToolsRoot, "36.0.0");
  const unexpected = path.join(buildToolsRoot, "36.0.1");
  await fs.rename(current, unexpected);
  const report = await state.probe();

  assert.equal(report.ready, false);
  assert.equal(report.checks.find(item => item.name === "android-build-tools").status, "missing");
});

test("Android toolchain probe fails closed when the required Android platform is missing", async t => {
  const state = await fixture(t);
  await fs.rm(path.join(state.env.ANDROID_HOME, "platforms", "android-37.1"), {
    recursive: true
  });
  const report = await state.probe();

  assert.equal(report.ready, false);
  assert.equal(report.checks.find(item => item.name === "android-platform").status, "missing");
});

test("Android toolchain probe treats NDK as optional unless the project requires native builds", async t => {
  const state = await fixture(t);
  const optional = await state.probe();
  const required = await state.probe({ requireNdk: true });

  assert.equal(optional.ready, true);
  assert.equal(required.ready, false);
  assert.equal(required.checks.find(item => item.name === "android-ndk").required, true);
  assert.equal(required.checks.find(item => item.name === "android-ndk").status, "missing");
});

test("Android toolchain probe discovers the documented Termux SDK default when SDK variables are unset", async t => {
  const state = await fixture(t);
  const env = { ...state.env };
  delete env.ANDROID_HOME;
  delete env.ANDROID_SDK_ROOT;
  const report = await state.probe({ env });

  assert.equal(report.ready, true);
  assert.equal(
    report.checks.find(item => item.name === "android-sdk").detected,
    path.join(state.env.PREFIX, "opt", "android-sdk")
  );
});

test("Android toolchain probe discovers the documented Termux NDK default when native builds require it", async t => {
  const state = await fixture(t);
  const ndk = path.join(state.env.PREFIX, "opt", "android-ndk");
  await fs.mkdir(path.join(ndk, "toolchains", "llvm", "prebuilt"), { recursive: true });
  const report = await state.probe({ requireNdk: true });

  assert.equal(report.ready, true);
  assert.equal(
    report.checks.find(item => item.name === "android-ndk").detected,
    ndk
  );
});

test("Android toolchain probe rejects conflicting Android SDK roots", async t => {
  const state = await fixture(t);
  state.env.ANDROID_SDK_ROOT = path.join(state.root, "other-sdk");
  const report = await state.probe();

  assert.equal(report.ready, false);
  assert.equal(report.checks.find(item => item.name === "android-sdk").status, "incompatible");
});

test("Android toolchain probe terminates an active child process when its request is cancelled", async t => {
  const state = await fixture(t);
  const controller = new AbortController();
  const signals = [];
  const spawnProcess = () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = signal => {
      signals.push(signal);
      queueMicrotask(() => child.emit("close", null, signal));
      return true;
    };
    queueMicrotask(() => controller.abort(Object.assign(
      new Error("MCP request cancelled"),
      { code: "QX_MCP_REQUEST_CANCELLED" }
    )));
    return child;
  };

  await assert.rejects(
    () => state.probe({ spawnProcess, signal: controller.signal }),
    error => error.code === "QX_MCP_REQUEST_CANCELLED"
  );
  assert.deepEqual(signals, ["SIGTERM"]);
});
