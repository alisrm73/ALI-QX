import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  analyze,
  createDefaultUILock,
  lowerToQIR,
  parse,
  runQIR
} from "../src/index.js";
import { executeQX } from "../src/mobile-entry.js";

const fixtureUrl = new URL("../fixtures/runtime-conformance.json", import.meta.url);
const fixtureSet = JSON.parse(await readFile(fixtureUrl, "utf8"));

function executeWithNodeCore(source) {
  try {
    const ast = parse(source);
    const semantic = analyze(ast);
    if (!semantic.valid) return { ok: false, phase: "semantic" };
    const module = lowerToQIR(ast, semantic);
    const execution = runQIR(module, {
      uiLock: createDefaultUILock(),
      limits: {
        maxInstructions: 10000,
        maxCallDepth: 64,
        maxListLength: 1000,
        maxStringLength: 100000
      }
    });
    return { ok: true, phase: "executed", qirVersion: module.version, execution };
  } catch (error) {
    if (error?.name === "QXParseError" || error?.name === "QXLexError") {
      return { ok: false, phase: "parser" };
    }
    throw error;
  }
}

test("shared conformance fixtures agree across Node Core and the mobile entrypoint", () => {
  assert.equal(fixtureSet.version, 1);
  assert.ok(Array.isArray(fixtureSet.cases));
  assert.ok(fixtureSet.cases.length >= 9);

  for (const fixture of fixtureSet.cases) {
    const nodeResult = executeWithNodeCore(fixture.source);
    const mobileEntryResult = executeQX(fixture.source);

    assert.equal(nodeResult.ok, fixture.expected.ok, fixture.id);
    assert.equal(nodeResult.phase, fixture.expected.phase, fixture.id);
    assert.equal(mobileEntryResult.ok, fixture.expected.ok, fixture.id);
    assert.equal(mobileEntryResult.phase, fixture.expected.phase, fixture.id);

    if (fixture.expected.ok) {
      assert.deepEqual(nodeResult.execution.globals, fixture.expected.globals, fixture.id);
      assert.deepEqual(mobileEntryResult.execution.globals, fixture.expected.globals, fixture.id);
      assert.deepEqual(mobileEntryResult.execution.globals, nodeResult.execution.globals, fixture.id);
      if (fixture.expected.qirVersion !== undefined) {
        assert.equal(nodeResult.qirVersion, fixture.expected.qirVersion, fixture.id);
        assert.equal(mobileEntryResult.qirVersion, fixture.expected.qirVersion, fixture.id);
      }
      assert.equal(mobileEntryResult.writesFiles, false, fixture.id);
      assert.equal(mobileEntryResult.usesExternalProviders, false, fixture.id);
    }
  }
});
