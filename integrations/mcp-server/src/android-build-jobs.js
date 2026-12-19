import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertProjectApproved,
  createAndroidBuildRuntime,
  createBuildPlan,
  inspectAndroidToolchain
} from "../../../engine/qx-core/src/index.js";

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JOB_SCHEMA = "QX_ANDROID_BUILD_JOB_V1";
const MAX_JOB_BYTES = 512 * 1024;
const MAX_STATUS_BYTES = 256 * 1024;
const WORKER_SCRIPT = fileURLToPath(new URL("./android-build-worker.js", import.meta.url));

function fail(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  throw error;
}

function safeJson(value) {
  return JSON.stringify(value);
}

async function ensurePrivateDirectory(directory) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    fail("QX_ANDROID_JOB_STORE_UNSAFE", "Android build job storage must be a real directory");
  }
  await fs.chmod(directory, 0o700);
  return fs.realpath(directory);
}

async function writeExclusive(filePath, content, maximumBytes) {
  const bytes = Buffer.from(safeJson(content), "utf8");
  if (bytes.length > maximumBytes) {
    fail("QX_ANDROID_JOB_DATA_TOO_LARGE", "Android build job data exceeds its storage limit");
  }
  const handle = await fs.open(filePath, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function readPrivateJson(filePath, maximumBytes, code) {
  let before;
  try { before = await fs.lstat(filePath); }
  catch (error) {
    fail(code, "Android build job record is unavailable", error);
  }
  if (!before.isFile() || before.isSymbolicLink() || before.size > maximumBytes) {
    fail(code, "Android build job record is not a bounded regular file");
  }
  let handle;
  try {
    handle = await fs.open(filePath, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
    const opened = await handle.stat();
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
        opened.size > maximumBytes) {
      fail(code, "Android build job record changed while opening");
    }
    const bytes = await handle.readFile();
    if (bytes.length !== opened.size || bytes.length > maximumBytes) {
      fail(code, "Android build job record changed while reading");
    }
    try { return JSON.parse(bytes.toString("utf8")); }
    catch (error) { fail(code, "Android build job record contains invalid JSON", error); }
  } finally {
    await handle?.close();
  }
}

export async function writeAndroidBuildJobStatus(jobDirectory, status) {
  if (typeof jobDirectory !== "string" || !path.isAbsolute(jobDirectory) ||
      !JOB_ID_PATTERN.test(path.basename(jobDirectory)) ||
      !status || status.schemaVersion !== JOB_SCHEMA ||
      status.jobId !== path.basename(jobDirectory) ||
      typeof status.projectId !== "string") {
    fail("QX_ANDROID_JOB_STATUS_INVALID", "Android build job status input is invalid");
  }
  const temporary = path.join(jobDirectory, ".status-" + randomUUID() + ".tmp");
  const destination = path.join(jobDirectory, "status.json");
  const bytes = Buffer.from(safeJson(status), "utf8");
  if (bytes.length > MAX_STATUS_BYTES) {
    fail("QX_ANDROID_JOB_STATUS_TOO_LARGE", "Android build job status exceeds its size limit");
  }
  const handle = await fs.open(temporary, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.rename(temporary, destination);
  } catch (error) {
    await fs.unlink(temporary).catch(() => {});
    throw error;
  }
  return status;
}

async function readJobInput(jobDirectory) {
  if (typeof jobDirectory !== "string" || !path.isAbsolute(jobDirectory) ||
      !JOB_ID_PATTERN.test(path.basename(jobDirectory))) {
    fail("QX_ANDROID_JOB_ID_INVALID", "Android build job directory is invalid");
  }
  const directory = await fs.lstat(jobDirectory);
  if (!directory.isDirectory() || directory.isSymbolicLink()) {
    fail("QX_ANDROID_JOB_STORE_UNSAFE", "Android build job directory must be a real directory");
  }
  const job = await readPrivateJson(path.join(jobDirectory, "job.json"),
    MAX_JOB_BYTES, "QX_ANDROID_JOB_INPUT_INVALID");
  if (!job || job.schemaVersion !== JOB_SCHEMA ||
      job.jobId !== path.basename(jobDirectory) ||
      typeof job.projectId !== "string" || !job.project ||
      job.project.projectId !== job.projectId ||
      job.projectDigest !== job.project.digest) {
    fail("QX_ANDROID_JOB_INPUT_INVALID", "Android build job input does not match its directory");
  }
  assertProjectApproved(job.project, { expectedDigest: job.projectDigest });
  if (job.project.target !== "android") {
    fail("QX_ANDROID_BUILD_TARGET_UNSUPPORTED", "Only approved Android projects can be built by this provider");
  }
  return job;
}

function toolchainCheck(report, name) {
  return report.checks.find(item => item.name === name && item.status === "available");
}

function buildEnvironment(report, env) {
  const sdk = toolchainCheck(report, "android-sdk")?.detected;
  const java = toolchainCheck(report, "java")?.detected;
  const gradle = toolchainCheck(report, "gradle")?.detected;
  const buildTools = toolchainCheck(report, "android-build-tools")?.detected;
  if (typeof sdk !== "string" || !java?.path || !gradle?.path || !buildTools?.path) {
    fail("QX_ANDROID_TOOLCHAIN_REPORT_INCOMPLETE",
      "Android toolchain report is missing required executable paths");
  }
  const nextEnv = { ...env };
  nextEnv.ANDROID_HOME = sdk;
  nextEnv.ANDROID_SDK_ROOT = sdk;
  nextEnv.GRADLE_BIN = gradle.path;
  nextEnv.JAVA_HOME = path.dirname(path.dirname(java.path));
  nextEnv.QX_ANDROID_AAPT2 = path.join(buildTools.path, "aapt2");
  nextEnv.QX_ANDROID_APKSIGNER = path.join(buildTools.path, "apksigner");
  nextEnv.QX_ANDROID_ZIPALIGN = path.join(buildTools.path, "zipalign");
  nextEnv.PATH = [buildTools.path, env.PATH ?? ""].filter(Boolean).join(path.delimiter);
  return Object.freeze({
    env: nextEnv,
    javaExecutable: java.path,
    gradleExecutable: gradle.path
  });
}

/**
 * Executes one previously queued Debug APK job. Exported for isolated tests;
 * the detached worker calls it with the production defaults.
 */
export async function executeAndroidBuildJob({
  jobDirectory,
  probe = inspectAndroidToolchain,
  runtimeFactory = createAndroidBuildRuntime,
  env = process.env
} = {}) {
  const job = await readJobInput(jobDirectory);
  const startedAt = new Date().toISOString();
  const statusBase = {
    schemaVersion: JOB_SCHEMA,
    jobId: job.jobId,
    projectId: job.projectId,
    projectDigest: job.projectDigest,
    createdAt: job.createdAt,
    startedAt
  };
  try {
    await writeAndroidBuildJobStatus(jobDirectory, {
      ...statusBase,
      status: "preparing",
      message: "Checking the local Termux Android toolchain"
    });
    const report = await probe({ env });
    if (!report?.ready) {
      const missing = (report?.checks ?? [])
        .filter(item => item.required && item.status !== "available")
        .map(item => ({ name: item.name, status: item.status, reason: item.reason }));
      fail("QX_ANDROID_TOOLCHAIN_NOT_READY",
        "The local Termux Android toolchain is missing or incompatible: " +
        JSON.stringify(missing));
    }
    const tools = buildEnvironment(report, env);
    const workspaceDirectory = path.join(
      path.dirname(path.dirname(jobDirectory)),
      "android-builds"
    );
    const runtime = runtimeFactory({
      workspaceDirectory,
      env: tools.env,
      javaExecutable: tools.javaExecutable,
      gradleExecutable: tools.gradleExecutable
    });
    const buildPlan = createBuildPlan(job.project, {
      expectedProjectDigest: job.projectDigest,
      externalInputs: ["approved-manifest"],
      tasks: [{
        id: "android-build",
        dependsOn: [],
        inputs: ["approved-manifest"],
        outputs: ["android-apk"]
      }]
    });
    await writeAndroidBuildJobStatus(jobDirectory, {
      ...statusBase,
      status: "building",
      message: "QX Android Build Host is generating and building the Debug APK"
    });
    const result = await runtime.run({
      project: job.project,
      buildPlan
    });
    if (result?.status !== "completed" ||
        result.target !== "android" ||
        !Array.isArray(result.completedPhases) ||
        result.completedPhases.join(",") !== "compile,build,run,package,version") {
      fail("QX_ANDROID_BUILD_INCOMPLETE", "QX Android Build Host did not complete all required phases");
    }
    await writeAndroidBuildJobStatus(jobDirectory, {
      ...statusBase,
      status: "verifying",
      message: "Checking the generated APK result"
    });
    const artifact = result.results?.package;
    if (artifact?.status !== "ready" ||
        typeof artifact.apkPath !== "string" ||
        !/^[a-f0-9]{64}$/.test(artifact.apkSha256 ?? "") ||
        !Number.isSafeInteger(artifact.apkSize) || artifact.apkSize <= 0 ||
        artifact.apkSignatureVerified !== true || artifact.apkZipalignVerified !== true) {
      fail("QX_ANDROID_APK_VERIFICATION_FAILED",
        "Android Build Host did not return a verified APK artifact");
    }
    const succeeded = {
      ...statusBase,
      status: "succeeded",
      message: "Debug APK built and hashed successfully",
      completedAt: new Date().toISOString(),
      completedPhases: result.completedPhases,
      artifact: {
        path: artifact.apkPath,
        size: artifact.apkSize,
        sha256: artifact.apkSha256,
        signatureVerified: artifact.apkSignatureVerified,
        zipalignVerified: artifact.apkZipalignVerified,
        packageDigest: artifact.packageDigest,
        gradleVersion: artifact.gradleVersion,
        javaMajor: artifact.javaMajor,
        gradleSource: artifact.gradleSource
      }
    };
    await writeAndroidBuildJobStatus(jobDirectory, succeeded);
    return succeeded;
  } catch (error) {
    const failed = {
      ...statusBase,
      status: "failed",
      message: typeof error?.message === "string"
        ? error.message.slice(0, 1200) : "Android Debug APK build failed",
      errorCode: typeof error?.code === "string" ? error.code : "QX_ANDROID_BUILD_FAILED",
      completedAt: new Date().toISOString()
    };
    await writeAndroidBuildJobStatus(jobDirectory, failed);
    return failed;
  }
}

export function createAndroidBuildJobStore({
  jobRoot = path.join(homedir(), ".local", "share", "ali-qx", "android-build-jobs"),
  workerScriptPath = WORKER_SCRIPT,
  spawnProcess = spawn,
  env = process.env
} = {}) {
  if (typeof jobRoot !== "string" || !path.isAbsolute(jobRoot) ||
      typeof workerScriptPath !== "string" || !path.isAbsolute(workerScriptPath) ||
      typeof spawnProcess !== "function" || !env || typeof env !== "object") {
    throw new TypeError("Invalid Android build job store configuration");
  }

  let rootPromise;
  async function getRoot() {
    if (!rootPromise) rootPromise = ensurePrivateDirectory(jobRoot);
    return rootPromise;
  }

  async function getExistingRoot() {
    let info;
    try {
      info = await fs.lstat(jobRoot);
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
    if (!info.isDirectory() || info.isSymbolicLink()) {
      fail("QX_ANDROID_JOB_STORE_UNSAFE", "Android build job storage must be a real directory");
    }
    const canonical = await fs.realpath(jobRoot);
    if (canonical !== path.resolve(jobRoot)) {
      fail("QX_ANDROID_JOB_STORE_UNSAFE", "Android build job storage must not resolve through a symbolic link");
    }
    return canonical;
  }

  return Object.freeze({
    async start({ project, expectedProjectDigest } = {}) {
      assertProjectApproved(project, { expectedDigest: expectedProjectDigest });
      if (project.target !== "android") {
        fail("QX_ANDROID_BUILD_TARGET_UNSUPPORTED", "Only approved Android projects can be built by this provider");
      }
      const root = await getRoot();
      const entries = await fs.readdir(root, { withFileTypes: true });
      const active = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || !JOB_ID_PATTERN.test(entry.name)) continue;
        try {
          const status = await readPrivateJson(path.join(root, entry.name, "status.json"),
            MAX_STATUS_BYTES, "QX_ANDROID_JOB_STATUS_INVALID");
          if (status.status === "queued" || status.status === "preparing" ||
              status.status === "building" || status.status === "verifying") {
            active.push(status);
          }
        } catch {
          // A malformed or interrupted record is not treated as an active job.
        }
      }
      if (active.some(item => item.projectId === project.projectId)) {
        fail("QX_ANDROID_BUILD_ALREADY_ACTIVE",
          "An Android Debug APK build is already active for this project");
      }
      if (active.length >= 3) {
        fail("QX_ANDROID_BUILD_CONCURRENCY_LIMIT",
          "The Termux provider already has three active Android builds");
      }

      const jobId = randomUUID();
      const jobDirectory = path.join(root, jobId);
      await fs.mkdir(jobDirectory, { recursive: false, mode: 0o700 });
      const createdAt = new Date().toISOString();
      const job = {
        schemaVersion: JOB_SCHEMA,
        jobId,
        projectId: project.projectId,
        projectDigest: project.digest,
        createdAt,
        project
      };
      await writeExclusive(path.join(jobDirectory, "job.json"), job, MAX_JOB_BYTES);
      const initial = {
        schemaVersion: JOB_SCHEMA,
        jobId,
        projectId: project.projectId,
        projectDigest: project.digest,
        createdAt,
        status: "queued",
        message: "Android Debug APK build queued"
      };
      await writeAndroidBuildJobStatus(jobDirectory, initial);

      let child;
      try {
        child = spawnProcess(process.execPath, [workerScriptPath, jobDirectory], {
          cwd: root,
          env,
          detached: true,
          shell: false,
          windowsHide: true,
          stdio: "ignore"
        });
        await new Promise((resolve, reject) => {
          child.once("spawn", resolve);
          child.once("error", reject);
        });
        child.unref();
      } catch (error) {
        const failed = {
          ...initial,
          status: "failed",
          errorCode: "QX_ANDROID_WORKER_START_FAILED",
          message: "Could not start the detached Android build worker",
          completedAt: new Date().toISOString()
        };
        await writeAndroidBuildJobStatus(jobDirectory, failed);
        fail("QX_ANDROID_WORKER_START_FAILED",
          "Could not start the detached Android build worker", error);
      }
      return Object.freeze({
        jobId,
        projectId: project.projectId,
        projectDigest: project.digest,
        status: "queued",
        createdAt
      });
    },

    async get({ jobId, projectId } = {}) {
      if (typeof jobId !== "string" || !JOB_ID_PATTERN.test(jobId) ||
          typeof projectId !== "string" || !projectId.trim() || projectId.length > 128) {
        fail("QX_ANDROID_JOB_ID_INVALID", "A valid job ID and project ID are required");
      }
      const root = await getExistingRoot();
      if (!root) fail("QX_ANDROID_JOB_NOT_FOUND", "Android build job storage does not exist");
      const jobDirectory = path.join(root, jobId);
      let directory;
      try { directory = await fs.lstat(jobDirectory); }
      catch (error) {
        fail("QX_ANDROID_JOB_NOT_FOUND", "Android build job is unavailable", error);
      }
      if (!directory.isDirectory() || directory.isSymbolicLink()) {
        fail("QX_ANDROID_JOB_NOT_FOUND", "Android build job directory is invalid");
      }
      const job = await readPrivateJson(path.join(jobDirectory, "job.json"),
        MAX_JOB_BYTES, "QX_ANDROID_JOB_NOT_FOUND");
      if (job.jobId !== jobId || job.projectId !== projectId) {
        fail("QX_ANDROID_JOB_NOT_FOUND", "Android build job does not belong to this project");
      }
      const status = await readPrivateJson(path.join(jobDirectory, "status.json"),
        MAX_STATUS_BYTES, "QX_ANDROID_JOB_STATUS_INVALID");
      if (status.jobId !== jobId || status.projectId !== projectId) {
        fail("QX_ANDROID_JOB_STATUS_INVALID", "Android build job status does not match its input");
      }
      return Object.freeze(status);
    },

    async getArtifactPath({ jobId, projectId } = {}) {
      const status = await this.get({ jobId, projectId });
      if (!/^sha256:[a-f0-9]{64}$/.test(status.projectDigest ?? "")) {
        fail("QX_ANDROID_JOB_STATUS_INVALID", "Android build job project digest is invalid");
      }
      const artifact = status.artifact;
      const expectedPackageDigest = artifact && /^[a-f0-9]{64}$/.test(artifact.sha256 ?? "")
        ? createHash("sha256").update(JSON.stringify({
            projectDigest: status.projectDigest, apkSha256: artifact.sha256
          })).digest("hex")
        : null;
      if (status.status !== "succeeded" || !artifact ||
          typeof artifact.path !== "string" || !path.isAbsolute(artifact.path) ||
          !Number.isSafeInteger(artifact.size) || artifact.size < 1 ||
          artifact.size > 150 * 1024 * 1024 ||
          !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? "") ||
          !/^[a-f0-9]{64}$/.test(artifact.packageDigest ?? "") ||
          artifact.packageDigest !== expectedPackageDigest ||
          artifact.signatureVerified !== true || artifact.zipalignVerified !== true) {
        fail("QX_ANDROID_ARTIFACT_NOT_VERIFIED", "Build job does not contain a verified APK artifact");
      }

      const root = await getExistingRoot();
      if (!root) fail("QX_ANDROID_JOB_NOT_FOUND", "Android build job storage does not exist");
      const jobRecord = await readPrivateJson(path.join(root, jobId, "job.json"),
        MAX_JOB_BYTES, "QX_ANDROID_JOB_NOT_FOUND");
      if (jobRecord.projectDigest !== status.projectDigest) {
        fail("QX_ANDROID_JOB_STATUS_INVALID", "Android build job and status project digests differ");
      }
      const workspaceRoot = path.join(path.dirname(root), "android-builds");
      let workspaceInfo;
      try { workspaceInfo = await fs.lstat(workspaceRoot); }
      catch (error) {
        fail("QX_ANDROID_ARTIFACT_PATH_UNSAFE", "Android build workspace is unavailable", error);
      }
      if (!workspaceInfo.isDirectory() || workspaceInfo.isSymbolicLink()) {
        fail("QX_ANDROID_ARTIFACT_PATH_UNSAFE", "Android build workspace must be a real directory");
      }
      const canonicalWorkspace = await fs.realpath(workspaceRoot);
      if (canonicalWorkspace !== path.resolve(workspaceRoot)) {
        fail("QX_ANDROID_ARTIFACT_PATH_UNSAFE", "Android build workspace must not resolve through a symbolic link");
      }

      let artifactInfo;
      let canonicalArtifact;
      try {
        artifactInfo = await fs.lstat(artifact.path);
        canonicalArtifact = await fs.realpath(artifact.path);
      } catch (error) {
        fail("QX_ANDROID_ARTIFACT_NOT_FOUND", "Verified APK file is missing", error);
      }
      if (!artifactInfo.isFile() || artifactInfo.isSymbolicLink() ||
          canonicalArtifact !== path.resolve(artifact.path) ||
          artifactInfo.size !== artifact.size) {
        fail("QX_ANDROID_ARTIFACT_PATH_UNSAFE",
          "APK must be a regular file with the exact recorded size and no symbolic-link path");
      }

      const relative = path.relative(canonicalWorkspace, canonicalArtifact);
      const segments = relative.split(path.sep);
      const expectedPrefix = "android-" + status.projectDigest.slice(0, 16) + "-";
      const expectedSuffix = ["app", "build", "outputs", "apk", "debug", "app-debug.apk"];
      if (path.isAbsolute(relative) || relative.startsWith(".." + path.sep) ||
          segments.length !== 1 + expectedSuffix.length ||
          !segments[0].startsWith(expectedPrefix) ||
          !JOB_ID_PATTERN.test(segments[0].slice(expectedPrefix.length)) ||
          segments.slice(1).join(path.sep) !== expectedSuffix.join(path.sep)) {
        fail("QX_ANDROID_ARTIFACT_PATH_UNSAFE",
          "APK path is outside the exact Android Build Host output directory for this project digest");
      }
      const projectDirectory = path.join(canonicalWorkspace, segments[0]);
      const projectInfo = await fs.lstat(projectDirectory);
      if (!projectInfo.isDirectory() || projectInfo.isSymbolicLink()) {
        fail("QX_ANDROID_ARTIFACT_PATH_UNSAFE", "Generated Android project directory is invalid");
      }
      return canonicalArtifact;
    },

    async getLatest({ projectId } = {}) {
      if (typeof projectId !== "string" || !projectId.trim() || projectId.length > 128) {
        fail("QX_ANDROID_JOB_ID_INVALID", "A valid project ID is required");
      }
      const root = await getExistingRoot();
      if (!root) return null;
      const entries = await fs.readdir(root, { withFileTypes: true });
      if (entries.length > 1000) {
        fail("QX_ANDROID_JOB_STORE_LIMIT", "Android build job history exceeds the scan limit");
      }
      const matches = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || !JOB_ID_PATTERN.test(entry.name)) continue;
        const directory = path.join(root, entry.name);
        try {
          const info = await fs.lstat(directory);
          if (!info.isDirectory() || info.isSymbolicLink()) continue;
          const job = await readPrivateJson(path.join(directory, "job.json"),
            MAX_JOB_BYTES, "QX_ANDROID_JOB_INPUT_INVALID");
          if (job.jobId !== entry.name || job.projectId !== projectId) continue;
          const status = await readPrivateJson(path.join(directory, "status.json"),
            MAX_STATUS_BYTES, "QX_ANDROID_JOB_STATUS_INVALID");
          if (status.jobId === entry.name && status.projectId === projectId) {
            matches.push(status);
          }
        } catch {
          // Ignore unrelated or interrupted records; never follow their paths.
        }
      }
      matches.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return matches.length ? Object.freeze(matches[0]) : null;
    }
  });
}
