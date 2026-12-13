import { createHash, randomUUID } from "node:crypto";
import { compileQXSource } from "./web-backend.js";
import { generateQXSourceFromProject } from "./project-source-generator.js";
import { generateAndroidProject } from "./android-backend.js";
import { runQIR } from "./vm.js";

function assertFunction(value, name) {
  if (typeof value !== "function") {
    throw new TypeError(name + " must be a host-provided function");
  }
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function createAndroidBuildAdapter({
  writeProject,
  buildApk
} = {}) {
  assertFunction(writeProject, "writeProject");
  assertFunction(buildApk, "buildApk");

  const artifacts = new Map();

  function store(value) {
    const artifactRef = randomUUID();
    artifacts.set(artifactRef, value);
    return artifactRef;
  }

  function get(reference, phase) {
    const value = artifacts.get(reference);
    if (!value) {
      throw new Error("QX_ANDROID_ARTIFACT_REFERENCE_INVALID: " + phase);
    }
    return value;
  }

  return Object.freeze({
    async compile({ project, projectDigest }) {
      const generated = generateQXSourceFromProject(project, {
        expectedProjectDigest: projectDigest
      });
      const qir = compileQXSource(generated.qxSource);
      const qirDigest = sha256(JSON.stringify(qir));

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
      const compiled = get(
        previousResults.compile?.artifactRef,
        "compile"
      );

      const webProject = await import("./web-backend.js")
        .then(module => module.generateWebAssets(compiled.qir, {
          title: project.title,
          uiLock: compiled.generated.uiLock
        }));

      const androidProject = generateAndroidProject({
        project,
        projectDigest: compiled.projectDigest,
        webProject
      });

      const written = await writeProject(Object.freeze({
        project,
        projectDigest: compiled.projectDigest,
        androidProject
      }));

      if (!written || typeof written.projectDirectory !== "string" ||
          !written.projectDirectory) {
        throw new Error("QX_ANDROID_PROJECT_WRITE_FAILED");
      }

      const artifactRef = store({
        ...compiled,
        webProject,
        androidProject,
        projectDirectory: written.projectDirectory
      });

      return Object.freeze({
        artifactRef,
        projectDigest: compiled.projectDigest,
        format: androidProject.format,
        namespace: androidProject.namespace,
        fileCount: Object.keys(androidProject.files).length
      });
    },

    async run({ previousResults }) {
      const built = get(previousResults.build?.artifactRef, "build");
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

    async package({ projectDigest, previousResults, signal }) {
      const executed = get(previousResults.run?.artifactRef, "run");

      if (executed.projectDigest !== projectDigest ||
          !executed.runtimeResult) {
        throw new Error("QX_ANDROID_RUNTIME_VERIFICATION_REQUIRED");
      }

      const result = await buildApk(Object.freeze({
        projectDirectory: executed.projectDirectory,
        projectDigest,
        gradleArgs: Object.freeze([
          "--no-daemon",
          "--stacktrace",
          "assembleDebug"
        ]),
        signal
      }));

      if (!result || typeof result.apkPath !== "string" ||
          !/^[a-f0-9]{64}$/.test(result.apkSha256 ?? "") ||
          !Number.isSafeInteger(result.apkSize) || result.apkSize <= 0 ||
          result.apkSignatureVerified !== true ||
          result.apkZipalignVerified !== true) {
        throw new Error("QX_ANDROID_APK_VERIFICATION_FAILED");
      }

      const packageDigest = sha256(JSON.stringify({
        projectDigest,
        apkSha256: result.apkSha256
      }));

      const artifactRef = store({
        ...executed,
        apkPath: result.apkPath,
        apkSize: result.apkSize ?? null,
        apkSha256: result.apkSha256,
        apkSignatureVerified: result.apkSignatureVerified === true,
        apkZipalignVerified: result.apkZipalignVerified === true,
        gradleVersion: result.gradleVersion ?? null,
        javaMajor: result.javaMajor ?? null,
        gradleSource: result.gradleSource ?? null,
        gradlePluginVersion: result.gradlePluginVersion ?? null,
        packageDigest
      });

      return Object.freeze({
        artifactRef,
        status: "ready",
        projectDigest,
        apkPath: result.apkPath,
        apkSize: result.apkSize ?? null,
        apkSha256: result.apkSha256,
        apkSignatureVerified: result.apkSignatureVerified === true,
        apkZipalignVerified: result.apkZipalignVerified === true,
        gradleVersion: result.gradleVersion ?? null,
        javaMajor: result.javaMajor ?? null,
        gradleSource: result.gradleSource ?? null,
        gradlePluginVersion: result.gradlePluginVersion ?? null,
        packageDigest
      });
    },

    async version({ project, projectDigest, previousResults }) {
      const packaged = get(
        previousResults.package?.artifactRef,
        "package"
      );

      const expectedPackageDigest = sha256(JSON.stringify({
        projectDigest,
        apkSha256: packaged.apkSha256
      }));

      if (packaged.projectDigest !== projectDigest ||
          !/^[a-f0-9]{64}$/.test(packaged.apkSha256 ?? "") ||
          !Number.isSafeInteger(packaged.apkSize) || packaged.apkSize <= 0 ||
          packaged.apkSignatureVerified !== true ||
          packaged.apkZipalignVerified !== true ||
          packaged.packageDigest !== expectedPackageDigest) {
        throw new Error("QX_ANDROID_VERSION_PACKAGE_NOT_READY");
      }

      const versionManifest = Object.freeze({
        format: "QX_ANDROID_VERSION_V1",
        projectId: project.projectId,
        revision: project.revision,
        projectDigest,
        packageDigest: packaged.packageDigest,
        apkSha256: packaged.apkSha256,
        apkSize: packaged.apkSize,
        apkSignatureVerified: packaged.apkSignatureVerified,
        apkZipalignVerified: packaged.apkZipalignVerified,
        javaMajor: packaged.javaMajor,
        gradleVersion: packaged.gradleVersion,
        gradleSource: packaged.gradleSource,
        gradlePluginVersion: packaged.gradlePluginVersion
      });
      const versionDigest = sha256(JSON.stringify(versionManifest));

      return Object.freeze({
        ...versionManifest,
        versionId: "qxv1-android-" + versionDigest,
        versionDigest
      });
    }
  });
}
