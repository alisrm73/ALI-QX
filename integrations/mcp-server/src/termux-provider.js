import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { lstat, link, open, readdir, realpath, unlink } from "node:fs/promises";
import path from "node:path";
import { approveProjectDraft, assertProjectApproved } from "../../../engine/qx-core/src/index.js";

const RECORD_SCHEMA_VERSION = "1.0.0";
const MAX_RECORD_BYTES = 256 * 1024;
const MAX_PROJECTS = 200;
const RECORD_PATTERN = /^[a-f0-9]{64}\.json$/;
const TEMP_PATTERN = /^\.[a-f0-9]{64}\.[0-9a-f-]{36}\.tmp$/;
const STALE_TEMP_AGE_MS = 60 * 60 * 1000;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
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

async function cleanStaleTemporaryRecords(registryRoot) {
  const entries = await readdir(registryRoot, { withFileTypes: true });
  const now = Date.now();
  for (const entry of entries) {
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
async function readRecord(registryRoot, fileName) {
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
    const bytes = await handle.readFile();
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
import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { lstat, link, open, readdir, realpath, unlink } from "node:fs/promises";
import path from "node:path";
import { approveProjectDraft, assertProjectApproved } from "../../../engine/qx-core/src/index.js";

const RECORD_SCHEMA_VERSION = "1.0.0";
const MAX_RECORD_BYTES = 256 * 1024;
const MAX_PROJECTS = 200;
const RECORD_PATTERN = /^[a-f0-9]{64}\.json$/;
const TEMP_PATTERN = /^\.[a-f0-9]{64}\.[0-9a-f-]{36}\.tmp$/;
const STALE_TEMP_AGE_MS = 60 * 60 * 1000;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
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

async function cleanStaleTemporaryRecords(registryRoot) {
  const entries = await readdir(registryRoot, { withFileTypes: true });
  const now = Date.now();
  for (const entry of entries) {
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
async function readRecord(registryRoot, fileName) {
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
    const bytes = await handle.readFile();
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

  const temporary = path.join(root, "." + fileName + "." + randomUUID() + ".tmp");
  let handle;
  try {
    handle = await open(temporary, "wx", 0o600);
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close();
    handle = null;
    await link(temporary, target);
    await unlink(temporary);
    return Object.freeze({
      projectId: project.projectId,
      projectDigest: project.digest,
      recordName: fileName
    });
  } catch (error) {
    await handle?.close().catch(() => {});
    await unlink(temporary).catch(() => {});
    throw error;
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
  const root = await assertRegistryDirectory(configuredRoot);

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
    registryRoot: root,
    project: approved
  });
  return Object.freeze({
    status: "registered",
    registered: true,
    ...registration
  });
}

export function createTermuxProjectProvider({ registryRoot } = {}) {
  const configuredRoot = resolveRegistryRoot(registryRoot);
  return Object.freeze({
    id: "termux-local",
    name: "Termux local approved-project registry",
    capabilities: Object.freeze(["project.list", "project.open"]),
    async listProjects() {
      const root = await assertRegistryDirectory(configuredRoot);
      await cleanStaleTemporaryRecords(root);
      const entries = await readdir(root, { withFileTypes: true });
      const names = entries.filter(entry => !TEMP_PATTERN.test(entry.name)).map(entry => {
        if (entry.isSymbolicLink() || !entry.isFile() || !RECORD_PATTERN.test(entry.name)) {
          fail("QX_TERMUX_REGISTRY_UNSAFE", "Registry contains an unexpected entry");
        }
        return entry.name;
      }).sort();
      if (names.length > MAX_PROJECTS) {
        fail("QX_TERMUX_REGISTRY_LIMIT", "Registry contains more than 200 projects");
      }
      const projects = [];
      for (const name of names) {
        const project = await readRecord(root, name);
        projects.push({ projectId: project.projectId, title: project.title });
      }
      return projects;
    },
    async openProject(projectId) {
      if (typeof projectId !== "string" || projectId.length < 1 || projectId.length > 128) {
        fail("QX_TERMUX_PROJECT_ID_INVALID", "projectId is invalid");
      }
      const root = await assertRegistryDirectory(configuredRoot);
      const project = await readRecord(root, recordName(projectId));
      if (project.projectId !== projectId) {
        fail("QX_TERMUX_PROJECT_MISMATCH", "Requested project does not match the registry record");
      }
      return Object.freeze({ project });
    }
  });
}
