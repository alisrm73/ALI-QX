import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = resolve(appRoot, "dist");

const allowedFiles = [
  ["index.html", resolve(appRoot, "index.html")],
  ["login.html", resolve(appRoot, "login.html")],
  ["styles.css", resolve(appRoot, "styles.css")]
];
const appEntry = resolve(appRoot, "src/app.js");
const loginEntry = resolve(appRoot, "src/login.js");

async function assertRegularFile(path, description) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error(`Refusing non-regular ${description}: ${path}`);
  }
}

async function validateExistingOutput() {
  let rootEntries;
  try {
    const info = await lstat(outputRoot);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error("Publish output must be a real directory, not a file or symlink.");
    }
    rootEntries = await readdir(outputRoot, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  const allowedRoot = new Set(["index.html", "login.html", "login.js", "styles.css", "src"]);
  for (const entry of rootEntries) {
    if (!allowedRoot.has(entry.name)) {
      throw new Error(`Unexpected file in publish output; refusing to publish: ${entry.name}`);
    }
    if (entry.isSymbolicLink()) {
      throw new Error(`Symlinks are not allowed in publish output: ${entry.name}`);
    }
    if (entry.name === "src" && !entry.isDirectory()) {
      throw new Error("Publish output src entry must be a directory.");
    }
    if (entry.name !== "src" && !entry.isFile()) {
      throw new Error(`Publish output entry must be a regular file: ${entry.name}`);
    }
  }

  const srcPath = resolve(outputRoot, "src");
  try {
    const srcInfo = await lstat(srcPath);
    if (!srcInfo.isDirectory() || srcInfo.isSymbolicLink()) {
      throw new Error("Publish output src must be a real directory.");
    }
    for (const entry of await readdir(srcPath, { withFileTypes: true })) {
      if (entry.name !== "app.js" || !entry.isFile() || entry.isSymbolicLink()) {
        throw new Error(`Unexpected entry in publish output src; refusing to publish: ${entry.name}`);
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function main() {
  await assertRegularFile(appEntry, "application entry point");
  await assertRegularFile(loginEntry, "login entry point");
  const files = [];
  for (const [relativePath, sourcePath] of allowedFiles) {
    await assertRegularFile(sourcePath, "source file");
    files.push([relativePath, await readFile(sourcePath)]);
  }

  const html = files.find(([name]) => name === "index.html")[1].toString("utf8");
  if (!html.includes("./styles.css") || !html.includes("./src/app.js")) {
    throw new Error("index.html does not reference the expected local assets.");
  }

  await validateExistingOutput();
  await mkdir(resolve(outputRoot, "src"), { recursive: true });

  for (const [relativePath, content] of files) {
    const destination = resolve(outputRoot, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }

  await build({
    entryPoints: [appEntry],
    bundle: true,
    platform: "browser",
    format: "esm",
    target: ["es2022"],
    outfile: resolve(outputRoot, "src/app.js"),
    sourcemap: false,
    minify: true,
    define: {
      __ALI_QX_SUPABASE_URL__: JSON.stringify(process.env.ALI_QX_SUPABASE_URL || "https://aqchhukgjsqllfqfmbca.supabase.co"),
      __ALI_QX_SUPABASE_PUBLISHABLE_KEY__: JSON.stringify(process.env.ALI_QX_SUPABASE_PUBLISHABLE_KEY || "")
    },
    legalComments: "none"
  });

  await build({
    entryPoints: [loginEntry],
    bundle: true,
    platform: "browser",
    format: "esm",
    target: ["es2022"],
    outfile: resolve(outputRoot, "login.js"),
    sourcemap: false,
    minify: true,
    define: {
      __ALI_QX_SUPABASE_URL__: JSON.stringify(process.env.ALI_QX_SUPABASE_URL || "https://aqchhukgjsqllfqfmbca.supabase.co"),
      __ALI_QX_SUPABASE_PUBLISHABLE_KEY__: JSON.stringify(process.env.ALI_QX_SUPABASE_PUBLISHABLE_KEY || "")
    },
    legalComments: "none"
  });

  process.stdout.write("Prepared static publish output: index.html, login.html, login.js, styles.css, bundled src/app.js\\n");
}

main().catch((error) => {
  process.stderr.write(`Static publish preparation failed: ${error.message}\n`);
  process.exitCode = 1;
});
