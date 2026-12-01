import { createQXMCPServer } from "./index.js";
import { createQXStdioTransport } from "./stdio-transport.js";

// Standalone mode intentionally starts without environment providers or a
// trusted approval host. A desktop/mobile host must inject those explicitly
// when embedding createQXMCPServer(); no filesystem or shell access is granted
// merely by starting this process.
const server = createQXMCPServer();
createQXStdioTransport(server);
