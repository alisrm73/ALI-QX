import { createHash, randomUUID } from "node:crypto";
import {
  compileQXSource,
  generateWebAssets
} from "./web-backend.js";
import { generateQXSourceFromProject } from "./project-source-generator.js";
import { runQIR } from "./vm.js";
import { runProjectBuildWorkflow } from "./project-build-workflow.js";

function assertRecord(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(label + " must be a record");
  }
}

function digest(value) {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

export function createWebBuildAdapter(workflowOptions = {}) {
  assertRecord(workflowOptions, "workflowOptions");

  // Full artifacts remain private; the orchestrator receives only short references.
  const artifacts = new Map();

  function store(value) {
    const reference = randomUUID();
    artifacts.set(reference, value);
    return reference;
  }

  function retrieve(reference, label) {
    const value = artifacts.get(reference);
    if (value === undefined) {
      throw new Error("QX_BUILD_ARTIFACT_REFERENCE_INVALID: " + label);
    }
    return value;
  }

  return Object.freeze({
    async compile({ project, projectDigest }) {
      const generated = generateQXSourceFromProject(project, {
        expectedProjectDigest: projectDigest
      });
      const qir = compileQXSource(generated.qxSource);
      const qirDigest = digest(qir);

      const artifactRef = store({
        projectDigest,
        generated,
        qir,
        qirDigest
      });

      return Object.freeze({
        artifactRef,
        projectDigest,
        qirDigest,
        compiled: true
      });
    },

    async build({ project, previousResults }) {
      const compiled = retrieve(
        previousResults.compile?.artifactRef,
        "compile"
      );

      const webProject = generateWebAssets(compiled.qir, {
        title: project.title,
        uiLock: compiled.generated.uiLock
      });

      const artifactRef = store({
        ...compiled,
        webProject
      });

      return Object.freeze({
        artifactRef,
        projectDigest: compiled.projectDigest,
        qirDigest: compiled.qirDigest,
        format: webProject.format,
        assetNames: Object.keys(webProject.files).sort()
      });
    },

    async run({ previousResults }) {
      const built = retrieve(
        previousResults.build?.artifactRef,
        "build"
      );

      const runtimeResult = runQIR(built.qir, {
        skipProjectLifecycle: true,
        uiLock: built.generated.uiLock
      });

      const artifactRef = store({
        ...built,
        runtimeResult
      });

      return Object.freeze({
        artifactRef,
        projectDigest: built.projectDigest,
        runtimeCompleted: true,
        outputCount: runtimeResult.outputs.length
      });
    },

    async package({ project, buildPlan, projectDigest, previousResults }) {
      const built = retrieve(
        previousResults.build?.artifactRef,
        "build"
      );
      const executed = retrieve(
        previousResults.run?.artifactRef,
        "run"
      );

      if (
        built.projectDigest !== projectDigest ||
        executed.projectDigest !== projectDigest ||
        !executed.runtimeResult
      ) {
        throw new Error("QX_PACKAGE_RUNTIME_VERIFICATION_REQUIRED");
      }

      const workflow = await runProjectBuildWorkflow({
        ...workflowOptions,
        project,
        buildPlan,
        expectedProjectDigest: projectDigest,
        lifecycleArtifacts: {
          generated: built.generated,
          qir: built.qir,
          webProject: built.webProject,
          runtimeResult: executed.runtimeResult
        }
      });

      const packageDigest = workflow.delivery.report.packageDigest;

      const artifactRef = store({
        workflow,
        packageDigest
      });

      return Object.freeze({
        artifactRef,
        status: workflow.delivery.report.status,
        workflowStatus: workflow.status,
        testStatus: workflow.testReport.status,
        packageDigest
      });
    },

    async version({ project, projectDigest, previousResults }) {
      const packaged = retrieve(
        previousResults.package?.artifactRef,
        "package"
      );

      if (
        packaged.workflow.delivery.report.status !== "ready" ||
        packaged.workflow.testReport.status !== "passed" ||
        !packaged.packageDigest
      ) {
        throw new Error(
          "QX_VERSION_PACKAGE_NOT_READY: " +
          JSON.stringify({
            deliveryStatus: packaged.workflow.delivery.report.status,
            testReport: packaged.workflow.testReport,
            packageDigest: packaged.packageDigest
          })
        );
      }

      const versionDigest = digest({
        projectId: project.projectId,
        projectRevision: project.revision,
        projectDigest,
        packageDigest: packaged.packageDigest
      });

      return Object.freeze({
        projectDigest,
        versionId: "qxv1-" + versionDigest,
        versionDigest,
        packageDigest: packaged.packageDigest
      });
    }
  });
}
