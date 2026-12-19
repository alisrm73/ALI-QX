import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  approveProjectDraft,
  createProjectDraft,
  submitProjectForReview
} from "../../../engine/qx-core/src/index.js";
import {
  approveAndRegisterTermuxProject,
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

function reviewableProject(projectId = "termux-review-project") {
  const draft = createProjectDraft({
    projectId,
    target: "web",
    title: "Termux review project",
    description: "A project awaiting explicit host approval",
    requirements: ["A home page is available"],
    pages: [{ id: "home", title: "Home" }]
  });
  const review = submitProjectForReview(draft);
  assert.equal(review.diagnostics.length, 0);
  return review.project;
}

async function temporaryDirectory() {
  return mkdtemp(path.join(os.tmpdir(), "ali-qx-termux-"));
}

test("Termux registration follows QX review and requires explicit trusted-host approval", async () => {
  const root = await temporaryDirectory();
  try {
    const project = reviewableProject();
    let approvalCalls = 0;
    const registration = await approveAndRegisterTermuxProject({
      registryRoot: root,
      project,
      approvedDigest: project.digest,
      approvalHost: async request => {
        approvalCalls += 1;
        assert.equal(request.action, "approve_qx_project");
        assert.equal(request.project.status, "ready_for_review");
        assert.equal(request.projectDigest, project.digest);
        assert.equal(request.approvedDigest, project.digest);
        return { approved: true };
      }
    });

    assert.equal(approvalCalls, 1);
    assert.equal(registration.status, "registered");
    assert.equal(registration.registered, true);
    const provider = createTermuxProjectProvider({ registryRoot: root });
    const opened = await provider.openProject(project.projectId);
    assert.equal(opened.project.status, "approved");
    assert.equal(opened.project.digest, project.digest);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux registration writes nothing when explicit approval is declined", async () => {
  const root = await temporaryDirectory();
  try {
    const project = reviewableProject("termux-declined-project");
    const result = await approveAndRegisterTermuxProject({
      registryRoot: root,
      project,
      approvedDigest: project.digest,
      approvalHost: async () => ({ approved: false })
    });
    assert.equal(result.status, "approval_declined");
    assert.equal(result.registered, false);
    assert.deepEqual(await (await import("node:fs/promises")).readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux registration requires a trusted approval host and the exact reviewed digest", async () => {
  const root = await temporaryDirectory();
  try {
    const project = reviewableProject("termux-stale-review");
    await assert.rejects(
      approveAndRegisterTermuxProject({
        registryRoot: root,
        project,
        approvedDigest: "sha256:stale",
        approvalHost: async () => ({ approved: true })
      }),
      { code: "QX_PROJECT_APPROVAL_STALE" }
    );
    await assert.rejects(
      approveAndRegisterTermuxProject({
        registryRoot: root,
        project,
        approvedDigest: project.digest
      }),
      { code: "QX_TERMUX_APPROVAL_HOST_REQUIRED" }
    );
    assert.deepEqual(await (await import("node:fs/promises")).readdir(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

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
    assert.deepEqual(provider.capabilities, [
      "project.list", "project.open", "android.toolchain.inspect",
      "android.build.debug.start", "android.build.debug.status", "test.run"
    ]);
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

test("Termux registration never overwrites an existing project record", async () => {
  const root = await temporaryDirectory();
  try {
    const original = approvedProject("termux-no-overwrite");
    await registerApprovedTermuxProject({ registryRoot: root, project: original });
    const recordName = (await (await import("node:fs/promises")).readdir(root))[0];
    const recordPath = path.join(root, recordName);
    const before = await readFile(recordPath, "utf8");

    await assert.rejects(
      registerApprovedTermuxProject({ registryRoot: root, project: original }),
      { code: "QX_TERMUX_RECORD_EXISTS" }
    );
    assert.equal(await readFile(recordPath, "utf8"), before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux registration enforces the 200-project limit at write time", async () => {
  const root = await temporaryDirectory();
  try {
    for (let index = 0; index < 200; index += 1) {
      const project = approvedProject("termux-limit-" + index);
      await registerApprovedTermuxProject({ registryRoot: root, project });
    }
    await assert.rejects(
      registerApprovedTermuxProject({
        registryRoot: root,
        project: approvedProject("termux-limit-overflow")
      }),
      { code: "QX_TERMUX_REGISTRY_LIMIT" }
    );
    assert.equal((await (await import("node:fs/promises")).readdir(root)).length, 200);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux registration serializes concurrent writes at the 200-project limit", async () => {
  const root = await temporaryDirectory();
  try {
    for (let index = 0; index < 199; index += 1) {
      const name = createHash("sha256").update("existing-" + index, "utf8").digest("hex") + ".json";
      await writeFile(path.join(root, name), "{}");
    }

    const attempts = await Promise.allSettled([
      registerApprovedTermuxProject({
        registryRoot: root,
        project: approvedProject("termux-concurrent-a")
      }),
      registerApprovedTermuxProject({
        registryRoot: root,
        project: approvedProject("termux-concurrent-b")
      })
    ]);

    assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
    const rejected = attempts.find(result => result.status === "rejected");
    assert.ok(rejected);
    assert.equal(rejected.reason.code, "QX_TERMUX_REGISTRATION_BUSY");
    const records = (await (await import("node:fs/promises")).readdir(root))
      .filter(name => /^[a-f0-9]{64}\.json$/.test(name));
    assert.equal(records.length, 200);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux provider removes stale temporary records without blocking the registry", async () => {
  const root = await temporaryDirectory();
  try {
    const temporaryName = "." + "a".repeat(64) + "." + "12345678-1234-1234-1234-123456789abc" + ".tmp";
    const temporaryPath = path.join(root, temporaryName);
    await writeFile(temporaryPath, "interrupted write", { mode: 0o600 });
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(temporaryPath, old, old);

    const provider = createTermuxProjectProvider({ registryRoot: root });
    assert.deepEqual(await provider.listProjects(), []);
    await assert.rejects(stat(temporaryPath), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Termux provider requires an absolute registry directory", () => {
  assert.throws(() => createTermuxProjectProvider({ registryRoot: "relative/path" }), {
    code: "QX_TERMUX_REGISTRY_PATH_INVALID"
  });
});
