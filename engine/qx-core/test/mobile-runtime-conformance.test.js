import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { executeQX } from "../src/mobile-entry.js";

const fixtureDocument = JSON.parse(await readFile(
  new URL("../conformance/runtime-fixtures.json", import.meta.url),
  "utf8"
));

test("shared runtime conformance fixtures pass through the Node entry point", () => {
  assert.equal(fixtureDocument.schema, "ALI-QX.RUNTIME-CONFORMANCE");
  assert.equal(fixtureDocument.version, 1);
  assert.ok(Array.isArray(fixtureDocument.cases));

  for (const fixture of fixtureDocument.cases) {
    const result = executeQX(fixture.source);
    assert.equal(result.ok, fixture.expected.ok, fixture.id);
    assert.equal(result.phase, fixture.expected.phase, fixture.id);

    if (fixture.expected.ok) {
      assert.deepEqual(
        { ...result.execution.globals },
        fixture.expected.globals,
        fixture.id
      );
      assert.equal(result.writesFiles, fixture.expected.writesFiles, fixture.id);
      assert.equal(result.usesExternalProviders, fixture.expected.usesExternalProviders, fixture.id);
    }
  }
});
