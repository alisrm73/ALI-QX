import test from "node:test";
import assert from "node:assert/strict";
import { analyzeIntegrationDefinitions } from "../src/integration-definitions.js";

const statement = (symbol, ...names) => ({
  type: "GeometricStatement",
  group: "LINKING_COMMUNICATION",
  symbol,
  args: names.map((name) => ({ type: "Identifier", name })),
  location: { line: 1, column: 1, offset: 0 },
});

test("accepts all six Group 7 declarations with their approved signatures", () => {
  const nodes = [
    statement("CONNECT", "service", "target"),
    statement("LINK", "source", "target"),
    statement("BIND", "component", "data"),
    statement("IMPORT", "module"),
    statement("EXPORT", "entity"),
    statement("API", "endpoint"),
  ];

  const result = analyzeIntegrationDefinitions({ type: "Program", body: nodes });

  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.equal(result.declarations.length, 6);
  assert.equal(result.consumed.size, 6);
  assert.deepEqual(
    result.declarations.map((item) => item.kind),
    ["CONNECT", "LINK", "BIND", "IMPORT", "EXPORT", "API"]
  );
});

test("finds Group 7 declarations inside nested AST nodes", () => {
  const nested = statement("API", "endpoint");
  const result = analyzeIntegrationDefinitions({
    type: "Program",
    body: [{ type: "FunctionDeclaration", body: [{ type: "BlockStatement", statements: [nested] }] }],
  });

  assert.equal(result.declarations.length, 1);
  assert.equal(result.consumed.has(nested), true);
});

test("rejects incorrect argument counts", () => {
  const result = analyzeIntegrationDefinitions({
    body: [statement("CONNECT", "service")],
  });

  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3071");
});

test("rejects non-Identifier arguments", () => {
  const node = statement("API", "endpoint");
  node.args[0] = { type: "StringLiteral", value: "endpoint" };

  const result = analyzeIntegrationDefinitions({ body: [node] });

  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3072");
});

test("rejects duplicate declarations of the same kind and name", () => {
  const result = analyzeIntegrationDefinitions({
    body: [statement("API", "endpoint"), statement("API", "endpoint")],
  });

  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((item) => item.code === "QX3073"));
});

test("rejects duplicate LINK and BIND relationships", () => {
  const result = analyzeIntegrationDefinitions({
    body: [
      statement("LINK", "source", "target"),
      statement("LINK", "source", "target"),
      statement("BIND", "component", "data"),
      statement("BIND", "component", "data"),
    ],
  });

  assert.ok(result.diagnostics.some((item) => item.code === "QX3074"));
  assert.ok(result.diagnostics.some((item) => item.code === "QX3076"));
});

test("rejects bodies and alternate branches on declarations", () => {
  const node = statement("API", "endpoint");
  node.body = [];

  const result = analyzeIntegrationDefinitions({ body: [node] });

  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3075");
});


import { analyze, lowerToQIR, validateQIR } from "../src/index.js";

test("integrates Group 7 declarations into QIR 2.2 metadata without runtime instructions", () => {
  const nodes = [
    statement("CONNECT", "service", "target"),
    statement("LINK", "source", "target"),
    statement("BIND", "component", "data"),
    statement("IMPORT", "module"),
    statement("EXPORT", "entity"),
    statement("API", "endpoint"),
  ];

  const program = { type: "Program", body: nodes };
  const semantic = analyze(program);

  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  assert.equal(semantic.integration_definitions_v1.length, 6);

  const qir = lowerToQIR(program, semantic);

  assert.equal(qir.version, "2.2");
  assert.equal(qir.integration_definitions_v1.length, 6);
  assert.deepEqual(validateQIR(qir), []);

  const instructions = qir.initializer.blocks.flatMap((block) => block.instructions);
  assert.deepEqual(
    instructions.map((item) => item.opcode),
    ["RETURN"],
    "Group 7 declarations must not generate runtime instructions; only the initializer RETURN is expected."
  );
});

test("QIR validator rejects malformed Group 7 metadata", () => {
  const program = { type: "Program", body: [] };
  const semantic = analyze(program);
  const qir = lowerToQIR(program, semantic);

  qir.version = "2.2";
  qir.integration_definitions_v1 = [{
    kind: "CONNECT",
    fields: { name: "service", target: "target", extra: "invalid" },
    source_order: 0,
  }];

  assert.ok(
    validateQIR(qir).some((item) =>
      item.code === "QIR_E_INTEGRATION_DEFINITIONS_V1"
    )
  );
});

test("allows LINK and BIND to use identical endpoints independently", () => {
  const result = analyzeIntegrationDefinitions({
    body: [
      statement("LINK", "source", "target"),
      statement("BIND", "source", "target"),
    ],
  });

  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(
    result.declarations.map((item) => item.kind),
    ["LINK", "BIND"]
  );
});

test("rejects repeated relationships independently within each kind", () => {
  const linkResult = analyzeIntegrationDefinitions({
    body: [
      statement("LINK", "source", "target"),
      statement("LINK", "source", "target"),
    ],
  });
  const bindResult = analyzeIntegrationDefinitions({
    body: [
      statement("BIND", "source", "target"),
      statement("BIND", "source", "target"),
    ],
  });

  assert.ok(linkResult.diagnostics.some((item) => item.code === "QX3074"));
  assert.ok(bindResult.diagnostics.some((item) => item.code === "QX3076"));
});
