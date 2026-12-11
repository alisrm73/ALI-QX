import { chmod, lstat, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, parse, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { createQXMCPServer } from "./index.js";
import { createDurableAuditSink } from "./audit-store.js";
import { createTermuxProjectProvider } from "./termux-provider.js";
import { createQXWorkspaceBridgeClient, withQXWorkspaceTools } from "./workspace-tools.js";
import { createOidcAccessTokenVerifier } from "./oauth-resource-server.js";
import { createQXStreamableHttpServer } from "./streamable-http-server.js";

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function requiredEnv(env, name) {
  const value = env[name];
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value ||
      value.length > 2048 || /[\r\n\0]/.test(value)) {
    fail("QX_MCP_HTTP_ENV_INVALID", name + " is required and must be a bounded single-line value");
  }
  return value;
}

function optionalAbsolutePath(env, name, fallback) {
  const value = env[name] ?? fallback;
  if (typeof value !== "string" || value.length === 0 || !isAbsolute(value) || value.includes("\0")) {
    fail("QX_MCP_HTTP_ENV_INVALID", name + " must be an absolute path");
  }
  return resolve(value);
}

function boundedInteger(value, fallback, min, max, name) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    fail("QX_MCP_HTTP_ENV_INVALID", name + " is outside the permitted range");
  }
  return parsed;
}

async function ensurePrivateDirectory(directory) {
  const absolute = resolve(directory);
  const root = parse(absolute).root;
  if (absolute === root) fail("QX_MCP_HTTP_PATH_UNSAFE", "A filesystem root cannot be used as the private registry directory");
  const segments = absolute.slice(root.length).split(sep).filter(Boolean);
  let current = root;
  for (const segment of segments) {
    current = join(current, segment);
    try {
      await mkdir(current, { mode: 0o700 });
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    const info = await lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      fail("QX_MCP_HTTP_PATH_UNSAFE", "Private runtime directory contains a non-directory or symbolic link");
    }
  }
  await chmod(absolute, 0o700);
  return absolute;
}

export async function startPrivateMcpHttpServer({
  env = process.env, integrationBroker = null, integrationToolBindings = {},
  resolveIntegrationAuthorizationContext = null
} = {}) {
  const resourceUrl = requiredEnv(env, "QX_MCP_RESOURCE_URL");
  const authorizationServerUrl = requiredEnv(env, "QX_MCP_AUTHORIZATION_SERVER_URL");
  const issuer = requiredEnv(env, "QX_MCP_OIDC_ISSUER");
  const audience = requiredEnv(env, "QX_MCP_OIDC_AUDIENCE");
  const jwksUri = requiredEnv(env, "QX_MCP_OIDC_JWKS_URI");

  if (issuer !== authorizationServerUrl) {
    fail("QX_MCP_HTTP_ENV_INVALID", "QX_MCP_OIDC_ISSUER must exactly match QX_MCP_AUTHORIZATION_SERVER_URL");
  }
  if (audience !== resourceUrl) {
    fail("QX_MCP_HTTP_ENV_INVALID", "QX_MCP_OIDC_AUDIENCE must exactly match QX_MCP_RESOURCE_URL");
  }

  const home = homedir();
  const registryPath = optionalAbsolutePath(
    env,
    "ALI_QX_MCP_REGISTRY_DIR",
    join(home, ".local", "share", "ali-qx", "approved-projects")
  );
  const registryRoot = await ensurePrivateDirectory(registryPath);
  const auditDirectory = optionalAbsolutePath(
    env,
    "QX_MCP_AUDIT_DIR",
    join(home, ".local", "share", "ali-qx", "audit")
  );

  const auditSink = await createDurableAuditSink({ homeDirectory: auditDirectory });
  let workspaceBridge = null;
  try {
    const bridgeUrl = env.QX_WORKSPACE_BRIDGE_URL;
    const bridgeToken = env.QX_WORKSPACE_BRIDGE_TOKEN;
    if ((bridgeUrl && !bridgeToken) || (!bridgeUrl && bridgeToken)) {
      fail("QX_MCP_HTTP_ENV_INVALID", "Workspace bridge URL and token must be configured together");
    }
    if (bridgeUrl) {
      workspaceBridge = createQXWorkspaceBridgeClient({
        endpoint: bridgeUrl,
        token: bridgeToken
      });
    }

    const provider = createTermuxProjectProvider({ registryRoot });
    const approvalHost = workspaceBridge
      ? packet => {
          const { signal, ...approvalPacket } = packet;
          return workspaceBridge.requestApproval(approvalPacket, { signal });
        }
      : undefined;

    const core = createQXMCPServer({
      providers: [provider],
      ...(approvalHost ? { approvalHost } : {}),
      integrationBroker,
      integrationToolBindings,
      resolveIntegrationAuthorizationContext
    });
    const mcpServer = workspaceBridge
      ? withQXWorkspaceTools(core, { endpoint: bridgeUrl, token: bridgeToken })
      : core;

    const oidcVerifier = createOidcAccessTokenVerifier({
      issuer,
      audience,
      jwksUri,
      humanActorClaim: env.QX_MCP_OIDC_HUMAN_ACTOR_CLAIM ?? "actor_type",
      humanActorValue: env.QX_MCP_OIDC_HUMAN_ACTOR_VALUE ?? "human"
    });

    const http = createQXStreamableHttpServer({
      server: mcpServer,
      oidcVerifier,
      resourceUrl,
      authorizationServerUrl,
      auditSink,
      requireAudit: true,
      host: "127.0.0.1",
      port: boundedInteger(env.QX_MCP_PORT, 8765, 0, 65535, "QX_MCP_PORT"),
      maxToolExecutionMs: boundedInteger(
        env.QX_MCP_MAX_TOOL_EXECUTION_MS, 120000, 100, 300000, "QX_MCP_MAX_TOOL_EXECUTION_MS"
      )
    });

    const address = await http.listen();
    process.stderr.write("[ALI-QX private MCP] listening on 127.0.0.1:" + address.port + "\n");

    let closed = false;
    return Object.freeze({
      http,
      auditSink,
      registryRoot,
      auditDirectory,
      async close() {
        if (closed) return;
        closed = true;
        await http.close();
        await auditSink.close();
      }
    });
  } catch (error) {
    await auditSink.close().catch(() => {});
    throw error;
  }
}

async function main() {
  const runtime = await startPrivateMcpHttpServer();
  const shutdown = async () => {
    try { await runtime.close(); } finally { process.exitCode = 0; }
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write("[ALI-QX private MCP] " + String(error?.code ?? "START_FAILED") + ": " +
      String(error?.message ?? "Unable to start private MCP HTTP server") + "\n");
    process.exitCode = 1;
  });
}
