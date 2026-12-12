import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const REQUIRED_JAVA_MAJOR = 21;
const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_CAPTURE_BYTES = 1024 * 1024;
const APK_RELATIVE_PATH = path.join(
  "app", "build", "outputs", "apk", "debug", "app-debug.apk"
);

function fail(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.name = "QXAndroidBuildHostError";
  error.code = code;
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);
}

function safeRelativePath(value) {
  if (typeof value !== "string" || !value || value.includes("\0") ||
      value.includes("\\") || path.posix.isAbsolute(value) ||
      path.win32.isAbsolute(value)) {
    return false;
  }
  const parts = value.split("/");
  return parts.every(part => part && part !== "." && part !== "..");
}

function appendBounded(current, chunk) {
  if (current.length >= MAX_CAPTURE_BYTES) return current;
  return current + chunk.toString("utf8").slice(
    0, MAX_CAPTURE_BYTES - current.length
  );
}

function runProcess(spawnProcess, command, args, {
  cwd,
  env,
  timeoutMs,
  signal
}) {
  return new Promise((resolve, reject) => {
    let child;
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    let killTimer;

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearTimeout(killTimer);
      if (error) reject(error);
      else resolve(result);
    };

    const timeout = setTimeout(() => {
      timedOut = true;
      child?.kill("SIGTERM");
      killTimer = setTimeout(() => child?.kill("SIGKILL"), 5000);
      killTimer.unref?.();
    }, timeoutMs);
    timeout.unref?.();

    try {
      child = spawnProcess(command, args, {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        ...(signal ? { signal } : {})
      });
    } catch (error) {
      finish(new Error("QX_ANDROID_PROCESS_START_FAILED: " + command, {
        cause: error
      }));
      return;
    }

    child.stdout?.on("data", chunk => {
      stdout = appendBounded(stdout, chunk);
    });
    child.stderr?.on("data", chunk => {
      stderr = appendBounded(stderr, chunk);
    });
    child.once("error", error => {
      finish(new Error("QX_ANDROID_PROCESS_START_FAILED: " + command, {
        cause: error
      }));
    });
    child.once("close", (code, processSignal) => {
      if (timedOut) {
        finish(Object.assign(
          new Error("QX_ANDROID_BUILD_TIMEOUT: " + command),
          { code: "QX_ANDROID_BUILD_TIMEOUT", stdout, stderr }
        ));
        return;
      }
      if (code !== 0) {
        finish(Object.assign(
          new Error("QX_ANDROID_COMMAND_FAILED: " + command),
          {
            code: "QX_ANDROID_COMMAND_FAILED",
            exitCode: code,
            signal: processSignal,
            stdout,
            stderr
          }
        ));
        return;
      }
      finish(null, { stdout, stderr });
    });
  });
}

function parseJavaMajor(output) {
  const match = output.match(/(?:version\s+["']|openjdk\s+)(\d+)/i);
  return match ? Number(match[1]) : null;
}

function parseGradleVersion(output) {
  const match = output.match(/\bGradle\s+([0-9]+(?:\.[0-9]+){1,3})\b/);
  return match?.[1] ?? null;
}

async function isExecutable(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    await fs.access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function createGradleEnvironment(env) {
  const result = { ...env };
  if (typeof result.LD_PRELOAD === "string") {
    const remaining = result.LD_PRELOAD.split(path.delimiter).filter(
      entry => path.basename(entry) !== "libtermux-exec-ld-preload.so"
    );
    if (remaining.length) result.LD_PRELOAD = remaining.join(path.delimiter);
    else delete result.LD_PRELOAD;
  }
  return result;
}

async function configureAapt2Override(projectDirectory, env) {
  const executable = env.QX_ANDROID_AAPT2;
  if (executable === undefined || executable === "") return null;
  if (typeof executable !== "string" || !path.isAbsolute(executable) ||
      executable.includes("\r") || executable.includes("\n") ||
      !(await isExecutable(executable))) {
    fail("QX_ANDROID_AAPT2_OVERRIDE_INVALID",
      "QX_ANDROID_AAPT2 must point to an absolute executable file");
  }

  const propertiesPath = path.join(projectDirectory, "gradle.properties");
  const properties = await fs.readFile(propertiesPath, "utf8");
  const key = "android.aapt2FromMavenOverride=";
  const setting = key + executable;
  const lines = properties.split(/\r?\n/).filter(
    line => !line.startsWith(key)
  );
  lines.push(setting);
  const updated = lines.join("\n").replace(/\n+$/, "") + "\n";
  await fs.writeFile(propertiesPath, updated, "utf8");
  return executable;
}

async function hasCachedWrapperDistribution(version, env) {
  const gradleHome = env.GRADLE_USER_HOME ||
    path.join(os.homedir(), ".gradle");
  const distributionRoot = path.join(
    gradleHome, "wrapper", "dists", "gradle-" + version + "-bin"
  );
  try {
    const entries = await fs.readdir(distributionRoot, {
      withFileTypes: true
    });
    return entries.some(entry => entry.isDirectory());
  } catch {
    return false;
  }
}

async function resolveGradle(projectDirectory, expectedVersion, {
  platform,
  env,
  gradleExecutable
}) {
  if (platform !== "win32") {
    const wrapperPath = path.join(projectDirectory, "gradlew");
    const wrapperProperties = path.join(
      projectDirectory, "gradle", "wrapper", "gradle-wrapper.properties"
    );
    if (await isExecutable(wrapperPath)) {
      let properties = "";
      try {
        properties = await fs.readFile(wrapperProperties, "utf8");
      } catch {
        properties = "";
      }
      const versionMatch = properties.match(
        /distributionUrl=.*?gradle-([0-9]+(?:\.[0-9]+){1,3})-(?:bin|all)\.zip/
      );
      if (versionMatch?.[1] === expectedVersion &&
          await hasCachedWrapperDistribution(expectedVersion, env)) {
        return { command: wrapperPath, source: "cached-wrapper" };
      }
    }
  }

  return {
    command: gradleExecutable,
    source: "system-gradle"
  };
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  const stream = (await import("node:fs")).createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

export function createAndroidBuildHost({
  workspaceDirectory,
  gradleExecutable = process.env.GRADLE_BIN || "gradle",
  javaExecutable = process.env.JAVA_HOME
    ? path.join(process.env.JAVA_HOME, "bin", "java")
    : "java",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  spawnProcess = spawn,
  platform = process.platform,
  env = process.env
} = {}) {
  if (typeof workspaceDirectory !== "string" ||
      !path.isAbsolute(workspaceDirectory)) {
    fail(
      "QX_ANDROID_WORKSPACE_REQUIRED",
      "workspaceDirectory must be an absolute path controlled by the host"
    );
  }
  if (typeof gradleExecutable !== "string" || !gradleExecutable.trim() ||
      typeof javaExecutable !== "string" || !javaExecutable.trim()) {
    fail("QX_ANDROID_EXECUTABLE_INVALID",
      "Java and Gradle executable names must be non-empty strings");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000) {
    fail("QX_ANDROID_TIMEOUT_INVALID",
      "timeoutMs must be an integer of at least 1000 milliseconds");
  }
  if (typeof spawnProcess !== "function") {
    fail("QX_ANDROID_SPAWN_INVALID",
      "spawnProcess must be a process-spawn function");
  }

  const knownProjects = new Map();
  let workspaceRealPath;

  async function getWorkspace() {
    if (!workspaceRealPath) {
      await fs.mkdir(workspaceDirectory, { recursive: true });
      workspaceRealPath = await fs.realpath(workspaceDirectory);
      const stat = await fs.stat(workspaceRealPath);
      if (!stat.isDirectory()) {
        fail("QX_ANDROID_WORKSPACE_INVALID",
          "Android workspace must be a directory");
      }
    }
    return workspaceRealPath;
  }

  async function writeProject({ projectDigest, androidProject } = {}) {
    if (typeof projectDigest !== "string" ||
        !/^sha256:[a-f0-9]{64}$/.test(projectDigest) ||
        !isRecord(androidProject) ||
        androidProject.format !== "QX_ANDROID_PROJECT_V1" ||
        androidProject.projectDigest !== projectDigest ||
        !isRecord(androidProject.files) ||
        Object.keys(androidProject.files).length === 0) {
      fail("QX_ANDROID_PROJECT_WRITE_INPUT_INVALID",
        "A verified generated Android project is required");
    }

    const workspace = await getWorkspace();
    const directoryName = "android-" + projectDigest.slice(0, 16) +
      "-" + randomUUID();
    const projectDirectory = path.join(workspace, directoryName);
    await fs.mkdir(projectDirectory, { recursive: false });

    const entries = Object.entries(androidProject.files);
    for (const [relativePath, content] of entries) {
      if (!safeRelativePath(relativePath) || typeof content !== "string") {
        fail("QX_ANDROID_PROJECT_PATH_INVALID",
          "Generated Android files must use safe relative paths and text content");
      }

      const destination = path.resolve(
        projectDirectory, ...relativePath.split("/")
      );
      const relative = path.relative(projectDirectory, destination);
      if (!relative || relative.startsWith("..") ||
          path.isAbsolute(relative)) {
        fail("QX_ANDROID_PROJECT_PATH_INVALID",
          "Generated Android file escaped its project directory");
      }

      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, content, {
        encoding: "utf8",
        flag: "wx"
      });
    }

    const realProjectDirectory = await fs.realpath(projectDirectory);
    if (path.dirname(realProjectDirectory) !== workspace) {
      fail("QX_ANDROID_PROJECT_PATH_INVALID",
        "Generated Android project directory escaped the workspace");
    }

    knownProjects.set(realProjectDirectory, projectDigest);
    return Object.freeze({
      projectDirectory: realProjectDirectory,
      fileCount: entries.length
    });
  }

  async function buildApk({
    projectDirectory,
    projectDigest,
    gradleArgs,
    signal
  } = {}) {
    const workspace = await getWorkspace();
    if (typeof projectDirectory !== "string" ||
        !path.isAbsolute(projectDirectory) ||
        knownProjects.get(projectDirectory) !== projectDigest ||
        path.dirname(projectDirectory) !== workspace) {
      fail("QX_ANDROID_PROJECT_DIRECTORY_UNTRUSTED",
        "APK builds are restricted to projects created by this host");
    }

    const expectedArgs = ["--no-daemon", "--stacktrace", "assembleDebug"];
    if (!Array.isArray(gradleArgs) ||
        gradleArgs.length !== expectedArgs.length ||
        gradleArgs.some((value, index) => value !== expectedArgs[index])) {
      fail("QX_ANDROID_GRADLE_ARGS_REJECTED",
        "Only the registered assembleDebug command is allowed");
    }

    const apksignerExecutable = env.QX_ANDROID_APKSIGNER;
    const zipalignExecutable = env.QX_ANDROID_ZIPALIGN;
    const verificationConfigured = Boolean(apksignerExecutable || zipalignExecutable);
    if (verificationConfigured &&
        (typeof apksignerExecutable !== "string" ||
          !path.isAbsolute(apksignerExecutable) ||
          !(await isExecutable(apksignerExecutable)) ||
          typeof zipalignExecutable !== "string" ||
          !path.isAbsolute(zipalignExecutable) ||
          !(await isExecutable(zipalignExecutable)))) {
      fail("QX_ANDROID_APK_VERIFIER_CONFIG_INVALID",
        "APK verification requires executable apksigner and zipalign paths");
    }

    const javaResult = await runProcess(
      spawnProcess, javaExecutable, ["-version"], {
        cwd: projectDirectory,
        env,
        timeoutMs,
        signal
      }
    );
    const javaMajor = parseJavaMajor(javaResult.stdout + "\n" + javaResult.stderr);
    if (javaMajor !== REQUIRED_JAVA_MAJOR) {
      fail("QX_ANDROID_JAVA_VERSION_UNSUPPORTED",
        "Android project requires Java " + REQUIRED_JAVA_MAJOR +
        "; detected " + (javaMajor ?? "unknown"));
    }

    const androidBuild = await fs.readFile(
      path.join(projectDirectory, "app", "build.gradle.kts"), "utf8"
    );
    const versionMatch = androidBuild.match(
      /id\(["']com\.android\.application["']\)\s+version\s+["']([^"']+)["']/
    );
    if (!versionMatch) {
      fail("QX_ANDROID_GRADLE_PLUGIN_VERSION_MISSING",
        "Generated Android Gradle Plugin version could not be verified");
    }
    if (versionMatch[1] !== "9.5.1") {
      fail("QX_ANDROID_GRADLE_PLUGIN_VERSION_UNSUPPORTED",
        "Generated Android Gradle Plugin must be 9.5.1");
    }

    const metadataVersion = "9.9.2";
    const aapt2Override = await configureAapt2Override(projectDirectory, env);
    const gradleEnv = createGradleEnvironment(env);
    const selected = await resolveGradle(
      projectDirectory, metadataVersion, { platform, env, gradleExecutable }
    );
    const versionResult = await runProcess(
      spawnProcess, selected.command, ["--version"], {
        cwd: projectDirectory,
        env: gradleEnv,
        timeoutMs,
        signal
      }
    );
    const gradleVersion = parseGradleVersion(
      versionResult.stdout + "\n" + versionResult.stderr
    );
    if (gradleVersion !== metadataVersion) {
      fail("QX_ANDROID_GRADLE_VERSION_UNSUPPORTED",
        "Android project requires Gradle " + metadataVersion +
        "; detected " + (gradleVersion ?? "unknown"));
    }

    const buildResult = await runProcess(
      spawnProcess,
      selected.command,
      expectedArgs,
      { cwd: projectDirectory, env: gradleEnv, timeoutMs, signal }
    );

    const apkPath = path.join(projectDirectory, APK_RELATIVE_PATH);
    let realApkPath;
    let stat;
    try {
      realApkPath = await fs.realpath(apkPath);
      stat = await fs.stat(realApkPath);
    } catch (error) {
      fail("QX_ANDROID_APK_MISSING",
        "Gradle completed but the expected APK was not created", error);
    }

    const outputRoot = await fs.realpath(
      path.join(projectDirectory, "app", "build", "outputs", "apk", "debug")
    );
    const relativeApk = path.relative(outputRoot, realApkPath);
    if (!stat.isFile() || stat.size <= 0 ||
        relativeApk !== "app-debug.apk") {
      fail("QX_ANDROID_APK_INVALID",
        "APK must be a non-empty app-debug.apk inside the expected build output");
    }

    const apkSha256 = await sha256File(realApkPath);
    if (!/^[a-f0-9]{64}$/.test(apkSha256)) {
      fail("QX_ANDROID_APK_HASH_FAILED",
        "SHA-256 could not be calculated from the APK bytes");
    }

    let apkSignatureVerified = false;
    let apkZipalignVerified = false;
    if (verificationConfigured) {
      await runProcess(
        spawnProcess,
        apksignerExecutable,
        ["verify", "--verbose", "--print-certs", realApkPath],
        { cwd: projectDirectory, env: gradleEnv, timeoutMs, signal }
      );
      apkSignatureVerified = true;
      await runProcess(
        spawnProcess,
        zipalignExecutable,
        ["-c", "-v", "4", realApkPath],
        { cwd: projectDirectory, env: gradleEnv, timeoutMs, signal }
      );
      apkZipalignVerified = true;
    }

    return Object.freeze({
      apkPath: realApkPath,
      apkSize: stat.size,
      apkSha256,
      apkSignatureVerified,
      apkZipalignVerified,
      gradleVersion,
      javaMajor,
      gradleSource: selected.source,
      gradlePluginVersion: versionMatch[1],
      aapt2Override,
      buildOutput: buildResult.stdout.slice(-16000)
    });
  }

  return Object.freeze({ writeProject, buildApk });
}
