import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const scriptSource = fileURLToPath(new URL("../scripts/prepare-static.mjs", import.meta.url));
const repositoryRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

async function makeFixture() {
  const root = await mkdtemp(join(tmpdir(), "ali-qx-static-publish-"));
  await mkdir(join(root, "scripts"), { recursive: true });
  await mkdir(join(root, "src"), { recursive: true });
  await symlink(resolve(repositoryRoot, "node_modules"), join(root, "node_modules"), "dir");
  await writeFile(join(root, "scripts", "prepare-static.mjs"), await readFile(scriptSource));
  await writeFile(join(root, "index.html"), '<link rel="stylesheet" href="./styles.css"><script type="module" src="./src/app.js"></script>');
  await writeFile(join(root, "styles.css"), "body { color: black; }");
  await writeFile(join(root, "src", "app.js"), 'console.log("fixture");');
  return root;
}

test("prepares only the explicit static publish allowlist", async (t) => {
  const root = await makeFixture();
  t.after(() => rm(root, { recursive: true, force: true }));

  const result = spawnSync(process.execPath, [join(root, "scripts", "prepare-static.mjs")], {
    encoding: "utf8"
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Prepared static publish output/);
  const output = join(root, "dist");
  assert.deepEqual(
    (await readdir(output)).sort(),
    ["index.html", "src", "styles.css"]
  );
  assert.deepEqual(await readdir(join(output, "src")), ["app.js"]);
  assert.equal(await readFile(join(output, "index.html"), "utf8"), await readFile(join(root, "index.html"), "utf8"));
  assert.equal(await readFile(join(output, "styles.css"), "utf8"), await readFile(join(root, "styles.css"), "utf8"));
  const bundled = await readFile(join(output, "src", "app.js"), "utf8");
  assert.match(bundled, /fixture/);
});

test("refuses obsolete account-flow assets instead of publishing or deleting them", async (t) => {
  const root = await makeFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "dist", "login.html"), "obsolete login page");
  await writeFile(join(root, "dist", "login.js"), "obsolete login bundle");

  const result = spawnSync(process.execPath, [join(root, "scripts", "prepare-static.mjs")], {
    encoding: "utf8"
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unexpected file in publish output/);
  assert.equal(await readFile(join(root, "dist", "login.html"), "utf8"), "obsolete login page");
  assert.equal(await readFile(join(root, "dist", "login.js"), "utf8"), "obsolete login bundle");
});

test("refuses an output directory containing files outside the allowlist", async (t) => {
  const root = await makeFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "dist", "index.html"), "preserve-existing-content");
  await writeFile(join(root, "dist", "server.mjs"), "must-not-be-published");

  const result = spawnSync(process.execPath, [join(root, "scripts", "prepare-static.mjs")], {
    encoding: "utf8"
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unexpected file in publish output/);
  assert.equal(await readFile(join(root, "dist", "index.html"), "utf8"), "preserve-existing-content");
});
