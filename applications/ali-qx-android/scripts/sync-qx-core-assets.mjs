import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, relative } from "node:path";
import { execFileSync } from "node:child_process";

const [repoRootArg, outputDirArg] = process.argv.slice(2);
if (!repoRootArg || !outputDirArg) {
  throw new Error("Usage: node sync-qx-core-assets.mjs <repository-root> <output-directory>");
}
const repoRoot = resolve(repoRootArg);
const sourceDir = resolve(repoRoot, "engine/qx-core/src");
const outputDir = resolve(outputDirArg);
const compatFile = resolve(repoRoot, "applications/ali-qx-android/engine-compat/browser-crypto.js");
const moduleNames = [
  "action-registry.js",
  "command-registry.js",
  "completion.js",
  "creation-definitions.js",
  "geometric-ast-adapter.js",
  "geometric-symbols.js",
  "integration-definitions.js",
  "lexer.js",
  "parser.js",
  "project-lifecycle-language.js",
  "qir.js",
  "security-definitions.js",
  "semantic-analyzer.js",
  "ui-component-registry.js",
  "ui-component-runtime.js",
  "unicode-data.js",
  "unicode.js",
  "vm.js"
];

await mkdir(outputDir, { recursive: true });
const copied = [];
for (const name of moduleNames) {
  const sourcePath = resolve(sourceDir, name);
  let content = await readFile(sourcePath, "utf8");
  if (name === "ui-component-registry.js") {
    const expected = 'from "node:crypto"';
    if (!content.includes(expected)) throw new Error("QX UI registry crypto import changed; review the browser adapter");
    content = content.replaceAll(expected, 'from "./browser-crypto.js"');
  }
  if (/from\s+["']node:/.test(content)) {
    throw new Error("Unsupported Node-only import found in browser runtime module: " + name);
  }
  const targetPath = resolve(outputDir, name);
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, content, "utf8");
  copied.push({ name, bytes: Buffer.byteLength(content), source: relative(repoRoot, sourcePath) });
}
await writeFile(resolve(outputDir, "browser-crypto.js"), await readFile(compatFile, "utf8"), "utf8");

let sourceCommit = process.env.GITHUB_SHA || "unknown";
if (sourceCommit === "unknown") {
  try { sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim(); }
  catch {}
}
const packageJson = JSON.parse(await readFile(resolve(repoRoot, "engine/qx-core/package.json"), "utf8"));
const manifest = {
  schemaVersion: 1,
  enginePackage: packageJson.name,
  engineVersion: packageJson.version,
  sourceCommit,
  runtime: "Android WebView local assets",
  compatibility: "Node crypto SHA-256 import adapted to a bundled synchronous SHA-256 implementation",
  modules: copied
};
await writeFile(resolve(outputDir, "engine-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
await writeFile(resolve(outputDir, "engine-manifest.js"), "export const ENGINE_MANIFEST = Object.freeze(" + JSON.stringify(manifest) + ");\n", "utf8");
console.log("QX Core Android assets synchronized: " + copied.length + " modules; source " + sourceCommit);
