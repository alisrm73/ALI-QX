import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const REQUIRED = Object.freeze({
  nodeMajor: 22,
  javaMajor: 21,
  gradleVersion: "9.9.4",
  androidBuildTools: "36.0.0",
  androidPlatform: "android-37.1"
});
const MAX_OUTPUT = 64 * 1024;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseMajor(value) {
  const match = String(value).match(/(?:version\s+["']|openjdk\s+)(\d+)/i);
  return match ? Number(match[1]) : null;
}

function parseGradleVersion(value) {
  return String(value).match(/\bGradle\s+([0-9]+(?:\.[0-9]+){1,3})\b/)?.[1] ?? null;
}

function parseNodeMajor(value) {
  return String(value).match(/^v?(\d+)/)?.[1]
    ? Number(String(value).match(/^v?(\d+)/)[1]) : null;
}

function addCheck(checks, name, status, required, detected, reason = null) {
  checks.push(Object.freeze({ name, status, required, detected, reason }));
}

async function directoryExists(directory) {
  try {
    return (await fs.stat(directory)).isDirectory();
  } catch {
    return false;
  }
}

async function fileExists(filePath) {
  try { return (await fs.stat(filePath)).isFile(); }
  catch { return false; }
}

async function executableExists(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    await fs.access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveExecutable(command, env) {
  if (typeof command !== "string" || !command.trim()) return null;
  if (path.isAbsolute(command)) {
    return await executableExists(command) ? command : null;
  }
  for (const directory of String(env.PATH ?? "").split(path.delimiter)) {
    if (!directory) continue;
    const candidate = path.join(directory, command);
    if (await executableExists(candidate)) return candidate;
  }
  return null;
}

function abortReason(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : Object.assign(new Error("Android toolchain probe was cancelled"), {
      code: "QX_MCP_REQUEST_CANCELLED"
    });
}

function runCommand(spawnProcess, command, args, { env, timeoutMs, signal }) {
  return new Promise(resolve => {
    let child;
    let stdout = "";
    let stderr = "";
    let settled = false;
    let terminationReason = null;
    let killTimer = null;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(killTimer);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const terminate = reason => {
      if (settled || terminationReason) return;
      terminationReason = reason;
      try { child?.kill("SIGTERM"); } catch {}
      killTimer = setTimeout(() => {
        try { child?.kill("SIGKILL"); } catch {}
      }, 1000);
      killTimer.unref?.();
    };
    const onAbort = () => terminate("aborted");
    const timer = setTimeout(() => terminate("timeout"), timeoutMs);
    timer.unref?.();
    if (signal?.aborted) {
      finish({ ok: false, output: "", reason: "aborted" });
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      child = spawnProcess(command, args, {
        env,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (error) {
      finish({ ok: false, output: "", reason: error?.code ?? "spawn_failed" });
      return;
    }
    if (signal?.aborted) onAbort();
    child.stdout?.on("data", chunk => {
      stdout = (stdout + chunk.toString("utf8")).slice(-MAX_OUTPUT);
    });
    child.stderr?.on("data", chunk => {
      stderr = (stderr + chunk.toString("utf8")).slice(-MAX_OUTPUT);
    });
    child.once("error", error => finish({
      ok: false, output: stdout + "\n" + stderr,
      reason: terminationReason ?? error?.code ?? "spawn_failed"
    }));
    child.once("close", code => finish({
      ok: !terminationReason && code === 0,
      output: stdout + "\n" + stderr,
      reason: terminationReason ?? (code === 0 ? null : "exit_" + code)
    }));
  });
}

/**
 * Inspects the local Android build capabilities without installing, deleting,
 * updating, or changing any toolchain component.
 */
export async function inspectAndroidToolchain({
  env = process.env,
  platform = process.platform,
  arch = process.arch,
  nodeVersion = process.version,
  spawnProcess = spawn,
  timeoutMs = 8000,
  requireNdk = false,
  signal
} = {}) {
  if (!isRecord(env) || typeof env.PATH !== "string" ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 250 ||
      typeof spawnProcess !== "function" || typeof requireNdk !== "boolean" ||
      (signal !== undefined && (!signal || typeof signal.aborted !== "boolean" ||
        typeof signal.addEventListener !== "function"))) {
    throw new TypeError("Invalid Android toolchain probe configuration");
  }

  const checks = [];
  if (signal?.aborted) throw abortReason(signal);
  const nodeMajor = parseNodeMajor(nodeVersion);
  addCheck(checks, "node", nodeMajor !== null && nodeMajor >= REQUIRED.nodeMajor
    ? "available" : "incompatible", true, nodeVersion,
  nodeMajor === null ? "Node.js version could not be parsed"
    : nodeMajor < REQUIRED.nodeMajor ? "Node.js 22 or newer is required" : null);

  const termuxRoot = env.PREFIX;
  const isTermux = typeof termuxRoot === "string" &&
    /(?:^|\/)com\.termux(?:\/|$)/.test(termuxRoot) &&
    await directoryExists(termuxRoot);
  addCheck(checks, "termux", isTermux ? "available" : "missing", true,
    isTermux ? termuxRoot : null,
    isTermux ? null : "The Termux PREFIX environment was not detected");

  const javaCandidate = env.JAVA_HOME
    ? path.join(env.JAVA_HOME, "bin", "java") : "java";
  const javaPath = await resolveExecutable(javaCandidate, env);
  if (!javaPath) {
    addCheck(checks, "java", "missing", true, null,
      "Java executable was not found in JAVA_HOME or PATH");
  } else {
    const result = await runCommand(spawnProcess, javaPath, ["-version"], { env, timeoutMs, signal });
    if (signal?.aborted) throw abortReason(signal);
    const major = parseMajor(result.output);
    addCheck(checks, "java", result.ok && major === REQUIRED.javaMajor
      ? "available" : result.ok ? "incompatible" : "unverified", true,
    { path: javaPath, major },
    !result.ok ? "Java version command failed: " + result.reason
      : major !== REQUIRED.javaMajor ? "Java 21 is required" : null);
  }

  const gradleCandidate = env.GRADLE_BIN || "gradle";
  const gradlePath = await resolveExecutable(gradleCandidate, env);
  if (!gradlePath) {
    addCheck(checks, "gradle", "missing", true, null,
      "Gradle executable was not found; the Android Build Host requires Gradle 9.9.2");
  } else {
    const result = await runCommand(spawnProcess, gradlePath, ["--version"], { env, timeoutMs, signal });
    if (signal?.aborted) throw abortReason(signal);
    const version = parseGradleVersion(result.output);
    addCheck(checks, "gradle", result.ok && version === REQUIRED.gradleVersion
      ? "available" : result.ok ? "incompatible" : "unverified", true,
    { path: gradlePath, version },
    !result.ok ? "Gradle version command failed: " + result.reason
      : version !== REQUIRED.gradleVersion ? "Gradle 9.9.4 is required" : null);
  }

  const explicitSdkHome = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || null;
  const termuxSdkFallback = typeof termuxRoot === "string"
    ? path.join(termuxRoot, "opt", "android-sdk") : null;
  const sdkFallbackExists = !explicitSdkHome && termuxSdkFallback
    ? await directoryExists(termuxSdkFallback) : false;
  const sdkHome = explicitSdkHome || (sdkFallbackExists ? termuxSdkFallback : null);
  const sdkRootMismatch = Boolean(env.ANDROID_HOME && env.ANDROID_SDK_ROOT &&
    path.resolve(env.ANDROID_HOME) !== path.resolve(env.ANDROID_SDK_ROOT));
  const sdkExists = typeof sdkHome === "string" && path.isAbsolute(sdkHome) &&
    await directoryExists(sdkHome);
  addCheck(checks, "android-sdk", sdkExists && !sdkRootMismatch
    ? "available" : sdkRootMismatch ? "incompatible" : "missing", true,
  sdkExists ? path.resolve(sdkHome) : sdkHome,
  sdkRootMismatch ? "ANDROID_HOME and ANDROID_SDK_ROOT point to different directories"
    : !sdkExists ? "Set ANDROID_HOME or ANDROID_SDK_ROOT to an existing SDK directory" : null);

  let buildToolsVersion = null;
  let buildToolsDirectory = null;
  let platformAvailable = false;
  if (sdkExists) {
    platformAvailable = await directoryExists(path.join(
      sdkHome, "platforms", REQUIRED.androidPlatform
    )) && await fileExists(path.join(
      sdkHome, "platforms", REQUIRED.androidPlatform, "android.jar"
    ));
    const candidate = path.join(
      sdkHome, "build-tools", REQUIRED.androidBuildTools
    );
    const requiredFiles = ["aapt2", "apksigner", "zipalign"];
    const found = await Promise.all(requiredFiles.map(name =>
      executableExists(path.join(candidate, name))));
    if (found.every(Boolean)) {
      buildToolsVersion = REQUIRED.androidBuildTools;
      buildToolsDirectory = candidate;
    }
  }
  addCheck(checks, "android-platform", platformAvailable ? "available" : "missing",
    true, platformAvailable ? REQUIRED.androidPlatform : null,
    platformAvailable ? null : "Android platform android-37.1 (including android.jar) is required");
  addCheck(checks, "android-build-tools", buildToolsVersion ? "available" : "missing",
    true, buildToolsVersion ? { version: buildToolsVersion, path: buildToolsDirectory } : null,
    buildToolsVersion ? null : "Android SDK Build Tools 36.0.0 with executable aapt2, apksigner, and zipalign is required");

  const ndkCandidates = [
    env.ANDROID_NDK_HOME,
    env.ANDROID_NDK_ROOT,
    sdkExists ? path.join(sdkHome, "ndk") : null,
    typeof termuxRoot === "string" ? path.join(termuxRoot, "opt", "android-ndk") : null
  ].filter((value, index, values) =>
    typeof value === "string" && value.length > 0 && values.indexOf(value) === index);
  let ndkAvailable = false;
  let ndkDetected = null;
  for (const ndkRoot of ndkCandidates) {
    if (!(await directoryExists(ndkRoot))) continue;
    if (path.basename(ndkRoot) !== "ndk") {
      if (await directoryExists(path.join(ndkRoot, "toolchains", "llvm", "prebuilt"))) {
        ndkAvailable = true;
        ndkDetected = path.resolve(ndkRoot);
        break;
      }
      continue;
    }
    let entries = [];
    try { entries = await fs.readdir(ndkRoot, { withFileTypes: true }); } catch {}
    for (const entry of entries.filter(item => item.isDirectory())) {
      const candidate = path.join(ndkRoot, entry.name);
      if (await directoryExists(path.join(candidate, "toolchains", "llvm", "prebuilt"))) {
        ndkAvailable = true;
        ndkDetected = candidate;
        break;
      }
    }
    if (ndkAvailable) break;
  }
  addCheck(checks, "android-ndk", ndkAvailable ? "available" : "missing",
    requireNdk, ndkDetected,
    ndkAvailable || !requireNdk ? null : "This project requires an installed Android NDK");

  const requiredChecks = checks.filter(check => check.required);
  const ready = requiredChecks.every(check => check.status === "available");
  return Object.freeze({
    schemaVersion: "QX_ANDROID_TOOLCHAIN_V1",
    providerId: "termux-local",
    platform,
    architecture: arch,
    ready,
    checkedAt: new Date().toISOString(),
    requirements: REQUIRED,
    checks: Object.freeze(checks)
  });
}
