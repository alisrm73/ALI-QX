import { createQXMCPServer } from "./index.js";
import { createTermuxProjectProvider } from "./termux-provider.js";
import { createQXStdioTransport } from "./stdio-transport.js";
import { createDurableAuditSink } from "./audit-store.js";

// Termux is opt-in. The registry directory is an explicit user-selected path;
// no default home, Downloads, or whole-device directory is scanned.
const registryRoot = process.env.ALI_QX_MCP_REGISTRY_DIR;
const providers = registryRoot
  ? [createTermuxProjectProvider({ registryRoot })]
  : [];

const server = createQXMCPServer({ providers });
const auditSink = await createDurableAuditSink();
createQXStdioTransport(server, {
  onAudit: auditSink,
  requireAudit: true
});
