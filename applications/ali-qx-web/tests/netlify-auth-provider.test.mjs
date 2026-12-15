import test from "node:test";
import assert from "node:assert/strict";

process.env.ALI_QX_SUPABASE_URL = "https://auth.example.supabase.co";
process.env.ALI_QX_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";
process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS = "owner@example.test;member@example.test";
process.env.ALI_QX_OWNER_EMAIL = "owner@example.test";
process.env.ALI_QX_LEGACY_OWNER_ID = "legacy-netlify-owner-id";

const { getIdentityConfig, getUser, verifyRequestOrigin } =
  await import("../../../netlify/functions/netlify-auth-provider.mjs");

const originalFetch = globalThis.fetch;

test("Supabase config exposes only URL and publishable key", () => {
  assert.deepEqual(getIdentityConfig(), {
    url: "https://auth.example.supabase.co",
    key: "sb_publishable_test_key"
  });
});

test("server verifies bearer tokens with Supabase and maps the approved owner to legacy Neon id", async (t) => {
  let call;
  globalThis.fetch = async (url, options) => {
    call = { url: String(url), options };
    return new Response(JSON.stringify({
      id: "supabase-user-id",
      email: "OWNER@example.test",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      app_metadata: { provider: "email" },
      user_metadata: { roles: ["admin"] }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const request = new Request("https://ali-qx.example/api/projects", {
    headers: { authorization: "Bearer verified-access-token" }
  });
  const user = await getUser(request);
  assert.equal(call.url, "https://auth.example.supabase.co/auth/v1/user");
  assert.equal(call.options.headers.apikey, "sb_publishable_test_key");
  assert.equal(call.options.headers.authorization, "Bearer verified-access-token");
  assert.equal(user.id, "legacy-netlify-owner-id");
  assert.equal(user.supabaseId, "supabase-user-id");
  assert.deepEqual(user.roles, ["member"]);
});

test("unapproved and unconfirmed accounts never receive the member role", async (t) => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    id: "visitor-id",
    email: "visitor@example.test",
    email_confirmed_at: "2026-01-01T00:00:00Z"
  }), { status: 200 });
  t.after(() => { globalThis.fetch = originalFetch; });
  const user = await getUser(new Request("https://ali-qx.example/api", {
    headers: { authorization: "Bearer token" }
  }));
  assert.deepEqual(user.roles, []);
  assert.equal(user.id, "visitor-id");

  globalThis.fetch = async () => new Response(JSON.stringify({
    id: "pending-id", email: "member@example.test", email_confirmed_at: null
  }), { status: 200 });
  assert.equal(await getUser(new Request("https://ali-qx.example/api", {
    headers: { authorization: "Bearer token" }
  })), null);
});

test("missing bearer token is rejected without a Supabase network call", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  try {
    assert.equal(await getUser(new Request("https://ali-qx.example/api")), null);
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test("request origin verification rejects cross-origin mutations", () => {
  assert.doesNotThrow(() => verifyRequestOrigin(new Request("https://ali-qx.example/api", {
    method: "POST", headers: { origin: "https://ali-qx.example" }
  })));
  assert.throws(() => verifyRequestOrigin(new Request("https://ali-qx.example/api", {
    method: "POST", headers: { origin: "https://evil.example" }
  })));
  assert.throws(() => verifyRequestOrigin(new Request("https://ali-qx.example/api", {
    method: "POST"
  })));
});
