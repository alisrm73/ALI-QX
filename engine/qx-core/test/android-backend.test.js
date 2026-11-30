import test from "node:test";
import assert from "node:assert/strict";
import { generateAndroidProject } from "../src/android-backend.js";

const project = Object.freeze({
  projectId: "android-test-project",
  revision: 1,
  title: "ALI QX Test",
  digest: "approved-digest"
});

const webProject = Object.freeze({
  format: "QX_WEB_PROJECT_V1",
  files: Object.freeze({
    "index.html": "<!doctype html><title>QX</title>",
    "styles.css": "body { margin: 0 }",
    "app.js": "globalThis.qx = true;"
  })
});

test("Android project embeds the three generated Web assets", () => {
  const result = generateAndroidProject({
    project,
    projectDigest: project.digest,
    webProject
  });

  assert.equal(result.format, "QX_ANDROID_PROJECT_V1");
  assert.equal(result.metadata.compileSdkMinor, 1);
  assert.equal(
    result.files["app/src/main/assets/www/index.html"],
    webProject.files["index.html"]
  );
  assert.equal(
    result.files["app/src/main/assets/www/styles.css"],
    webProject.files["styles.css"]
  );
  assert.equal(
    result.files["app/src/main/assets/www/app.js"],
    webProject.files["app.js"]
  );
});

test("Android project has a local WebView host and restricted bridge", () => {
  const result = generateAndroidProject({
    project,
    projectDigest: project.digest,
    webProject
  });

  const kotlin = Object.entries(result.files)
    .find(([path]) => path.endsWith("MainActivity.kt"))[1];

  assert.match(kotlin, /WebViewAssetLoader/);
  assert.ok(kotlin.includes('AssetsPathHandler(this)'));
  assert.ok(kotlin.includes('/assets/www/index.html'));
  assert.ok(!kotlin.includes('AssetsPathHandler(this, "www")'));
  assert.ok(!kotlin.includes('\\.'));
  assert.match(kotlin, /appassets\.androidplatform\.net/);
  assert.match(kotlin, /allowFileAccess = false/);
  assert.match(kotlin, /allowContentAccess = false/);
  assert.match(kotlin, /Network access blocked/);
  assert.match(kotlin, /allowedEvents = setOf\("ready", "interaction", "error"\)/);
  assert.doesNotMatch(kotlin, /Runtime\.getRuntime/);
  assert.doesNotMatch(kotlin, /ProcessBuilder/);
});

test("Android manifest does not request network or storage permissions", () => {
  const result = generateAndroidProject({
    project,
    projectDigest: project.digest,
    webProject
  });

  const manifest = result.files["app/src/main/AndroidManifest.xml"];

  assert.doesNotMatch(manifest, /INTERNET/);
  assert.doesNotMatch(manifest, /READ_EXTERNAL_STORAGE/);
  assert.match(manifest, /usesCleartextTraffic="false"/);
});

test("Android project pins SDK and build dependencies", () => {
  const result = generateAndroidProject({
    project,
    projectDigest: project.digest,
    webProject
  });

  const kotlinPath = `app/src/main/java/${result.namespace.replace(/\./g, "/")}/MainActivity.kt`;
  assert.ok(result.files[kotlinPath], "MainActivity must be generated inside its namespace path");
  assert.ok(
    result.files[kotlinPath].startsWith(`package ${result.namespace}`),
    "MainActivity package must match the generated namespace"
  );
  assert.match(result.files["app/build.gradle.kts"], /release\(37\)/);
  assert.match(result.files["app/build.gradle.kts"], /minorApiLevel = 1/);
  assert.match(result.files["app/build.gradle.kts"], /minSdk = 24/);
  assert.match(result.files["app/build.gradle.kts"], /targetSdk = 37/);
  assert.match(result.files["app/build.gradle.kts"], /9\.5\.1/);
  assert.match(result.files["app/build.gradle.kts"], /webkit:1\.18\.0/);
});

test("Android generator rejects unapproved project and incomplete Web assets", () => {
  assert.throws(() => generateAndroidProject({
    project,
    projectDigest: "wrong-digest",
    webProject
  }), { code: "QX_ANDROID_PROJECT_INVALID" });

  assert.throws(() => generateAndroidProject({
    project,
    projectDigest: project.digest,
    webProject: { format: "QX_WEB_PROJECT_V1", files: {} }
  }), { code: "QX_ANDROID_WEB_ASSET_MISSING" });
});
