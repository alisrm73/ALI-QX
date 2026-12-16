import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

function withTimeout(promise, timeoutMs, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(value => {
      clearTimeout(timer);
      resolve(value);
    }, error => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function nextMessage(queue, waiters, predicate, timeoutMs = 3000) {
  const index = queue.findIndex(predicate);
  if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const index = waiters.indexOf(waiter);
      if (index >= 0) waiters.splice(index, 1);
      reject(new Error("Timed out waiting for child-process MCP response"));
    }, timeoutMs);
    const waiter = {
      predicate,
      resolve(value) {
        clearTimeout(timer);
        resolve(value);
      }
    };
    waiters.push(waiter);
  });
}

test("stdio cancellation crosses a real child-process boundary and leaves transport responsive", {
  timeout: 10000
}, async t => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const transportUrl = pathToFileURL(path.resolve(testDirectory, "../src/stdio-transport.js")).href;
  const childSource = `
    import { createQXStdioTransport } from ${JSON.stringify(transportUrl)};
    const server = {
      name: "stdio-process-cancellation-fixture",
      version: "1.0.0",
      listTools: () => [{
        name: "slow_probe",
        description: "Waits until the client cancels the request",
        inputSchema: { type: "object", properties: {}, additionalProperties: false }
      }],
      async callTool(name, args, { signal }) {
        process.stderr.write("CALL_STARTED\\n");
        return await new Promise(resolve => {
          const finish = () => resolve({
            isError: false,
            structuredContent: {
              status: "cancelled",
              reason: signal.reason?.code ?? null
            }
          });
          if (signal.aborted) finish();
          else signal.addEventListener("abort", finish, { once: true });
        });
      }
    };
    createQXStdioTransport(server, {
      input: process.stdin,
      output: process.stdout,
      onError: error => process.stderr.write("TRANSPORT_ERROR:" + String(error) + "\\n"),
      onAudit: record => process.stderr.write("AUDIT:" + JSON.stringify(record) + "\\n")
    });
  `;

  const child = spawn(process.execPath, ["--input-type=module", "-e", childSource], {
    cwd: path.resolve(testDirectory, ".."),
    stdio: ["pipe", "pipe", "pipe"]
  });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    await new Promise(resolve => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 1500);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  });

  const messages = [];
  const waiters = [];
  const stdout = createInterface({ input: child.stdout });
  stdout.on("line", line => {
    let message;
    try { message = JSON.parse(line); }
    catch (error) {
      for (const waiter of waiters.splice(0)) waiter.resolve({ parseError: error, line });
      return;
    }
    const index = waiters.findIndex(waiter => waiter.predicate(message));
    if (index >= 0) waiters.splice(index, 1)[0].resolve(message);
    else messages.push(message);
  });

  const auditRecords = [];
  let resolveStarted;
  let resolveCancelledAudit;
  const callStarted = new Promise(resolve => { resolveStarted = resolve; });
  const cancelledAudit = new Promise(resolve => { resolveCancelledAudit = resolve; });
  const stderr = createInterface({ input: child.stderr });
  stderr.on("line", line => {
    if (line === "CALL_STARTED") resolveStarted();
    if (line.startsWith("AUDIT:")) {
      try {
        const record = JSON.parse(line.slice("AUDIT:".length));
        auditRecords.push(record);
        if (record.requestId === 701 && record.outcome === "cancelled") resolveCancelledAudit(record);
      } catch {}
    }
  });

  const meta = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientInfo": { name: "stdio-process-test", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": {}
  };
  const responsePromise = nextMessage(messages, waiters, message => message.id === 701);
  child.stdin.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 701,
    method: "tools/call",
    params: { _meta: meta, name: "slow_probe", arguments: {} }
  }) + "\n");

  await withTimeout(callStarted, 3000, "Child tool did not start");

  child.stdin.write(JSON.stringify({
    jsonrpc: "2.0",
    method: "notifications/cancelled",
    params: { requestId: 701, reason: "process-boundary cancellation test" }
  }) + "\n");

  const cancelled = await responsePromise;
  assert.equal(cancelled.error, undefined);
  assert.equal(cancelled.result?.structuredContent?.status, "cancelled");
  assert.equal(cancelled.result?.structuredContent?.reason, "QX_MCP_REQUEST_CANCELLED");

  const listPromise = nextMessage(messages, waiters, message => message.id === 702);
  child.stdin.write(JSON.stringify({
    jsonrpc: "2.0",
    id: 702,
    method: "tools/list",
    params: { _meta: meta }
  }) + "\n");
  const listed = await listPromise;
  assert.deepEqual(listed.result?.tools?.map(tool => tool.name), ["slow_probe"]);

  const audited = await withTimeout(cancelledAudit, 2000,
    "Cancelled child-process request was not audited");
  assert.equal(audited.requestId, 701);
  assert.equal(audited.outcome, "cancelled");
  assert.equal(auditRecords.includes(audited), true);
  assert.equal(child.exitCode, null, "transport process exited before the follow-up request");
});
