#!/usr/bin/env node
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  rm
} from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { verifyDurableAuditLog, withDurableAuditSnapshot } from "../src/audit-store.js";

const FILES = ["mcp-audit.key", "mcp-audit.jsonl", "mcp-audit.head"];
const sourceDirectory = resolve(
  process.env.QX_AUDIT_DIRECTORY ||
  join(homedir(), ".local", "share", "ali-qx", "audit")
);
const requestedDestination = process.env.QX_AUDIT_EXPORT_DIR;

function fail(message) {
  throw new Error(message);
}

function isWithin(parent, candidate) {
  const rel = relative(parent, candidate);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

async function assertRealDirectory(path) {
  const absolute = resolve(path);
  const root = parse(absolute).root;
  let current = root;
  for (const segment of absolute.slice(root.length).split(sep).filter(Boolean)) {
    current = join(current, segment);
    const info = await lstat(current);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      fail("Export path components must be real directories, not symlinks");
    }
  }
}

async function assertRegularFile(path) {
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isFile()) {
    fail("Audit export accepts regular files only; refusing symlinks or special files");
  }
}

async function main() {
  if (!requestedDestination || !isAbsolute(requestedDestination)) {
    fail("Set QX_AUDIT_EXPORT_DIR to a new absolute destination directory");
  }

  const destination = resolve(requestedDestination);
  if (isWithin(sourceDirectory, destination) || isWithin(destination, sourceDirectory)) {
    fail("Export destination must be separate from the source audit directory");
  }

  await assertRealDirectory(sourceDirectory);
  const parent = dirname(destination);
  await assertRealDirectory(parent);

  await withDurableAuditSnapshot({ directory: sourceDirectory }, async source => {
    if (source.sequence === 0) fail("Refusing to export an empty audit history");

    const existing = await Promise.all(FILES.map(async name => {
      try {
        await assertRegularFile(join(sourceDirectory, name));
        return name;
      } catch (error) {
        if (error?.code === "ENOENT" && name === "mcp-audit.jsonl" && source.sequence === 0) return null;
        throw error;
      }
    }));
    const files = existing.filter(Boolean);
    if (!files.includes("mcp-audit.key") || !files.includes("mcp-audit.head") ||
        !files.includes("mcp-audit.jsonl")) {
      fail("Audit export requires the key, log, and authenticated checkpoint");
    }

    await mkdir(destination, { mode: 0o700 });
    let complete = false;
    try {
      await chmod(destination, 0o700);
      for (const name of files) {
        const target = join(destination, name);
        await copyFile(join(sourceDirectory, name), target, fsConstants.COPYFILE_EXCL);
        await chmod(target, 0o600);
      }

      const copied = await verifyDurableAuditLog({ directory: destination });
      if (!copied.valid || copied.sequence !== source.sequence || copied.bytes !== source.bytes) {
        fail("Export verification did not match the locked source audit history");
      }
      complete = true;
      process.stdout.write(JSON.stringify({
        exported: true,
        sequence: copied.sequence,
        bytes: copied.bytes,
        destination,
        warning: "The export contains the HMAC key. Keep this directory in owner-controlled protected storage."
      }) + "\n");
    } finally {
      if (!complete) await rm(destination, { recursive: true, force: true });
    }
  });
}

main().catch(error => {
  process.stderr.write("QX_AUDIT_EXPORT_FAILED: " + error.message + "\n");
  process.exitCode = 1;
});
