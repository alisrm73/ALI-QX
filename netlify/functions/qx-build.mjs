import { createQxBuildHandler } from "./qx-build-handler.mjs";

export default createQxBuildHandler({
  isPersistenceConfigured: () => Boolean(process.env.DATABASE_URL)
});

export const config = {
  path: ["/api/health", "/api/qx/build"]
};
