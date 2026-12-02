import { homedir } from "node:os";
import { join } from "node:path";
import { chmod, lstat, mkdir } from "node:fs/promises";

import { createQXMCPServer } from "./index.js";
import { createTermuxProjectProvider } from "./termux-provider.js";
import { createQXStdioTransport } from "./stdio-transport.js";

// The Android host uses this dedicated entry point. Keep the approved-project
// registry inside Termux's private home directory; never scan shared storage.
const registryRoot = join(
  homedir(),
  ".local",
  "share",
  "ali-qx",
  "approved-projects"
);

await mkdir(registryRoot, { recursive: true, mode: 0o700 });
const registryStat = await lstat(registryRoot);
if (registryStat.isSymbolicLink() || !registryStat.isDirectory()) {
  throw new Error("The ALI-QX Termux registry path must be a real directory");
}
await chmod(registryRoot, 0o700);

const server = createQXMCPServer({
  providers: [createTermuxProjectProvider({ registryRoot })]
});

createQXStdioTransport(server);
