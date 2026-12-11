import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const sourceRoot = path.join(repositoryRoot, "engine/qx-core/src");
const outputDirectory = path.join(repositoryRoot, "applications/qx-studio/assets");
const outputPath = path.join(outputDirectory, "qx_core_mobile_modules.json");

const moduleFiles = [
  "mobile-entry.js",
  "lexer.js",
  "geometric-symbols.js",
  "unicode.js",
  "unicode-data.js",
  "parser.js",
  "command-registry.js",
  "semantic-analyzer.js",
  "action-registry.js",
  "geometric-ast-adapter.js",
  "creation-definitions.js",
  "integration-definitions.js",
  "security-definitions.js",
  "ui-component-runtime.js",
  "ui-component-registry.js",
  "project-lifecycle-language.js",
  "qir.js",
  "vm.js"
];

const modules = {};
for (const file of moduleFiles) {
  modules[file] = await readFile(path.join(sourceRoot, file), "utf8");
}

const supportedNodeShims = new Set(["node:crypto", "node:zlib"]);
for (const [file, source] of Object.entries(modules)) {
  const specifiers = [...source.matchAll(/(?:from\s*|import\s*)["']([^"']+)["']/g)]
    .map(match => match[1]);
  for (const specifier of specifiers) {
    if (specifier.startsWith(".")) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
      if (!Object.hasOwn(modules, resolved)) {
        throw new Error(`${file} imports missing mobile module ${specifier} (${resolved})`);
      }
    } else if (specifier.startsWith("node:") && !supportedNodeShims.has(specifier)) {
      throw new Error(`${file} requires unsupported Node builtin ${specifier}`);
    } else if (!specifier.startsWith("node:")) {
      throw new Error(`${file} requires unsupported bare module ${specifier}`);
    }
  }
}

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputPath, JSON.stringify(modules), "utf8");
process.stdout.write(`Prepared ${Object.keys(modules).length} QX Core modules at ${path.relative(repositoryRoot, outputPath)}\n`);
