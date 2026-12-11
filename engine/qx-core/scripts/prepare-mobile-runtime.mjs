import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const sourceRoot = path.join(repositoryRoot, "engine/qx-core/src");
const outputDirectory = path.join(repositoryRoot, "applications/qx-studio/assets");
const outputPath = path.join(outputDirectory, "qx_core_mobile_modules.json");
const conformanceSourcePath = path.join(repositoryRoot, "engine/qx-core/conformance/runtime-fixtures.json");
const conformanceOutputPath = path.join(outputDirectory, "qx_core_conformance.json");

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

// QuickJS host-function bridges do not provide a portable Uint8Array contract
// across supported Android/Linux hosts. Decode the pinned Unicode tables here
// in Node and ship plain JavaScript arrays to the embedded runtime instead.
function decodeUnicodeTables(source) {
  const encoded = source.match(/const encoded = "([^"]+)";/)?.[1];
  if (!encoded) throw new Error("Unicode data bundle is missing its encoded payload");
  const bytes = gunzipSync(Buffer.from(encoded, "base64"));
  let offset = 0;
  function readVarint() {
    let value = 0;
    let shift = 0;
    while (true) {
      if (offset >= bytes.length || shift > 49) throw new Error("Invalid Unicode varint payload");
      const byte = bytes[offset++];
      value += (byte & 0x7f) * (2 ** shift);
      if ((byte & 0x80) === 0) return value;
      shift += 7;
    }
  }
  function readRanges() {
    const count = readVarint();
    const ranges = [];
    let previousEnd = -1;
    for (let i = 0; i < count; i++) {
      const start = previousEnd + 1 + readVarint();
      const end = start + readVarint();
      ranges.push(start, end);
      previousEnd = end;
    }
    return ranges;
  }
  const xidStart = readRanges();
  const xidContinue = readRanges();
  const letters = readRanges();
  const latin = readRanges();
  const arabic = readRanges();
  const defaultIgnorable = readRanges();
  const classCount = readVarint();
  const classes = [];
  let previous = 0;
  for (let i = 0; i < classCount; i++) {
    previous += readVarint();
    classes.push([previous, readVarint()]);
  }
  if (offset !== bytes.length) throw new Error("Unicode data payload has trailing bytes");
  return `// Generated from Unicode Character Database 18.0.0 for the embedded QuickJS runtime.
export const UNICODE_VERSION = "18.0.0";
export const XID_START_RANGES = Object.freeze(${JSON.stringify(xidStart)});
export const XID_CONTINUE_RANGES = Object.freeze(${JSON.stringify(xidContinue)});
export const LETTER_RANGES = Object.freeze(${JSON.stringify(letters)});
export const LATIN_SCRIPT_RANGES = Object.freeze(${JSON.stringify(latin)});
export const ARABIC_SCRIPT_RANGES = Object.freeze(${JSON.stringify(arabic)});
export const DEFAULT_IGNORABLE_RANGES = Object.freeze(${JSON.stringify(defaultIgnorable)});
export const COMBINING_CLASS = new Map(${JSON.stringify(classes)});
`;
}
modules["unicode-data.js"] = decodeUnicodeTables(modules["unicode-data.js"]);

const supportedNodeShims = new Set(["node:crypto"]);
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

const conformanceSource = await readFile(conformanceSourcePath, "utf8");
const conformance = JSON.parse(conformanceSource);
if (conformance.schema !== "ALI-QX.RUNTIME-CONFORMANCE" ||
    conformance.version !== 1 || !Array.isArray(conformance.cases) ||
    conformance.cases.length === 0) {
  throw new Error("QX runtime conformance fixture document is invalid");
}

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputPath, JSON.stringify(modules), "utf8");
await writeFile(conformanceOutputPath, JSON.stringify(conformance), "utf8");
process.stdout.write(
  `Prepared ${Object.keys(modules).length} QX Core modules and ${conformance.cases.length} shared conformance fixtures for QX Studio\n`
);
