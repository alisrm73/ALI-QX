import test from "node:test";
import assert from "node:assert/strict";
import { analyze, parse } from "../src/index.js";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";

const validSource = '⌯(UserCreated, {id: "NUM", name: "TXT", active: "BOOL", tags: "LIST", details: "RECORD"})';

test("adapts EVENT without changing the parser AST or source metadata", () => {
  const raw = parse(validSource);
  const adapted = adaptGeometricAst(raw);
  assert.equal(raw.body[0].type, "GeometricStatement");
  assert.equal(adapted.body[0].type, "GeometricEventDeclaration");
  assert.equal(adapted.body[0].syntaxType, "GeometricStatement");
  assert.equal(adapted.body[0].geometricGlyph, "⌯");
  assert.deepEqual(adapted.body[0].geometricArgs[1].fields.map(field => field.name),
    ["id", "name", "active", "tags", "details"]);
});

test("records a valid EVENT payload schema as compile-time metadata", () => {
  const result = analyze(parse(validSource));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.event_metadata.map(({ name, payload }) => ({ name, payload })), [{
    name: "UserCreated",
    payload: [
      { name: "id", type: "NUM" },
      { name: "name", type: "TXT" },
      { name: "active", type: "BOOL" },
      { name: "tags", type: "LIST" },
      { name: "details", type: "RECORD" }
    ]
  }]);
});

test("accepts an EVENT with an empty payload schema", () => {
  const result = analyze(parse("⌯(Heartbeat, {})"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.event_metadata[0].payload, []);
});

test("rejects malformed EVENT signatures", () => {
  const missingSchema = analyze(parse("⌯(UserCreated)"));
  assert.ok(missingSchema.diagnostics.some(item => item.code === "QX3200"));
  const wrongFieldType = analyze(parse('⌯(UserCreated, {id: "DATE"})'));
  assert.ok(wrongFieldType.diagnostics.some(item => item.code === "QX3204"));
});

test("rejects duplicate EVENT payload fields", () => {
  const result = analyze(parse('⌯(UserCreated, {id: "NUM", id: "TXT"})'));
  assert.ok(result.diagnostics.some(item => item.code === "QX3202"));
});

test("rejects duplicate EVENT names in the module namespace", () => {
  const result = analyze(parse([
    '⌯(UserCreated, {id: "NUM"})',
    '⌯(UserCreated, {name: "TXT"})'
  ].join("\n")));
  assert.ok(result.diagnostics.some(item => item.code === "QX3203"));
});

test("rejects EVENT body and alternate forms", () => {
  const result = analyze(parse('⌯(UserCreated, {id: "NUM"}) {\n  ◉(item, 1)\n}'));
  assert.ok(result.diagnostics.some(item => item.code === "QX3201"));
});

test("rejects EVENT declarations nested inside a function", () => {
  const result = analyze(parse([
    '⌮(identity, {value: "NUM"}, "NUM") {',
    '  ⌯(UserCreated, {id: "NUM"})',
    '  ⤷(value)',
    '}'
  ].join("\n")));
  assert.ok(result.diagnostics.some(item => item.code === "QX3205"));
});

test("EVENT declarations do not dispatch or create runtime handlers", () => {
  const result = analyze(parse(validSource));
  assert.deepEqual(result.event_metadata.map(item => item.name), ["UserCreated"]);
  assert.equal(Object.hasOwn(result, "event_handlers"), false);
  assert.equal(Object.hasOwn(result, "event_subscriptions"), false);
});
