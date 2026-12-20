import {
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";
import {
  constants as fsConstants
} from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  rename,
  unlink
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, parse, resolve, sep } from "node:path";

const DIRECTORY_PARTS = [".local", "share", "ali-qx", "audit"];
const KEY_FILE = "mcp-audit.key";
const LOG_FILE = "mcp-audit.jsonl";
const HEAD_FILE = "mcp-audit.head";
const LOCK_FILE = ".mcp-audit.lock";
const KEY_BYTES = 32;
const MAX_LOG_BYTES = 64 * 1024 * 1024;
const MAX_EVENT_BYTES = 16 * 1024;
const LOCK_WAIT_MS = 5000;
const LOCK_STALE_MS = 30_000;
const NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function crashAt(point) {
  if (process.env.NODE_ENV === "test" && process.env.QX_AUDIT_TEST_CRASH_POINT === point) {
    process.kill(process.pid, "SIGKILL");
  }
}

function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys.map(key =>
      JSON.stringify(key) + ":" + canonicalJson(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

function macFor(key, value) {
  return createHmac("sha256", key).update(canonicalJson(value), "utf8").digest("hex");
}

function normalizeText(value, maxLength, fallback = null) {
  if (typeof value !== "string" || value.length === 0) return fallback;
  return value.slice(0, maxLength);
}

function normalizeAuditPayload(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    fail("QX_AUDIT_EVENT_INVALID", "Audit event must be an object");
  }
  const requestId = typeof record.requestId === "string" && record.requestId.length <= 128
    ? record.requestId
    : Number.isSafeInteger(record.requestId) ? record.requestId : null;
  const durationMs = Number.isFinite(record.durationMs) && record.durationMs >= 0
    ? Math.min(Math.floor(record.durationMs), 2_147_483_647)
    : null;
  const requestBytes = Number.isSafeInteger(record.requestBytes) && record.requestBytes >= 0
    ? Math.min(record.requestBytes, MAX_LOG_BYTES)
    : null;
  const verifiedHuman = record.identityStatus === "verified_human";
  if (verifiedHuman && (typeof record.actor !== "string" || record.actor.length === 0 || record.actor.length > 256)) {
    fail("QX_AUDIT_ACTOR_INVALID", "Verified human audit events require a bounded authenticated actor identifier");
  }

  return Object.freeze({
    timestamp: normalizeText(record.timestamp, 40, new Date().toISOString()),
    actor: normalizeText(record.actor, 256, "stdio-client"),
    identityStatus: verifiedHuman ? "verified_human" : "unverified",
    requestId,
    method: normalizeText(record.method, 80),
    toolName: normalizeText(record.toolName, 120),
    providerId: normalizeText(record.providerId, 80),
    projectId: normalizeText(record.projectId, 128),
    phase: normalizeText(record.phase, 24, "complete"),
    outcome: normalizeText(record.outcome, 48, "unknown"),
    durationMs,
    requestBytes,
    errorCode: normalizeText(record.errorCode, 120)
  });
}

function descriptorPath(handle, name = "") {
  return name ? join("/proc/self/fd", String(handle.fd), name)
    : join("/proc/self/fd", String(handle.fd));
}

async function openSecureDirectory(directoryPath, { create = false } = {}) {
  if (!(process.platform === "linux" || process.platform === "android") ||
      typeof fsConstants.O_NOFOLLOW !== "number" ||
      typeof fsConstants.O_DIRECTORY !== "number") {
    fail("QX_AUDIT_PLATFORM_UNSUPPORTED",
      "Secure durable audit storage is supported only on Linux and Android/Termux");
  }
  const absolute = resolve(directoryPath);
  const root = parse(absolute).root;
  if (absolute === root) fail("QX_AUDIT_DIRECTORY_UNSAFE", "Filesystem root cannot be used as the audit directory");

  // Android/Termux may deny opening filesystem root even though the app's
  // private home and runtime temp directory are accessible. Anchor traversal
  // at one of those OS-provided directories and still reject symlinks below it.
  let anchor = root;
  if (process.platform === "android") {
    const candidates = [...new Set([homedir(), tmpdir()]
      .filter(value => typeof value === "string" && value.length > 0)
      .map(value => resolve(value)))]
      .sort((left, right) => right.length - left.length);
    anchor = candidates.find(candidate =>
      absolute === candidate || absolute.startsWith(candidate + sep)
    );
    if (!anchor) {
      fail("QX_AUDIT_DIRECTORY_UNSAFE",
        "Android audit directories must be under the private home or runtime temp directory");
    }
  }

  const relativePath = absolute === anchor ? "" : absolute.slice(anchor.length);
  const flags = fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW;
  let handle = await open(anchor, flags);
  try {
    for (const segment of relativePath.split(sep).filter(Boolean)) {
      const childPath = descriptorPath(handle, segment);
      if (create) {
        try { await mkdir(childPath, { mode: 0o700 }); }
        catch (error) { if (error?.code !== "EEXIST") throw error; }
      }
      let next;
      try { next = await open(childPath, flags); }
      catch (error) {
        if (!create && error?.code === "ENOENT") { await handle.close(); return null; }
        if (error?.code === "ELOOP" || error?.code === "ENOTDIR") {
          fail("QX_AUDIT_DIRECTORY_UNSAFE", "Audit path contains a non-directory or symbolic link");
        }
        throw error;
      }
      await handle.close();
      handle = next;
    }
    if (create) await handle.chmod(0o700);
    return handle;
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
}

async function ensureExactAuditDirectory(directoryPath) {
  return openSecureDirectory(directoryPath, { create: true });
}

async function ensureAuditDirectory(homeDirectory) {
  const exactDirectory = DIRECTORY_PARTS.reduce((current, segment) => join(current, segment), resolve(homeDirectory));
  return openSecureDirectory(exactDirectory, { create: true });
}

async function findExistingAuditDirectory(directoryPath) {
  return openSecureDirectory(directoryPath, { create: false });
}

async function pathExists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function assertRegularFile(path, code) {
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isFile()) {
    fail(code, "Audit storage entries must be regular files, not symbolic links");
  }
  return info;
}

async function loadOrCreateKey(directory) {
  const release = await acquireLock(directory);
  try {
    const keyPath = join(directory, KEY_FILE);
    const logExists = await pathExists(join(directory, LOG_FILE));
    const headExists = await pathExists(join(directory, HEAD_FILE));

    if (await pathExists(keyPath)) {
      await assertRegularFile(keyPath, "QX_AUDIT_KEY_UNSAFE");
      await chmod(keyPath, 0o600);
      const key = await readFile(keyPath);
      if (key.length !== KEY_BYTES) {
        fail("QX_AUDIT_KEY_INVALID", "Audit key has an invalid length; refusing to rotate it automatically");
      }
      return key;
    }

    if (logExists || headExists) {
      fail("QX_AUDIT_KEY_MISSING", "Audit key is missing while audit history exists; refusing to create a replacement key");
    }

    const key = randomBytes(KEY_BYTES);
    const handle = await open(
      keyPath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NOFOLLOW,
      0o600
    );
    try {
      await handle.writeFile(key);
      await handle.sync();
    } finally {
      await handle.close();
    }
    return key;
  } finally {
    await release();
  }
}

function parseJsonLine(line, lineNumber) {
  try {
    return JSON.parse(line);
  } catch {
    fail("QX_AUDIT_LOG_INVALID", "Audit log contains invalid JSON at line " + lineNumber);
  }
}

async function readVerifiedState(directory, key, { recoverHead = false } = {}) {
  const logPath = join(directory, LOG_FILE);
  const headPath = join(directory, HEAD_FILE);
  let logText = "";

  if (await pathExists(logPath)) {
    const info = await assertRegularFile(logPath, "QX_AUDIT_LOG_UNSAFE");
    if (info.size > MAX_LOG_BYTES) {
      fail("QX_AUDIT_LOG_TOO_LARGE", "Audit log exceeds the configured size limit");
    }
    logText = await readFile(logPath, "utf8");
  }

  const lines = logText.length === 0 ? [] : logText.split("\n");
  if (lines.length > 0 && lines.at(-1) === "") lines.pop();
  let sequence = 0;
  let previousMac = null;
  const macBySequence = new Map([[0, null]]);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line || Buffer.byteLength(line, "utf8") > MAX_EVENT_BYTES) {
      fail("QX_AUDIT_LOG_INVALID", "Audit log contains an empty or oversized record");
    }
    const entry = parseJsonLine(line, index + 1);
    if (!entry || entry.version !== 1 || entry.sequence !== sequence + 1 ||
        entry.previousMac !== previousMac || !entry.payload ||
        typeof entry.payload !== "object" || Array.isArray(entry.payload) ||
        typeof entry.mac !== "string" || !/^[a-f0-9]{64}$/.test(entry.mac)) {
      fail("QX_AUDIT_CHAIN_INVALID", "Audit hash chain is malformed at line " + (index + 1));
    }
    const body = {
      version: entry.version,
      sequence: entry.sequence,
      previousMac: entry.previousMac,
      payload: entry.payload
    };
    const expected = Buffer.from(macFor(key, body), "hex");
    const actual = Buffer.from(entry.mac, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      fail("QX_AUDIT_TAMPER_DETECTED", "Audit integrity verification failed at line " + (index + 1));
    }
    sequence = entry.sequence;
    previousMac = entry.mac;
    macBySequence.set(sequence, previousMac);
  }

  let head;
  if (await pathExists(headPath)) {
    await assertRegularFile(headPath, "QX_AUDIT_HEAD_UNSAFE");
    try {
      head = JSON.parse(await readFile(headPath, "utf8"));
    } catch {
      fail("QX_AUDIT_HEAD_INVALID", "Audit checkpoint is not valid JSON");
    }
    if (!head || head.version !== 1 || !Number.isSafeInteger(head.sequence) ||
        head.sequence < 0 || !(head.mac === null || /^[a-f0-9]{64}$/.test(head.mac)) ||
        typeof head.signature !== "string" || !/^[a-f0-9]{64}$/.test(head.signature)) {
      fail("QX_AUDIT_HEAD_INVALID", "Audit checkpoint has an invalid schema");
    }
    const body = { version: head.version, sequence: head.sequence, mac: head.mac };
    if (macFor(key, { purpose: "audit-head-v1", ...body }) !== head.signature) {
      fail("QX_AUDIT_HEAD_TAMPERED", "Audit checkpoint signature is invalid");
    }
  } else {
    if (sequence !== 0) {
      fail("QX_AUDIT_HEAD_MISSING", "Audit checkpoint is missing while audit records exist");
    }
    head = { version: 1, sequence: 0, mac: null };
  }

  if (head.sequence > sequence) {
    fail("QX_AUDIT_ROLLBACK_DETECTED", "Audit log is shorter than its persisted checkpoint");
  }
  if (macBySequence.get(head.sequence) !== head.mac) {
    fail("QX_AUDIT_HEAD_MISMATCH", "Audit checkpoint does not match the hash chain");
  }

  if (head.sequence < sequence && recoverHead) {
    await writeHead(directory, key, { version: 1, sequence, mac: previousMac });
  }
  return { sequence, mac: previousMac, bytes: Buffer.byteLength(logText, "utf8") };
}

async function writeHead(directory, key, body, { testCrashHooks = true } = {}) {
  const head = {
    ...body,
    signature: macFor(key, { purpose: "audit-head-v1", ...body })
  };
  const tempPath = join(directory, ".mcp-audit.head." + randomBytes(8).toString("hex") + ".tmp");
  const targetPath = join(directory, HEAD_FILE);
  let handle;
  try {
    handle = await open(
      tempPath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NOFOLLOW,
      0o600
    );
    await handle.writeFile(JSON.stringify(head) + "\n", "utf8");
    await handle.sync();
    if (testCrashHooks) crashAt("head-after-temp-sync");
    await handle.close();
    handle = null;
    await rename(tempPath, targetPath);
    if (testCrashHooks) crashAt("head-after-rename");
    const directoryHandle = await open(directory, fsConstants.O_RDONLY);
    try { await directoryHandle.sync(); } finally { await directoryHandle.close(); }
  } finally {
    await handle?.close();
    await unlink(tempPath).catch(error => {
      if (error?.code !== "ENOENT") throw error;
    });
  }
}

function processIsAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code !== "ESRCH";
  }
}

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}

async function acquireLock(directory) {
  const lockPath = join(directory, LOCK_FILE);
  const startedAt = Date.now();

  while (Date.now() - startedAt < LOCK_WAIT_MS) {
    let handle;
    let createdLock = false;
    try {
      handle = await open(
        lockPath,
        fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NOFOLLOW,
        0o600
      );
      createdLock = true;
      await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: Date.now() }), "utf8");
      await handle.sync();
      const lockStat = await handle.stat();
      return async () => {
        let closeError = null;
        try { await handle.close(); } catch (error) { closeError = error; }
        try {
          const current = await lstat(lockPath);
          if (current.dev === lockStat.dev && current.ino === lockStat.ino) {
            await unlink(lockPath);
          }
        } catch (error) {
          if (error?.code !== "ENOENT") throw error;
        }
        if (closeError) throw closeError;
      };
    } catch (error) {
      await handle?.close();
      if (createdLock) {
        await unlink(lockPath).catch(unlinkError => {
          if (unlinkError?.code !== "ENOENT") throw unlinkError;
        });
      }
      if (error?.code !== "EEXIST") throw error;
      let info;
      try {
        info = await assertRegularFile(lockPath, "QX_AUDIT_LOCK_UNSAFE");
      } catch (lockError) {
        if (lockError?.code === "ENOENT") continue;
        throw lockError;
      }
      let lock;
      try {
        lock = JSON.parse(await readFile(lockPath, "utf8"));
      } catch (readError) {
        if (readError?.code === "ENOENT") continue;
        lock = null;
      }
      const stale = Date.now() - info.mtimeMs > LOCK_STALE_MS &&
        (!lock || !processIsAlive(lock.pid));
      if (stale) {
        await unlink(lockPath);
        continue;
      }
      await delay(10);
    }
  }
  fail("QX_AUDIT_LOCK_BUSY", "Timed out waiting for the exclusive audit append lock");
}

export async function createDurableAuditSink({
  homeDirectory = homedir(),
  directory: exactDirectory,
  maxLogBytes = MAX_LOG_BYTES
} = {}) {
  if (!Number.isSafeInteger(maxLogBytes) || maxLogBytes < 1024 || maxLogBytes > MAX_LOG_BYTES) {
    throw new TypeError("maxLogBytes must be between 1024 bytes and 64 MiB");
  }
  const directoryHandle = exactDirectory === undefined
    ? await ensureAuditDirectory(homeDirectory)
    : await ensureExactAuditDirectory(exactDirectory);
  const directory = descriptorPath(directoryHandle);
  const displayDirectory = exactDirectory === undefined
    ? join(resolve(homeDirectory), ...DIRECTORY_PARTS)
    : resolve(exactDirectory);
  let key;
  try {
    key = await loadOrCreateKey(directory);
    const release = await acquireLock(directory);
    try {
      const state = await readVerifiedState(directory, key, { recoverHead: true });
      if (state.sequence === 0 && !(await pathExists(join(directory, HEAD_FILE)))) {
        await writeHead(directory, key, { version: 1, sequence: 0, mac: null }, { testCrashHooks: false });
      }
    } finally {
      await release();
    }
  } catch (error) {
    await directoryHandle.close();
    throw error;
  }
  const logPath = join(directory, LOG_FILE);
  const headPath = join(directory, HEAD_FILE);
  let queue = Promise.resolve();
  let closed = false;

  const sink = record => {
    const operation = queue.then(async () => {
      const payload = normalizeAuditPayload(record);
      const release = await acquireLock(directory);
      try {
        const state = await readVerifiedState(directory, key, { recoverHead: true });
        const body = {
          version: 1,
          sequence: state.sequence + 1,
          previousMac: state.mac,
          payload
        };
        const entry = { ...body, mac: macFor(key, body) };
        const line = JSON.stringify(entry) + "\n";
        const lineBytes = Buffer.byteLength(line, "utf8");
        if (state.bytes + lineBytes > maxLogBytes) {
          fail("QX_AUDIT_LOG_FULL", "Audit log reached its configured size limit; refusing to discard history");
        }
        let handle;
        try {
          handle = await open(
            logPath,
            fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_APPEND | NOFOLLOW,
            0o600
          );
          const info = await handle.stat();
          if (!info.isFile()) fail("QX_AUDIT_LOG_UNSAFE", "Audit log must be a regular file");
          await chmod(logPath, 0o600);
          crashAt("append-after-open");
          await handle.writeFile(line, "utf8");
          crashAt("append-after-write");
          await handle.sync();
          crashAt("append-after-sync");
        } finally {
          await handle?.close();
        }
        await writeHead(directory, key, { version: 1, sequence: body.sequence, mac: entry.mac });
        return { sequence: body.sequence, mac: entry.mac };
      } finally {
        await release();
      }
    });
    queue = operation.catch(() => {});
    return operation;
  };

  sink.verify = async () => {
    await queue;
    return readVerifiedState(directory, key);
  };
  sink.close = async () => {
    await queue;
    if (!closed) { closed = true; await directoryHandle.close(); }
  };
  sink.directory = displayDirectory;
  sink.logPath = join(displayDirectory, LOG_FILE);
  sink.headPath = join(displayDirectory, HEAD_FILE);
  return sink;
}

export async function withDurableAuditSnapshot({
  directory: exactDirectory
} = {}, callback) {
  if (typeof callback !== "function") throw new TypeError("A snapshot callback is required");
  if (typeof exactDirectory !== "string" || exactDirectory.length === 0) {
    throw new TypeError("An exact audit directory is required for a locked snapshot");
  }
  const directoryHandle = await findExistingAuditDirectory(exactDirectory);
  if (directoryHandle === null) fail("QX_AUDIT_DIRECTORY_MISSING", "Audit directory does not exist");
  const directory = descriptorPath(directoryHandle);
  try {
    const release = await acquireLock(directory);
    try {
      const keyPath = join(directory, KEY_FILE);
      await assertRegularFile(keyPath, "QX_AUDIT_KEY_UNSAFE");
      const key = await readFile(keyPath);
      if (key.length !== KEY_BYTES) fail("QX_AUDIT_KEY_INVALID", "Audit key has an invalid length");
      const state = await readVerifiedState(directory, key);
      return await callback({ directory, ...state });
    } finally { await release(); }
  } finally { await directoryHandle.close(); }
}

export async function verifyDurableAuditLog({
  homeDirectory = homedir(),
  directory: exactDirectory
} = {}) {
  const expectedDirectory = exactDirectory === undefined
    ? DIRECTORY_PARTS.reduce((current, segment) => join(current, segment), resolve(homeDirectory))
    : exactDirectory;
  const directoryHandle = await findExistingAuditDirectory(expectedDirectory);
  if (directoryHandle === null) return { valid: true, sequence: 0, bytes: 0, empty: true };
  const directory = descriptorPath(directoryHandle);
  try {
    const keyPath = join(directory, KEY_FILE);
    if (!(await pathExists(keyPath))) {
      if (await pathExists(join(directory, LOG_FILE)) || await pathExists(join(directory, HEAD_FILE))) {
        fail("QX_AUDIT_KEY_MISSING", "Audit key is missing while audit history exists");
      }
      return { valid: true, sequence: 0, bytes: 0, empty: true };
    }
    await assertRegularFile(keyPath, "QX_AUDIT_KEY_UNSAFE");
    const key = await readFile(keyPath);
    if (key.length !== KEY_BYTES) fail("QX_AUDIT_KEY_INVALID", "Audit key has an invalid length");
    const state = await readVerifiedState(directory, key);
    return { valid: true, sequence: state.sequence, bytes: state.bytes, empty: state.sequence === 0 };
  } finally { await directoryHandle.close(); }
}
