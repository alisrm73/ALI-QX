import { getIdentityConfig, getUser, verifyRequestOrigin } from "./netlify-auth-provider.mjs";

const HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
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

  let user;
  try { user = await getUser(request); }
  catch { return response(503, { error: "AUTHENTICATION_UNAVAILABLE" }); }
  if (!user) return response(401, { error: "AUTHENTICATION_REQUIRED" });
  if (!Array.isArray(user.roles) || !user.roles.includes("member")) {
    return response(403, { error: "INSUFFICIENT_ROLE" });
  }

  let input;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return response(413, { error: "REQUEST_TOO_LARGE" });
    input = JSON.parse(raw);
  } catch { return response(400, { error: "INVALID_JSON_BODY" }); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => key !== "email")) {
    return response(400, { error: "INVALID_EMAIL_UPDATE" });
  }

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response(400, { error: "INVALID_EMAIL_UPDATE" });
  }
  if (!allowedEmails().has(email)) return response(403, { error: "EMAIL_NOT_APPROVED" });

  const ownerEmail = String(process.env.ALI_QX_OWNER_EMAIL || "").trim().toLowerCase();
  if (ownerEmail && user.email === ownerEmail && email !== ownerEmail) {
    return response(409, { error: "OWNER_EMAIL_CHANGE_REQUIRES_MIGRATION" });
  }

  const authorization = request.headers.get("authorization") || "";
  const token = /^Bearer\s+([^\s]+)$/i.exec(authorization)?.[1];
  if (!token) return response(401, { error: "AUTHENTICATION_REQUIRED" });

  let upstream;
  try {
    const redirectTo = new URL("/login.html", request.url).href;
    upstream = await fetch(config.url + "/auth/v1/user?redirect_to=" + encodeURIComponent(redirectTo), {
      method: "PATCH",
      headers: {
        apikey: config.key,
        authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(10000)
    });
  } catch { return response(503, { error: "AUTHENTICATION_UNAVAILABLE" }); }

  const body = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const status = upstream.status >= 400 && upstream.status < 500 ? upstream.status : 503;
    return response(status, { error: status === 503 ? "AUTHENTICATION_UNAVAILABLE" : "EMAIL_UPDATE_REJECTED" });
  }
  return response(200, body);
}

export const config = { path: "/api/auth/change-email" };
