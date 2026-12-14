import { Pool } from "@neondatabase/serverless";
import { getIdentityConfig, getUser, verifyRequestOrigin } from "./netlify-auth-provider.mjs";
import { createPersistenceHandler } from "./persistence-handler.mjs";
import { createNeonPersistenceProvider } from "./neon-persistence-provider.mjs";

const connectionString = process.env.DATABASE_URL;
const pool = connectionString
  ? new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000
    })
  : null;

const provider = pool ? createNeonPersistenceProvider({ pool }) : null;

export default createPersistenceHandler({
  getIdentityConfig,
  getUser,
  verifyRequestOrigin,
  provider
});

export const config = {
  path: ["/api/projects", "/api/projects/*"]
};
