import test from "node:test";
import assert from "node:assert/strict";

process.env.ALI_QX_SUPABASE_URL = "https://auth.example.supabase.co";
process.env.ALI_QX_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";
process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS = "owner@example.test;member@example.test";
process.env.ALI_QX_OWNER_EMAIL = "owner@example.test";
process.env.ALI_QX_LEGACY_OWNER_ID = "legacy-netlify-owner-id";

const originalFetch = globalThis.fetch;
let calls = [];
globalThis.fetch = async (url, options) => {
  calls.push({ url: String(url), options });
  if (options.method === "GET") {
    return new Response(JSON.stringify({
      id: "member-id",
      email: "member@example.test",
      email_confirmed_at: "2026-01-01T00:00:00Z"
    }), { status: 200 });
  }
  return new Response(JSON.stringify({ email: "owner@example.test" }), { status: 200 });
};

const { default: handler } = await import("../../../netlify/functions/auth-change-email.mjs");

function updateRequest(email) {
  return new Request("https://ali-qx.example/api/auth/change-email", {
    method: "POST",
    headers: {
      origin: "https://ali-qx.example",
      authorization: "Bearer valid-access-token",
      "content-type": "application/json"
    },
    body: JSON.stringify({ email })
  });
}

test("approved email changes are verified and forwarded through the server", async () => {
  calls = [];
  const response = await handler(updateRequest("OWNER@example.test"));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://auth.example.supabase.co/auth/v1/user");
  assert.equal(calls[1].options.method, "PATCH");
  assert.equal(calls[1].options.headers.authorization, "Bearer valid-access-token");
  assert.deepEqual(JSON.parse(calls[1].options.body), { email: "owner@example.test" });
  assert.match(calls[1].url, /redirect_to=https%3A%2F%2Fali-qx.example%2Flogin.html/);
});

test("email changes to unapproved addresses are rejected before reaching Supabase", async () => {
  calls = [];
  const response = await handler(updateRequest("outsider@example.test"));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "EMAIL_NOT_APPROVED" });
  assert.equal(calls.length, 1);
});

test("owner email changes are blocked until the legacy owner mapping is updated", async () => {
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify({
      id: "owner-supabase-id",
      email: "owner@example.test",
      email_confirmed_at: "2026-01-01T00:00:00Z"
    }), { status: 200 });
  };
  calls = [];
  const response = await handler(updateRequest("member@example.test"));
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "OWNER_EMAIL_CHANGE_REQUIRES_MIGRATION" });
  assert.equal(calls.length, 1);
});

test.after(() => {
  globalThis.fetch = originalFetch;
});
