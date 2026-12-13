const SESSION_COOKIE = "__Host-aliqx_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MAX_LOGIN_BODY_BYTES = 2048;
const MAX_FAILED_ATTEMPTS = 8;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const failedAttempts = new Map();

const encoder = new TextEncoder();

function securityHeaders(contentType) {
  return new Headers({
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  });
}

function textResponse(body, status = 200, extraHeaders = {}) {
  const headers = securityHeaders("text/plain; charset=utf-8");
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  return new Response(body, { status, headers });
}

function redirectResponse(location, extraHeaders = {}) {
  const headers = securityHeaders("text/plain; charset=utf-8");
  headers.set("Location", location);
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  return new Response(null, { status: 303, headers });
}

function loginPage(showError = false, status = 200) {
  const headers = securityHeaders("text/html; charset=utf-8");
  headers.set(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  );
  const error = showError
    ? '<p role="alert">بيانات الدخول غير صحيحة أو تعذّر تسجيل الدخول.</p>'
    : "";
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ALI-QX — دخول خاص</title>
<style>
:root{color-scheme:light;font-family:system-ui,sans-serif;background:#f2f4f8;color:#172033}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px}
main{width:min(100%,390px);background:#fff;border:1px solid #dfe4ed;border-radius:18px;padding:26px;box-shadow:0 12px 36px #17203312}
h1{font-size:1.35rem;margin:0 0 8px}p{color:#667085;line-height:1.6}
label{display:block;margin:16px 0 6px;font-weight:650}input{width:100%;padding:12px;border:1px solid #cfd5df;border-radius:9px;font:inherit}
button{width:100%;margin-top:20px;padding:12px;border:0;border-radius:9px;background:#263f80;color:#fff;font:inherit;font-weight:700}
[role=alert]{color:#a12626}
</style>
</head>
<body><main>
<h1>دخول خاص إلى ALI-QX</h1>
<p>هذه مساحة شخصية. لا يوجد تسجيل عام أو إنشاء حسابات جديدة.</p>
${error}
<form method="post" action="/auth/login" autocomplete="on">
<label for="email">البريد الإلكتروني</label>
<input id="email" name="email" type="email" autocomplete="username" maxlength="254" required>
<label for="password">كلمة المرور</label>
<input id="password" name="password" type="password" autocomplete="current-password" minlength="8" maxlength="8" pattern="[ -~]{8}" title="8 خانات، يمكن أن تحتوي على حروف وأرقام ورموز" required>
<button type="submit">تسجيل الدخول</button>
</form>
</main></body></html>`;
  return new Response(html, { status, headers });
}

function logoutPage() {
  const headers = securityHeaders("text/html; charset=utf-8");
  headers.set(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  );
  return new Response(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>خروج ALI-QX</title><body style="font-family:system-ui;max-width:420px;margin:15vh auto;padding:24px"><h1>إنهاء الجلسة</h1><form method="post" action="/auth/logout"><button type="submit">تسجيل الخروج</button></form></body></html>`, { status: 200, headers });
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid_base64url");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  return Array.from(signature, byte => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function configurationReady(env) {
  return typeof env.OWNER_EMAIL === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.OWNER_EMAIL) &&
    typeof env.OWNER_PASSWORD === "string" && /^[\x20-\x7E]{8}$/.test(env.OWNER_PASSWORD) &&
    typeof env.LOGIN_PEPPER === "string" && env.LOGIN_PEPPER.length >= 32 &&
    typeof env.SESSION_SIGNING_KEY === "string" && env.SESSION_SIGNING_KEY.length >= 32;
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

async function credentialTag(env) {
  return hmacHex(
    env.SESSION_SIGNING_KEY,
    `owner-v1:${env.OWNER_EMAIL.trim().toLowerCase()}:${env.OWNER_PASSWORD}`
  );
}

async function createSession(email, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = base64UrlEncode(encoder.encode(JSON.stringify({
    version: 1,
    email,
    credentialTag: await credentialTag(env),
    expiresAt: nowSeconds + SESSION_TTL_SECONDS
  })));
  const signature = await hmacHex(env.SESSION_SIGNING_KEY, payload);
  return `${payload}.${signature}`;
}

async function hasValidSession(request, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token || !configurationReady(env)) return false;
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return false;
  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = await hmacHex(env.SESSION_SIGNING_KEY, payload);
  if (!constantTimeEqual(signature, expected)) return false;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
    return decoded && decoded.version === 1 &&
      typeof decoded.email === "string" &&
      decoded.email.toLowerCase() === env.OWNER_EMAIL.toLowerCase() &&
      typeof decoded.credentialTag === "string" &&
      constantTimeEqual(decoded.credentialTag, await credentialTag(env)) &&
      Number.isSafeInteger(decoded.expiresAt) &&
      decoded.expiresAt > nowSeconds &&
      decoded.expiresAt <= nowSeconds + SESSION_TTL_SECONDS + 60;
  } catch {
    return false;
  }
}

function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Secure; HttpOnly; SameSite=Strict`;
}

function clearedSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
}

function sameOrigin(request, url) {
  return request.headers.get("Origin") === url.origin;
}

function rateLimitState(request) {
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  let entry = failedAttempts.get(key);
  if (!entry || now - entry.startedAt >= RATE_WINDOW_MS) {
    entry = { startedAt: now, count: 0 };
    failedAttempts.set(key, entry);
  }
  if (failedAttempts.size > 2048) {
    for (const [ip, item] of failedAttempts) {
      if (now - item.startedAt >= RATE_WINDOW_MS) failedAttempts.delete(ip);
    }
  }
  return { key, entry, blocked: entry.count >= MAX_FAILED_ATTEMPTS };
}

async function login(request, url, env) {
  if (request.method !== "POST") return textResponse("Method not allowed", 405, { Allow: "POST" });
  if (!sameOrigin(request, url)) return textResponse("Forbidden", 403);
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return textResponse("Unsupported media type", 415);
  }
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_LOGIN_BODY_BYTES) return textResponse("Request too large", 413);
  const body = await request.text();
  if (encoder.encode(body).length > MAX_LOGIN_BODY_BYTES) return textResponse("Request too large", 413);
  if (!configurationReady(env)) return textResponse("Private deployment is not configured", 503);

  const rate = rateLimitState(request);
  if (rate.blocked) {
    const retryAfter = Math.max(1, Math.ceil((rate.entry.startedAt + RATE_WINDOW_MS - Date.now()) / 1000));
    return textResponse("Too many attempts", 429, { "Retry-After": String(retryAfter) });
  }

  const form = new URLSearchParams(body);
  const email = (form.get("email") || "").trim().toLowerCase();
  const password = form.get("password") || "";
  if (email.length > 254 || ! /^[\x20-\x7E]{8}$/.test(password)) {
    rate.entry.count++;
    return loginPage(true, 401);
  }

  const expectedEmail = env.OWNER_EMAIL.trim().toLowerCase();
  const submittedMac = await hmacHex(env.LOGIN_PEPPER, password);
  const expectedMac = await hmacHex(env.LOGIN_PEPPER, env.OWNER_PASSWORD);
  const valid = email === expectedEmail && constantTimeEqual(submittedMac, expectedMac);
  if (!valid) {
    rate.entry.count++;
    return loginPage(true, 401);
  }

  failedAttempts.delete(rate.key);
  const token = await createSession(expectedEmail, env);
  return redirectResponse("/", { "Set-Cookie": sessionCookie(token) });
}

async function serveAsset(request, env) {
  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
    return textResponse("Static assets are not configured", 503);
  }
  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (new URL(request.url).pathname.toLowerCase().endsWith(".apk")) {
    headers.set("Content-Disposition", "attachment");
  }
  if ((headers.get("Content-Type") || "").toLowerCase().includes("text/html")) {
    headers.set(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/login") {
      if (request.method !== "GET") return textResponse("Method not allowed", 405, { Allow: "GET" });
      if (await hasValidSession(request, env)) return redirectResponse("/");
      return loginPage(false);
    }

    if (path === "/auth/login") return login(request, url, env);

    if (path === "/logout") {
      if (request.method !== "GET") return textResponse("Method not allowed", 405, { Allow: "GET" });
      if (!await hasValidSession(request, env)) return redirectResponse("/login");
      return logoutPage();
    }

    if (path === "/auth/logout") {
      if (request.method !== "POST") return textResponse("Method not allowed", 405, { Allow: "POST" });
      if (!sameOrigin(request, url)) return textResponse("Forbidden", 403);
      return redirectResponse("/login", { "Set-Cookie": clearedSessionCookie() });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return textResponse("Method not allowed", 405, { Allow: "GET, HEAD" });
    }

    if (!await hasValidSession(request, env)) {
      if (path === "/" || path === "/index.html") return redirectResponse("/login");
      return textResponse("Authentication required", 401);
    }

    return serveAsset(request, env);
  }
};