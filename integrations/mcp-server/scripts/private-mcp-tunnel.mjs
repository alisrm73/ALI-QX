import { spawn, spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "../../..");
const MCP_ENTRYPOINT = resolve(REPO_ROOT, "integrations/mcp-server/src/private-tunnel-stdio.js");

const TUNNEL_ID_PATTERN = /^tunnel_(?:[a-z0-9]{32}|[a-z0-9]{4}_[a-z0-9]{32})$/;
const SAFE_INHERITED_ENV_KEYS = Object.freeze([
  "PATH", "HOME", "TMPDIR", "TMP", "TEMP", "LANG", "LC_ALL", "TZ",
  "PREFIX", "TERMUX_VERSION", "ANDROID_ROOT", "ANDROID_DATA",
  "LD_LIBRARY_PATH", "SSL_CERT_FILE", "SSL_CERT_DIR",
  "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"
]);

function shellQuote(value) {
  return "'" + String(value).replaceAll("'", "'\\''") + "'";
}

export function buildPrivateMcpCommand(nodeExecutable, mcpEntrypoint) {
  const unset = [
    "CONTROL_PLANE_API_KEY", "CONTROL_PLANE_TUNNEL_ID",
    "CONTROL_PLANE_ADMIN_KEY", "OPENAI_API_KEY", "OPENAI_ADMIN_KEY",
    "MCP_COMMAND", "MCP_SERVER_URL"
  ].join(" ");
  const inner = "unset " + unset + "; exec " +
    shellQuote(nodeExecutable) + " " + shellQuote(mcpEntrypoint);
  return "sh -c " + shellQuote(inner);
}

export function buildPrivateTunnelEnvironment(sourceEnv, {
  nodeExecutable = process.execPath,
  mcpEntrypoint = MCP_ENTRYPOINT
} = {}) {
  const tunnelId = sourceEnv.CONTROL_PLANE_TUNNEL_ID;
  const runtimeKey = sourceEnv.CONTROL_PLANE_API_KEY;

  if (typeof tunnelId !== "string" || !TUNNEL_ID_PATTERN.test(tunnelId)) {
    throw new TypeError("CONTROL_PLANE_TUNNEL_ID is missing or has an invalid format");
  }
  if (typeof runtimeKey !== "string" || runtimeKey.length === 0 || runtimeKey.trim() !== runtimeKey ||
      /[\r\n\0]/.test(runtimeKey)) {
    throw new TypeError("CONTROL_PLANE_API_KEY must be supplied through the local environment");
  }

  const childEnv = {};
  for (const key of SAFE_INHERITED_ENV_KEYS) {
    if (typeof sourceEnv[key] === "string") childEnv[key] = sourceEnv[key];
  }
  childEnv.CONTROL_PLANE_TUNNEL_ID = tunnelId;
  childEnv.CONTROL_PLANE_API_KEY = runtimeKey;
  childEnv.MCP_COMMAND = buildPrivateMcpCommand(nodeExecutable, mcpEntrypoint);
  return childEnv;
}

export function privateTunnelArgs(mode) {
  if (mode === "check") return ["--version"];
  if (mode === "doctor") return ["doctor", "--explain"];
  if (mode === "run") return ["run"];
  throw new TypeError("Mode must be check, doctor, or run");
}

function printUsage() {
  process.stdout.write(
    "ALI-QX private MCP tunnel launcher\n" +
    "Usage: node integrations/mcp-server/scripts/private-mcp-tunnel.mjs --check|--doctor|--run\n" +
    "Required local environment: CONTROL_PLANE_TUNNEL_ID and CONTROL_PLANE_API_KEY\n" +
    "The runtime key is never accepted as a command-line argument or written to a profile.\n"
  );
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const modeArg = argv[0];
  if (modeArg === "--help" || modeArg === "-h") {
    printUsage();
    return 0;
  }
  if (argv.length !== 1 || !["--check", "--doctor", "--run"].includes(modeArg)) {
    printUsage();
    return 2;
  }

  let childEnv;
  try {
    childEnv = buildPrivateTunnelEnvironment(env);
  } catch (error) {
    process.stderr.write("Configuration rejected: " + error.message + "\n");
    return 2;
  }

  const mode = modeArg.slice(2);
  if (mode !== "check") {
    process.stderr.write(
      "Remote tunnel execution is disabled until the OAuth-authenticated HTTP/UDS transport " +
      "and required durable audit integration are implemented and verified.\n"
    );
    return 3;
  }
  const args = privateTunnelArgs(mode);
  if (mode === "check") {
    const safeEnv = { ...childEnv };
    delete safeEnv.CONTROL_PLANE_API_KEY;
    const result = spawnSync("tunnel-client", args, {
      cwd: REPO_ROOT,
      env: safeEnv,
      encoding: "utf8",
      windowsHide: true
    });
    if (result.error) {
      process.stderr.write("tunnel-client is not available on PATH: " + result.error.message + "\n");
      return 127;
    }
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    return result.status ?? 1;
  }

  if (mode === "doctor") {
    const result = spawnSync("tunnel-client", args, {
      cwd: REPO_ROOT,
      env: childEnv,
      stdio: "inherit",
      windowsHide: true
    });
    if (result.error) {
      process.stderr.write("Unable to start tunnel-client doctor: " + result.error.message + "\n");
      return 127;
    }
    return result.status ?? 1;
  }

  const child = spawn("tunnel-client", args, {
    cwd: REPO_ROOT,
    env: childEnv,
    stdio: "inherit",
    windowsHide: true
  });
  return await new Promise(resolveExit => {
    child.once("error", error => {
      process.stderr.write("Unable to start tunnel-client: " + error.message + "\n");
      resolveExit(127);
    });
    child.once("exit", (code, signal) => {
      resolveExit(code ?? (signal ? 128 : 1));
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(code => {
    process.exitCode = code;
  }).catch(error => {
    process.stderr.write("Private tunnel launcher failed: " + String(error?.message ?? error) + "\n");
    process.exitCode = 1;
  });
}
