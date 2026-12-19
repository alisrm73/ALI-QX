import { createHash } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { chmod, lstat, mkdir, open, readdir, realpath, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { approveProjectDraft, assertProjectApproved, inspectAndroidToolchain as inspectAndroidToolchainCore, openProjectWorkspaceBridge } from "../../../engine/qx-core/src/index.js";
import { createTermuxSmartTestContext } from "./termux-smart-test-context.js";
import { createAndroidBuildJobStore } from "./android-build-jobs.js";

const RECORD_SCHEMA_VERSION = "1.0.0";
const MAX_RECORD_BYTES = 256 * 1024;
const MAX_PROJECTS = 200;
const RECORD_PATTERN = /^[a-f0-9]{64}\.json$/;
const TEMP_PATTERN = /^\.[a-f0-9]{64}\.[0-9a-f-]{36}\.tmp$/;
const STALE_TEMP_AGE_MS = 60 * 60 * 1000;
const REGISTRATION_LOCK_NAME = ".registration.lock";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw Object.assign(new Error("Termux provider operation was cancelled"), {
      code: signal.reason?.code === "QX_MCP_REQUEST_DEADLINE_EXCEEDED"
        ? "QX_MCP_REQUEST_DEADLINE_EXCEEDED" : "QX_MCP_REQUEST_CANCELLED"
    });
  }
}

function resolveRegistryRoot(value) {
  if (typeof value !== "string" || value.length === 0 || !path.isAbsolute(value)) {
    fail("QX_TERMUX_REGISTRY_PATH_INVALID", "registryRoot must be an absolute directory path");
  }
  return path.normalize(value);
}

async function assertRegistryDirectory(registryRoot) {
  const info = await lstat(registryRoot);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    fail("QX_TERMUX_REGISTRY_UNSAFE", "Registry root must be a real directory, not a symbolic link");
  }
  return realpath(registryRoot);
}

function recordName(projectId) {
  return createHash("sha256").update(projectId, "utf8").digest("hex") + ".json";
}

function validateApprovedProject(project) {
  assertProjectApproved(project, { expectedDigest: project?.digest });
  if (typeof project.projectId !== "string" || project.projectId.length < 1 ||
      project.projectId.length > 128 || typeof project.title !== "string" ||
      project.title.length > 120) {
    fail("QX_TERMUX_PROJECT_INVALID", "Approved project metadata is malformed");
  }
  return project;
}

async function cleanStaleTemporaryRecords(registryRoot, signal) {
  throwIfAborted(signal);
  const entries = await readdir(registryRoot, { withFileTypes: true });
  const now = Date.now();
  for (const entry of entries) {
    throwIfAborted(signal);
    if (!TEMP_PATTERN.test(entry.name)) continue;
    if (entry.isSymbolicLink() || !entry.isFile()) {
      fail("QX_TERMUX_REGISTRY_UNSAFE", "Temporary registry entries must be regular files");
    }
    const filePath = path.join(registryRoot, entry.name);
    const info = await lstat(filePath);
    if (!info.isFile() || info.isSymbolicLink()) {
      fail("QX_TERMUX_REGISTRY_UNSAFE", "Temporary registry entries must be regular files");
    }
    if (now - info.mtimeMs >= STALE_TEMP_AGE_MS) await unlink(filePath);
  }
}
async function acquireRegistrationLock(registryRoot) {
  const lockPath = path.join(registryRoot, REGISTRATION_LOCK_NAME);
  try {
    await mkdir(lockPath, { mode: 0o700 });
  } catch (error) {
    if (error.code === "EEXIST") {
      fail("QX_TERMUX_REGISTRATION_BUSY",
        "Another project registration is in progress or a stale registration lock needs manual inspection");
    }
    throw error;
  }
  return async () => rmdir(lockPath);
}

async function readRecord(registryRoot, fileName, { signal } = {}) {
  throwIfAborted(signal);
  if (!RECORD_PATTERN.test(fileName)) {
    fail("QX_TERMUX_RECORD_INVALID", "Registry contains an unexpected record filename");
  }
  const filePath = path.join(registryRoot, fileName);
  const before = await lstat(filePath);
  if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_RECORD_BYTES) {
    fail("QX_TERMUX_RECORD_UNSAFE", "Registry records must be bounded regular files");
  }
  let handle;
  try {
    handle = await open(filePath, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
    const opened = await handle.stat();
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
        opened.size > MAX_RECORD_BYTES) {
      fail("QX_TERMUX_RECORD_CHANGED", "Registry record changed while it was being opened");
    }
    throwIfAborted(signal);
    const bytes = await handle.readFile();
    throwIfAborted(signal);
    const after = await handle.stat();
    if (bytes.length !== after.size || bytes.length > MAX_RECORD_BYTES) {
      fail("QX_TERMUX_RECORD_CHANGED", "Registry record changed while it was being read");
    }
    let record;
    try {
      record = JSON.parse(bytes.toString("utf8"));
    } catch {
      fail("QX_TERMUX_RECORD_INVALID", "Registry record contains invalid JSON");
    }
    if (!record || Object.getPrototypeOf(record) !== Object.prototype ||
        record.schemaVersion !== RECORD_SCHEMA_VERSION ||
        !Object.hasOwn(record, "project") ||
        Object.keys(record).some(key => !["schemaVersion", "project"].includes(key))) {
      fail("QX_TERMUX_RECORD_INVALID", "Registry record schema is not supported");
    }
    const project = validateApprovedProject(record.project);
    if (recordName(project.projectId) !== fileName) {
      fail("QX_TERMUX_RECORD_MISMATCH", "Registry filename does not match the stored project ID");
    }
    return project;
  } finally {
    await handle?.close();
  }
}

/**
 * Stores an already-approved QX project manifest. This preserves QX's current
 * approval model and digest checks; it is not a cryptographic proof of who
 * approved the project. The caller must be a trusted local host.
 */
export async function registerApprovedTermuxProject({ registryRoot, project } = {}) {
  const configuredRoot = resolveRegistryRoot(registryRoot);
  validateApprovedProject(project);
  await mkdir(configuredRoot, { recursive: true, mode: 0o700 });
  const rootInfo = await lstat(configuredRoot);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
    fail("QX_TERMUX_REGISTRY_UNSAFE", "Registry root must be a real directory, not a symbolic link");
  }
  await chmod(configuredRoot, 0o700);
  const root = await realpath(configuredRoot);
  const releaseLock = await acquireRegistrationLock(root);
  try {
    await cleanStaleTemporaryRecords(root);
    const entries = await readdir(root, { withFileTypes: true });
    const recordCount = entries.filter(entry => RECORD_PATTERN.test(entry.name)).length;
    if (recordCount >= MAX_PROJECTS) {
      fail("QX_TERMUX_REGISTRY_LIMIT", "Registry cannot contain more than 200 projects");
    }

    const fileName = recordName(project.projectId);
    const target = path.join(root, fileName);
    try {
      await lstat(target);
      fail("QX_TERMUX_RECORD_EXISTS", "Project is already registered; existing records are never overwritten");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    const record = JSON.stringify({ schemaVersion: RECORD_SCHEMA_VERSION, project });
    const bytes = Buffer.from(record, "utf8");
    if (bytes.length > MAX_RECORD_BYTES) {
      fail("QX_TERMUX_RECORD_TOO_LARGE", "Approved project record exceeds the 256 KiB limit");
    }

    // Create the destination with O_EXCL ("wx") so an existing record can
    // never be replaced. Android/Termux storage may reject hard links, so the
    // record is written through this exclusively-created file handle instead.
    let handle;
    let createdInfo;
    try {
      handle = await open(target, "wx", 0o600);
      createdInfo = await handle.stat();
      await handle.writeFile(bytes);
      await handle.sync();
      await handle.close();
      handle = null;
      return Object.freeze({
        projectId: project.projectId,
        projectDigest: project.digest,
        recordName: fileName
      });
    } catch (error) {
      await handle?.close().catch(() => {});
      // Remove only the exact file this invocation created. If the process is
      // interrupted before cleanup, the incomplete record remains fail-closed
      // and cannot be overwritten by a later registration attempt.
      if (createdInfo) {
        try {
          const current = await lstat(target);
          if (current.isFile() && current.dev === createdInfo.dev &&
              current.ino === createdInfo.ino) {
            await unlink(target);
          }
        } catch (cleanupError) {
          if (cleanupError.code !== "ENOENT") throw cleanupError;
        }
      }
      throw error;
    }
  } finally {
    await releaseLock();
  }
}
/**
 * Runs the existing QX review-to-approval transition only after a trusted
 * local host explicitly confirms the exact reviewed project digest, then
 * registers that approved immutable project in the Termux registry.
 *
 * The host callback must present the supplied project details to the user
 * and return { approved: true } only after an explicit human action.
 */
export async function approveAndRegisterTermuxProject({
  registryRoot,
  project,
  approvedDigest,
  approvalHost
} = {}) {
  if (typeof approvalHost !== "function") {
    fail("QX_TERMUX_APPROVAL_HOST_REQUIRED",
      "A trusted host callback is required to obtain explicit project approval");
  }

  const configuredRoot = resolveRegistryRoot(registryRoot);

  // QX Core validates the review state and exact digest before the host is
  // asked to approve anything. This operation is pure and does not persist.
  // Preflight the QX transition without persisting or exposing an approved
  // status to the host before the human decision has been made.
  approveProjectDraft(project, { approvedDigest });

  const decision = await approvalHost(Object.freeze({
    action: "approve_qx_project",
    project,
    projectId: project.projectId,
    projectTitle: project.title,
    projectDigest: project.digest,
    approvedDigest,
    revision: project.revision,
    target: project.target
  }));

  if (!decision || Object.getPrototypeOf(decision) !== Object.prototype ||
      decision.approved !== true) {
    return Object.freeze({
      status: "approval_declined",
      registered: false,
      projectId: project.projectId,
      projectDigest: project.digest
    });
  }

  const approved = approveProjectDraft(project, { approvedDigest });
  const registration = await registerApprovedTermuxProject({
    registryRoot: configuredRoot,
    project: approved
  });
  return Object.freeze({
    status: "registered",
    registered: true,
    ...registration
  });
}

export function createTermuxProjectProvider({ registryRoot, workspaceBridge = null, jobRoot, workerScriptPath, spawnProcess, env } = {}) {
  const configuredRoot = resolveRegistryRoot(registryRoot);
  const androidBuildJobs = createAndroidBuildJobStore({
    ...(jobRoot ? { jobRoot } : {}),
    ...(workerScriptPath ? { workerScriptPath } : {}),
    ...(spawnProcess ? { spawnProcess } : {}),
    ...(env ? { env } : {})
  });
  return Object.freeze({
    id: "termux-local",
    name: "Termux local approved-project registry",
    capabilities: Object.freeze([
      "project.list", "project.open", "android.toolchain.inspect",
      "android.build.debug.start", "android.build.debug.status", "test.run",
      ...(workspaceBridge ? ["workspace.write", "android.build.debug.transfer"] : [])
    ]),
    async createSmartTestContext(project, { signal } = {}) {
      throwIfAborted(signal);
      validateApprovedProject(project);
      const context = createTermuxSmartTestContext(project);
      throwIfAborted(signal);
      return context;
    },
    async inspectAndroidToolchain({ requireNdk = false, signal } = {}) {
      throwIfAborted(signal);
      const report = await inspectAndroidToolchainCore({ requireNdk, signal });
      throwIfAborted(signal);
      return report;
    },
    async startAndroidBuild({ project, expectedProjectDigest, signal } = {}) {
      throwIfAborted(signal);
      assertProjectApproved(project, { expectedDigest: expectedProjectDigest });
      if (project.target !== "android") {
        fail("QX_ANDROID_BUILD_TARGET_UNSUPPORTED",
          "Only approved Android projects can be built by this provider");
      }
      return androidBuildJobs.start({ project, expectedProjectDigest });
    },
    async getAndroidBuildJob({ jobId, projectId, signal } = {}) {
      throwIfAborted(signal);
      return androidBuildJobs.get({ jobId, projectId });
    },
    async transferAndroidBuildArtifact({
      project, expectedProjectDigest, jobId, expectedArtifactSha256, expectedArtifactSize, signal
    } = {}) {
      throwIfAborted(signal);
      if (!workspaceBridge || typeof workspaceBridge.sendBuildArtifact !== "function") {
        fail("QX_ANDROID_ARTIFACT_TRANSPORT_UNAVAILABLE",
          "The private Android artifact transfer bridge is not available");
      }
      assertProjectApproved(project, { expectedDigest: expectedProjectDigest });
      if (project.target !== "android") {
        fail("QX_ANDROID_BUILD_TARGET_UNSUPPORTED",
          "Only approved Android projects can receive an APK artifact");
      }
      const status = await androidBuildJobs.get({ jobId, projectId: project.projectId });
      throwIfAborted(signal);
      const artifact = status?.artifact;
      if (status?.status !== "succeeded" || status.projectId !== project.projectId ||
          status.projectDigest !== expectedProjectDigest ||
          !artifact || typeof artifact.path !== "string" ||
          !Number.isSafeInteger(artifact.size) || artifact.size < 1 ||
          artifact.size > 150 * 1024 * 1024 ||
          !/^[0-9a-f]{64}$/.test(artifact.sha256 ?? "") ||
          artifact.signatureVerified !== true || artifact.zipalignVerified !== true ||
          artifact.sha256 !== expectedArtifactSha256 ||
          artifact.size !== expectedArtifactSize) {
        fail("QX_ANDROID_ARTIFACT_NOT_VERIFIED",
          "The build job has no verified APK matching the exact project, size, and SHA-256 supplied by the app");
      }
      const artifactPath = await androidBuildJobs.getArtifactPath({
        jobId, projectId: project.projectId
      });
      throwIfAborted(signal);
      return workspaceBridge.sendBuildArtifact(artifactPath, {
        jobId,
        projectId: project.projectId,
        projectDigest: expectedProjectDigest,
        sizeBytes: artifact.size,
        sha256: artifact.sha256,
        signatureVerified: artifact.signatureVerified,
        zipalignVerified: artifact.zipalignVerified
      }, { signal });
    },
    async getLatestAndroidBuildJob({ projectId, signal } = {}) {
      throwIfAborted(signal);
      return androidBuildJobs.getLatest({ projectId });
    },
    async listProjects({ signal } = {}) {
      throwIfAborted(signal);
      if (workspaceBridge) {
        const response = await workspaceBridge.listProjects({ signal });
        throwIfAborted(signal);
        if (!Array.isArray(response?.projects)) {
          fail("QX_TERMUX_WORKSPACE_RESPONSE_INVALID",
            "QX Studio did not return a valid local project list");
        }
        const approvedProjects = [];
        for (const item of response.projects) {
          throwIfAborted(signal);
          if (!item || typeof item.id !== "string" ||
              typeof item.name !== "string") {
            fail("QX_TERMUX_WORKSPACE_RESPONSE_INVALID",
              "QX Studio returned malformed project metadata");
          }
          let snapshot;
          try {
            snapshot = await workspaceBridge.read(item.id, ".qx-project.json", { signal });
          } catch (error) {
            if (error?.code === "file_not_found_or_unreadable") continue;
            throw error;
          }
          let project;
          try {
            project = JSON.parse(snapshot.content);
          } catch {
            fail("QX_TERMUX_PROJECT_INVALID",
              "Stored QX Studio project manifest contains invalid JSON");
          }
          if (project?.status !== "approved") continue;
          validateApprovedProject(project);
          if (project.projectId !== item.id || project.title !== item.name) {
            fail("QX_TERMUX_WORKSPACE_PROJECT_MISMATCH",
              "Stored QX manifest does not match its QX Studio project");
          }
          approvedProjects.push({ projectId: project.projectId, title: project.title });
        }
        return approvedProjects;
      }

      let root;
      try {
        root = await assertRegistryDirectory(configuredRoot);
      } catch (error) {
        if (error?.code === "ENOENT") return [];
        throw error;
      }
      throwIfAborted(signal);
      await cleanStaleTemporaryRecords(root, signal);
      const entries = await readdir(root, { withFileTypes: true });
      throwIfAborted(signal);
      const names = entries.filter(entry => !TEMP_PATTERN.test(entry.name)).map(entry => {
        if (entry.name === REGISTRATION_LOCK_NAME) {
          if (entry.isSymbolicLink() || !entry.isDirectory()) {
            fail("QX_TERMUX_REGISTRY_UNSAFE", "Registration lock must be a real directory");
          }
          return null;
        }
        if (entry.isSymbolicLink() || !entry.isFile() || !RECORD_PATTERN.test(entry.name)) {
          fail("QX_TERMUX_REGISTRY_UNSAFE", "Registry contains an unexpected entry");
        }
        return entry.name;
      }).filter(Boolean).sort();
      if (names.length > MAX_PROJECTS) {
        fail("QX_TERMUX_REGISTRY_LIMIT", "Registry contains more than 200 projects");
      }
      const projects = [];
      for (const name of names) {
        throwIfAborted(signal);
        const project = await readRecord(root, name, { signal });
        projects.push({ projectId: project.projectId, title: project.title });
      }
      return projects;
    },
    async openProject(projectId, { signal } = {}) {
      throwIfAborted(signal);
      if (typeof projectId !== "string" || projectId.length < 1 || projectId.length > 128) {
        fail("QX_TERMUX_PROJECT_ID_INVALID", "projectId is invalid");
      }
      if (workspaceBridge) {
        const manifestSnapshot = await workspaceBridge.read(projectId, ".qx-project.json", { signal });
        throwIfAborted(signal);
        let project;
        try {
          project = JSON.parse(manifestSnapshot.content);
        } catch {
          fail("QX_TERMUX_PROJECT_INVALID",
            "Stored QX Studio project manifest contains invalid JSON");
        }
        validateApprovedProject(project);
        if (project.projectId !== projectId ||
            project.title !== manifestSnapshot.project?.name) {
          fail("QX_TERMUX_WORKSPACE_PROJECT_MISMATCH",
            "Approved QX manifest does not match the selected QX Studio project");
        }
        const workspaceSnapshot = await workspaceBridge.entries(projectId, { signal });
        throwIfAborted(signal);
        if (workspaceSnapshot?.project?.id !== projectId ||
            !Array.isArray(workspaceSnapshot.entries)) {
          fail("QX_TERMUX_WORKSPACE_PROJECT_MISMATCH",
            "QX Studio did not return the selected workspace");
        }
        const workspace = await openProjectWorkspaceBridge({
          ...workspaceBridge.config,
          projectId
        });
        return Object.freeze({ project, workspace });
      }

      let root;
      try {
        root = await assertRegistryDirectory(configuredRoot);
      } catch (error) {
        if (error?.code === "ENOENT") {
          fail("QX_TERMUX_PROJECT_NOT_FOUND", "No approved-project registry exists yet");
        }
        throw error;
      }
      const project = await readRecord(root, recordName(projectId), { signal });
      if (project.projectId !== projectId) {
        fail("QX_TERMUX_PROJECT_MISMATCH", "Requested project does not match the registry record");
      }
      return Object.freeze({ project });
    }
  });
}
