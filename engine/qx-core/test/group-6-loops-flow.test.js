import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic-analyzer.js";
import { lowerToQIR, validateQIR } from "../src/qir.js";
import { runQIR, QXVMError } from "../src/vm.js";
import { buildWebProject } from "../src/web-backend.js";

function compile(source) {
  const ast = parse(source);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  return lowerToQIR(ast, semantic);
}

function executeBrowser(source) {
  const project = buildWebProject(source);
  const makeNode = () => ({
    children: [],
    textContent: "",
    className: "",
    append(...items) { this.children.push(...items); }
  });
  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()]
  ]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: () => makeNode()
  };
  vm.runInNewContext(project.files["app.js"], { document });
  return nodes;
}

test("adapts all six Group 6 symbols while preserving source metadata", () => {
  const source = [
    "⟳(TRUE) { }",
    "⟲(2) { }",
    "⤴()",
    "⤵()",
    "⤷(1)",
    "⤶()"
  ].join("\n");
  const raw = parse(source);
  const adapted = adaptGeometricAst(raw);
  assert.deepEqual(
    adapted.body.map(node => node.type),
    ["WhileStatement", "RepeatStatement", "BreakStatement",
      "ContinueStatement", "ReturnStatement", "ExitStatement"]
  );
  for (let index = 0; index < raw.body.length; index++) {
    assert.equal(adapted.body[index].geometricSymbol, raw.body[index].symbol);
    assert.deepEqual(adapted.body[index].location, raw.body[index].location);
    assert.equal(raw.body[index].type, "GeometricStatement");
  }
});

test("validates LOOP and REPEAT contracts and loop-control context", () => {
  const invalid = analyze(parse([
    "⟳(1) { }",
    "⤴()",
    "⤵()",
    "⟲(TRUE) { }",
    "⤷()",
    "⤶(1)"
  ].join("\n")));
  const codes = invalid.diagnostics.map(item => item.code);
  assert.ok(codes.includes("QX3027"), "LOOP must require BOOL");
  assert.ok(codes.includes("QX3118"), "BREAK must be inside a loop");
  assert.ok(codes.includes("QX3121"), "CONTINUE must be inside a loop");
  assert.ok(codes.includes("QX3113"), "REPEAT must require NUM");
  assert.ok(codes.includes("QX3035"), "RETURN must be inside a function");
  assert.ok(codes.includes("QX3125"), "EXIT must not accept arguments");
});

test("LOOP reevaluates its BOOL condition before every iteration", () => {
  const module = compile([
    "DATA.CREATE(counter, 0)",
    "⟳(counter < 5) {",
    "  DATA.SET(counter, counter + 1)",
    "}"
  ].join("\n"));
  assert.equal(module.version, "1.0");
  assert.equal(runQIR(module).globals.counter, 5);
  const opcodes = module.initializer.blocks.flatMap(block => block.instructions).map(item => item.opcode);
  assert.ok(opcodes.includes("BRANCH"));
  assert.ok(opcodes.includes("JUMP"));
});

test("REPEAT snapshots its count once and permits zero iterations", () => {
  const module = compile([
    "DATA.CREATE(count, 3)",
    "DATA.CREATE(iterations, 0)",
    "⟲(count) {",
    "  DATA.SET(count, 0)",
    "  DATA.SET(iterations, iterations + 1)",
    "}"
  ].join("\n"));
  assert.equal(module.version, "2.0");
  assert.ok(module.initializer.blocks.flatMap(block => block.instructions)
    .some(item => item.opcode === "REPEAT_INIT"));
  const result = runQIR(module).globals;
  assert.equal(result.count, 0);
  assert.equal(result.iterations, 3);

  const zero = runQIR(compile([
    "DATA.CREATE(iterations, 0)",
    "⟲(0) { DATA.SET(iterations, iterations + 1) }"
  ].join("\n")));
  assert.equal(zero.globals.iterations, 0);
});

test("REPEAT rejects negative, fractional, and unsafe runtime counts", () => {
  for (const count of ["-1", "1.5", "9007199254740992"]) {
    const module = compile("⟲(" + count + ") { }");
    assert.throws(
      () => runQIR(module),
      error => error instanceof QXVMError && error.code === "QX_VM_REPEAT_COUNT"
    );
  }
});

test("BREAK exits only the nearest nested LOOP or REPEAT", () => {
  const result = runQIR(compile([
    "DATA.CREATE(outerCount, 0)",
    "DATA.CREATE(innerCount, 0)",
    "⟲(3) {",
    "  DATA.SET(outerCount, outerCount + 1)",
    "  ⟳(TRUE) {",
    "    DATA.SET(innerCount, innerCount + 1)",
    "    ⤴()",
    "  }",
    "}"
  ].join("\n"))).globals;
  assert.equal(result.outerCount, 3);
  assert.equal(result.innerCount, 3);
});

test("CONTINUE advances the nearest LOOP and REPEAT correctly", () => {
  const result = runQIR(compile([
    "DATA.CREATE(loopCount, 0)",
    "DATA.CREATE(repeatCount, 0)",
    "⟳(loopCount < 4) {",
    "  DATA.SET(loopCount, loopCount + 1)",
    "  ⤵()",
    "  DATA.SET(loopCount, 99)",
    "}",
    "⟲(3) {",
    "  DATA.SET(repeatCount, repeatCount + 1)",
    "  ⤵()",
    "  DATA.SET(repeatCount, 99)",
    "}"
  ].join("\n"))).globals;
  assert.equal(result.loopCount, 4);
  assert.equal(result.repeatCount, 3);
});

test("RETURN supports value-bearing functions and valueless procedures", () => {
  const result = runQIR(compile([
    "FUNCTION answer()",
    "  ⤷(42)",
    "END",
    "FUNCTION stop()",
    "  ⤷()",
    "END",
    "DATA.CREATE(value, answer())",
    "stop()",
    "UI.TEXT(\"finished\")"
  ].join("\n")));
  assert.equal(result.globals.value, 42);
  assert.deepEqual(result.outputs.map(item => item.value), ["finished"]);
});

test("RETURN rejects mixed value and valueless return paths", () => {
  const result = analyze(parse([
    "FUNCTION invalid(flag)",
    "  ⟡(flag) {",
    "    ⤷(1)",
    "  }",
    "  ⤷()",
    "END"
  ].join("\n")));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3038"));
});

test("EXIT emits QIR 2.0 HALT and stops execution through nested function calls", () => {
  const module = compile([
    "FUNCTION terminate()",
    "  ⤶()",
    "  UI.TEXT(\"after-function-exit\")",
    "END",
    "terminate()",
    "UI.TEXT(\"after-program-exit\")"
  ].join("\n"));
  assert.equal(module.version, "2.0");
  assert.ok(module.functions[0].blocks.flatMap(block => block.instructions)
    .some(item => item.opcode === "HALT"));
  assert.deepEqual(runQIR(module).outputs, []);
});

test("browser runtime executes LOOP, REPEAT, BREAK, and CONTINUE", () => {
  const nodes = executeBrowser([
    "DATA.CREATE(counter, 0)",
    "DATA.CREATE(repeats, 0)",
    "⟳(counter < 4) {",
    "  DATA.SET(counter, counter + 1)",
    "  ⤵()",
    "  DATA.SET(counter, 99)",
    "}",
    "⟲(3) {",
    "  DATA.SET(repeats, repeats + 1)",
    "  ⤴()",
    "  DATA.SET(repeats, 99)",
    "}",
  ].join("\n"));
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = nodes.get("qx-output").children
    .filter(node => node.className === "qx-value")
    .map(node => node.children[1].textContent);
  assert.deepEqual(values, ["4", "1"]);
});

test("browser runtime propagates EXIT from nested functions to the program runner", () => {
  const nodes = executeBrowser([
    "FUNCTION terminate()",
    "  ⤶()",
    "  UI.TEXT(\"not-rendered\")",
    "END",
    "terminate()",
    "UI.TEXT(\"also-not-rendered\")"
  ].join("\n"));
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  assert.deepEqual(nodes.get("qx-output").children.filter(node => node.className === "qx-value"), []);
});


test("FINISH inside nested LOOP exits only the nearest PROCESS", () => {
  const source = [
    "DATA.CREATE(beforeFinish, 0)",
    "DATA.CREATE(afterProcess, 0)",
    "⧫() {",
    "  ⟳(TRUE) {",
    "    DATA.SET(beforeFinish, beforeFinish + 1)",
    "    ⧯()",
    "    DATA.SET(beforeFinish, 999)",
    "  }",
    "  DATA.SET(afterProcess, 999)",
    "}",
    "DATA.SET(afterProcess, afterProcess + 1)"
  ].join("\n");
  const result = runQIR(compile(source)).globals;
  assert.equal(result.beforeFinish, 1);
  assert.equal(result.afterProcess, 1);
});

test("EXIT preserves prior globals and output while suppressing all later instructions", () => {
  const module = compile([
    "DATA.CREATE(beforeExit, 7)",
    'UI.TEXT("before")',
    "⤶()",
    'UI.TEXT("after")'
  ].join("\n"));
  const result = runQIR(module);
  assert.equal(result.globals.beforeExit, 7);
  assert.deepEqual(result.outputs.map(item => item.value), ["before"]);
});

test("QIR 2.0 is mandatory for REPEAT_INIT and HALT", () => {
  const repeat = compile([
    "DATA.CREATE(count, 0)",
    "⟲(count) {",
    "  DATA.SET(count, 0)",
    "}"
  ].join("\n"));
  const repeatDiagnostics = validateQIR({ ...repeat, version: "1.9" });
  assert.ok(repeatDiagnostics.some(item => item.code === "QIR_E_REPEAT_INIT_SCHEMA"));

  const halt = compile([
    "DATA.CREATE(beforeHalt, 1)",
    "⤶()"
  ].join("\n"));
  const haltDiagnostics = validateQIR({ ...halt, version: "1.9" });
  assert.ok(haltDiagnostics.some(item => item.code === "QIR_E_HALT_SCHEMA"));
});
