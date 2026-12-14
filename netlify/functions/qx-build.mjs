import { getIdentityConfig, getUser, verifyRequestOrigin } from "./netlify-auth-provider.mjs";
import { createQxBuildHandler } from "./qx-build-handler.mjs";

export default createQxBuildHandler({ getIdentityConfig, getUser, verifyRequestOrigin });

export const config = {
  path: ["/api/health", "/api/qx/build"]
};
