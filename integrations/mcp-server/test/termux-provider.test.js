import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, stat, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  approveProjectDraft,
  createProjectDraft,
  submitProjectForReview
} from "../../../engine/qx-core/src/index.js";
import {
  createTermuxProjectProvider,
  registerApprovedTermuxProject
} from "../src/termux-provider.js";

function approvedProject(projectId = "termux-test-project") {
  const draft = createProjectDraft({
    projectId,
    target: "web",
    title: "Termux test project",
    description: "A local registry test project",
    requirements: ["A home page is available"],
    pages: [{ id: "home", title: "Home" }]
  });
  const review = submitProjectForReview(draft);
  assert.equal(review.diagnostics.length, 0);
  return approveProjectDraft(review.project, { approvedDigest: review.project.digest });
}

async function temporaryDirectory() {
  return mkdtemp(path.join(os.tmpdir(), "ali-qx-termux-"));
}

test("Termux provider lists and opens only registered QX-approved projects", async () => {
  const root = await temporaryDirectory();
  try {
    const project = approvedProject();
    await registerApprovedTermuxProject({ registryRoot: root, project });
    const provider = createTermuxProjectProvider({ registryRoot: root });
    assert.deepEqual(await provider.listProjects(), [{
      projectId: project.projectId,
      title: project.title
    }]);
    const opened = await provider.openProject(project.projectId);
    assert.equal(opened.project.digest, project.digest);
    assert.equal(provider.id, "termux-local");
    assert.deepEqual(provider.capabilities, ["project.list", "project.open"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("registration creates a private local record and refuses unapproved projects", async () => {
  const root = await temporaryDirectory();
  try {
    const project = approvedProject("termux-private-record");
    await registerApprovedTermuxProject({ registryRoot: root, project });
    const [name] = await (await import("node:fs/promises")).readdir(root);
    const info = await stat(path.join(root, name));
    assert.equal(info.mode & 0o777, 0o600);
    const record = JSON.parse(await readFile(path.join(root, name), "utf8"));
    assert.equal(record.project.approval.digest, project.digest);
    await assert.rejects(
      registerApprovedTermuxProject({ registryRoot: root, project: { ...project, status: "draft" } }),
      { code: "QX_PROJECT_BUILD_NOT_APPROVED" }
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux provider rejects symbolic-link registry roots and unexpected entries", async () => {
  const root = await temporaryDirectory();
  const actual = path.join(root, "actual");
  const linked = path.join(root, "linked");
  try {
    await mkdir(actual);
    await symlink(actual, linked);
    const linkedProvider = createTermuxProjectProvider({ registryRoot: linked });
    await assert.rejects(linkedProvider.listProjects(), { code: "QX_TERMUX_REGISTRY_UNSAFE" });

    const provider = createTermuxProjectProvider({ registryRoot: actual });
    await import("node:fs/promises").then(({ writeFile }) =>
      writeFile(path.join(actual, "unexpected.txt"), "not a project record"));
    await assert.rejects(provider.listProjects(), { code: "QX_TERMUX_REGISTRY_UNSAFE" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux provider requires an absolute registry directory", () => {
  assert.throws(() => createTermuxProjectProvider({ registryRoot: "relative/path" }), {
    code: "QX_TERMUX_REGISTRY_PATH_INVALID"
  });
});
