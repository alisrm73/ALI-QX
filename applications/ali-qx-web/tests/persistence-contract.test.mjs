import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { PersistenceProvider, PERSISTENCE_METHODS } from "../src/persistence/provider.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

test("persistence provider contract requires every project lifecycle operation", () => {
  const provider = Object.fromEntries(PERSISTENCE_METHODS.map((method) => [method, async () => null]));
  assert.equal(PersistenceProvider.assert(provider), provider);
  for (const method of PERSISTENCE_METHODS) {
    const incomplete = { ...provider };
    delete incomplete[method];
    assert.throws(() => PersistenceProvider.assert(incomplete), /missing/);
  }
});

test("persistence provider contract rejects absent and invalid providers", () => {
  assert.throws(() => PersistenceProvider.assert(null), /required/);
  assert.throws(() => PersistenceProvider.assert({}), /missing/);
  assert.throws(() => new PersistenceProvider(), /abstract/);
});

test("initial PostgreSQL schema binds child records to project ownership", async () => {
  const sql = await readFile(resolve(root, "../../netlify/migrations/0001_persistence.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS qx_projects/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS qx_project_files/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS qx_project_revisions/);
  assert.equal((sql.match(/FOREIGN KEY \(project_id, owner_id\)/g) || []).length, 2);
  assert.match(sql, /UNIQUE \(project_id, path\)/);
  assert.match(sql, /UNIQUE \(project_id, revision\)/);
  assert.match(sql, /octet_length\(content\) <= 1048576/);
  assert.match(sql, /ON DELETE CASCADE/);
  assert.match(sql, /CREATE ROLE qx_app NOLOGIN .*NOBYPASSRLS/);
  assert.match(sql, /rolsuper OR rolbypassrls OR rolcanlogin/);
  assert.match(sql, /member_role\.rolname = 'qx_app'/);
  assert.doesNotMatch(sql, /ALTER ROLE qx_app|REVOKE neon_superuser FROM qx_app/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON qx_projects, qx_project_files, qx_project_revisions TO qx_app/);
  assert.equal((sql.match(/ENABLE ROW LEVEL SECURITY/g) || []).length, 3);
  assert.equal((sql.match(/FORCE ROW LEVEL SECURITY/g) || []).length, 3);
  assert.equal((sql.match(/current_setting\('app\.owner_id', true\)/g) || []).length, 6);
  assert.equal((sql.match(/WITH CHECK \(owner_id = NULLIF\(current_setting/g) || []).length, 3);
});

test("migration is explicit and does not embed credentials or provider URLs", async () => {
  const sql = await readFile(resolve(root, "../../netlify/migrations/0001_persistence.sql"), "utf8");
  assert.match(sql, /^(?:--[^\r\n]*\r?\n\s*)*BEGIN;/);
  assert.match(sql, /COMMIT;\s*$/);
  assert.doesNotMatch(sql, /postgres(?:ql)?:\/\/|neon\.tech|password\s*=/i);
});
