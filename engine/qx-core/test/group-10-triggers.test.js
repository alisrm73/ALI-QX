import test from "node:test";
import assert from "node:assert/strict";
import { analyze, lowerToQIR, parse } from "../src/index.js";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";

const validSource = [
  '⌯(UserCreated, {id: "NUM", name: "TXT"})',
  '⌮(handleUser, {name: "TXT", id: "NUM"}, "BOOL") {',
  '  ⤷(TRUE)',
  '}',
  '⌰(UserCreated, handleUser)'
].join("\n");

test("adapts TRIGGER as a specialized declaration and preserves parser AST", () => {
  const raw = parse(validSource);
  const adapted = adaptGeometricAst(raw);
  assert.equal(raw.body[2].type, "GeometricStatement");
  assert.equal(adapted.body[2].type, "GeometricTriggerDeclaration");
  assert.equal(adapted.body[2].syntaxType, "GeometricStatement");
  assert.equal(adapted.body[2].geometricGlyph, "⌰");
});

test("validates a same-module EVENT to FUNCTION binding by parameter names and types", () => {
  const result = analyze(parse(validSource));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.trigger_metadata.map(({ event, handler, payload }) => ({ event, handler, payload })), [{
    event: "UserCreated",
    handler: "handleUser",
    payload: [{ name: "id", type: "NUM" }, { name: "name", type: "TXT" }]
  }]);
});

test("rejects a TRIGGER with an unresolved EVENT", () => {
  const source = validSource.replace("⌰(UserCreated, handleUser)", "⌰(MissingEvent, handleUser)");
  const result = analyze(parse(source));
  assert.ok(result.diagnostics.some(item => item.code === "QX3213"));
});

test("rejects a TRIGGER with an unresolved or non-geometric handler", () => {
  const source = validSource.replace("handleUser)", "missingHandler)");
  const result = analyze(parse(source));
  assert.ok(result.diagnostics.some(item => item.code === "QX3214"));
});

test("rejects handler parameter name or type mismatches", () => {
  const wrongName = validSource.replace('{name: "TXT", id: "NUM"}', '{label: "TXT", id: "NUM"}');
  const wrongType = validSource.replace('{name: "TXT", id: "NUM"}', '{name: "NUM", id: "NUM"}');
  assert.ok(analyze(parse(wrongName)).diagnostics.some(item => item.code === "QX3216"));
  assert.ok(analyze(parse(wrongType)).diagnostics.some(item => item.code === "QX3216"));
});

test("rejects duplicate TRIGGER bindings for one EVENT", () => {
  const source = validSource + "\n⌰(UserCreated, handleUser)";
  const result = analyze(parse(source));
  assert.ok(result.diagnostics.some(item => item.code === "QX3212"));
});

test("rejects malformed TRIGGER signatures and body forms", () => {
  const malformed = analyze(parse("⌰(UserCreated)"));
  const body = analyze(parse("⌰(UserCreated, handleUser) {\n  FINISH()\n}"));
  assert.ok(malformed.diagnostics.some(item => item.code === "QX3210"));
  assert.ok(body.diagnostics.some(item => item.code === "QX3211"));
});

test("rejects TRIGGER nested inside a FUNCTION", () => {
  const source = [
    '⌯(UserCreated, {id: "NUM"})',
    '⌮(handleUser, {id: "NUM"}, "NUM") {',
    '  ⌰(UserCreated, handleUser)',
    '  ⤷(id)',
    '}'
  ].join("\n");
  const result = analyze(parse(source));
  assert.ok(result.diagnostics.some(item => item.code === "QX3215"));
});

test("keeps TRIGGER out of QIR until the versioned runtime boundary exists", () => {
  const ast = parse(validSource);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  assert.throws(
    () => lowerToQIR(ast, semantic),
    error => error.name === "QIRValidationError" &&
      error.diagnostics?.some(item => item.code === "QIR_E_TRIGGER_VERSION_GATE")
  );
});
