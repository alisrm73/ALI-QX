const SESSION_COOKIE = "__Host-aliqx_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MAX_BODY_BYTES = 2048;
const MAX_FAILED_ATTEMPTS = 8;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const failedAttempts = new Map();
const encoder = new TextEncoder();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.com$/i;
const PASSWORD_PATTERN = /^[A-Za-z0-9]{8}$/;

function headers(type = "text/plain; charset=utf-8") {
  return new Headers({
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  });
}

function textResponse(body, status = 200, extra = {}) {
  const h = headers();
  for (const [key, value] of Object.entries(extra)) h.set(key, value);
  return new Response(body, { status, headers: h });
}

function redirect(location, extra = {}) {
  const h = headers();
  h.set("Location", location);
  for (const [key, value] of Object.entries(extra)) h.set(key, value);
  return new Response(null, { status: 303, headers: h });
}

function page(kind = "login", error = "", status = 200, success = "") {
  const registering = kind === "register";
  const h = headers("text/html; charset=utf-8");
  h.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  const emailPattern = "[^@]+@[^@]+\\.com";
  const csrfToken = createCsrfToken();
  h.append("Set-Cookie", csrfCookie(csrfToken));
  const message = error ? '<p role="alert">' + error + '</p>' : success ? '<p role="status">' + success + '</p>' : "";
  const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ALI-QX — ${registering ? "إنشاء حساب" : "تسجيل الدخول"}</title>
<style>
:root{color-scheme:light;font-family:system-ui,sans-serif;background:#f2f4f8;color:#172033}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px}
main{width:min(100%,390px);background:#fff;border:1px solid #dfe4ed;border-radius:18px;padding:26px;box-shadow:0 12px 36px #17203312}
h1{font-size:1.35rem;margin:0 0 8px}p{color:#667085;line-height:1.6}
label{display:block;margin:16px 0 6px;font-weight:650}input{width:100%;padding:12px;border:1px solid #cfd5df;border-radius:9px;font:inherit}
button{width:100%;margin-top:20px;padding:12px;border:0;border-radius:9px;background:#263f80;color:#fff;font:inherit;font-weight:700}
a{color:#263f80} [role=alert]{color:#a12626}[role=status]{color:#176b3a}
</style></head><body><main>
<h1>${registering ? "إنشاء حساب جديد" : "تسجيل الدخول إلى ALI-QX"}</h1>
<p>${registering ? "أنشئ حسابك بالبريد الإلكتروني وكلمة مرور من 8 أحرف أو أرقام إنجليزية." : "أدخل بيانات حسابك للمتابعة."}</p>
${message}
<form method="post" action="${registering ? "/auth/register" : "/auth/login"}" autocomplete="on">
<input type="hidden" name="_csrf" value="${csrfToken}">
<label for="email">البريد الإلكتروني</label>
<input id="email" name="email" type="email" autocomplete="email" maxlength="254" pattern="${emailPattern}" title="أدخل بريداً إلكترونياً ينتهي بـ .com" required>
<label for="password">كلمة المرور</label>
<input id="password" name="password" type="password" autocomplete="${registering ? "new-password" : "current-password"}" minlength="8" maxlength="8" pattern="[A-Za-z0-9]{8}" title="8 أحرف أو أرقام إنجليزية فقط" required>
<button type="submit">${registering ? "إنشاء الحساب" : "تسجيل الدخول"}</button>
</form>
<p>${registering ? 'لديك حساب؟ <a href="/login">تسجيل الدخول</a>' : 'ليس لديك حساب؟ <a href="/register">إنشاء حساب جديد</a>'}</p>
</main></body></html>`;
  return new Response(html, { status, headers: h });
}

function portalHome() {
  const h = headers("text/html; charset=utf-8");
  h.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ALI-QX</title><body style="font-family:system-ui;max-width:480px;margin:15vh auto;padding:24px"><h1>تم تسجيل الدخول إلى ALI-QX</h1><p>تم إنشاء الجلسة بنجاح. محتوى تطبيق ALI-QX لم يُرفع إلى بوابة النشر بعد.</p><form method="post" action="/auth/logout"><button type="submit">تسجيل الخروج</button></form></body></html>', { status: 200, headers: h });
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlDecode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid_base64url");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}
async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  return Array.from(signature, byte => byte.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}
function configurationReady(env) {
  return !!env.USERS_DB && typeof env.USERS_DB.prepare === "function" &&
    typeof env.SESSION_SIGNING_KEY === "string" && env.SESSION_SIGNING_KEY.length >= 32;
}
function validEmail(value) {
  return typeof value === "string" && value.length <= 254 && EMAIL_PATTERN.test(value);
}
function cookieValue(request, name = SESSION_COOKIE) {
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i >= 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Secure; HttpOnly; SameSite=Strict`;
}
function csrfCookie(token) {
  return `__Host-aliqx_csrf=${token}; Path=/; Secure; HttpOnly; SameSite=Strict`;
}
function createCsrfToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
}
function clearedCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
}
function sameOrigin(request, url) {
  const origin = request.headers.get("Origin");
  if (origin !== null) {
    try {
      return new URL(origin).origin === url.origin;
    } catch {
      return false;
    }
  }
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite) return fetchSite === "same-origin";
  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return new URL(referer).origin === url.origin;
    } catch {
      return false;
    }
  }
  return false;
}
function rateLimit(request) {
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  let entry = failedAttempts.get(key);
  if (!entry || now - entry.startedAt >= RATE_WINDOW_MS) {
    entry = { startedAt: now, count: 0 };
    failedAttempts.set(key, entry);
  }
  if (failedAttempts.size > 2048) {
    for (const [ip, item] of failedAttempts) if (now - item.startedAt >= RATE_WINDOW_MS) failedAttempts.delete(ip);
  }
  return { key, entry, blocked: entry.count >= MAX_FAILED_ATTEMPTS };
}
async function readForm(request) {
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/x-www-form-urlencoded")) return null;
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_BODY_BYTES) return null;
  const body = await request.text();
  if (encoder.encode(body).length > MAX_BODY_BYTES) return null;
  return new URLSearchParams(body);
}
async function derivePassword(password, salt) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 20000, hash: "SHA-256" }, material, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
}
function hexToBytes(value) {
  return Uint8Array.from(value.match(/.{2}/g) || [], pair => parseInt(pair, 16));
}
async function getUser(env, email) {
  return env.USERS_DB.prepare("SELECT email, password_salt, password_hash FROM users WHERE email = ?1 LIMIT 1").bind(email).first();
}
async function createSession(user, env, now = Math.floor(Date.now() / 1000)) {
  const tag = await hmacHex(env.SESSION_SIGNING_KEY, `user-v1:${user.email}:${user.password_hash}`);
  const payload = base64UrlEncode(encoder.encode(JSON.stringify({ v: 1, email: user.email, tag, exp: now + SESSION_TTL_SECONDS })));
  return `${payload}.${await hmacHex(env.SESSION_SIGNING_KEY, payload)}`;
}
async function hasValidSession(request, env, now = Math.floor(Date.now() / 1000)) {
  if (!configurationReady(env)) return false;
  const token = cookieValue(request);
  if (!token) return false;
  const split = token.lastIndexOf(".");
  if (split <= 0) return false;
  const payload = token.slice(0, split), signature = token.slice(split + 1);
  if (!/^[a-f0-9]{64}$/.test(signature) || !constantTimeEqual(signature, await hmacHex(env.SESSION_SIGNING_KEY, payload))) return false;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
    if (!decoded || decoded.v !== 1 || typeof decoded.email !== "string" || !Number.isSafeInteger(decoded.exp) || decoded.exp <= now || decoded.exp > now + SESSION_TTL_SECONDS + 60) return false;
    const user = await getUser(env, decoded.email);
    if (!user) return false;
    const tag = await hmacHex(env.SESSION_SIGNING_KEY, `user-v1:${user.email}:${user.password_hash}`);
    return constantTimeEqual(decoded.tag, tag);
  } catch {
    return false;
  }
}
async function authenticate(request, url, env, action) {
  if (request.method !== "POST") return textResponse("Method not allowed", 405, { Allow: "POST" });
  if (!configurationReady(env)) return textResponse("Registration service is not configured", 503);
  const form = await readForm(request);
  if (!form) return textResponse("Invalid request", 400);
  const origin = request.headers.get("Origin");
  let originMatches = false;
  if (origin !== null) {
    try { originMatches = new URL(origin).origin === url.origin; } catch { originMatches = false; }
  }
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  const referer = request.headers.get("Referer");
  let refererMatches = false;
  if (referer) {
    try { refererMatches = new URL(referer).origin === url.origin; } catch { refererMatches = false; }
  }
  const metadataAllows = fetchSite === "same-origin" || refererMatches;
  const cookieToken = cookieValue(request, "__Host-aliqx_csrf");
  const formToken = form.get("_csrf") || "";
  const csrfMatches = !!cookieToken && constantTimeEqual(cookieToken, formToken);
  if (!originMatches && !metadataAllows && !csrfMatches) return textResponse("Forbidden", 403);
  const email = (form.get("email") || "").trim().toLowerCase();
  const password = form.get("password") || "";
  if (!validEmail(email) || !PASSWORD_PATTERN.test(password)) {
    return page(action, "تحقق من البريد المنتهي بـ .com وكلمة المرور (8 أحرف أو أرقام إنجليزية).", 400);
  }
  const rate = rateLimit(request);
  if (rate.blocked) {
    const retry = Math.max(1, Math.ceil((rate.entry.startedAt + RATE_WINDOW_MS - Date.now()) / 1000));
    return textResponse("Too many attempts", 429, { "Retry-After": String(retry) });
  }
  if (action === "register") {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const saltHex = Array.from(salt, b => b.toString(16).padStart(2, "0")).join("");
    const passwordHash = await derivePassword(password, salt);
    try {
      await env.USERS_DB.prepare("INSERT INTO users (email, password_salt, password_hash, created_at) VALUES (?1, ?2, ?3, ?4)")
        .bind(email, saltHex, passwordHash, Math.floor(Date.now() / 1000)).run();
    } catch {
      rate.entry.count++;
      return page("register", "هذا البريد مسجل مسبقاً. سجّل الدخول بدلاً من إنشاء حساب جديد.", 409);
    }
    failedAttempts.delete(rate.key);
    const user = { email, password_hash: passwordHash };
    return redirect("/", { "Set-Cookie": sessionCookie(await createSession(user, env)) });
  }
  const user = await getUser(env, email);
  const salt = user?.password_salt ? hexToBytes(user.password_salt) : new Uint8Array(16);
  const submittedHash = await derivePassword(password, salt);
  if (!user || !constantTimeEqual(submittedHash, user.password_hash)) {
    rate.entry.count++;
    return page("login", "البريد الإلكتروني أو كلمة المرور غير صحيحة.", 401);
  }
  failedAttempts.delete(rate.key);
  return redirect("/", { "Set-Cookie": sessionCookie(await createSession(user, env)) });
}
async function serveAsset(request, env) {
  if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") return portalHome();
  const response = await env.ASSETS.fetch(request);
  const h = new Headers(response.headers);
  h.set("Cache-Control", "private, no-store");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Frame-Options", "DENY");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (new URL(request.url).pathname.toLowerCase().endsWith(".apk")) h.set("Content-Disposition", "attachment");
  if ((h.get("Content-Type") || "").toLowerCase().includes("text/html")) {
    h.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
}
function logoutPage() {
  const h = headers("text/html; charset=utf-8");
  h.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>خروج ALI-QX</title><body style="font-family:system-ui;max-width:420px;margin:15vh auto;padding:24px"><h1>إنهاء الجلسة</h1><form method="post" action="/auth/logout"><button type="submit">تسجيل الخروج</button></form></body></html>', { status: 200, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (path === "/login" || path === "/register") {
      if (request.method !== "GET") return textResponse("Method not allowed", 405, { Allow: "GET" });
      if (await hasValidSession(request, env)) return redirect("/");
      return page(path === "/register" ? "register" : "login", "", 200, url.searchParams.get("registered") === "1" ? "تم إنشاء الحساب بنجاح. يمكنك تسجيل الدخول." : "");
    }
    if (path === "/auth/login") return authenticate(request, url, env, "login");
    if (path === "/auth/register") return authenticate(request, url, env, "register");
    if (path === "/logout") {
      if (request.method !== "GET") return textResponse("Method not allowed", 405, { Allow: "GET" });
      if (!await hasValidSession(request, env)) return redirect("/login");
      return logoutPage();
    }
    if (path === "/auth/logout") {
      if (request.method !== "POST") return textResponse("Method not allowed", 405, { Allow: "POST" });
      if (!sameOrigin(request, url)) return textResponse("Forbidden", 403);
      return redirect("/login", { "Set-Cookie": clearedCookie() });
    }
    if (request.method !== "GET" && request.method !== "HEAD") return textResponse("Method not allowed", 405, { Allow: "GET, HEAD" });
    if (!await hasValidSession(request, env)) {
      if (path === "/" || path === "/index.html") return redirect("/login");
      return textResponse("Authentication required", 401);
    }
    return serveAsset(request, env);
  }
};
