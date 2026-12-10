import { createAndroidBuildHost } from "./android-build-host.js";
import { createAndroidBuildAdapter } from "./android-build-adapter.js";
import { createBuildOrchestrator } from "./build-orchestrator.js";
import { createProjectLifecycleHost } from "./project-lifecycle-host.js";

/**
 * Creates the production Android build path for approved ALI-QX projects.
 * The caller supplies a dedicated absolute workspace; this factory never
 * installs tools or authorizes deployment.
 */
export function createAndroidBuildRuntime({
  workspaceDirectory,
  ...hostOptions
} = {}) {
  const host = createAndroidBuildHost({
    workspaceDirectory,
    ...hostOptions
  });
  const adapter = createAndroidBuildAdapter(host);
  const orchestrator = createBuildOrchestrator({
    adapters: { android: adapter }
  });

  return Object.freeze({
    host,
    adapter,
    orchestrator,

    run({ project, buildPlan, signal } = {}) {
      return orchestrator.run({ project, buildPlan, signal });
    },

    createLifecycleHost({ project, buildPlan } = {}) {
      return createProjectLifecycleHost({
        orchestrator,
        project,
        buildPlan
      });
    }
  });
}
