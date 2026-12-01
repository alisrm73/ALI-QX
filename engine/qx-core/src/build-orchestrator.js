import { assertBuildPlanForProject } from "./build-plan.js";

const PHASES = Object.freeze([
  "compile", "build", "run", "package", "version", "deploy"
]);

const DEFAULT_PHASES = Object.freeze([
  "compile", "build", "run", "package", "version"
]);

const PHASE_DEPENDENCIES = Object.freeze({
  compile: Object.freeze([]),
  build: Object.freeze(["compile"]),
  run: Object.freeze(["build"]),
  package: Object.freeze(["build", "run"]),
  version: Object.freeze(["package"]),
  deploy: Object.freeze(["package", "version"])
});

const ADAPTER_METHODS = new Set(PHASES);
const SAFE_TARGET = /^[a-z][a-z0-9-]{0,31}$/;

export class QXBuildOrchestratorError extends Error {
  constructor(code, message, options = {}) {
    super(message, options);
    this.name = "QXBuildOrchestratorError";
    this.code = code;
  }
}

function fail(code, message, options) {
  throw new QXBuildOrchestratorError(code, message, options);
}

function isRecord(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);
}

const RESULT_LIMITS = Object.freeze({
  maxDepth: 32,
  maxNodes: 10000,
  maxEntries: 10000,
  maxStringLength: 65536,
  maxTotalStringLength: 1000000
});

function cloneAndFreeze(value, active = new WeakSet(), copies = new WeakMap(), state = {
  nodes: 0,
  totalStringLength: 0
}, depth = 0) {
  state.nodes += 1;

  if (state.nodes > RESULT_LIMITS.maxNodes ||
      depth > RESULT_LIMITS.maxDepth) {
    fail("QX_BUILD_ADAPTER_RESULT_INVALID",
      "Adapter result exceeds structural limits");
  }

  if (typeof value === "string") {
    state.totalStringLength += value.length;

    if (value.length > RESULT_LIMITS.maxStringLength ||
        state.totalStringLength > RESULT_LIMITS.maxTotalStringLength) {
      fail("QX_BUILD_ADAPTER_RESULT_INVALID",
        "Adapter result exceeds string limits");
    }

    return value;
  }

  if (value === null || typeof value === "boolean") return value;

  if (typeof value === "number" && Number.isFinite(value)) return value;

  if (typeof value !== "object") {
    fail("QX_BUILD_ADAPTER_RESULT_INVALID",
      "Adapter results may contain only bounded JSON-compatible values");
  }

  if (active.has(value)) {
    fail("QX_BUILD_ADAPTER_RESULT_INVALID",
      "Adapter results must not contain circular references");
  }

  if (copies.has(value)) return copies.get(value);

  active.add(value);

  let output;

  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype ||
        value.length > RESULT_LIMITS.maxEntries) {
      fail("QX_BUILD_ADAPTER_RESULT_INVALID",
        "Adapter result arrays must be standard arrays within size limits");
    }

    for (const key of Reflect.ownKeys(value)) {
      if (key === "length") continue;

      if (typeof key !== "string" ||
          !/^(0|[1-9][0-9]*)$/.test(key) ||
          Number(key) >= value.length) {
        fail("QX_BUILD_ADAPTER_RESULT_INVALID",
          "Adapter result arrays must not contain custom properties");
      }

      const descriptor = Object.getOwnPropertyDescriptor(value, key);

      if (!descriptor || !descriptor.enumerable ||
          !Object.hasOwn(descriptor, "value")) {
        fail("QX_BUILD_ADAPTER_RESULT_INVALID",
          "Adapter result arrays must contain only enumerable data entries");
      }
    }

    output = [];
    copies.set(value, output);

    for (let index = 0; index < value.length; index++) {
      if (!Object.hasOwn(value, index)) {
        fail("QX_BUILD_ADAPTER_RESULT_INVALID",
          "Adapter result arrays must not contain sparse entries");
      }

      const descriptor = Object.getOwnPropertyDescriptor(
        value,
        String(index)
      );

      output.push(cloneAndFreeze(
        descriptor.value, active, copies, state, depth + 1
      ));
    }
  } else {
    if (!isRecord(value)) {
      fail("QX_BUILD_ADAPTER_RESULT_INVALID",
        "Adapter results must use plain records and arrays");
    }

    const keys = Reflect.ownKeys(value);

    if (keys.length > RESULT_LIMITS.maxEntries) {
      fail("QX_BUILD_ADAPTER_RESULT_INVALID",
        "Adapter result record exceeds the entry limit");
    }

    output = {};
    copies.set(value, output);

    for (const key of keys) {
      if (typeof key !== "string" ||
          key.length > RESULT_LIMITS.maxStringLength) {
        fail("QX_BUILD_ADAPTER_RESULT_INVALID",
          "Adapter result keys must be bounded strings");
      }

      state.totalStringLength += key.length;

      if (state.totalStringLength > RESULT_LIMITS.maxTotalStringLength) {
        fail("QX_BUILD_ADAPTER_RESULT_INVALID",
          "Adapter result exceeds the total string limit");
      }

      const descriptor = Object.getOwnPropertyDescriptor(value, key);

      if (!descriptor || !descriptor.enumerable ||
          !Object.hasOwn(descriptor, "value")) {
        fail("QX_BUILD_ADAPTER_RESULT_INVALID",
          "Adapter results must not contain accessors or hidden properties");
      }

      Object.defineProperty(output, key, {
        value: cloneAndFreeze(
          descriptor.value, active, copies, state, depth + 1
        ),
        enumerable: true,
        configurable: false,
        writable: false
      });
    }
  }

  active.delete(value);
  return Object.freeze(output);
}
function validateAdapterRegistry(adapters) {
  if (!isRecord(adapters) || Object.keys(adapters).length === 0) {
    fail("QX_BUILD_ADAPTERS_INVALID",
      "At least one named target adapter is required");
  }

  const registry = new Map();

  for (const [target, adapter] of Object.entries(adapters)) {
    if (!SAFE_TARGET.test(target) || !isRecord(adapter)) {
      fail("QX_BUILD_ADAPTER_INVALID",
        "Each target must have a valid name and adapter record");
    }

    if (Object.keys(adapter).some(method => !ADAPTER_METHODS.has(method))) {
      fail("QX_BUILD_ADAPTER_INVALID",
        "Target adapters may expose only registered lifecycle phases");
    }

    const methods = {};
    for (const phase of PHASES) {
      if (adapter[phase] !== undefined &&
          typeof adapter[phase] !== "function") {
        fail("QX_BUILD_ADAPTER_INVALID",
          "Adapter phase " + phase + " must be a function");
      }
      if (typeof adapter[phase] === "function") {
        methods[phase] = adapter[phase];
      }
    }

    if (Object.keys(methods).length === 0) {
      fail("QX_BUILD_ADAPTER_INVALID",
        "A target adapter must implement at least one lifecycle phase");
    }

    registry.set(target, Object.freeze(methods));
  }

  return registry;
}

function validatePhases(phases) {
  if (!Array.isArray(phases) || phases.length === 0 ||
      phases.some(phase => !PHASES.includes(phase)) ||
      new Set(phases).size !== phases.length) {
    fail("QX_BUILD_PHASES_INVALID",
      "Phases must be a non-empty list of unique registered phases");
  }

  const indexes = phases.map(phase => PHASES.indexOf(phase));
  if (indexes.some((index, position) =>
    position > 0 && index <= indexes[position - 1])) {
    fail("QX_BUILD_PHASE_ORDER_INVALID",
      "Lifecycle phases must follow canonical order");
  }

  const included = new Set(phases);
  for (const phase of phases) {
    for (const dependency of PHASE_DEPENDENCIES[phase]) {
      if (!included.has(dependency)) {
        fail("QX_BUILD_PHASE_DEPENDENCY_MISSING",
          "Phase " + phase + " requires preceding phase " + dependency);
      }
    }
  }

  return Object.freeze([...phases]);
}

function validateProjectContext(project, buildPlan) {
  try {
    assertBuildPlanForProject(project, buildPlan);
  } catch (error) {
    throw error;
  }
}

function validateAdapterResult(result, phase) {
  if (!isRecord(result)) {
    fail("QX_BUILD_ADAPTER_RESULT_INVALID",
      "Adapter phase " + phase + " must return a plain record");
  }
  return cloneAndFreeze(result);
}

export function createBuildOrchestrator({
  adapters,
  authorizeDeploy
} = {}) {
  const registry = validateAdapterRegistry(adapters);

  if (authorizeDeploy !== undefined &&
      typeof authorizeDeploy !== "function") {
    fail("QX_BUILD_DEPLOY_GATE_INVALID",
      "authorizeDeploy must be a trusted host authorization function");
  }

  return Object.freeze({
    targets: Object.freeze([...registry.keys()]),

    async run({
      target: requestedTarget,
      project,
      buildPlan,
      phases = DEFAULT_PHASES,
      signal
    } = {}) {
      validateProjectContext(project, buildPlan);

      const selectedPhases = validatePhases(phases);

      const target = project.target;
      if (requestedTarget !== undefined) {
        fail("QX_BUILD_TARGET_SOURCE_INVALID",
          "Build target must come from the approved project manifest, not a separate run option");
      }
      if (typeof target !== "string" || !registry.has(target)) {
        fail("QX_BUILD_TARGET_UNSUPPORTED",
          "No registered adapter exists for the approved project's target");
      }

      if (signal !== undefined &&
          (!signal || typeof signal.aborted !== "boolean" ||
            typeof signal.addEventListener !== "function")) {
        fail("QX_BUILD_SIGNAL_INVALID",
          "signal must be an AbortSignal when supplied");
      }

      if (selectedPhases.includes("deploy") &&
          typeof authorizeDeploy !== "function") {
        fail("QX_BUILD_DEPLOY_NOT_AUTHORIZED",
          "Deployment requires a host-provided authorization capability");
      }

      const adapter = registry.get(target);
      const completed = [];
      const results = {};

      for (const phase of selectedPhases) {
        if (signal?.aborted) {
          fail("QX_BUILD_CANCELLED",
            "Build lifecycle cancelled before phase " + phase);
        }

        if (phase === "deploy") {
          let approved = false;
          try {
            approved = await authorizeDeploy(Object.freeze({
              target,
              projectId: project.projectId,
              projectDigest: project.digest,
              projectRevision: project.revision,
              buildPlanDigest: buildPlan.digest
            })) === true;
          } catch {
            approved = false;
          }

          if (!approved) {
            fail("QX_BUILD_DEPLOY_NOT_AUTHORIZED",
              "The host did not authorize deployment for this project and build plan");
          }
        }

        const execute = adapter[phase];
        if (typeof execute !== "function") {
          fail("QX_BUILD_PHASE_UNSUPPORTED",
            "Target " + target + " does not implement phase " + phase);
        }

        const context = Object.freeze({
          target,
          phase,
          project,
          projectDigest: project.digest,
          buildPlan,
          previousResults: Object.freeze({ ...results }),
          signal: signal ?? null
        });

        let result;
        try {
          result = await execute(context);
        } catch (error) {
          fail("QX_BUILD_PHASE_FAILED",
            "Target " + target + " failed during phase " + phase,
            { cause: error });
        }

        results[phase] = validateAdapterResult(result, phase);
        completed.push(phase);
      }

      return Object.freeze({
        status: "completed",
        target,
        projectDigest: project.digest,
        buildPlanDigest: buildPlan.digest,
        completedPhases: Object.freeze(completed),
        results: Object.freeze(results)
      });
    }
  });
}

export const BUILD_LIFECYCLE_PHASES = PHASES;
export const DEFAULT_BUILD_LIFECYCLE_PHASES = DEFAULT_PHASES;
