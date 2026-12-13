import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { buildWebProject } from "../src/web-backend.js";

const MAX_SOURCE_BYTES = 1024 * 1024;
const ASSET_NAMES = ["index.html", "styles.css", "app.js"];

function parseArguments(argv) {
  const values = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!["--source", "--out", "--title", "--ui-lock"].includes(key)) {
      throw new Error("Unsupported argument: " + key);
    }
    if (values.has(key) || !argv[index + 1] || argv[index + 1].startsWith("--")) {
      throw new Error("Missing or duplicate value for " + key);
    }
    values.set(key, argv[++index]);
  }
  if (!values.has("--source") || !values.has("--out")) {
    throw new Error("Usage: npm run build:web -- --source <file.qx> --out <new-output-directory> [--title <title>] [--ui-lock <file.json>]");
  }
  return values;
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const sourcePath = resolve(args.get("--source"));
  const outputPath = resolve(args.get("--out"));
  if (outputPath === dirname(outputPath) || outputPath === process.cwd()) {
    throw new Error("Refusing an unsafe output directory");
  }
  if (outputPath === sourcePath || basename(outputPath).length === 0) {
    throw new Error("Output directory must be separate from the source file");
  }

  const sourceBytes = await readFile(sourcePath);
  if (sourceBytes.length === 0 || sourceBytes.length > MAX_SOURCE_BYTES) {
    throw new Error("QX source must be between 1 byte and 1 MiB");
  }
  const source = sourceBytes.toString("utf8");
  if (Buffer.from(source, "utf8").compare(sourceBytes) !== 0) {
    throw new Error("QX source must be valid UTF-8");
  }

  const options = {};
  if (args.has("--title")) options.title = args.get("--title");
  if (args.has("--ui-lock")) {
    const lockBytes = await readFile(resolve(args.get("--ui-lock")));
    if (lockBytes.length > 256 * 1024) throw new Error("UI lock exceeds the 256 KiB limit");
    options.uiLock = JSON.parse(lockBytes.toString("utf8"));
  }

  // Compile and validate everything before creating the destination.
  const project = buildWebProject(source, options);
  if (project.format !== "QX_WEB_PROJECT_V1" ||
      Object.keys(project.files).sort().join(",") !== [...ASSET_NAMES].sort().join(",")) {
    throw new Error("Unexpected Web build output contract");
  }

  await mkdir(dirname(outputPath), { recursive: true });
  try {
    await mkdir(outputPath);
  } catch (error) {
    if (error?.code === "EEXIST") {
      throw new Error("Output directory already exists; refusing to overwrite it");
    }
    throw error;
  }

  const files = [];
  for (const name of ASSET_NAMES) {
    const content = project.files[name];
    const bytes = Buffer.from(content, "utf8");
    await writeFile(resolve(outputPath, name), bytes, { flag: "wx" });
    files.push({
      path: name,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex")
    });
  }

  process.stdout.write(JSON.stringify({
    status: "built",
    format: project.format,
    outputDirectory: outputPath,
    networkAccess: project.metadata.networkAccess,
    files
  }, null, 2) + "\n");
}

main().catch(error => {
  const code = error?.code ? error.code + ": " : "";\n  process.stderr.write("[QX_WEB_EXPORT_FAILED] " + code + (error?.message || String(error)) + "\n");
  process.exitCode = 1;
});
