import { Pool } from "@neondatabase/serverless";
import { getIdentityConfig, getUser, verifyRequestOrigin } from "./firebase-auth-provider.mjs";
import { createPersistenceHandler } from "./persistence-handler.mjs";
import { createNeonPersistenceProvider } from "./neon-persistence-provider.mjs";
import { PERSISTENCE_METHODS } from "../../applications/ali-qx-web/src/persistence/provider.mjs";

export default async function handler(request) {
  const connectionString = process.env.DATABASE_URL;
  let pool = null;
  let provider = null;

  if (connectionString) {
    provider = Object.fromEntries(PERSISTENCE_METHODS.map((method) => [
      method,
      async (...args) => {
        pool ||= new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
        const adapter = createNeonPersistenceProvider({ pool });
        return adapter[method](...args);
      }
    ]));
  }

  try {
    return await createPersistenceHandler({
      getIdentityConfig,
      getUser,
      verifyRequestOrigin,
      provider
    })(request);
  } finally {
    if (pool) {
      try { await pool.end(); } catch {}
    }
  }
}

export const config = {
  path: ["/api/projects", "/api/projects/*"]
};
