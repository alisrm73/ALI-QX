import { getIdentityConfig, verifyRequestOrigin } from "./netlify-auth-provider.mjs";

const MAX_BODY_BYTES = 16 * 1024;
const HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8"
});

function response(status, body) {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

function allowedEmails() {
  return new Set(String(process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS || "")
    .split(/[;,\n]/).map((value) => value.trim().toLowerCase()).filter(Boolean));
}

export default async function handler(request) {
  if (request.method !== "POST") return response(405, { error: "METHOD_NOT_ALLOWED" });
  try { verifyRequestOrigin(request); }
  catch { return response(403, { error: "CROSS_ORIGIN_REQUEST_DENIED" }); }

  const config = getIdentityConfig();
  if (!config) return response(503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
    return response(415, { error: "CONTENT_TYPE_MUST_BE_JSON" });
  }
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return response(413, { error: "REQUEST_TOO_LARGE" });

  let input;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return response(413, { error: "REQUEST_TOO_LARGE" });
    input = JSON.parse(raw);
  } catch { return response(400, { error: "INVALID_JSON_BODY" }); }

  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !["email", "password"].includes(key))) {
    return response(400, { error: "INVALID_SIGNUP_INPUT" });
  }
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      Array.from(password).filter((character) => !/\s/u.test(character)).length < 8) {
    return response(400, { error: "INVALID_SIGNUP_INPUT" });
  }

  const allowlist = allowedEmails();
  if (!allowlist.size || !allowlist.has(email)) return response(403, { error: "SIGNUP_NOT_APPROVED" });

  let upstream;
  try {
    const redirectTo = new URL("/login.html", request.url).href;
    upstream = await fetch(config.url + "/auth/v1/signup?redirect_to=" + encodeURIComponent(redirectTo), {
      method: "POST",
      headers: { apikey: config.key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    return response(503, { error: "AUTHENTICATION_UNAVAILABLE" });
  }

  const body = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const status = upstream.status >= 400 && upstream.status < 500 ? upstream.status : 503;
    return response(status, { error: status === 503 ? "AUTHENTICATION_UNAVAILABLE" : "SIGNUP_REJECTED" });
  }
  return response(200, body);
}

export const config = { path: "/api/auth/signup" };
