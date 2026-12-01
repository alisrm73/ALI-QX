import { assertBuildPlanForProject } from "./build-plan.js";

function fail(code, message) {
  const error = new Error(message);
  error.name = "QXProjectLifecycleHostError";
  error.code = code;
  throw error;
}

function isRecord(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);
}

/**
 * Binds the VM lifecycle capability to one approved project, its exact build
 * plan, and the existing target orchestrator. The VM cannot supply or override
 * project identity, target, build plan, or deployment authorization.
 */
export function createProjectLifecycleHost({
  orchestrator,
  project,
  buildPlan
} = {}) {
  if (!orchestrator || typeof orchestrator.run !== "function") {
    fail(
      "QX_BUILD_LIFECYCLE_HOST_INVALID",
      "A trusted build orchestrator with a run method is required"
    );
  }

  assertBuildPlanForProject(project, buildPlan);

  return Object.freeze({
    async execute(request) {
      if (!isRecord(request) ||
          Object.keys(request).some(key =>
            !["phases", "locations", "signal"].includes(key)) ||
          !Array.isArray(request.phases) ||
          !Array.isArray(request.locations) ||
          request.locations.length !== request.phases.length ||
          request.locations.some(location => !isRecord(location))) {
        fail(
          "QX_BUILD_LIFECYCLE_REQUEST_INVALID",
          "VM lifecycle request must contain matching phases and source locations"
        );
      }

      const sourceLocations = Object.freeze(request.locations.map(location => {
        const descriptors = Object.getOwnPropertyDescriptors(location);
        const copy = {};
        for (const key of Reflect.ownKeys(descriptors)) {
          const descriptor = descriptors[key];
          if (typeof key !== "string" || !descriptor.enumerable ||
              !Object.hasOwn(descriptor, "value")) {
            fail(
              "QX_BUILD_LIFECYCLE_REQUEST_INVALID",
              "Lifecycle source locations must contain plain data fields"
            );
          }
          const value = descriptor.value;
          if (value !== null && typeof value !== "string" &&
              typeof value !== "boolean" &&
              !(typeof value === "number" && Number.isFinite(value))) {
            fail(
              "QX_BUILD_LIFECYCLE_REQUEST_INVALID",
              "Lifecycle source location fields must be scalar JSON values"
            );
          }
          copy[key] = value;
        }
        return Object.freeze(copy);
      }));

      const result = await orchestrator.run({
        project,
        buildPlan,
        phases: request.phases,
        signal: request.signal ?? undefined
      });

      return Object.freeze({
        ...result,
        sourceLocations
      });
    }
  });
}
