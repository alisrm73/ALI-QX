import { getIdentityConfig, getUser, verifyRequestOrigin } from "./netlify-auth-provider.mjs";
import { createQxBuildHandler } from "./qx-build-handler.mjs";

export default createQxBuildHandler({
  getIdentityConfig,
  getUser,
  verifyRequestOrigin,
  isPersistenceConfigured: () => Boolean(process.env.DATABASE_URL)
});

export const config = {
  path: ["/api/health", "/api/auth/session", "/api/qx/build"]
};
