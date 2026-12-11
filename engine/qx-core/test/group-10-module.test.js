import test from "node:test";
import assert from "node:assert/strict";
import { analyze, lowerToQIR, parse, runQIR, validateQIR } from "../src/index.js";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";

test("adapts MODULE without changing the parser AST", () => {
  const raw = parse("⌬(Billing)");
  const adapted = adaptGeometricAst(raw);
  assert.equal(raw.body[0].type, "GeometricStatement");
  assert.equal(adapted.body[0].type, "ModuleDeclaration");
  assert.equal(adapted.body[0].syntaxType, "GeometricStatement");
  assert.equal(adapted.body[0].geometricGlyph, "⌬");
});

test("records one valid top-level MODULE declaration as semantic metadata", () => {
  const result = analyze(parse("⌬(Billing)"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.module_metadata.name, "Billing");
  assert.deepEqual(result.module_metadata.location, { line: 1, column: 1, offset: 0 });
});

test("rejects malformed MODULE signatures and body forms", () => {
  const wrongArity = analyze(parse("⌬(Billing, Extra)"));
  assert.ok(wrongArity.diagnostics.some(item => item.code === "QX3180"));

  const body = analyze(parse("⌬(Billing) {\n  ◉(item, 1)\n}"));
  assert.ok(body.diagnostics.some(item => item.code === "QX3181"));
});

test("rejects duplicate MODULE declarations in one source module", () => {
  const result = analyze(parse("⌬(Billing)\n⌬(Invoices)"));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3182"));
});

test("a malformed first MODULE still occupies the single declaration slot", () => {
  const result = analyze(parse("⌬(Billing) {\n  ◉(item, 1)\n}\n⌬(Invoices)"));
  assert.ok(result.diagnostics.some(item => item.code === "QX3181"));
  assert.ok(result.diagnostics.some(item => item.code === "QX3182"));
});

test("rejects MODULE declarations nested inside a function", () => {
  const result = analyze(parse([
    '⌮(identity, {value: "NUM"}, "NUM") {',
    "  ⌬(Nested)",
    "  ⤷(value)",
    "}"
  ].join("\n")));
  assert.ok(result.diagnostics.some(item => item.code === "QX3183"));
});

test("lowers MODULE declarations as compile-time metadata, not runtime statements", () => {
  const ast = parse("⌬(Billing)\\nDATA.CREATE(total, 42)");
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  assert.equal(semantic.module_metadata.name, "Billing");

  const qir = lowerToQIR(ast, semantic);
  assert.deepEqual(validateQIR(qir), []);
  const execution = runQIR(qir);
  assert.deepEqual(execution.globals, { total: 42 });
});
