import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT
} from "jose";

import { createDurableAuditSink, verifyDurableAuditLog } from "../src/audit-store.js";
import { createQXMCPServer } from "../src/index.js";
import { createOidcAccessTokenVerifier } from "../src/oauth-resource-server.js";
import { createQXStreamableHttpServer } from "../src/streamable-http-server.js";
import { startPrivateMcpHttpServer } from "../src/private-http.js";

const issuer = "https://identity.example.test";
const audience = "https://mcp.example.test/ali-qx";
const now = Math.floor(Date.now() / 1000);
const { privateKey, publicKey } = await generateKeyPair("RS256");
const publicJwk = await exportJWK(publicKey);
publicJwk.kid = "http-test-key";
publicJwk.alg = "RS256";
publicJwk.use = "sig";
const keySet = createLocalJWKSet({ keys: [publicJwk] });

async function accessToken(overrides = {}) {
  return new SignJWT({
    scope: "qx:read qx:design qx:test qx:approve qx:repair",
    actor_type: "human",
    auth_time: now,
    amr: ["mfa"],
    ...overrides
  })
    .setProtectedHeader({ alg: "RS256", kid: "http-test-key" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject("opaque-http-user")
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(privateKey);
}

function verifier() {
  return createOidcAccessTokenVerifier({ issuer, audience, keySet });
}

async function makeAudit(t) {
  const home = await mkdtemp(join(tmpdir(), "qx-http-audit-"));
  const sink = await createDurableAuditSink({ homeDirectory: home });
  t.after(async () => {
    await sink.close();
    await rm(home, { recursive: true, force: true });
  });
  return sink;
}

function requestMeta() {
  return {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {}
  };
}

async function postMcp(baseUrl, token, body) {
  return fetch(baseUrl + "/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      ...(token ? { authorization: "Bearer " + token } : {})
    },
    body: body === null ? "" : JSON.stringify(body)
  });
}

test("private Streamable HTTP serves OAuth metadata, challenges unauthenticated clients, and runs an allowlisted tool", async t => {
  const audit = await makeAudit(t);
  const core = createQXMCPServer({ providers: [] });
  const http = createQXStreamableHttpServer({
    server: core,
    oidcVerifier: verifier(),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    port: 0
  });
  await http.listen();
  t.after(() => http.close());
  const address = http.address;
  const baseUrl = "http://127.0.0.1:" + address.port;

  const metadataResponse = await fetch(baseUrl + http.metadataPath);
  assert.equal(metadataResponse.status, 200);
  const metadata = await metadataResponse.json();
  assert.equal(metadata.resource, audience);
  assert.deepEqual(metadata.authorization_servers, [issuer]);

  const challengeResponse = await postMcp(baseUrl, null, null);
  assert.equal(challengeResponse.status, 401);
  assert.match(challengeResponse.headers.get("www-authenticate"), /resource_metadata=/);
  assert.match(challengeResponse.headers.get("www-authenticate"), new RegExp(String(address.port)));

  const token = await accessToken();
  const discoverResponse = await postMcp(baseUrl, token, {
    jsonrpc: "2.0", id: 0, method: "server/discover",
    params: { _meta: requestMeta() }
  });
  assert.equal(discoverResponse.status, 200, await discoverResponse.text());

  const listResponse = await postMcp(baseUrl, token, {
    jsonrpc: "2.0", id: 1, method: "tools/list",
    params: { _meta: requestMeta() }
  });
  const listText = await listResponse.text();
  assert.equal(listResponse.status, 200, listText);
  const list = JSON.parse(listText);
  assert.ok(list.result.tools.some(tool => tool.name === "qx_environment_list"));
  assert.equal(list.result.tools.some(tool => tool.name === "qx_repair_execute"), false);

  const callResponse = await postMcp(baseUrl, token, {
    jsonrpc: "2.0", id: 2, method: "tools/call",
    params: {
      name: "qx_environment_list",
      arguments: {},
      _meta: requestMeta()
    }
  });
  const callText = await callResponse.text();
  assert.equal(callResponse.status, 200, callText);
  const call = JSON.parse(callText);
  assert.equal(call.result.isError, false);
  const verify = await verifyDurableAuditLog({ homeDirectory: audit.directory });
  assert.equal(verify.valid, true);
  const events = (await readFile(audit.logPath, "utf8"))
    .trim().split("\n").map(line => JSON.parse(line));
  const toolEvents = events.filter(event => event.payload.method === "tools/call");
  assert.equal(toolEvents.length, 2);
  assert.equal(toolEvents[0].payload.identityStatus, "verified_human");
  assert.equal(toolEvents[0].payload.actor, issuer + "#opaque-http-user");
  assert.equal(toolEvents[0].payload.phase, "start");
  assert.equal(toolEvents[1].payload.phase, "finish");
});

test("private Streamable HTTP rejects tools outside the tunnel allowlist and non-loopback binds", async t => {
  const audit = await makeAudit(t);
  const core = createQXMCPServer({ providers: [] });
  assert.throws(() => createQXStreamableHttpServer({
    server: core,
    oidcVerifier: verifier(),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    host: "0.0.0.0"
  }), error => error.code === "QX_MCP_HTTP_PUBLIC_BIND_DENIED");

  const http = createQXStreamableHttpServer({
    server: core,
    oidcVerifier: verifier(),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    port: 0
  });
  await http.listen();
  t.after(() => http.close());
  const response = await postMcp("http://127.0.0.1:" + http.address.port, await accessToken(), {
    jsonrpc: "2.0", id: 3, method: "tools/call",
    params: { name: "qx_repair_execute", arguments: {}, _meta: requestMeta() }
  });
  assert.equal(response.status, 403);
});

test("private Streamable HTTP propagates authenticated cancellation to an active tool request", async t => {
  const audit = await makeAudit(t);
  let startedResolve;
  const started = new Promise(resolve => { startedResolve = resolve; });
  const fakeServer = {
    name: "ALI-QX-test",
    version: "1.0.0",
    listTools: () => [{
      name: "qx_environment_list",
      description: "Test cancellable operation",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    }],
    async callTool(name, args, { signal }) {
      startedResolve();
      return await new Promise(resolve => {
        if (signal.aborted) {
          resolve({ isError: true, content: [{ type: "text", text: "cancelled" }] });
          return;
        }
        signal.addEventListener("abort", () => {
          resolve({ isError: true, content: [{ type: "text", text: "cancelled" }] });
        }, { once: true });
      });
    }
  };
  const http = createQXStreamableHttpServer({
    server: fakeServer,
    oidcVerifier: verifier(),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    allowedTools: ["qx_environment_list"],
    port: 0
  });
  await http.listen();
  t.after(() => http.close());
  const baseUrl = "http://127.0.0.1:" + http.address.port;
  const token = await accessToken();
  const pending = postMcp(baseUrl, token, {
    jsonrpc: "2.0", id: 44, method: "tools/call",
    params: { name: "qx_environment_list", arguments: {}, _meta: requestMeta() }
  });
  await started;
  const cancel = await postMcp(baseUrl, token, {
    jsonrpc: "2.0", method: "notifications/cancelled",
    params: { requestId: 44, reason: "test cancellation" }
  });
  assert.equal(cancel.status, 202);
  const response = await pending;
  assert.equal(response.status, 200);
  const events = (await readFile(audit.logPath, "utf8"))
    .trim().split("\n").map(line => JSON.parse(line));
  assert.ok(events.some(event =>
    event.payload.method === "tools/call" && event.payload.outcome === "cancelled"
  ));
});

test("private Streamable HTTP applies a request-wide deadline", async t => {
  const audit = await makeAudit(t);
  const fakeServer = {
    name: "ALI-QX-test",
    version: "1.0.0",
    listTools: () => [{
      name: "qx_environment_list",
      description: "Test deadline operation",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    }],
    async callTool(name, args, { signal }) {
      return await new Promise(resolve => {
        if (signal.aborted) {
          resolve({ isError: true, content: [{ type: "text", text: "deadline" }] });
          return;
        }
        signal.addEventListener("abort", () => {
          resolve({ isError: true, content: [{ type: "text", text: "deadline" }] });
        }, { once: true });
      });
    }
  };
  const http = createQXStreamableHttpServer({
    server: fakeServer,
    oidcVerifier: verifier(),
    resourceUrl: audience,
    authorizationServerUrl: issuer,
    auditSink: audit,
    allowedTools: ["qx_environment_list"],
    port: 0,
    maxToolExecutionMs: 100
  });
  await http.listen();
  t.after(() => http.close());
  const response = await postMcp("http://127.0.0.1:" + http.address.port, await accessToken(), {
    jsonrpc: "2.0", id: 45, method: "tools/call",
    params: { name: "qx_environment_list", arguments: {}, _meta: requestMeta() }
  });
  assert.equal(response.status, 200);
  const events = (await readFile(audit.logPath, "utf8"))
    .trim().split("\n").map(line => JSON.parse(line));
  assert.ok(events.some(event =>
    event.payload.method === "tools/call" && event.payload.outcome === "deadline_exceeded"
  ));
});


test("private HTTP entrypoint fails closed when OIDC and resource configuration are missing", async () => {
  await assert.rejects(
    () => startPrivateMcpHttpServer({ env: {} }),
    error => error.code === "QX_MCP_HTTP_ENV_INVALID"
  );
});
