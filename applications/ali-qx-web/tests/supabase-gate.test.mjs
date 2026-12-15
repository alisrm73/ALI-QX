import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseGate } from "../../../netlify/edge-functions/supabase-gate.js";

const env = {
  ALI_QX_SUPABASE_URL: "https://auth.example.supabase.co",
  ALI_QX_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key",
  ALI_QX_ALLOWED_SIGNUP_EMAILS: "owner@example.test;member@example.test"
};

function context() {
  return { next: async () => new Response("private app", { status: 200 }) };
}

test("app shell redirects to login when the HttpOnly session cookie is missing", async () => {
  const gate = createSupabaseGate({ getEnv: (name) => env[name] });
  const response = await gate(new Request("https://ali-qx.example/"), context());
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://ali-qx.example/login.html");
});

test("app shell allows a confirmed and approved Supabase account", async () => {
  let call;
  const gate = createSupabaseGate({
    getEnv: (name) => env[name],
    fetchImpl: async (url, options) => {
      call = { url: String(url), options };
      return new Response(JSON.stringify({
        id: "supabase-user-id",
        email: "OWNER@example.test",
        email_confirmed_at: "2026-01-01T00:00:00Z"
      }), { status: 200 });
    }
  });
  const response = await gate(new Request("https://ali-qx.example/", {
    headers: { cookie: "ali_qx_access=valid-access-token" }
  }), context());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "private app");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("vary"), "Cookie");
  assert.equal(call.url, "https://auth.example.supabase.co/auth/v1/user");
  assert.equal(call.options.headers.authorization, "Bearer valid-access-token");
  assert.equal(call.options.headers.apikey, "sb_publishable_test_key");
});

test("app shell rejects unapproved and unconfirmed accounts", async () => {
  const gate = createSupabaseGate({
    getEnv: (name) => env[name],
    fetchImpl: async () => new Response(JSON.stringify({
      id: "visitor-id",
      email: "visitor@example.test",
      email_confirmed_at: "2026-01-01T00:00:00Z"
    }), { status: 200 })
  });
  const response = await gate(new Request("https://ali-qx.example/index.html", {
    headers: { cookie: "ali_qx_access=valid-access-token" }
  }), context());
  assert.equal(response.status, 302);
});

test("edge gate leaves public login and asset paths untouched", async () => {
  let called = false;
  const gate = createSupabaseGate({
    getEnv: (name) => env[name],
    fetchImpl: async () => { called = true; throw new Error("should not fetch"); }
  });
  const response = await gate(new Request("https://ali-qx.example/login.html"), context());
  assert.equal(response.status, 200);
  assert.equal(called, false);
});
