import test from "node:test";
import assert from "node:assert/strict";
import { analyze, lowerToQIR, parse, runQIR } from "../src/index.js";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";

const source = [
  '⌮(sum, {left: "NUM", right: "NUM"}, "NUM") {',
  '  ⤷(left + right)',
  '}',
  '◉(total, ⌘(sum, 19, 23))'
].join("\n");

test("adapts geometric FUNCTION and CALL while preserving parser AST", () => {
  const raw = parse(source);
  const adapted = adaptGeometricAst(raw);
  assert.equal(raw.body[0].type, "GeometricStatement");
  assert.equal(adapted.body[0].type, "FunctionDeclaration");
  assert.equal(adapted.body[0].syntaxType, "GeometricStatement");
  assert.equal(adapted.body[0].name, "sum");
  assert.deepEqual(adapted.body[0].declaredParameterTypes.map(x => x.type), ["NUM", "NUM"]);
  assert.equal(adapted.body[1].args[1].type, "CallExpression");
});

test("validates and executes typed geometric FUNCTION and CALL using existing QIR CALL", () => {
  const ast = parse(source);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  const qir = lowerToQIR(ast, semantic);
  assert.ok(qir.functions[0].blocks.flatMap(block => block.instructions).some(item => item.opcode === "CALL"));
  assert.deepEqual(runQIR(qir).globals, { total: 42 });
});

test("rejects geometric FUNCTION return and parameter type mismatches", () => {
  const ast = parse([
    '⌮(bad, {value: "TXT"}, "NUM") {',
    '  ⤷(value)',
    '}'
  ].join("\n"));
  const semantic = analyze(ast);
  assert.equal(semantic.valid, false);
  assert.ok(semantic.diagnostics.some(item => item.code === "QX3038" || item.code === "QX3037"));
});

test("rejects a missing geometric FUNCTION body without crashing semantic analysis", () => {
  const semantic = analyze(parse('⌮(identity, {value: "NUM"}, "NUM")'));
  assert.equal(semantic.valid, false);
  assert.ok(semantic.diagnostics.some(item => item.code === "QX3161"));
});

test("rejects geometric CALL as a standalone statement and rejects TRIGGER before QIR", () => {
  const bare = analyze(parse([
    '⌮(identity, {value: "NUM"}, "NUM") {',
    '  ⤷(value)',
    '}',
    '⌘(identity, 1)'
  ].join("\n")));
  assert.ok(bare.diagnostics.some(item => item.code === "QX3170"));

  const trigger = analyze(parse("⌰(eventName)"));
  assert.equal(trigger.valid, false);
  assert.ok(trigger.diagnostics.some(item => item.message.includes("TRIGGER")));
});
