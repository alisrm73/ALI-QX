import test from "node:test";
import assert from "node:assert/strict";

import {
  createProjectDraft,
  submitProjectForReview,
  approveProjectDraft
} from "../src/project-model.js";

import { createBuildPlan } from "../src/build-plan.js";

import {
  createBuildOrchestrator,
  BUILD_LIFECYCLE_PHASES,
  DEFAULT_BUILD_LIFECYCLE_PHASES
} from "../src/build-orchestrator.js";

function approvedProject(projectId = "orchestrator-test", target = "web") {
  const draft = createProjectDraft({
    projectId,
    target,
    title: "Orchestrator test",
    description: "A project for build orchestrator tests",
    requirements: ["The project can be built"],
    pages: [{ id: "home", title: "Home" }]
  });

  const reviewed = submitProjectForReview(draft).project;
  return approveProjectDraft(reviewed, {
    approvedDigest: reviewed.digest
  });
}

function validPlan(project) {
  return createBuildPlan(project, {
    expectedProjectDigest: project.digest,
    externalInputs: ["source-tree"],
    tasks: [{
      id: "compile",
      dependsOn: [],
      inputs: ["source-tree"],
      outputs: ["compiled-app"]
    }]
  });
}

function fixture(projectId = "orchestrator-test") {
  const project = approvedProject(projectId);
  const buildPlan = validPlan(project);
  return { project, buildPlan };
}

function allPhases(calls = []) {
  return {
    compile: async context => {
      calls.push(context.phase);
      return { qir: { digest: "qir-digest" } };
    },
    build: async context => {
      calls.push(context.phase);
      assert.ok(context.previousResults.compile);
      return { artifact: { digest: "artifact-digest" } };
    },
    package: async context => {
      calls.push(context.phase);
      assert.ok(context.previousResults.build);
      return { packageDigest: "package-digest" };
    },
    run: async context => {
      calls.push(context.phase);
      return { runtimeStatus: "passed" };
    },
    version: async context => {
      calls.push(context.phase);
      return { version: "1.0.0" };
    },
    deploy: async context => {
      calls.push(context.phase);
      return { deploymentStatus: "accepted" };
    }
  };
}

function run(orchestrator, options = {}) {
  const { project, buildPlan } = fixture();
  return orchestrator.run({
    project,
    buildPlan,
    ...options
  });
}

test("exposes canonical phases and excludes deployment by default", () => {
  assert.deepEqual(BUILD_LIFECYCLE_PHASES, [
    "compile", "build", "run", "package", "version", "deploy"
  ]);
  assert.deepEqual(DEFAULT_BUILD_LIFECYCLE_PHASES, [
    "compile", "build", "run", "package", "version"
  ]);
});

test("validates an approved project and its real build plan", async () => {
  const calls = [];
  const orchestrator = createBuildOrchestrator({
    adapters: { web: allPhases(calls) }
  });

  const result = await run(orchestrator);

  assert.equal(result.status, "completed");
  assert.equal(result.target, "web");
  assert.deepEqual(result.completedPhases, DEFAULT_BUILD_LIFECYCLE_PHASES);
  assert.deepEqual(calls, DEFAULT_BUILD_LIFECYCLE_PHASES);
});

test("rejects an unapproved project before invoking adapters", async () => {
  const draft = createProjectDraft({
    projectId: "unapproved",
    target: "web",
    title: "Unapproved",
    description: "Not approved",
    requirements: ["Build"],
    pages: [{ id: "home", title: "Home" }]
  });

  const buildPlan = validPlan(approvedProject());
  let called = false;

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => {
          called = true;
          return {};
        }
      }
    }
  });

  await assert.rejects(
    orchestrator.run({
      project: draft,
      buildPlan,
      phases: ["compile"]
    }),
    { code: "QX_PROJECT_BUILD_NOT_APPROVED" }
  );

  assert.equal(called, false);
});

test("rejects a build plan belonging to another project", async () => {
  const first = fixture("first-project");
  const second = fixture("second-project");

  let adapterCalled = false;

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => {
          adapterCalled = true;
          return {};
        }
      }
    }
  });

  await assert.rejects(
    orchestrator.run({
      project: first.project,
      buildPlan: second.buildPlan,
      phases: ["compile"]
    }),
    error => {
      assert.equal(typeof error.code, "string");
      return true;
    }
  );

  assert.equal(adapterCalled, false);
});

test("rejects a separately supplied target even when it matches the approved project", async () => {
  const orchestrator = createBuildOrchestrator({ adapters: { web: allPhases() } });
  const { project, buildPlan } = fixture();
  await assert.rejects(orchestrator.run({
    project, buildPlan, target: "web", phases: ["compile"]
  }), { code: "QX_BUILD_TARGET_SOURCE_INVALID" });
});

test("rejects deployment without a host authorization capability", async () => {
  const orchestrator = createBuildOrchestrator({
    adapters: { web: allPhases() }
  });

  await assert.rejects(
    run(orchestrator, {
      phases: ["compile", "build", "run", "package", "version", "deploy"]
    }),
    { code: "QX_BUILD_DEPLOY_NOT_AUTHORIZED" }
  );
});

test("requires host authorization before invoking deploy adapter", async () => {
  const calls = [];
  const authorizationRequests = [];

  const orchestrator = createBuildOrchestrator({
    adapters: { web: allPhases(calls) },
    authorizeDeploy: async request => {
      authorizationRequests.push(request);
      return true;
    }
  });

  const result = await run(orchestrator, {
    phases: ["compile", "build", "run", "package", "version", "deploy"]
  });

  assert.equal(result.results.deploy.deploymentStatus, "accepted");
  assert.equal(calls.at(-1), "deploy");
  assert.equal(authorizationRequests.length, 1);
  assert.equal(
    authorizationRequests[0].projectDigest,
    result.projectDigest
  );
  assert.equal(
    authorizationRequests[0].buildPlanDigest,
    result.buildPlanDigest
  );
});

test("denies deployment when the host authorization capability refuses", async () => {
  const calls = [];
  const orchestrator = createBuildOrchestrator({
    adapters: { web: allPhases(calls) },
    authorizeDeploy: async () => false
  });

  await assert.rejects(
    run(orchestrator, {
      phases: ["compile", "build", "run", "package", "version", "deploy"]
    }),
    { code: "QX_BUILD_DEPLOY_NOT_AUTHORIZED" }
  );

  assert.equal(calls.includes("deploy"), false);
});

test("rejects invalid phase order and missing dependencies", async () => {
  const orchestrator = createBuildOrchestrator({
    adapters: { web: allPhases() }
  });

  await assert.rejects(run(orchestrator, { phases: [] }), {
    code: "QX_BUILD_PHASES_INVALID"
  });

  await assert.rejects(run(orchestrator, {
    phases: ["compile", "compile"]
  }), { code: "QX_BUILD_PHASES_INVALID" });

  await assert.rejects(run(orchestrator, {
    phases: ["build", "package"]
  }), { code: "QX_BUILD_PHASE_DEPENDENCY_MISSING" });

  await assert.rejects(run(orchestrator, {
    phases: ["compile", "package", "build"]
  }), { code: "QX_BUILD_PHASE_ORDER_INVALID" });
});

test("deep-freezes cloned adapter results without exposing mutable originals", async () => {
  const original = {
    artifact: {
      metadata: { version: 1 },
      tags: ["web"]
    }
  };

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => original
      }
    }
  });

  const result = await run(orchestrator, { phases: ["compile"] });

  assert.notEqual(result.results.compile, original);
  assert.equal(Object.isFrozen(result.results.compile), true);
  assert.equal(Object.isFrozen(result.results.compile.artifact), true);
  assert.equal(Object.isFrozen(
    result.results.compile.artifact.metadata
  ), true);
  assert.equal(Object.isFrozen(
    result.results.compile.artifact.tags
  ), true);

  original.artifact.metadata.version = 2;
  original.artifact.tags.push("changed");

  assert.equal(result.results.compile.artifact.metadata.version, 1);
  assert.deepEqual(result.results.compile.artifact.tags, ["web"]);
});

test("rejects circular adapter results", async () => {
  const circular = {};
  circular.self = circular;

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => circular
      }
    }
  });

  await assert.rejects(
    run(orchestrator, { phases: ["compile"] }),
    { code: "QX_BUILD_ADAPTER_RESULT_INVALID" }
  );
});

test("rejects unsupported targets and adapter methods", () => {
  assert.throws(() => createBuildOrchestrator({
    adapters: { web: { shell: async () => ({}) } }
  }), { code: "QX_BUILD_ADAPTER_INVALID" });

  const orchestrator = createBuildOrchestrator({
    adapters: { web: allPhases() }
  });

  const androidProject = approvedProject("android-target", "android");
  const androidPlan = validPlan(androidProject);
  return assert.rejects(
    orchestrator.run({ project: androidProject, buildPlan: androidPlan, phases: ["compile"] }),
    { code: "QX_BUILD_TARGET_UNSUPPORTED" }
  );
});

test("stops subsequent phases after an adapter failure", async () => {
  const calls = [];
  const adapter = allPhases(calls);

  adapter.build = async () => {
    calls.push("build");
    throw new Error("backend failure");
  };

  const orchestrator = createBuildOrchestrator({
    adapters: { web: adapter }
  });

  await assert.rejects(run(orchestrator), error => {
    assert.equal(error.code, "QX_BUILD_PHASE_FAILED");
    assert.equal(error.cause.message, "backend failure");
    return true;
  });

  assert.deepEqual(calls, ["compile", "build"]);
});

test("honors cancellation between lifecycle phases", async () => {
  const calls = [];
  const controller = new AbortController();
  const adapter = allPhases(calls);

  adapter.compile = async () => {
    calls.push("compile");
    controller.abort();
    return { qirDigest: "qir" };
  };

  const orchestrator = createBuildOrchestrator({
    adapters: { web: adapter }
  });

  await assert.rejects(
    run(orchestrator, { signal: controller.signal }),
    { code: "QX_BUILD_CANCELLED" }
  );

  assert.deepEqual(calls, ["compile"]);
});

test("rejects adapter results exceeding structural limits", async () => {
  const deeplyNested = {};
  let cursor = deeplyNested;

  for (let index = 0; index < 35; index++) {
    cursor.child = {};
    cursor = cursor.child;
  }

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => deeplyNested
      }
    }
  });

  await assert.rejects(
    run(orchestrator, { phases: ["compile"] }),
    { code: "QX_BUILD_ADAPTER_RESULT_INVALID" }
  );
});

test("rejects adapter arrays with custom properties", async () => {
  const result = [];
  result.extra = "not allowed";

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => ({ result })
      }
    }
  });

  await assert.rejects(
    run(orchestrator, { phases: ["compile"] }),
    { code: "QX_BUILD_ADAPTER_RESULT_INVALID" }
  );
});

test("rejects adapter results containing oversized strings", async () => {
  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => ({ payload: "x".repeat(65537) })
      }
    }
  });

  await assert.rejects(
    run(orchestrator, { phases: ["compile"] }),
    { code: "QX_BUILD_ADAPTER_RESULT_INVALID" }
  );
});

test("safely preserves the __proto__ key as ordinary data", async () => {
  const payload = JSON.parse('{"__proto__":{"safe":true}}');

  const orchestrator = createBuildOrchestrator({
    adapters: {
      web: {
        compile: async () => payload
      }
    }
  });

  const result = await run(orchestrator, { phases: ["compile"] });

  assert.equal(
    Object.getPrototypeOf(result.results.compile),
    Object.prototype
  );
  assert.equal(result.results.compile.__proto__.safe, true);
});
