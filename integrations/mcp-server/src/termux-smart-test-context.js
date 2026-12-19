import {
  analyze,
  createBuildPlan,
  createDefaultUILock,
  generateQXSourceFromProject,
  lowerToQIR,
  parse,
  runQIR,
  validateQIR,
  validateUIComponentTree
} from "../../../engine/qx-core/src/index.js";

const TEST_CASES = Object.freeze([
  Object.freeze({
    id: "android.component-tree",
    level: "component",
    title: "Validate generated UI component tree",
    required: true,
    artifactIds: ["qx-source"]
  }),
  Object.freeze({
    id: "android.qx-contract",
    level: "contract",
    title: "Parse and semantically validate generated QX source",
    required: true,
    artifactIds: ["qx-source"]
  }),
  Object.freeze({
    id: "android.qir-runtime",
    level: "integration",
    title: "Lower, validate, and execute the QIR module",
    required: true,
    artifactIds: ["qir-module"]
  }),
  Object.freeze({
    id: "android.project-manifest",
    level: "project",
    title: "Verify generated source matches the approved project revision",
    required: true,
    artifactIds: ["approved-project-manifest", "qx-source"]
  })
]);

function outcome(check, passedSummary, failedSummary) {
  return check
    ? { status: "passed", summary: passedSummary }
    : { status: "failed", summary: failedSummary };
}

/**
 * Builds a deterministic, local-only smart-test context from the exact approved
 * QX manifest. It does not read or write arbitrary workspace files, launch shell
 * commands, build APKs, or claim Android device/user-flow coverage.
 */
export function createTermuxSmartTestContext(project) {
  if (!project || typeof project !== "object" || project.status !== "approved" ||
      typeof project.digest !== "string" || typeof project.projectId !== "string") {
    throw Object.assign(new Error("Smart tests require an approved QX project manifest"), {
      code: "QX_SMART_TEST_PROJECT_INVALID"
    });
  }

  const generated = generateQXSourceFromProject(project, {
    expectedProjectDigest: project.digest
  });
  const buildPlan = createBuildPlan(project, {
    expectedProjectDigest: project.digest,
    externalInputs: ["approved-project-manifest"],
    tasks: [
      {
        id: "generate-qx-source",
        dependsOn: [],
        inputs: ["approved-project-manifest"],
        outputs: ["qx-source"]
      },
      {
        id: "compile-qx-source",
        dependsOn: ["generate-qx-source"],
        inputs: ["qx-source"],
        outputs: ["qir-module"]
      }
    ]
  });

  const testExecutors = Object.freeze({
    component: async () => {
      validateUIComponentTree(generated.treeJson, generated.uiLock);
      return {
        status: "passed",
        summary: "Generated UI tree passed the QX component registry and lifecycle validation"
      };
    },
    contract: async () => {
      const ast = parse(generated.qxSource);
      const semantic = analyze(ast);
      return outcome(
        semantic.valid === true,
        "Generated QX source passed parsing and semantic analysis",
        "Generated QX source failed semantic analysis: " +
          JSON.stringify(semantic.diagnostics ?? []).slice(0, 700)
      );
    },
    integration: async () => {
      const ast = parse(generated.qxSource);
      const semantic = analyze(ast);
      if (semantic.valid !== true) {
        return {
          status: "failed",
          summary: "QIR integration was blocked by QX semantic diagnostics"
        };
      }
      const module = lowerToQIR(ast, semantic);
      const qirDiagnostics = validateQIR(module);
      if (qirDiagnostics.length > 0) {
        return {
          status: "failed",
          summary: "QIR validation failed: " + JSON.stringify(qirDiagnostics).slice(0, 700)
        };
      }
      runQIR(module, {
        uiLock: createDefaultUILock(),
        limits: {
          maxInstructions: 10000,
          maxCallDepth: 64,
          maxListLength: 1000,
          maxStringLength: 100000
        }
      });
      return {
        status: "passed",
        summary: "QX source lowered to valid QIR and executed in the bounded local VM"
      };
    },
    project: async () => outcome(
      generated.projectId === project.projectId &&
        generated.projectRevision === project.revision &&
        generated.projectDigest === project.digest &&
        generated.treeJson.includes(JSON.stringify(project.title)) &&
        project.pages.every(page => generated.treeJson.includes(JSON.stringify(page.title))),
      "Generated QX source is bound to the approved project ID, revision, digest, title, and pages",
      "Generated QX source does not match the approved project manifest"
    )
  });

  return Object.freeze({
    buildPlan,
    testCases: TEST_CASES,
    testCapabilities: Object.freeze(["component", "contract", "integration", "project"]),
    testExecutors
  });
}
