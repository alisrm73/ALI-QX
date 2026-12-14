import { Pool } from "@neondatabase/serverless";
import { getIdentityConfig, getUser, verifyRequestOrigin } from "./netlify-auth-provider.mjs";
import { createPersistenceHandler } from "./persistence-handler.mjs";
import { createNeonPersistenceProvider } from "./neon-persistence-provider.mjs";

export default async function handler(request) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return createPersistenceHandler({
      getIdentityConfig,
      getUser,
      verifyRequestOrigin,
      provider: null
    })(request);
  }

  // Netlify functions are short-lived: create and close the WebSocket pool per invocation.
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const provider = createNeonPersistenceProvider({ pool });
    return await createPersistenceHandler({
      getIdentityConfig,
      getUser,
      verifyRequestOrigin,
      provider
    })(request);
  } finally {
    try { await pool.end(); } catch {}
  }
}

export const config = {
  path: ["/api/projects", "/api/projects/*"]
};
