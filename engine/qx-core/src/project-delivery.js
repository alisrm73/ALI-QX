import { createHash } from "node:crypto";
import {
  assertBuildPlanForProject
} from "./build-plan.js";
import {
  assertProjectApproved,
  QXProjectError
} from "./project-model.js";
import {
  assertProjectTestReport
} from "./project-test-suite.js";
import { readProjectFile } from "./project-workspace.js";

const MAX_DELIVERABLES = 500;
const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;

function fail(code, message) {
  throw new QXProjectError(code, message);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function canonicalJSON(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  return "{" + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ":" + canonicalJSON(value[key])).join(",") + "}";
}

function hash(value) {
  return "sha256:" + createHash("sha256").update(value).digest("hex");
}

function digest(value) {
  return hash(canonicalJSON(value));
}

function freezeDeep(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function requireRelativePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024 ||
      value.startsWith("/") || value.includes("\\") ||
      value.split("/").some(part => !part || part === "." || part === "..")) {
    fail("QX_DELIVERY_INVALID", "Deliverable paths must be safe relative POSIX paths");
  }
  return value;
}

function reportContent(report) {
  return {
    schemaVersion: report.schemaVersion,
    projectId: report.projectId,
    projectRevision: report.projectRevision,
    projectDigest: report.projectDigest,
    buildPlanDigest: report.buildPlanDigest,
    testReportDigest: report.testReportDigest,
    items: report.items,
    summary: report.summary,
    issues: report.issues,
    packageDigest: report.packageDigest,
    status: report.status
  };
}

const ARTIFACT_TYPES = new Set(["web", "android-apk", "android-project", "generic"]);

function normalizeArtifacts(project, deliverables, artifacts) {
  const defaultArtifact = {
    id: project.target === "web" ? "web-primary" :
      project.target === "android" ? "android-project-primary" : "generic-primary",
    type: project.target === "web" ? "web" :
      project.target === "android" ? "android-project" : "generic",
    version: String(project.revision),
    sourceDigest: project.digest,
    files: deliverables.map(item => item.path)
  };
  const input = artifacts === undefined ? [defaultArtifact] : artifacts;
  if (!Array.isArray(input) || input.length === 0 || input.length > 20) {
    fail("QX_DELIVERY_ARTIFACT_INVALID", "artifacts must contain between 1 and 20 artifact descriptors");
  }
  const ids = new Set();
  const paths = new Set();
  const normalized = input.map(item => {
    if (!isPlainObject(item) ||
        Object.keys(item).some(key => !["id", "type", "version", "sourceDigest", "files"].includes(key)) ||
        typeof item.id !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(item.id) ||
        ids.has(item.id) || !ARTIFACT_TYPES.has(item.type) ||
        typeof item.version !== "string" || item.version.length === 0 || item.version.length > 128 ||
        typeof item.sourceDigest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(item.sourceDigest) ||
        !Array.isArray(item.files) || item.files.length === 0) {
      fail("QX_DELIVERY_ARTIFACT_INVALID", "Each artifact requires a unique id, supported type, version, SHA-256 source digest, and files");
    }
    ids.add(item.id);
    const files = item.files.map(requireRelativePath);
    if (new Set(files).size !== files.length || files.some(file => paths.has(file))) {
      fail("QX_DELIVERY_ARTIFACT_INVALID", "Artifact file paths must be unique across artifacts");
    }
    files.forEach(file => paths.add(file));
    return { id: item.id, type: item.type, version: item.version,
      sourceDigest: item.sourceDigest, files: [...files].sort() };
  });
  const expectedPaths = deliverables.map(item => item.path).sort();
  const assignedPaths = [...paths].sort();
  if (assignedPaths.length !== expectedPaths.length ||
      expectedPaths.some((file, index) => file !== assignedPaths[index])) {
    fail("QX_DELIVERY_ARTIFACT_INVALID", "Artifact descriptors must assign every deliverable path exactly once");
  }
  return normalized.sort((a, b) => a.id.localeCompare(b.id));
}

function packageContent(project, plan, testReport, files, artifacts) {
  return {
    schemaVersion: "1.1.0",
    projectId: project.projectId,
    projectRevision: project.revision,
    projectDigest: project.digest,
    buildPlanDigest: plan.digest,
    testReportDigest: testReport.digest,
    artifacts,
    files
  };
}

export function assertProjectDeliveryReport(project, plan, testReport, report) {
  assertProjectApproved(project, { expectedDigest: report?.projectDigest });
  assertBuildPlanForProject(project, plan);
  assertProjectTestReport(project, plan, testReport);
  if (!isPlainObject(report) || report.schemaVersion !== "1.0.0" ||
      report.projectId !== project.projectId ||
      report.projectRevision !== project.revision ||
      report.projectDigest !== project.digest ||
      report.buildPlanDigest !== plan.digest ||
      report.testReportDigest !== testReport.digest ||
      !Array.isArray(report.items) || !isPlainObject(report.summary) ||
      !Array.isArray(report.issues) ||
      !["ready", "blocked"].includes(report.status) ||
      typeof report.digest !== "string" ||
      report.digest !== digest(reportContent(report)) ||
      report.items.some(item => !isPlainObject(item) ||
        typeof item.path !== "string" || typeof item.required !== "boolean" ||
        typeof item.artifactId !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(item.artifactId) ||
        !["included", "missing", "unverified"].includes(item.status) ||
        !Number.isSafeInteger(item.size) || item.size < 0 ||
        requireRelativePath(item.path) !== item.path ||
        (item.status === "included" && !/^sha256:[a-f0-9]{64}$/.test(item.contentDigest)) ||
        (item.status === "missing" && (item.contentDigest !== null || item.size !== 0)) ||
        (item.status === "unverified" && !/^sha256:[a-f0-9]{64}$/.test(item.contentDigest))) ||
      new Set(report.items.map(item => item.path)).size !== report.items.length ||
      report.issues.some(issue => !isPlainObject(issue) ||
        typeof issue.code !== "string" || typeof issue.message !== "string") ||
      report.summary.total !== report.items.length ||
      report.summary.included !== report.items.filter(item => item.status === "included").length ||
      report.summary.missing !== report.items.filter(item => item.status === "missing").length ||
      report.summary.unverified !== report.items.filter(item => item.status === "unverified").length ||
      report.summary.requiredMissing !== report.items.filter(item => item.required && item.status === "missing").length ||
      !Number.isSafeInteger(report.summary.totalBytes) || report.summary.totalBytes < 0 ||
      report.summary.totalBytes !== report.items.reduce((total, item) => total + item.size, 0) ||
      report.summary.totalBytes > MAX_PACKAGE_BYTES ||
      report.status !== (report.issues.length === 0 ? "ready" : "blocked") ||
      (report.status === "ready" && testReport.status !== "passed") ||
      (report.status === "ready" && (report.summary.unverified !== 0 || report.summary.requiredMissing !== 0)) ||
      (report.status === "ready" && (typeof report.packageDigest !== "string" || report.issues.length !== 0)) ||
      (report.status === "blocked" && report.packageDigest !== null)) {
    fail("QX_DELIVERY_INVALID", "Delivery report is malformed, stale, or internally inconsistent");
  }
  return report;
}


export function assertProjectDeliveryPackage(project, plan, testReport, packageValue) {
  assertProjectApproved(project, { expectedDigest: packageValue?.projectDigest });
  assertBuildPlanForProject(project, plan);
  assertProjectTestReport(project, plan, testReport);
  if (!isPlainObject(packageValue) || packageValue.schemaVersion !== "1.1.0" ||
      packageValue.projectId !== project.projectId ||
      packageValue.projectRevision !== project.revision ||
      packageValue.projectDigest !== project.digest ||
      packageValue.buildPlanDigest !== plan.digest ||
      packageValue.testReportDigest !== testReport.digest ||
      !Array.isArray(packageValue.files) || packageValue.files.length === 0 ||
      !Array.isArray(packageValue.artifacts) || packageValue.artifacts.length === 0 ||
      typeof packageValue.digest !== "string" ||
      packageValue.digest !== digest({
        schemaVersion: packageValue.schemaVersion,
        projectId: packageValue.projectId,
        projectRevision: packageValue.projectRevision,
        projectDigest: packageValue.projectDigest,
        buildPlanDigest: packageValue.buildPlanDigest,
        testReportDigest: packageValue.testReportDigest,
        artifacts: packageValue.artifacts,
        files: packageValue.files
      })) {
    fail("QX_DELIVERY_PACKAGE_INVALID", "Delivery package is malformed, stale, or its digest does not match");
  }
  const artifactById = new Map();
  const artifactPaths = new Set();
  for (const artifact of packageValue.artifacts) {
    if (!isPlainObject(artifact) ||
        Object.keys(artifact).some(key => !["id", "type", "version", "sourceDigest", "files"].includes(key)) ||
        typeof artifact.id !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(artifact.id) ||
        artifactById.has(artifact.id) || !ARTIFACT_TYPES.has(artifact.type) ||
        typeof artifact.version !== "string" || artifact.version.length === 0 || artifact.version.length > 128 ||
        typeof artifact.sourceDigest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(artifact.sourceDigest) ||
        !Array.isArray(artifact.files) || artifact.files.length === 0) {
      fail("QX_DELIVERY_ARTIFACT_INVALID", "Delivery package contains invalid artifact provenance");
    }
    const paths = artifact.files.map(requireRelativePath);
    if (new Set(paths).size !== paths.length || paths.some(file => artifactPaths.has(file))) {
      fail("QX_DELIVERY_ARTIFACT_INVALID", "Artifact paths must be unique and safely normalized");
    }
    paths.forEach(file => artifactPaths.add(file));
    artifactById.set(artifact.id, artifact);
  }
  if (artifactPaths.size !== packageValue.files.length ||
      packageValue.files.some(file => !isPlainObject(file) ||
        typeof file.path !== "string" || !artifactPaths.has(file.path))) {
    fail("QX_DELIVERY_ARTIFACT_INVALID", "Every packaged file must belong to exactly one artifact");
  }
  let totalBytes = 0;
  const seen = new Set();
  for (const file of packageValue.files) {
    if (!isPlainObject(file) || typeof file.path !== "string" ||
        requireRelativePath(file.path) !== file.path ||
        seen.has(file.path) || typeof file.artifactId !== "string" ||
        !artifactById.has(file.artifactId) ||
        !artifactById.get(file.artifactId).files.includes(file.path) ||
        typeof file.contentBase64 !== "string" ||
        !/^sha256:[a-f0-9]{64}$/.test(file.contentDigest) ||
        !Number.isSafeInteger(file.size) || file.size < 0 || file.size > 10 * 1024 * 1024) {
      fail("QX_DELIVERY_PACKAGE_INVALID", "Delivery package contains an invalid file entry");
    }
    seen.add(file.path);
    const bytes = Buffer.from(file.contentBase64, "base64");
    if (bytes.toString("base64") !== file.contentBase64 ||
        bytes.length !== file.size || hash(bytes) !== file.contentDigest) {
      fail("QX_DELIVERY_PACKAGE_INVALID", "Packaged file content does not match its size or digest");
    }
    totalBytes += bytes.length;
    if (totalBytes > MAX_PACKAGE_BYTES) {
      fail("QX_DELIVERY_PACKAGE_INVALID", "Delivery package exceeds the total size limit");
    }
  }
  return packageValue;
}

export async function createProjectDeliveryPackage(workspace, project, plan, testReport, {
  expectedProjectDigest,
  deliverables,
  artifacts,
  blockReasons = []
} = {}) {
  assertProjectApproved(project, { expectedDigest: expectedProjectDigest });
  assertBuildPlanForProject(project, plan);
  assertProjectTestReport(project, plan, testReport);
  if (!Array.isArray(deliverables) || deliverables.length === 0 ||
      deliverables.length > MAX_DELIVERABLES ||
      !deliverables.some(item => item && item.required === true)) {
    fail("QX_DELIVERY_INVALID", "deliverables must contain between 1 and " + MAX_DELIVERABLES + " entries and at least one required file");
  }

  if (!Array.isArray(blockReasons) || blockReasons.length > 20 ||
      blockReasons.some(reason => typeof reason !== "string" ||
        reason.trim().length === 0 || reason.length > 1000)) {
    fail("QX_DELIVERY_INVALID", "blockReasons must contain at most 20 non-empty strings of at most 1000 characters");
  }

  const seen = new Set();
  const normalized = deliverables.map((item, index) => {
    if (!isPlainObject(item) ||
        Object.keys(item).some(key => !["path", "required", "artifactId"].includes(key)) ||
        !Object.hasOwn(item, "path") || !Object.hasOwn(item, "required") ||
        typeof item.required !== "boolean") {
      fail("QX_DELIVERY_INVALID", "Each deliverable must contain only path and required");
    }
    const filePath = requireRelativePath(item.path);
    if (seen.has(filePath)) fail("QX_DELIVERY_INVALID", "Duplicate deliverable path: " + filePath);
    seen.add(filePath);
    return { path: filePath, required: item.required, artifactId: item.artifactId, index };
  }).sort((a, b) => a.path.localeCompare(b.path));

  const normalizedArtifacts = normalizeArtifacts(project, normalized, artifacts);
  const artifactForPath = new Map();
  for (const artifact of normalizedArtifacts) {
    for (const filePath of artifact.files) artifactForPath.set(filePath, artifact.id);
  }
  for (const item of normalized) {
    const assigned = artifactForPath.get(item.path);
    if (!assigned || (item.artifactId !== undefined && item.artifactId !== assigned)) {
      fail("QX_DELIVERY_ARTIFACT_INVALID", "Each deliverable artifactId must match its artifact descriptor");
    }
    item.artifactId = assigned;
  }

  const items = [];
  const packageFiles = [];
  const issues = [];
  let totalBytes = 0;
  for (const item of normalized) {
    try {
      const file = await readProjectFile(workspace, {
        project, expectedProjectDigest, relativePath: item.path
      });
      totalBytes += file.size;
      if (totalBytes > MAX_PACKAGE_BYTES) {
        fail("QX_DELIVERY_SIZE_LIMIT", "Project delivery package exceeds the 50 MiB total size limit");
      }
      const testedDigest = testReport.fileDigests[item.path];
      const matchesTests = testedDigest === file.contentDigest;
      if (!matchesTests) {
        issues.push({
          code: "QX_DELIVERY_FILE_NOT_VERIFIED",
          path: item.path,
          message: "File is missing from the test report's file digest set or has changed since testing"
        });
      }
      const entry = {
        path: item.path,
        required: item.required,
        artifactId: item.artifactId,
        status: matchesTests ? "included" : "unverified",
        contentDigest: file.contentDigest,
        size: file.size
      };
      items.push(entry);
      if (matchesTests) {
        packageFiles.push({
          path: item.path,
          artifactId: item.artifactId,
          contentDigest: file.contentDigest,
          size: file.size,
          contentBase64: file.content.toString("base64")
        });
      }
    } catch (error) {
      if (error.code !== "QX_WORKSPACE_FILE_MISSING") throw error;
      items.push({
        path: item.path,
        required: item.required,
        artifactId: item.artifactId,
        status: "missing",
        contentDigest: null,
        size: 0
      });
      if (item.required) {
        issues.push({
          code: "QX_DELIVERY_REQUIRED_FILE_MISSING",
          path: item.path,
          message: "A required deliverable file is missing"
        });
      }
    }
  }

  for (const reason of blockReasons) {
    issues.push({
      code: "QX_DELIVERY_ADDITIONAL_BLOCKER",
      path: null,
      message: reason.trim()
    });
  }

  if (testReport.status !== "passed" || testReport.summary.failed > 0 ||
      testReport.summary.requiredUnsuccessful > 0) {
    issues.push({
      code: "QX_DELIVERY_TESTS_NOT_PASSED",
      path: null,
      message: "The project test report is not in a fully passing state"
    });
  }
  const status = issues.length === 0 ? "ready" : "blocked";
  const packageArtifacts = normalizedArtifacts.map(artifact => ({
    ...artifact,
    files: packageFiles.filter(file => file.artifactId === artifact.id).map(file => file.path).sort()
  })).filter(artifact => artifact.files.length > 0);
  const packageValue = status === "ready"
    ? packageContent(project, plan, testReport, packageFiles, packageArtifacts)
    : null;
  const packageDigest = packageValue ? digest(packageValue) : null;
  const packaged = packageValue ? freezeDeep({ ...packageValue, digest: packageDigest }) : null;
  const packageJson = packaged ? canonicalJSON(packaged) : null;

  const content = {
    schemaVersion: "1.0.0",
    projectId: project.projectId,
    projectRevision: project.revision,
    projectDigest: project.digest,
    buildPlanDigest: plan.digest,
    testReportDigest: testReport.digest,
    items,
    summary: {
      total: items.length,
      included: items.filter(item => item.status === "included").length,
      missing: items.filter(item => item.status === "missing").length,
      unverified: items.filter(item => item.status === "unverified").length,
      requiredMissing: items.filter(item => item.required && item.status === "missing").length,
      totalBytes
    },
    issues,
    packageDigest,
    status
  };
  const report = freezeDeep({ ...content, digest: digest(content) });
  return Object.freeze({
    report,
    package: packaged,
    packageJson
  });
}
