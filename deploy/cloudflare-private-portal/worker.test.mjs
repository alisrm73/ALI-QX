import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const BASE = "https://private-ali-qx.example.workers.dev";

function makeDatabase() {
  const users = new Map();
  return {
    users,
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() { return users.get(values[0]) || null; },
        async run() {
          const [email, password_salt, password_hash, created_at] = values;
          if (users.has(email)) throw new Error("UNIQUE constraint failed");
          users.set(email, { email, password_salt, password_hash, created_at });
          return { success: true };
        }
      };
    }
  };
}

function makeEnv() {
  return {
    USERS_DB: makeDatabase(),
    SESSION_SIGNING_KEY: "s".repeat(48),
    ASSETS: {
      async fetch(request) {
        const path = new URL(request.url).pathname;
        return new Response(`asset:${path}`, { headers: { "Content-Type": "text/plain" } });
      }
    }
  };
}

function req(path, options = {}) {
  return new Request(`${BASE}${path}`, options);
}

async function submit(env, action, email, password, ip = "198.51.100.20", origin = BASE) {
  return worker.fetch(req(`/auth/${action}`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": ip
    },
    body: new URLSearchParams({ email, password })
  }), env);
}

function cookie(response) {
  const value = response.headers.get("Set-Cookie");
  assert.ok(value, "expected session cookie");
  return value.split(";", 1)[0];
}

test("login and registration pages expose the requested simple fields", async () => {
  const env = makeEnv();
  const login = await worker.fetch(req("/login"), env);
  const register = await worker.fetch(req("/register"), env);
  const loginHtml = await login.text();
  const registerHtml = await register.text();
  assert.equal(login.status, 200);
  assert.equal(register.status, 200);
  assert.match(loginHtml, /action="\/auth\/login"/);
  assert.match(registerHtml, /action="\/auth\/register"/);
  assert.match(registerHtml, /pattern="\[\^\\s\]\{8\}"/);
  assert.doesNotMatch(registerHtml, /ends in \.com/);
  assert.match(loginHtml, /href="\/register"/);
  assert.match(registerHtml, /href="\/login"/);
  assert.match(register.headers.get("Content-Security-Policy"), /frame-ancestors 'none'/);
});

test("new account registration stores a salted password hash and starts a session", async () => {
  const env = makeEnv();
  const response = await submit(env, "register", "Ali.Test@example.com", "Ab12Cd34", "198.51.100.21");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/");
  assert.match(response.headers.get("Set-Cookie"), /Secure/);
  assert.match(response.headers.get("Set-Cookie"), /HttpOnly/);
  assert.match(response.headers.get("Set-Cookie"), /SameSite=Strict/);
  const row = env.USERS_DB.users.get("ali.test@example.com");
  assert.ok(row);
  assert.notEqual(row.password_hash, "Ab12Cd34");
  assert.equal(row.password_salt.length, 32);
});

test("registration accepts valid email addresses with different top-level domains", async () => {
  const env = makeEnv();
  const response = await submit(env, "register", "person@example.org", "Ab12.Cd!", "198.51.100.22");
  assert.equal(response.status, 303);
  assert.equal(env.USERS_DB.users.size, 1);
});

test("registration accepts exactly eight non-whitespace Unicode characters, including symbols", async () => {
  const env = makeEnv();
  for (const [index, password] of ["Ab12.Cd!", "Ab12.عx!", "Ab12.😊x!"].entries()) {
    const response = await submit(env, "register", `person${index}@example.net`, password, `198.51.100.${30 + index}`);
    assert.equal(response.status, 303);
  }
  assert.equal(env.USERS_DB.users.size, 3);
});

test("registration rejects passwords that are not exactly eight non-whitespace Unicode characters", async () => {
  const env = makeEnv();
  for (const [index, password] of ["Ab12.Cd", "Ab12.Cd!!", "Ab12 Cd!"].entries()) {
    const response = await submit(env, "register", `invalid${index}@example.net`, password, `198.51.100.${40 + index}`);
    assert.equal(response.status, 400);
  }
  assert.equal(env.USERS_DB.users.size, 0);
});

test("duplicate email registration is rejected without replacing the existing account", async () => {
  const env = makeEnv();
  const first = await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.40");
  const originalHash = env.USERS_DB.users.get("person@example.com").password_hash;
  const second = await submit(env, "register", "PERSON@example.com", "Zz98Yy76", "198.51.100.41");
  assert.equal(first.status, 303);
  assert.equal(second.status, 409);
  assert.equal(env.USERS_DB.users.get("person@example.com").password_hash, originalHash);
});

test("registered user can log in with the same email and password", async () => {
  const env = makeEnv();
  await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.42");
  const response = await submit(env, "login", "PERSON@example.com", "Ab12Cd34", "198.51.100.43");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/");
  assert.match(response.headers.get("Set-Cookie"), /^__Host-aliqx_session=/);
});

test("wrong password never creates a session", async () => {
  const env = makeEnv();
  await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.44");
  const response = await submit(env, "login", "person@example.com", "Zz98Yy76", "198.51.100.45");
  assert.equal(response.status, 401);
  assert.doesNotMatch(response.headers.get("Set-Cookie") || "", /__Host-aliqx_session=/);
});

test("authenticated session can access private assets with no-store headers", async () => {
  const env = makeEnv();
  const signedIn = await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.46");
  const response = await worker.fetch(req("/app.js", { headers: { Cookie: cookie(signedIn) } }), env);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "asset:/app.js");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
});

test("unauthenticated requests cannot read protected assets", async () => {
  const response = await worker.fetch(req("/app.js"), makeEnv());
  assert.equal(response.status, 401);
  assert.equal(await response.text(), "Authentication required");
});

test("logout expires the session and redirects to login", async () => {
  const env = makeEnv();
  const signedIn = await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.47");
  const response = await worker.fetch(req("/auth/logout", {
    method: "POST",
    headers: { Origin: BASE, Cookie: cookie(signedIn) }
  }), env);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/login");
  assert.match(response.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("same-origin registration works when browser omits Origin and Fetch Metadata using CSRF token", async () => {
  const env = makeEnv();
  const page = await worker.fetch(req("/register"), env);
  const html = await page.text();
  const token = html.match(/name="_csrf" value="([a-f0-9]{64})"/)?.[1];
  const csrfCookie = page.headers.get("Set-Cookie")?.split(";", 1)[0];
  assert.ok(token);
  assert.match(page.headers.get("Set-Cookie"), /__Host-aliqx_csrf=/);
  const response = await worker.fetch(req("/auth/register", {
    method: "POST",
    headers: {
      Cookie: csrfCookie,
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": "198.51.100.55"
    },
    body: new URLSearchParams({ _csrf: token, email: "person@example.com", password: "Ab12Cd34" })
  }), env);
  assert.equal(response.status, 303);
  assert.equal(env.USERS_DB.users.size, 1);
});

test("same-origin CSRF token permits browser opaque Origin value", async () => {
  const env = makeEnv();
  const page = await worker.fetch(req("/register"), env);
  const html = await page.text();
  const token = html.match(/name="_csrf" value="([a-f0-9]{64})"/)?.[1];
  const csrfCookie = page.headers.get("Set-Cookie")?.split(";", 1)[0];
  const response = await worker.fetch(req("/auth/register", {
    method: "POST",
    headers: {
      Origin: "null",
      Cookie: csrfCookie,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ _csrf: token, email: "opaque@example.com", password: "Ab12Cd34" })
  }), env);
  assert.equal(response.status, 303);
  assert.equal(env.USERS_DB.users.size, 1);
});

test("registration without Origin, Fetch Metadata, or a valid CSRF token is rejected", async () => {
  const env = makeEnv();
  const response = await worker.fetch(req("/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": "198.51.100.56"
    },
    body: new URLSearchParams({ email: "person@example.com", password: "Ab12Cd34" })
  }), env);
  assert.equal(response.status, 403);
  assert.equal(env.USERS_DB.users.size, 0);
});

test("same-origin registration works when the browser omits Origin but sends Fetch Metadata", async () => {
  const env = makeEnv();
  const response = await worker.fetch(req("/auth/register", {
    method: "POST",
    headers: {
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": "198.51.100.53"
    },
    body: new URLSearchParams({ email: "person@example.com", password: "Ab12Cd34" })
  }), env);
  assert.equal(response.status, 303);
  assert.equal(env.USERS_DB.users.size, 1);
});

test("cross-site registration without Origin is rejected by Fetch Metadata", async () => {
  const env = makeEnv();
  const response = await worker.fetch(req("/auth/register", {
    method: "POST",
    headers: {
      "Sec-Fetch-Site": "cross-site",
      "Content-Type": "application/x-www-form-urlencoded",
      "CF-Connecting-IP": "198.51.100.54"
    },
    body: new URLSearchParams({ email: "person@example.com", password: "Ab12Cd34" })
  }), env);
  assert.equal(response.status, 403);
  assert.equal(env.USERS_DB.users.size, 0);
});

test("cross-origin registration is rejected", async () => {
  const env = makeEnv();
  const response = await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.48", "https://attacker.example");
  assert.equal(response.status, 403);
  assert.equal(env.USERS_DB.users.size, 0);
});

test("registration fails closed if database or signing key is missing", async () => {
  const env = makeEnv();
  delete env.USERS_DB;
  const response = await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.49");
  assert.equal(response.status, 503);
});

test("oversized and non-POST requests are rejected", async () => {
  const env = makeEnv();
  const oversized = await worker.fetch(req("/auth/register", {
    method: "POST",
    headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" },
    body: "x=" + "a".repeat(3000)
  }), env);
  const wrongMethod = await worker.fetch(req("/auth/register"), env);
  assert.equal(oversized.status, 400);
  assert.equal(wrongMethod.status, 405);
});

test("changing stored password hash invalidates an existing session", async () => {
  const env = makeEnv();
  const signedIn = await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.50");
  const user = env.USERS_DB.users.get("person@example.com");
  user.password_hash = "0".repeat(64);
  const response = await worker.fetch(req("/app.js", { headers: { Cookie: cookie(signedIn) } }), env);
  assert.equal(response.status, 401);
});

test("successful login resets failed-attempt counter", async () => {
  const env = makeEnv();
  await submit(env, "register", "person@example.com", "Ab12Cd34", "198.51.100.51");
  for (let i = 0; i < 2; i++) await submit(env, "login", "person@example.com", "Zz98Yy76", "198.51.100.52");
  const success = await submit(env, "login", "person@example.com", "Ab12Cd34", "198.51.100.52");
  assert.equal(success.status, 303);
});
