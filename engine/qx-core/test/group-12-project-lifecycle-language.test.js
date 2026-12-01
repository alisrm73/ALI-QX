import test from "node:test";
import assert from "node:assert/strict";
import { analyze, parse } from "../src/index.js";

const fullLifecycle = [
  "⬢⃝()",
  "⬟()",
  "⬤()",
  "⬣⃝()",
  "⬦()",
  "⬥()"
].join("\n");

test("Group 12 accepts one canonical top-level lifecycle plan", () => {
  const result = analyze(parse(fullLifecycle));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.project_lifecycle_v1.phases, [
    "compile", "build", "run", "package", "version", "deploy"
  ]);
});

test("Group 12 rejects phases that appear out of canonical order", () => {
  const result = analyze(parse(["⬟()", "⬢⃝()"].join("\n")));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3225"));
});

test("Group 12 rejects missing prerequisite phases", () => {
  const result = analyze(parse("⬟()"));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3226"));
});

test("Group 12 rejects arguments and bodies", () => {
  const withArguments = analyze(parse('⬢⃝("source")'));
  assert.ok(withArguments.diagnostics.some(item => item.code === "QX3221"));

  const withBody = analyze(parse("⬢⃝() {\n}"));
  assert.ok(withBody.diagnostics.some(item => item.code === "QX3222"));
});

test("Group 12 statements inside a function remain unsupported", () => {
  const result = analyze(parse([
    '⌮(work, {}, "TXT")',
    "⬢⃝() {",
    '  ⊟("not allowed")',
    "}"
  ].join("\n")));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item =>
    item.code === "QX3028" &&
    item.message.includes("BUILD_RUNTIME")
  ) || result.diagnostics.some(item => item.message.includes("no approved statement contract")));
});
