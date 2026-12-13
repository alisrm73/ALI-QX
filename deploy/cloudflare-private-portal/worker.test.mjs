import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const BASE = "https://private-ali-qx.example.workers.dev";

function makeEnv(overrides = {}) {
  return {
    OWNER_EMAIL: "owner@example.com",
    OWNER_PASSWORD: "Ab7Cd9Ef",
    LOGIN_PEPPER: "p".repeat(40),
    SESSION_SIGNING_KEY: "s".repeat(40),
    ASSETS: {
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/missing") return new Response("Not found", { status: 404 });
        return new Response(`asset:${path}`, {
          status: 200,
          headers: { "Content-Type": path.endsWith(".apk") ? "application/vnd.android.package-archive" : "text/plain" }
        });
      }
    },
    ...overrides
  };
}

function request(path, options = {}) {
  return new Request(`${BASE}${path}`, options);
}

async function login(env, ip = "198.51.100.10", credentials = {}) {
  const body = new URLSearchParams({
    email: credentials.email ?? "owner@example.com",
    password: credentials.password ?? "Ab7Cd9Ef"
  });
  return worker.fetch(request("/auth/login", {
    method: "POST",
    headers: {
      Origin: BASE,
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": ip
    },
    body
  }), env);
}

function cookieFrom(response) {
  const cookie = response.headers.get("Set-Cookie");
  assert.ok(cookie, "expected Set-Cookie header");
  return cookie.split(";", 1)[0];
}

test("unauthenticated root redirects to the private login page", async () => {
  const response = await worker.fetch(request("/"), makeEnv());
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/login");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("login page has owner-only credentials and no public registration", async () => {
  const response = await worker.fetch(request("/login"), makeEnv());
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(body, /name="email"/);
  assert.match(body, /name="password"/);
  assert.match(body, /minlength="8"/);
  assert.match(body, /maxlength="8"/);
  assert.match(body, /pattern="\\[A-Za-z0-9\\]\\{8\\}"/);
  assert.doesNotMatch(body, /register|sign up|create account/i);
  assert.match(response.headers.get("Content-Security-Policy"), /frame-ancestors 'none'/);
});

test("valid owner login creates a signed secure HttpOnly session", async () => {
  const response = await login(makeEnv(), "198.51.100.11");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/");
  const cookie = response.headers.get("Set-Cookie");
  assert.match(cookie, /^__Host-aliqx_session=/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
});

test("owner password policy accepts exactly eight ASCII letters and digits", async () => {
  const response = await login(makeEnv(), "198.51.100.111", { password: "Ab7Cd9Ef" });
  assert.equal(response.status, 303);
});

test("owner password policy rejects non-alphanumeric and non-eight-character passwords", async () => {
  for (const password of ["Ab7Cd9E", "Ab7Cd9Ef0", "Ab7Cd9!f", "abcdefgh"]) {
    const response = await login(makeEnv(), `198.51.100.${120 + password.length}`, { password });
    assert.equal(response.status, 401);
  }
});

test("wrong owner credentials never create a session", async () => {
  const response = await login(makeEnv(), "198.51.100.12", { password: "wrong-password-123456" });
  assert.equal(response.status, 401);
  assert.match(await response.text(), /بيانات الدخول غير صحيحة/);
  assert.equal(response.headers.get("Set-Cookie"), null);
});

test("authenticated session can fetch protected Web assets without public caching", async () => {
  const env = makeEnv();
  const signedIn = await login(env, "198.51.100.13");
  const cookie = cookieFrom(signedIn);
  const response = await worker.fetch(request("/app.js", { headers: { Cookie: cookie } }), env);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "asset:/app.js");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
});

test("authenticated APK is delivered as an attachment", async () => {
  const env = makeEnv();
  const signedIn = await login(env, "198.51.100.14");
  const response = await worker.fetch(request("/downloads/ali-qx.apk", {
    headers: { Cookie: cookieFrom(signedIn) }
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Disposition"), "attachment");
});

test("logout expires the owner session and returns to login", async () => {
  const env = makeEnv();
  const signedIn = await login(env, "198.51.100.15");
  const response = await worker.fetch(request("/auth/logout", {
    method: "POST",
    headers: { Origin: BASE, Cookie: cookieFrom(signedIn) }
  }), env);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/login");
  assert.match(response.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("login rejects cross-origin requests", async () => {
  const env = makeEnv();
  const response = await worker.fetch(request("/auth/login", {
    method: "POST",
    headers: {
      Origin: "https://attacker.example",
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ email: "owner@example.com", password: "Ab7Cd9Ef" })
  }), env);
  assert.equal(response.status, 403);
});

test("login fails closed when owner secrets are missing", async () => {
  const env = makeEnv({ OWNER_PASSWORD: undefined });
  const response = await login(env, "198.51.100.16");
  assert.equal(response.status, 503);
  assert.match(await response.text(), /not configured/);
});

test("login rejects oversized request bodies", async () => {
  const env = makeEnv();
  const response = await worker.fetch(request("/auth/login", {
    method: "POST",
    headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" },
    body: "x=" + "a".repeat(3000)
  }), env);
  assert.equal(response.status, 413);
});

test("login rate limit blocks repeated failures for the same client address", async () => {
  const env = makeEnv();
  const ip = "198.51.100.17";
  for (let index = 0; index < 8; index++) {
    const response = await login(env, ip, { password: "not-the-owner-password-123" });
    assert.equal(response.status, 401);
  }
  const blocked = await login(env, ip, { password: "not-the-owner-password-123" });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
});

test("unauthenticated non-root assets are not leaked", async () => {
  const response = await worker.fetch(request("/app.js"), makeEnv());
  assert.equal(response.status, 401);
  assert.equal(await response.text(), "Authentication required");
});

test("only GET and HEAD are accepted for protected assets", async () => {
  const env = makeEnv();
  const signedIn = await login(env, "198.51.100.18");
  const response = await worker.fetch(request("/app.js", {
    method: "POST",
    headers: { Cookie: cookieFrom(signedIn) }
  }), env);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "GET, HEAD");
});

test("changing the owner password invalidates existing sessions", async () => {
  const env = makeEnv();
  const signedIn = await login(env, "198.51.100.19");
  const cookie = cookieFrom(signedIn);
  env.OWNER_PASSWORD = "a-different-owner-password";
  const response = await worker.fetch(request("/app.js", { headers: { Cookie: cookie } }), env);
  assert.equal(response.status, 401);
});

test("authenticated owner can open the explicit logout page", async () => {
  const env = makeEnv();
  const signedIn = await login(env, "198.51.100.20");
  const response = await worker.fetch(request("/logout", {
    headers: { Cookie: cookieFrom(signedIn) }
  }), env);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /action="\/auth\/logout"/);
});