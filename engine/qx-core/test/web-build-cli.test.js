import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(new URL("../scripts/build-web.mjs", import.meta.url));

async function withTempDirectory(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), "qx-web-export-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function runBuild(sourcePath, outputPath, extra = []) {
  return spawnSync(process.execPath, [
    scriptPath, "--source", sourcePath, "--out", outputPath, ...extra
  ], { encoding: "utf8" });
}

test("exports exactly the validated static Web assets and SHA-256 evidence", async () => {
  await withTempDirectory(async root => {
    const sourcePath = path.join(root, "main.qx");
    const outputPath = path.join(root, "dist", "web");
    await writeFile(sourcePath, "DATA.CREATE(total, 4 + 5)\nPROCESS.CALCULATE(total, total * 2)", "utf8");

    const result = runBuild(sourcePath, outputPath, ["--title", "QX Export Test"]);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, "built");
    assert.equal(report.format, "QX_WEB_PROJECT_V1");
    assert.equal(report.networkAccess, false);
    assert.deepEqual(report.files.map(file => file.path).sort(), ["app.js", "index.html", "styles.css"]);
    assert.ok(report.files.every(file => /^[a-f0-9]{64}$/.test(file.sha256) && file.size > 0));
    assert.deepEqual((await readdir(outputPath)).sort(), ["app.js", "index.html", "styles.css"]);

    const html = await readFile(path.join(outputPath, "index.html"), "utf8");
    const app = await readFile(path.join(outputPath, "app.js"), "utf8");
    assert.match(html, /QX Export Test/);
    assert.match(html, /Content-Security-Policy/);
    assert.match(app, /"opcode":"BINARY"/);
  });
});

test("refuses to overwrite an existing destination", async () => {
  await withTempDirectory(async root => {
    const sourcePath = path.join(root, "main.qx");
    const outputPath = path.join(root, "dist");
    await writeFile(sourcePath, "DATA.CREATE(value, 1)", "utf8");
    await mkdir(outputPath);
    await writeFile(path.join(outputPath, "keep.txt"), "preserve", "utf8");

    const result = runBuild(sourcePath, outputPath);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /refusing to overwrite/i);
    assert.equal(await readFile(path.join(outputPath, "keep.txt"), "utf8"), "preserve");
  });
});

test("rejects invalid QX before creating an output directory", async () => {
  await withTempDirectory(async root => {
    const sourcePath = path.join(root, "invalid.qx");
    const outputPath = path.join(root, "dist");
    await writeFile(sourcePath, "DATA.CREATE(value, missing_name)", "utf8");

    const result = runBuild(sourcePath, outputPath);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /QX_WEB_SEMANTIC_ERROR/);
    await assert.rejects(readFile(outputPath), { code: "ENOENT" });
  });
});
