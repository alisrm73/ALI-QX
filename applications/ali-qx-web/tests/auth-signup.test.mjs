import test from "node:test";
import assert from "node:assert/strict";

process.env.ALI_QX_SUPABASE_URL = "https://auth.example.supabase.co";
process.env.ALI_QX_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";
process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS = "owner@example.test;member@example.test";

const originalFetch = globalThis.fetch;
let upstreamCalls = [];
globalThis.fetch = async (url, options) => {
  upstreamCalls.push({ url: String(url), options });
  return new Response(JSON.stringify({
    user: { id: "supabase-user-id", email: "member@example.test" },
    access_token: "test-access",
    refresh_token: "test-refresh"
  }), { status: 200, headers: { "content-type": "application/json" } });
};

const { default: handler } = await import("../../../netlify/functions/auth-signup.mjs");

function signupRequest(body, origin = "https://ali-qx.example") {
  return new Request("https://ali-qx.example/api/auth/signup", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

test("signup rejects an email outside the server-side allowlist", async () => {
  const response = await handler(signupRequest({
    email: "outsider@example.test",
    password: "A secure password 123"
  }));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "SIGNUP_NOT_APPROVED" });
  assert.equal(upstreamCalls.length, 0);
});

test("signup rejects cross-origin requests", async () => {
  const response = await handler(signupRequest({
    email: "member@example.test",
    password: "A secure password 123"
  }, "https://attacker.example"));
  assert.equal(response.status, 403);
  assert.equal(upstreamCalls.length, 0);
});

test("approved signup is forwarded with the configured public key and same-site confirmation URL", async () => {
  const response = await handler(signupRequest({
    email: "MEMBER@example.test",
    password: "A secure password 123"
  }));
  assert.equal(response.status, 200);
  assert.equal(upstreamCalls.length, 1);
  assert.equal(upstreamCalls[0].url, "https://auth.example.supabase.co/auth/v1/signup?redirect_to=https%3A%2F%2Fali-qx.example%2Flogin.html");
  assert.equal(upstreamCalls[0].options.headers.apikey, "sb_publishable_test_key");
  const payload = JSON.parse(upstreamCalls[0].options.body);
  assert.equal(payload.email, "member@example.test");
  assert.equal(payload.email, "member@example.test");
  assert.equal(payload.password, "A secure password 123");
});

test.after(() => {
  globalThis.fetch = originalFetch;
});
