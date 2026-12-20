#!/usr/bin/env node
import {
  chmod,
  open,
  mkdir,
  rmdir,
  unlink
} from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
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

async function openDirectoryNoFollow(path) {
  if (!(process.platform === "linux" || process.platform === "android") || typeof fsConstants.O_NOFOLLOW !== "number" ||
      typeof fsConstants.O_DIRECTORY !== "number") {
    fail("Secure descriptor-relative export requires Linux O_NOFOLLOW and O_DIRECTORY support");
  }

  const absolute = resolve(path);
  const root = parse(absolute).root;
  const candidates = [...new Set([homedir(), tmpdir()]
    .filter(value => typeof value === "string" && value.length > 0)
    .map(value => resolve(value)))]
    .filter(candidate => candidate !== root)
    .sort((left, right) => right.length - left.length);
  const anchor = candidates.find(candidate =>
    absolute === candidate || absolute.startsWith(candidate + sep)
  );
  if (!anchor) {
    fail("Export directories must be under the private home or runtime temp directory");
  }

  const flags = fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW;
  let handle = await open(anchor, flags);
  try {
    for (const segment of absolute.slice(anchor.length).split(sep).filter(Boolean)) {
      const next = await open(join("/proc/self/fd", String(handle.fd), segment), flags);
      await handle.close();
      handle = next;
    }
    return handle;
  } catch (error) {
    await handle.close();
    throw error;
  }
}

function descriptorPath(handle, name = "") {
  return name
    ? join("/proc/self/fd", String(handle.fd), name)
    : join("/proc/self/fd", String(handle.fd));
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

  const parentHandle = await openDirectoryNoFollow(dirname(destination));
  const destinationName = basename(destination);
  const anchoredDestination = descriptorPath(parentHandle, destinationName);
  let destinationHandle;
  try {
    await withDurableAuditSnapshot({ directory: sourceDirectory }, async source => {
      if (source.sequence === 0) fail("Refusing to export an empty audit history");

      const files = await Promise.all(FILES.map(async name => [
        name,
        await readRegularFileSnapshot(join(source.directory, name))
      ]));

      await mkdir(anchoredDestination, { mode: 0o700 });
      try {
        // Persist the new directory entry in its parent before writing snapshot data.
        await parentHandle.sync();
        destinationHandle = await open(anchoredDestination, fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW);
      } catch (error) {
        await rmdir(anchoredDestination).catch(cleanupError => {
          if (cleanupError?.code !== "ENOENT") throw cleanupError;
        });
        await parentHandle.sync().catch(() => {});
        throw error;
      }
      const anchoredDestinationDirectory = destination;
      let complete = false;
      const createdNames = [];
      try {
        await chmod(descriptorPath(destinationHandle), 0o700);
        for (const [name, content] of files) {
          const target = descriptorPath(destinationHandle, name);
          const handle = await open(
            target,
            fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW,
            0o600
          );
          createdNames.push(name);
          try {
            await handle.writeFile(content);
            await handle.chmod(0o600);
            // Flush both file data and the final restrictive mode before closing.
            await handle.sync();
          } finally {
            await handle.close();
          }
        }

        // Persist the three directory entries before treating the snapshot as durable.
        await destinationHandle.sync();

        const copied = await withDurableAuditSnapshot(
          { directory: anchoredDestinationDirectory },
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
        if (!complete) {
          for (const name of createdNames) {
            await unlink(descriptorPath(destinationHandle, name)).catch(error => {
              if (error?.code !== "ENOENT") throw error;
            });
          }
          await rmdir(anchoredDestination).catch(error => {
            if (error?.code !== "ENOENT" && error?.code !== "ENOTEMPTY") throw error;
          });
          // Make the cleanup (or a remaining non-empty directory) durable as well.
          await parentHandle.sync();
        }
      }
    });
  } finally {
    await destinationHandle?.close();
    await parentHandle.close();
  }
}

main().catch(error => {
  process.stderr.write("QX_AUDIT_EXPORT_FAILED: " + error.message + "\n");
  process.exitCode = 1;
});
