#!/usr/bin/env node
import {
  chmod,
  open,
  lstat,
  mkdir,
  rm
} from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { withDurableAuditSnapshot } from "../src/audit-store.js";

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

async function readRegularFileSnapshot(path) {
  if (typeof fsConstants.O_NOFOLLOW !== "number") {
    fail("This platform cannot safely open audit export sources without following symlinks");
  }

  const handle = await open(path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile()) {
      fail("Audit export accepts regular files only; refusing symlinks or special files");
    }

    const content = await handle.readFile();
    const after = await handle.stat({ bigint: true });
    if (before.dev !== after.dev || before.ino !== after.ino ||
        before.size !== after.size || before.mtimeNs !== after.mtimeNs ||
        before.ctimeNs !== after.ctimeNs || BigInt(content.length) !== after.size) {
      fail("Audit source changed while its export snapshot was being read");
    }
    return content;
  } finally {
    await handle.close();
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

    const files = await Promise.all(FILES.map(async name => [
      name,
      await readRegularFileSnapshot(join(sourceDirectory, name))
    ]));

    await mkdir(destination, { mode: 0o700 });
    let complete = false;
    try {
      await chmod(destination, 0o700);
      for (const [name, content] of files) {
        const target = join(destination, name);
        const handle = await open(
          target,
          fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW,
          0o600
        );
        try {
          await handle.writeFile(content);
          await handle.sync();
          await handle.chmod(0o600);
        } finally {
          await handle.close();
        }
      }

      const copied = await withDurableAuditSnapshot(
        { directory: destination },
        snapshot => snapshot
      );
      if (copied.sequence !== source.sequence || copied.bytes !== source.bytes ||
          copied.mac !== source.mac) {
        fail("Export verification did not match the exact locked source audit history");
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
