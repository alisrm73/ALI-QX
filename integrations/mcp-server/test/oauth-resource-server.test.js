import test from "node:test";
import assert from "node:assert/strict";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT
} from "jose";

import {
  authorizeMcpTool,
  createBearerChallenge,
  createOidcAccessTokenVerifier,
  createProtectedResourceMetadata
} from "../src/oauth-resource-server.js";

const issuer = "https://identity.example.test";
const audience = "https://ali-qx.example.test/mcp";
const now = Math.floor(Date.now() / 1000);
const { privateKey, publicKey } = await generateKeyPair("RS256");
const publicJwk = await exportJWK(publicKey);
publicJwk.kid = "test-key";
publicJwk.alg = "RS256";
publicJwk.use = "sig";
const keySet = createLocalJWKSet({ keys: [publicJwk] });

async function token(overrides = {}, { alg = "RS256", audience: tokenAudience = audience } = {}) {
  const payload = {
    scope: "qx:read qx:design qx:test qx:approve qx:repair",
    actor_type: "human",
    auth_time: now,
    amr: ["mfa"],
    client_id: "test-mcp-client",
    ...overrides
  };
  return new SignJWT(payload)
    .setProtectedHeader({ alg, kid: "test-key" })
    .setIssuer(issuer)
    .setAudience(tokenAudience)
    .setSubject("opaque-user-subject")
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(privateKey);
}

function verifier(options = {}) {
  return createOidcAccessTokenVerifier({
    issuer,
    audience,
    keySet,
    ...options
  });
}

test("OIDC verifier accepts a signed, audience-bound, recently authenticated human subject", async () => {
  const accessToken = await token();
  const principal = await verifier().verifyToken(accessToken);
  assert.equal(principal.identityStatus, "verified_human");
  assert.equal(principal.subject, "opaque-user-subject");
  assert.equal(principal.actor, issuer + "#opaque-user-subject");
  assert.equal(principal.clientId, "test-mcp-client");
  assert.deepEqual(principal.scopes, ["qx:approve", "qx:design", "qx:read", "qx:repair", "qx:test"]);
  assert.deepEqual(principal.authenticationMethods, ["mfa"]);
});

test("OIDC verifier rejects wrong audience, wrong issuer, and non-human actor claims", async () => {
  const wrongAudience = await token({}, { audience: "https://other.example.test" });
  await assert.rejects(() => verifier().verifyToken(wrongAudience), error => error.code === "QX_MCP_BEARER_INVALID");

  const wrongIssuer = await new SignJWT({
    scope: "qx:read", actor_type: "human", auth_time: now, amr: ["mfa"]
  }).setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer("https://attacker.example.test")
    .setAudience(audience)
    .setSubject("user")
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(privateKey);
  await assert.rejects(() => verifier().verifyToken(wrongIssuer), error => error.code === "QX_MCP_BEARER_INVALID");

  const serviceToken = await token({ actor_type: "service" });
  await assert.rejects(() => verifier().verifyToken(serviceToken), error => error.code === "QX_MCP_HUMAN_IDENTITY_REQUIRED");
});

test("OIDC verifier rejects stale human authentication and missing authentication time", async () => {
  const stale = await token({ auth_time: now - 13 * 60 * 60 });
  await assert.rejects(() => verifier().verifyToken(stale), error => error.code === "QX_MCP_AUTHENTICATION_STALE");
  const missing = await token({ auth_time: undefined });
  await assert.rejects(() => verifier().verifyToken(missing), error => error.code === "QX_MCP_BEARER_INVALID");
});

test("authorization policy separates read, design, test, approval, and repair scopes", () => {
  const principal = {
    identityStatus: "verified_human",
    actor: issuer + "#user",
    subject: "user",
    scopes: ["qx:read"]
  };
  assert.equal(authorizeMcpTool(principal, "qx_environment_list").toolName, "qx_environment_list");
  assert.throws(() => authorizeMcpTool(principal, "qx_repair_execute"),
    error => error.code === "QX_MCP_SCOPE_INSUFFICIENT");
  assert.throws(() => authorizeMcpTool(principal, "unknown_tool"),
    error => error.code === "QX_MCP_TOOL_NOT_AUTHORIZED");
});

test("Android toolchain and job reads use qx:read while starting a build requires qx:build", () => {
  const reader = {
    identityStatus: "verified_human",
    actor: issuer + "#reader",
    subject: "reader",
    scopes: ["qx:read"]
  };
  assert.equal(
    authorizeMcpTool(reader, "qx_android_toolchain_probe").toolName,
    "qx_android_toolchain_probe"
  );
  assert.equal(
    authorizeMcpTool(reader, "qx_android_build_debug_status").toolName,
    "qx_android_build_debug_status"
  );
  assert.throws(
    () => authorizeMcpTool(reader, "qx_android_build_debug_start"),
    error => error.code === "QX_MCP_SCOPE_INSUFFICIENT"
  );
  const builder = {
    ...reader,
    scopes: ["qx:build"]
  };
  assert.equal(
    authorizeMcpTool(builder, "qx_android_build_debug_start").requiredScopes[0],
    "qx:build"
  );
});

test("sensitive approval and repair tools require step-up authentication", () => {
  const principal = {
    identityStatus: "verified_human",
    actor: issuer + "#user",
    subject: "user",
    scopes: ["qx:approve", "qx:repair"]
  };
  assert.throws(() => authorizeMcpTool(principal, "qx_project_approve"),
    error => error.code === "QX_MCP_STEP_UP_REQUIRED");
  const steppedUp = { ...principal, authenticationMethods: ["mfa"] };
  assert.equal(authorizeMcpTool(steppedUp, "qx_project_approve").stepUp, true);
  assert.equal(authorizeMcpTool(steppedUp, "qx_repair_execute").stepUp, true);
});

test("authorization header parser requires a bounded Bearer token", async () => {
  const accessToken = await token();
  const subject = await verifier().verifyAuthorizationHeader("Bearer " + accessToken);
  assert.equal(subject.subject, "opaque-user-subject");
  await assert.rejects(() => verifier().verifyAuthorizationHeader("Basic abc"),
    error => error.code === "QX_MCP_BEARER_REQUIRED");
  await assert.rejects(() => verifier().verifyAuthorizationHeader("Bearer " + "x".repeat(17000)),
    error => error.code === "QX_MCP_BEARER_REQUIRED");
});

test("protected resource metadata and bearer challenge use validated HTTPS origins", () => {
  const metadata = createProtectedResourceMetadata({
    resource: audience,
    authorizationServer: issuer
  });
  assert.equal(metadata.resource, audience);
  assert.deepEqual(metadata.authorization_servers, [issuer]);
  assert.ok(metadata.scopes_supported.includes("qx:repair"));
  assert.ok(metadata.scopes_supported.includes("qx:build"));

  const challenge = createBearerChallenge({
    resourceMetadataUrl: "https://ali-qx.example.test/.well-known/oauth-protected-resource",
    scopes: ["qx:read", "qx:design"]
  });
  assert.match(challenge, /resource_metadata=/);
  assert.match(challenge, /scope="qx:read qx:design"/);
  const localChallenge = createBearerChallenge({
    resourceMetadataUrl: "http://127.0.0.1:8765/.well-known/oauth-protected-resource/mcp"
  });
  assert.match(localChallenge, /http:\/\/127\.0\.0\.1:8765/);
  assert.throws(() => createBearerChallenge({
    resourceMetadataUrl: "http://192.0.2.10/.well-known/oauth-protected-resource/mcp"
  }), error => error.code === "QX_MCP_OIDC_CONFIG_INVALID");
  assert.throws(() => createProtectedResourceMetadata({
    resource: "http://ali-qx.example.test/mcp",
    authorizationServer: issuer
  }), error => error.code === "QX_MCP_OIDC_CONFIG_INVALID");
});

test("OIDC verifier rejects unsafe or incomplete issuer configuration", () => {
  assert.throws(() => createOidcAccessTokenVerifier({
    issuer: "http://identity.example.test",
    audience,
    keySet
  }), error => error.code === "QX_MCP_OIDC_CONFIG_INVALID");
  assert.throws(() => createOidcAccessTokenVerifier({
    issuer,
    audience: "",
    keySet
  }), error => error.code === "QX_MCP_OIDC_CONFIG_INVALID");
});
