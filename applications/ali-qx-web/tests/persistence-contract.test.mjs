import test from "node:test";
import assert from "node:assert/strict";
import { PersistenceProvider, PERSISTENCE_METHODS } from "../src/persistence/provider.mjs";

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
