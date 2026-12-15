import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { verifyDurableAuditLog } from "../src/audit-store.js";
import { startPrivateMcpHttpServer } from "../src/private-http.js";

test("private HTTP runtime stores and verifies audit events in the exact configured directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "qx-private-http-audit-dir-"));
  const registryDirectory = join(root, "registry");
  const auditDirectory = join(root, "audit-exact");
  const issuer = "https://identity.private-http.test";
  const resource = "https://mcp.private-http.test/ali-qx";
  let runtime;

  try {
    runtime = await startPrivateMcpHttpServer({
      env: {
        QX_MCP_RESOURCE_URL: resource,
        QX_MCP_AUTHORIZATION_SERVER_URL: issuer,
        QX_MCP_OIDC_ISSUER: issuer,
        QX_MCP_OIDC_AUDIENCE: resource,
        QX_MCP_OIDC_JWKS_URI: issuer + "/.well-known/jwks.json",
        ALI_QX_MCP_REGISTRY_DIR: registryDirectory,
        QX_MCP_AUDIT_DIR: auditDirectory,
        QX_MCP_PORT: "0"
      }
    });

    assert.equal(runtime.auditDirectory, auditDirectory);
    assert.equal(runtime.auditSink.directory, auditDirectory);

    await runtime.auditSink({
      requestId: 1,
      method: "tools/call",
      toolName: "qx_environment_list",
      phase: "complete",
      outcome: "success"
    });
    await runtime.close();
    runtime = null;

    const verified = await verifyDurableAuditLog({ directory: auditDirectory });
    assert.equal(verified.valid, true);
    assert.equal(verified.empty, false);
    assert.equal(verified.sequence, 1);
  } finally {
    await runtime?.close().catch(() => {});
    await rm(root, { recursive: true, force: true });
  }
});
