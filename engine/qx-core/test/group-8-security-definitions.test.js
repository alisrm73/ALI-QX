import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSecurityDefinitions } from "../src/security-definitions.js";
import { analyze, lowerToQIR, validateQIR } from "../src/index.js";

const statement = (symbol, ...names) => ({
  type: "GeometricStatement",
  group: "SECURITY_PERMISSIONS",
  symbol,
  args: names.map((name) => ({ type: "Identifier", name })),
  location: { line: 1, column: 1, offset: 0 },
});

const allDeclarations = () => [
  statement("SECURITY"),
  statement("AUTH", "user"),
  statement("PERMISSION", "user", "read"),
  statement("ACCESS", "user", "document"),
  statement("ENCRYPT", "payload"),
  statement("VALIDATE", "payload"),
];

test("accepts all six Group 8 declarations", () => {
  const nodes = allDeclarations();
  const result = analyzeSecurityDefinitions({ type: "Program", body: nodes });
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.equal(result.declarations.length, 6);
  assert.equal(result.consumed.size, 6);
});

test("finds declarations inside nested AST nodes", () => {
  const node = statement("AUTH", "user");
  const result = analyzeSecurityDefinitions({
    type: "Program",
    body: [{ type: "FunctionDeclaration", body: [
      { type: "BlockStatement", statements: [node] }
    ] }],
  });
  assert.equal(result.valid, true);
  assert.equal(result.declarations.length, 1);
  assert.equal(result.consumed.has(node), true);
});

test("rejects incorrect argument counts", () => {
  const result = analyzeSecurityDefinitions({
    body: [statement("AUTH"), statement("SECURITY", "extra")],
  });
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(x => x.code === "QX3081"));
});

test("rejects non-Identifier arguments", () => {
  const node = statement("AUTH", "user");
  node.args[0] = { type: "StringLiteral", value: "user" };
  const result = analyzeSecurityDefinitions({ body: [node] });
  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3082");
});

test("rejects duplicate declarations", () => {
  const result = analyzeSecurityDefinitions({
    body: [
      statement("SECURITY"), statement("SECURITY"),
      statement("PERMISSION", "user", "read"),
      statement("PERMISSION", "user", "read"),
    ],
  });
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(x => x.code === "QX3084"));
});

test("rejects declaration bodies and alternate branches", () => {
  const node = statement("AUTH", "user");
  node.body = [];
  const result = analyzeSecurityDefinitions({ body: [node] });
  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3083");
});

test("integrates Group 8 metadata into QIR 2.2 without runtime instructions", () => {
  const program = { type: "Program", body: allDeclarations() };
  const semantic = analyze(program);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  assert.equal(semantic.security_definitions_v1.length, 6);

  const qir = lowerToQIR(program, semantic);
  assert.equal(qir.version, "2.2");
  assert.equal(qir.security_definitions_v1.length, 6);
  assert.deepEqual(validateQIR(qir), []);

  const instructions = qir.initializer.blocks.flatMap(b => b.instructions);
  assert.deepEqual(instructions.map(x => x.opcode), ["RETURN"]);
});

test("QIR validator rejects malformed Group 8 metadata", () => {
  const program = { type: "Program", body: [] };
  const semantic = analyze(program);
  const qir = lowerToQIR(program, semantic);
  qir.version = "2.2";
  qir.security_definitions_v1 = [{
    kind: "AUTH",
    fields: { identity: "user", extra: "invalid" },
    source_order: 0,
  }];
  assert.ok(validateQIR(qir).some(
    x => x.code === "QIR_E_SECURITY_DEFINITIONS_V1"
  ));
});
