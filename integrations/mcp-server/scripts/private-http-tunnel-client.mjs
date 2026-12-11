import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const TUNNEL_ID_PATTERN = /^tunnel_(?:[a-z0-9]{32}|[a-z0-9]{4}_[a-z0-9]{32})$/;

function required(value, name) {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value ||
      /[\r\n\0]/.test(value)) {
    throw new TypeError(name + " is required as a local environment variable");
  }
  return value;
}

export function buildPrivateHttpTunnelEnvironment(sourceEnv) {
  const tunnelId = required(sourceEnv.CONTROL_PLANE_TUNNEL_ID, "CONTROL_PLANE_TUNNEL_ID");
  const runtimeKey = required(sourceEnv.CONTROL_PLANE_API_KEY, "CONTROL_PLANE_API_KEY");
  const rawUrl = required(sourceEnv.MCP_SERVER_URL, "MCP_SERVER_URL");

  if (!TUNNEL_ID_PATTERN.test(tunnelId)) {
    throw new TypeError("CONTROL_PLANE_TUNNEL_ID has an invalid format");
  }
  if (runtimeKey.length > 4096) {
    throw new TypeError("CONTROL_PLANE_API_KEY exceeds the permitted length");
  }

  let url;
  try { url = new URL(rawUrl); } catch {
    throw new TypeError("MCP_SERVER_URL must be an absolute loopback HTTP URL");
  }
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" ||
      !url.port || url.username || url.password || url.pathname !== "/mcp" ||
      url.search || url.hash) {
    throw new TypeError("MCP_SERVER_URL must be http://127.0.0.1:<port>/mcp");
  }

  const childEnv = { ...sourceEnv, MCP_SERVER_URL: url.href };
  delete childEnv.MCP_COMMAND;
  delete childEnv.OPENAI_API_KEY;
  delete childEnv.OPENAI_ADMIN_KEY;
  delete childEnv.CONTROL_PLANE_ADMIN_KEY;
  return childEnv;
}

function usage() {
  process.stdout.write(
    "ALI-QX private HTTP tunnel-client launcher (run this on the supported Linux relay host)\\n" +
    "Usage: node integrations/mcp-server/scripts/private-http-tunnel-client.mjs --check|--run\\n" +
    "Required local environment: CONTROL_PLANE_TUNNEL_ID, CONTROL_PLANE_API_KEY, MCP_SERVER_URL\\n" +
    "MCP_SERVER_URL must target the relay loopback SSH-forwarded endpoint.\\n"
  );
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const mode = argv[0];
  if (mode === "--help" || mode === "-h") {
    usage();
    return 0;
  }
  if (argv.length !== 1 || !["--check", "--run"].includes(mode)) {
    usage();
    return 2;
  }

  let childEnv;
  try {
    childEnv = buildPrivateHttpTunnelEnvironment(env);
  } catch (error) {
    process.stderr.write("Tunnel configuration rejected: " + error.message + "\n");
    return 2;
  }

  if (mode === "--check") {
    const safeEnv = { ...childEnv };
    delete safeEnv.CONTROL_PLANE_API_KEY;
    const result = spawnSync("tunnel-client", ["--version"], {
      env: safeEnv,
      encoding: "utf8",
      windowsHide: true
    });
    if (result.error) {
      process.stderr.write("tunnel-client is not available on PATH\n");
      return 127;
    }
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    return result.status ?? 1;
  }

  const child = spawn("tunnel-client", ["run"], {
    env: childEnv,
    stdio: "inherit",
    windowsHide: true
  });
  return await new Promise(resolveExit => {
    child.once("error", () => {
      process.stderr.write("Unable to start tunnel-client on this relay host\n");
      resolveExit(127);
    });
    child.once("exit", (code, signal) => resolveExit(code ?? (signal ? 128 : 1)));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(code => { process.exitCode = code; }).catch(() => {
    process.stderr.write("Private tunnel-client launcher failed\n");
    process.exitCode = 1;
  });
}
