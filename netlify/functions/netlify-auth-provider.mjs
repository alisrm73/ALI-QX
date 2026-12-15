const SUPABASE_URL = String(process.env.ALI_QX_SUPABASE_URL || "https://aqchhukgjsqllfqfmbca.supabase.co").replace(/\/+$/, "");
const SUPABASE_KEY = String(process.env.ALI_QX_SUPABASE_PUBLISHABLE_KEY || "");
const ALLOWED_EMAILS = new Set(String(process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS || "")
  .split(/[;,\n]/).map((value) => value.trim().toLowerCase()).filter(Boolean));
const OWNER_EMAIL = String(process.env.ALI_QX_OWNER_EMAIL || "").trim().toLowerCase();
const LEGACY_OWNER_ID = String(process.env.ALI_QX_LEGACY_OWNER_ID || "").trim();

export function getIdentityConfig() {
  return SUPABASE_URL && SUPABASE_KEY ? { url: SUPABASE_URL, key: SUPABASE_KEY } : null;
}

export function verifyRequestOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
    throw new Error("Missing request origin.");
  }
  let supplied;
  try { supplied = new URL(origin).origin; } catch { throw new Error("Invalid request origin."); }
  if (supplied !== new URL(request.url).origin) throw new Error("Untrusted request origin.");
}

export async function getUser(request) {
  const config = getIdentityConfig();
  if (!config) throw new Error("Supabase authentication is not configured.");
  const authorization = request?.headers?.get("authorization") || "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return null;

  const response = await fetch(config.url + "/auth/v1/user", {
    method: "GET",
    headers: {
      apikey: config.key,
      authorization: "Bearer " + match[1],
      accept: "application/json"
    },
    signal: AbortSignal.timeout(8000)
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Supabase user verification failed.");
  const user = await response.json();
  if (!user || typeof user.id !== "string" || typeof user.email !== "string") return null;

  if (!user.email_confirmed_at && !user.confirmed_at) return null;
  const email = user.email.trim().toLowerCase();
  const allowed = ALLOWED_EMAILS.has(email);
  const ownerMatch = Boolean(OWNER_EMAIL && email === OWNER_EMAIL);
  const id = ownerMatch && LEGACY_OWNER_ID ? LEGACY_OWNER_ID : user.id;
  return {
    id,
    supabaseId: user.id,
    email,
    roles: allowed ? ["member"] : [],
    appMetadata: user.app_metadata || {}
  };
}
