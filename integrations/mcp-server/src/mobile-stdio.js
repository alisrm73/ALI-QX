import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { lstatSync, unlinkSync } from "node:fs";

import { createQXMCPServer } from "./index.js";
import { createAIReadOnlyMCPServer } from "./ai-readonly-mcp.js";
import { createAIAssistantMCPServer } from "./ai-assistant-mcp.js";
import { createQXAssistantRuntime } from "./ai-assistant-runtime.js";
import { validateAssistantBridgeEnvelope } from "./ai-assistant-bridge-protocol.js";
import { createMwmblWebSearch } from "./ai-web-search.js";
import { createTermuxProjectProvider } from "./termux-provider.js";
import { createQXWorkspaceBridgeClient, withQXWorkspaceTools } from "./workspace-tools.js";
import { createQXStdioTransport } from "./stdio-transport.js";
import { createDurableAuditSink } from "./audit-store.js";

let mobileTransport = null;
let mobileTerminationRequested = false;

function cleanupMobileProcessRecord() {
  const token = process.env.QX_MOBILE_PROCESS_TOKEN;
  if (typeof token !== "string" || !/^[a-f0-9]{32}$/.test(token)) return;
  const directory = join(homedir(), ".local", "share", "ali-qx", "mobile-processes");
  try {
    const info = lstatSync(directory);
    if (info.isSymbolicLink() || !info.isDirectory()) return;
    for (const suffix of [".pid", ".cancel"]) {
      try { unlinkSync(join(directory, token + suffix)); } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
  } catch {
    // Cleanup is best-effort; the next cancellation request validates PID identity.
  }
}

process.once("SIGTERM", () => {
  mobileTerminationRequested = true;
  mobileTransport?.close();
  const forceExit = setTimeout(() => process.exit(143), 4500);
  forceExit.unref();
});
process.once("exit", cleanupMobileProcessRecord);

// Android sends a private one-request envelope. The first line contains only
// the optional loopback workspace credentials; the second line is MCP JSON-RPC.
// Older direct invocations containing a plain MCP request remain supported.
const inputChunks = [];
let inputBytes = 0;
for await (const chunk of process.stdin) {
  inputBytes += Buffer.byteLength(chunk);
  if (inputBytes > 128 * 1024) {
    throw new Error("The ALI-QX mobile MCP request exceeds the 128 KiB limit");
  }
  inputChunks.push(Buffer.from(chunk));
}
const input = Buffer.concat(inputChunks).toString("utf8");
const firstLineEnd = input.indexOf("\n");
if (firstLineEnd < 0) {
  throw new Error("The ALI-QX mobile MCP request envelope is incomplete");
}
const firstLine = input.slice(0, firstLineEnd).trim();
const remainingInput = input.slice(firstLineEnd + 1);
let workspaceConfig = null;
let aiReadOnly = false;
let aiAssistant = false;
let mcpInput = remainingInput;

let header;
try {
  header = JSON.parse(firstLine);
} catch {
  throw new Error("The ALI-QX mobile MCP request envelope is invalid");
}
if (header && typeof header === "object" &&
    (Object.hasOwn(header, "workspaceBridge") || Object.hasOwn(header, "aiReadOnly") || Object.hasOwn(header, "aiAssistant"))) {
  if (Object.hasOwn(header, "aiReadOnly") && typeof header.aiReadOnly !== "boolean") {
    throw new Error("The ALI-QX AI read-only mode flag must be boolean");
  }
  if (Object.hasOwn(header, "aiAssistant") && typeof header.aiAssistant !== "boolean") {
    throw new Error("The ALI-QX AI assistant mode flag must be boolean");
  }
  aiReadOnly = header.aiReadOnly === true;
  aiAssistant = header.aiAssistant === true;
  if (aiReadOnly && aiAssistant) {
    throw new Error("AI read-only and AI assistant modes cannot be enabled together");
  }
  workspaceConfig = header.workspaceBridge ?? null;
} else if (header && typeof header === "object" &&
           header.jsonrpc === "2.0" && typeof header.method === "string") {
  // Compatibility with a direct single-line MCP request.
  mcpInput = input;
} else {
  throw new Error("The ALI-QX mobile MCP request envelope is invalid");
}

// Emit framing metadata only. Never log request content, credentials, arguments, or paths.
const mobileInputLines = mcpInput.split(/\r?\n/);
if (mobileInputLines.length > 0 && mobileInputLines.at(-1) === "") mobileInputLines.pop();
const mobileLineChecks = mobileInputLines.map(line => {
  try { return { valid: true, message: JSON.parse(line) }; }
  catch { return { valid: false, message: null }; }
});
const firstMobileMessage = mobileLineChecks[0]?.message;
const mobileMethod = typeof firstMobileMessage?.method === "string" &&
    /^[A-Za-z][A-Za-z0-9/_-]{0,39}$/.test(firstMobileMessage.method)
  ? firstMobileMessage.method : "missing";
const mobileIdType = !firstMobileMessage || !Object.hasOwn(firstMobileMessage, "id")
  ? "missing"
  : firstMobileMessage.id === null ? "null"
    : typeof firstMobileMessage.id === "number" ? "number"
      : typeof firstMobileMessage.id === "string" ? "string" : "other";
const mobileJsonrpc = firstMobileMessage?.jsonrpc === "2.0"
  ? "2.0" : firstMobileMessage?.jsonrpc == null ? "missing" : "other";
const firstInvalidLine = mobileLineChecks.findIndex(line => !line.valid);
const firstInvalidLineText = firstInvalidLine >= 0 ? mobileInputLines[firstInvalidLine] : "";
const firstInvalidLineBuffer = Buffer.from(firstInvalidLineText, "utf8");
const firstInvalidByte = firstInvalidLineBuffer.length > 0
  ? "0x" + firstInvalidLineBuffer[0].toString(16).padStart(2, "0")
  : "none";
process.stderr.write(
  "QX_MCP_INPUT_DIAG"
  + " inputBytes=" + inputBytes
  + " mcpInputBytes=" + Buffer.byteLength(mcpInput, "utf8")
  + " lineCount=" + mobileInputLines.length
  + " invalidJsonLineCount=" + mobileLineChecks.filter(line => !line.valid).length
  + " firstInvalidLine=" + firstInvalidLine
  + " firstInvalidLineBytes=" + firstInvalidLineBuffer.length
  + " firstInvalidByte=" + firstInvalidByte
  + " firstLineBytes=" + Buffer.byteLength(mobileInputLines[0] ?? "", "utf8")
  + " jsonrpc=" + mobileJsonrpc
  + " method=" + mobileMethod
  + " idType=" + mobileIdType
  + "\n"
);

// Keep the approved-project registry inside Termux's private home directory;
// never scan shared storage. This provider remains the primary MCP environment.
const registryRoot = join(
  homedir(),
  ".local",
  "share",
  "ali-qx",
  "approved-projects"
);

// Constructing the provider is side-effect free. The approved-project registry
// is created only by an explicit, trusted project-registration operation.

let approvalHost = null;
let repairWorkspaceBridge = null;
let workspaceConfigStatus = workspaceConfig ? "pending" : "absent";
let workspaceConfigErrorType = "none";
let workspaceConfigErrorCode = "none";
let workspaceApprovalKeyStatus = "not-requested";
if (workspaceConfig) {
  try {
    const workspaceBridge = createQXWorkspaceBridgeClient(workspaceConfig);
    repairWorkspaceBridge = workspaceBridge;
    workspaceConfigStatus = "accepted";
    if (!aiReadOnly) {
      try {
        const publicKey = await workspaceBridge.approvalPublicKey();
        process.env.QX_PROJECT_REPAIR_APPROVAL_PUBLIC_KEY = publicKey;
        workspaceApprovalKeyStatus = "available";
        approvalHost = packet => workspaceBridge.requestApproval({
          project: packet.project,
          proposal: packet.proposal,
          changes: packet.changes,
          serializedChallenge: packet.serializedChallenge
        }, { signal: packet.signal });
      } catch (error) {
        // Preserve read-only Workspace access when the device signer is unavailable.
        delete process.env.QX_PROJECT_REPAIR_APPROVAL_PUBLIC_KEY;
        workspaceApprovalKeyStatus = "unavailable";
      }
    }
  } catch (error) {
    repairWorkspaceBridge = null;
    delete process.env.QX_PROJECT_REPAIR_APPROVAL_PUBLIC_KEY;
    workspaceConfigStatus = "rejected";
    workspaceConfigErrorType = error?.constructor?.name === "TypeError" ? "TypeError" : "Error";
    workspaceConfigErrorCode = typeof error?.code === "string" &&
      /^[A-Z0-9_]{1,64}$/.test(error.code) ? error.code : "none";
  }
}

const termuxProvider = createTermuxProjectProvider({
  registryRoot,
  workspaceBridge: repairWorkspaceBridge
});
let server;
if (aiReadOnly) {
  // The AI path receives only provider read methods. The optional native
  // workspace bridge adds read-only workspace tools; no signer or approval
  // callback is constructed in this mode.
  const readOnlyProvider = Object.freeze({
    ...termuxProvider,
    capabilities: Object.freeze(
      termuxProvider.capabilities.filter(capability => capability !== "workspace.write")
    )
  });
  server = createAIReadOnlyMCPServer({
    providers: [readOnlyProvider],
    workspaceConfig: repairWorkspaceBridge ? workspaceConfig : null
  });
} else if (aiAssistant) {
  // AI receives only the reviewed assistant allowlist. Repair execution is
  // exposed only when the local Workspace signer and write-capable provider exist.
  // The fixed Mwmbl client is created only for assistant mode. It performs
  // no request until qx_web_search is explicitly called through MCP.
  server = createAIAssistantMCPServer({
    providers: [termuxProvider],
    approvalHost,
    workspaceConfig: repairWorkspaceBridge ? workspaceConfig : null,
    webSearch: createMwmblWebSearch()
  });
} else {
  const coreServer = createQXMCPServer({
    providers: [termuxProvider],
    approvalHost
  });
  server = withQXWorkspaceTools(coreServer, workspaceConfig);
}

const workspaceToolNames = new Set([
  "qx_workspace_project_list",
  "qx_workspace_entries",
  "qx_workspace_read",
  "qx_workspace_analyze"
]);
const workspaceToolCount = server.listTools().filter(tool =>
  workspaceToolNames.has(tool?.name)
).length;
process.stderr.write(
  "QX_WORKSPACE_BRIDGE_DIAG"
  + " config=" + workspaceConfigStatus
  + " configErrorType=" + workspaceConfigErrorType
  + " configErrorCode=" + workspaceConfigErrorCode
  + " approvalKey=" + workspaceApprovalKeyStatus
  + " workspaceTools=" + workspaceToolCount + "/4"
  + "\n"
);

// Each Android invocation handles one request, so feed only the MCP line to
// the transport after the envelope has been parsed. Credentials never enter
// command arguments, environment variables, logs, or MCP request metadata.
//
// Discovery and tools/list are read-only protocol operations. Delay durable
// audit storage until the transport requests its first tools/call audit event.
// The start event is still persisted before the tool is allowed to execute.
let auditSinkPromise = null;
async function writeMobileAudit(record) {
  if (auditSinkPromise === null) {
    auditSinkPromise = createDurableAuditSink();
  }
  const auditSink = await auditSinkPromise;
  return auditSink(record);
}

// Termux may append more than one trailing line terminator to the single-request
// stdin payload. Keep exactly one terminator so readline never sees a blank JSON-RPC line.
const normalizedMcpInput = mcpInput.replace(/(?:\r?\n)+$/, "") + "\n";

const assistantRequest = mobileLineChecks.length === 1
  ? mobileLineChecks[0]?.message
  : null;

if (aiAssistant && assistantRequest?.method === "assistant/bridge") {
  const requestId = assistantRequest.id;
  const validIdentity = assistantRequest.jsonrpc === "2.0" &&
    (typeof requestId === "string" || (typeof requestId === "number" && Number.isFinite(requestId)));
  try {
    if (!validIdentity) throw new Error("QX_ASSISTANT_BRIDGE_RPC_ID_INVALID");
    const envelope = validateAssistantBridgeEnvelope(assistantRequest.params?.envelope);
    if (envelope.operation !== "provider_response") {
      throw new Error("QX_ASSISTANT_BRIDGE_RESPONSE_OPERATION_REQUIRED");
    }
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: requestId,
      result: {
        resultType: "complete",
        bridgeProtocol: envelope.protocol,
        bridgeRequestId: envelope.requestId,
        bridgeOperation: envelope.operation,
        bridgeAccepted: true
      }
    }) + "\n");
  } catch {
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: validIdentity ? requestId : null,
      error: { code: -32602, message: "Invalid assistant bridge response envelope" }
    }) + "\n");
  }
} else if (aiAssistant && assistantRequest?.method === "assistant/run") {
  const requestId = assistantRequest.id;
  const validIdentity = assistantRequest.jsonrpc === "2.0" &&
    (typeof requestId === "string" || (typeof requestId === "number" && Number.isFinite(requestId)));
  const params = assistantRequest.params;
  if (!validIdentity || !params || typeof params !== "object" || Array.isArray(params)) {
    process.stdout.write(JSON.stringify({
      jsonrpc: "2.0",
      id: validIdentity ? requestId : null,
      error: { code: -32600, message: "Invalid assistant request envelope" }
    }) + "\n");
  } else {
    try {
      const bridgeEnvelope = validateAssistantBridgeEnvelope(params.bridgeEnvelope);
      if (bridgeEnvelope.operation !== "prepare" ||
          JSON.stringify(bridgeEnvelope.payload.messages) !== JSON.stringify(params.messages)) {
        throw new Error("QX_ASSISTANT_BRIDGE_PREPARE_MISMATCH");
      }
      // The local runtime is connected, but no provider is injected or activated.
      // Conversation text stays in this process and is never sent to a network service.
      const runtime = createQXAssistantRuntime({ provider: null, mcpServer: server });
      const result = await runtime.run({ messages: params.messages });
      process.stdout.write(JSON.stringify({
        jsonrpc: "2.0",
        id: requestId,
        result: {
          resultType: "complete",
          ...result,
          bridgeProtocol: bridgeEnvelope.protocol,
          bridgeRequestId: bridgeEnvelope.requestId,
          bridgeAccepted: true,
          providerEnabled: false
        }
      }) + "\n");
    } catch {
      process.stdout.write(JSON.stringify({
        jsonrpc: "2.0",
        id: requestId,
        error: { code: -32602, message: "Invalid assistant conversation request" }
      }) + "\n");
    }
  }
} else {
  mobileTransport = createQXStdioTransport(server, {
    input: Readable.from([normalizedMcpInput]),
    onAudit: writeMobileAudit,
    requireAudit: true,
    toolExecutionMsByName: {
      qx_android_build_debug_artifact_transfer: 300000
    }
  });

  if (mobileTerminationRequested) mobileTransport.close();
}
