import test from "node:test";
import assert from "node:assert/strict";
import { analyze, lowerToQIR, parse, parseQIR, serializeQIR, validateQIR } from "../src/index.js";

function compile(source) {
  const ast = parse(source);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  return lowerToQIR(ast, semantic);
}

test("lowers module declarations and arithmetic into valid QIR", () => {
  const qir = compile("DATA.CREATE(total, 4 + 5)");
  assert.equal(qir.format, "QIR");
  assert.equal(qir.initializer.id, "fn_0");
  assert.ok(qir.initializer.blocks.flatMap(block => block.instructions).some(item => item.opcode === "BINARY"));
  assert.deepEqual(validateQIR(qir), []);
});

test("lowers functions, parameters, forward calls, and returns", () => {
  const qir = compile([
    "DATA.CREATE(base, 2)",
    "FUNCTION add(a, b)",
    "RETURN a + b",
    "END",
    "DATA.CREATE(total, add(base, 3))"
  ].join("\n"));
  assert.equal(qir.functions.length, 1);
  assert.equal(qir.functions[0].id, "fn_1");
  assert.equal(qir.functions[0].return_type, "NUM");
  assert.ok(qir.initializer.blocks.flatMap(block => block.instructions).some(item => item.opcode === "CALL"));
});

test("lowers AND/OR using branches and a temporary instead of eager BINARY", () => {
  const qir = compile("DATA.CREATE(flag, TRUE AND FALSE)");
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "BRANCH"));
  assert.ok(instructions.some(item => item.opcode === "STORE_LOCAL"));
  assert.ok(!instructions.some(item => item.opcode === "BINARY" && ["AND", "OR"].includes(item.operands.operator)));
});

test("lowers IF and WHILE with explicit CFG terminators", () => {
  const ifQir = compile([
    "FUNCTION choose(flag)",
    "IF(flag)",
    "RETURN 1",
    "ELSE",
    "RETURN 2",
    "END",
    "END"
  ].join("\n"));
  assert.ok(ifQir.functions[0].blocks.some(block => block.instructions.at(-1).opcode === "BRANCH"));
  const loopQir = compile([
    "DATA.CREATE(flag, TRUE)",
    "WHILE(flag)",
    "PROCESS.COMPARE(flag, FALSE)",
    "END"
  ].join("\n"));
  assert.ok(loopQir.initializer.blocks.some(block => block.instructions.at(-1).opcode === "BRANCH"));
});

test("round-trips canonical QIR JSON and rejects invalid headers", () => {
  const qir = compile("DATA.CREATE(name, \"QX\")");
  const encoded = serializeQIR(qir);
  assert.deepEqual(parseQIR(encoded), qir);
  assert.throws(() => parseQIR("{"), /Invalid QIR JSON/);
  assert.ok(validateQIR({ format: "QIR", version: "9", unicode_version: "18.0.0" }).length > 0);
});

test("refuses lowering when semantic analysis has errors", () => {
  const ast = parse("DATA.CREATE(value, missing)");
  const semantic = analyze(ast);
  assert.equal(semantic.valid, false);
  assert.throws(() => lowerToQIR(ast, semantic), error => error.code === "QIR_E_SEMANTIC_ERRORS");
});

test("validator checks stored value types and definite assignment", () => {
  const qir = compile("DATA.CREATE(x, 1)\nDATA.CREATE(y, x + 1)");
  const badType = JSON.parse(JSON.stringify(qir));
  const constant = badType.initializer.blocks[0].instructions.find(item => item.opcode === "CONST_NUM");
  constant.type = "TXT";
  assert.ok(validateQIR(badType).some(item => item.code === "QIR_E_STORE_TYPE"));

  const uninitialized = JSON.parse(JSON.stringify(qir));
  const instructions = uninitialized.initializer.blocks[0].instructions;
  const loadIndex = instructions.findIndex(item => item.opcode === "LOAD");
  const firstStoreIndex = instructions.findIndex(item => item.opcode === "STORE_GLOBAL");
  const [load] = instructions.splice(loadIndex, 1);
  instructions.splice(firstStoreIndex, 0, load);
  const uninitializedDiagnostics = validateQIR(uninitialized);
  assert.ok(uninitializedDiagnostics.some(item => item.code === "QIR_E_UNINITIALIZED_LOAD"), JSON.stringify(uninitializedDiagnostics));
});

test("validator rejects calls before globals read by the callee are initialized", () => {
  const ast = parse([
    "FUNCTION readGlobal()",
    "RETURN value",
    "END",
    "DATA.CREATE(result, readGlobal())",
    "DATA.CREATE(value, 7)"
  ].join("\n"));
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  assert.throws(
    () => lowerToQIR(ast, semantic),
    error => error.name === "QIRValidationError" &&
      error.diagnostics.some(item => item.code === "QIR_E_GLOBAL_READ_BEFORE_CALL")
  );
});

test("covers remaining expression nodes, command lowerings, locals, and procedure calls", () => {
  const qir = compile([
    "DATA.CREATE(items, [1, \"item\", NULL])",
    "DATA.CREATE(value, (1 + 2))",
    "DATA.CREATE(negative, -3)",
    "DATA.CREATE(flag, NOT FALSE)",
    "DATA.CREATE(count, DATA.COUNT(items))",
    "DATA.SET(value, value + 1)",
    "PROCESS.CALCULATE(value, value + 2)",
    "PROCESS.COMPARE(flag, FALSE)",
    "FUNCTION identity(arg)",
    "DATA.CREATE(local, arg)",
    "RETURN local",
    "END",
    "FUNCTION touch()",
    "DATA.SET_GLOBAL(value, 9)",
    "END",
    "DATA.CREATE(copy, identity(value))",
    "touch()"
  ].join("\n"));
  const all = [qir.initializer, ...qir.functions].flatMap(fn => fn.blocks.flatMap(block => block.instructions));
  for (const opcode of ["CONST_NULL", "MAKE_LIST", "UNARY", "BINARY", "COMMAND_CALL", "CALL", "STORE_LOCAL", "STORE_GLOBAL"])
    assert.ok(all.some(item => item.opcode === opcode), "missing opcode " + opcode);
  assert.equal(serializeQIR(qir), serializeQIR(qir));
});

test("QIR lowering independently rejects every PROCESS global write inside functions", () => {
  for (const command of [
    "PROCESS.ADD(total, 1)",
    "PROCESS.CALCULATE(total, 2)",
    "PROCESS.COMPARE(flag, TRUE)"
  ]) {
    const ast = parse([
      "DATA.CREATE(total, 0)",
      "DATA.CREATE(flag, FALSE)",
      "FUNCTION update()",
      command,
      "END"
    ].join("\n"));
    const semantic = analyze(ast);
    assert.equal(semantic.valid, false, command);
    const validFunctionShape = analyze(parse("FUNCTION update()\nEND"));
    assert.equal(validFunctionShape.valid, true);
    assert.throws(
      () => lowerToQIR(ast, { ...validFunctionShape, valid: true, diagnostics: [] }),
      error => error.name === "QIRDiagnostic" && error.code === "QIR_E_GLOBAL_WRITE",
      command
    );
  }
});

test("validator rejects broken control-flow targets and undefined value references", () => {
  const qir = compile([
    "DATA.CREATE(flag, TRUE)",
    "WHILE(flag)",
    "PROCESS.COMPARE(flag, FALSE)",
    "END"
  ].join("\n"));
  const badTarget = JSON.parse(JSON.stringify(qir));
  const jump = badTarget.initializer.blocks.flatMap(block => block.instructions).find(item => item.opcode === "JUMP");
  jump.operands.target = "bb_missing";
  assert.ok(validateQIR(badTarget).some(item => item.code === "QIR_E_JUMP_TARGET"));

  const badValue = JSON.parse(JSON.stringify(qir));
  const branch = badValue.initializer.blocks.flatMap(block => block.instructions).find(item => item.opcode === "BRANCH");
  branch.operands.condition = "v_999";
  assert.ok(validateQIR(badValue).some(item => item.code === "QIR_E_UNDEFINED_VALUE"));
});

test("validator enforces LOAD, RETURN, and CALL type contracts", () => {
  const loadQir = compile("DATA.CREATE(x, 1)\nDATA.CREATE(y, x + 1)");
  const badLoad = JSON.parse(JSON.stringify(loadQir));
  const load = badLoad.initializer.blocks.flatMap(block => block.instructions).find(item => item.opcode === "LOAD");
  load.type = "TXT";
  assert.ok(validateQIR(badLoad).some(item => item.code === "QIR_E_LOAD_TYPE"));

  const returnQir = compile([
    "FUNCTION identity(arg)",
    "RETURN arg",
    "END",
    "DATA.CREATE(result, identity(1))"
  ].join("\n"));
  const fn = returnQir.functions[0];
  const returnBlock = fn.blocks.find(block => block.instructions.at(-1).opcode === "RETURN");
  returnBlock.instructions.splice(-1, 0, {
    id: "inst_extra_return", opcode: "CONST_TXT", result: "v_extra_return",
    type: "TXT", operands: { value: "wrong" }, source: { line: 1, column: 1, offset: 0 }
  });
  returnBlock.instructions.at(-1).operands.value = "v_extra_return";
  assert.ok(validateQIR(returnQir).some(item => item.code === "QIR_E_RETURN_TYPE"));

  const callQir = JSON.parse(JSON.stringify(returnQir));
  const initBlock = callQir.initializer.blocks.find(block => block.instructions.some(item => item.opcode === "CALL"));
  const call = initBlock.instructions.find(item => item.opcode === "CALL");
  initBlock.instructions.splice(initBlock.instructions.indexOf(call), 0, {
    id: "inst_extra_call", opcode: "CONST_TXT", result: "v_extra_call",
    type: "TXT", operands: { value: "wrong" }, source: { line: 1, column: 1, offset: 0 }
  });
  call.operands.arguments = ["v_extra_call"];
  assert.ok(validateQIR(callQir).some(item => item.code === "QIR_E_CALL_TYPE"));
});


test("lowers immutable list operations into QIR 1.1 and round-trips", () => {
  const qir = compile([
    "DATA.CREATE(items, [1, [2], 3])",
    "DATA.CREATE(added, DATA.ADD(items, 4))",
    "DATA.CREATE(removed, DATA.REMOVE(added, 1))"
  ].join("\n"));
  assert.equal(qir.version, "1.1");
  const calls = [qir.initializer, ...qir.functions].flatMap(fn => fn.blocks.flatMap(block => block.instructions))
    .filter(inst => inst.opcode === "COMMAND_CALL");
  assert.deepEqual(calls.map(inst => inst.operands.command), ["DATA.ADD", "DATA.REMOVE"]);
  assert.ok(calls.every(inst => inst.type === "LIST" && inst.result));
  assert.deepEqual(validateQIR(parseQIR(serializeQIR(qir))), []);
});

test("QIR 1.0 continues to reject DATA.ADD and DATA.REMOVE command calls", () => {
  const qir = compile("DATA.CREATE(items, [1])");
  assert.equal(qir.version, "1.0");
  const bad = JSON.parse(JSON.stringify(qir));
  bad.initializer.blocks[0].instructions.splice(-1, 0, {
    id: "inst_bad", opcode: "COMMAND_CALL", result: "v_bad", type: "LIST",
    operands: { command: "DATA.ADD", arguments: ["v_missing", "v_missing"] },
    source: { line: 1, column: 1, offset: 0 }
  });
  assert.ok(validateQIR(bad).some(item => item.code === "QIR_E_COMMAND_SIGNATURE" || item.code === "QIR_E_COMMAND_NOT_ALLOWED"));
});

test("lowers PROCESS.ADD into a NUM load-add-store sequence in QIR 1.0", () => {
  const qir = compile("DATA.CREATE(count, 1)\nPROCESS.ADD(count, 2)");
  assert.equal(qir.version, "1.0");
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  const loadIndex = instructions.findIndex(inst => inst.opcode === "LOAD");
  const addIndex = instructions.findIndex(inst => inst.opcode === "BINARY" && inst.operands.operator === "+");
  const storeIndex = instructions.findIndex((inst, index) => index > addIndex && inst.opcode === "STORE_GLOBAL");
  assert.ok(loadIndex >= 0 && addIndex > loadIndex && storeIndex > addIndex);
});

test("lowers UI.SHOW and UI.TEXT into compatible QIR 1.2 effect calls", () => {
  const qir = compile([
    'UI.TEXT("Hello QX")',
    "DATA.CREATE(items, [1, 2])",
    "UI.SHOW(items)",
    "UI.SHOW(NULL)"
  ].join("\n"));
  assert.equal(qir.version, "1.2");
  const calls = qir.initializer.blocks.flatMap(block => block.instructions)
    .filter(inst => inst.opcode === "COMMAND_CALL");
  assert.deepEqual(calls.map(inst => inst.operands.command), ["UI.TEXT", "UI.SHOW", "UI.SHOW"]);
  assert.ok(calls.every(inst => !inst.result && !inst.type));
  assert.deepEqual(validateQIR(parseQIR(serializeQIR(qir))), []);
});

test("QIR 1.2 retains DATA list extension operations", () => {
  const qir = compile([
    "DATA.CREATE(items, [1])",
    "DATA.CREATE(added, DATA.ADD(items, 2))",
    'UI.TEXT("items updated")'
  ].join("\n"));
  assert.equal(qir.version, "1.2");
  assert.deepEqual(validateQIR(qir), []);
});

test("lowers UI.TREE into QIR 1.4 and rejects it in older QIR modules", () => {
  const source = 'UI.TREE("{\\"schema\\":\\"QX.UI.TREE\\",\\"version\\":\\"1.0\\",\\"children\\":[]} ")';
  const qir = compile(source);
  assert.equal(qir.version, "1.4");
  const call = qir.initializer.blocks.flatMap(block => block.instructions)
    .find(inst => inst.opcode === "COMMAND_CALL" && inst.operands.command === "UI.TREE");
  assert.ok(call);
  assert.equal(call.type, undefined);
  const older = { ...qir, version: "1.3" };
  assert.ok(validateQIR(older).some(item => item.code === "QIR_E_COMMAND_SIGNATURE"));
  const combined = compile(source + '\nDATA.CREATE(items, [1])\nDATA.CREATE(rest, DATA.REMOVE(items, 0))\nUI.TEXT("ready")');
  assert.equal(combined.version, "1.4");
  assert.deepEqual(validateQIR(combined), []);
});

test("QIR 1.1 rejects UI output commands", () => {
  const qir = compile('UI.TEXT("hello")');
  const bad = JSON.parse(JSON.stringify(qir));
  bad.version = "1.1";
  assert.ok(validateQIR(bad).some(item => item.code === "QIR_E_COMMAND_SIGNATURE" || item.code === "QIR_E_COMMAND_NOT_ALLOWED"));
});

test("lowers INTEGRATION.REQUEST into QIR 1.3 and round-trips", () => {
  const qir = compile('DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{\\\"id\\\":1}"))');
  assert.equal(qir.version, "1.3");
  const call = qir.initializer.blocks.flatMap(block => block.instructions)
    .find(inst => inst.opcode === "COMMAND_CALL" && inst.operands.command === "INTEGRATION.REQUEST");
  assert.ok(call);
  assert.equal(call.type, "TXT");
  assert.ok(call.result);
  assert.equal(call.operands.arguments.length, 3);
  assert.deepEqual(validateQIR(parseQIR(serializeQIR(qir))), []);
});

test("QIR 1.3 retains DATA and UI extensions while requiring the integration signature", () => {
  const qir = compile([
    "DATA.CREATE(items, [1])",
    "DATA.CREATE(added, DATA.ADD(items, 2))",
    'UI.TEXT("ready")',
    'DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{}"))'
  ].join("\n"));
  assert.equal(qir.version, "1.3");
  assert.deepEqual(validateQIR(qir), []);
  const invalid = JSON.parse(JSON.stringify(qir));
  const call = invalid.initializer.blocks.flatMap(block => block.instructions)
    .find(inst => inst.opcode === "COMMAND_CALL" && inst.operands.command === "INTEGRATION.REQUEST");
  call.type = "NUM";
  assert.ok(validateQIR(invalid).some(item => item.code === "QIR_E_COMMAND_SIGNATURE"));
});

test("lowers statement command contracts from the registry and rejects invalid arguments", () => {
  const qir = compile([
    "DATA.CREATE(items, [1])",
    "DATA.COUNT(items)",
    'UI.SHOW("visible")',
    'UI.TEXT("hello")',
    'UI.TREE("{}")'
  ].join("\n"));
  const commands = qir.initializer.blocks.flatMap(block => block.instructions)
    .filter(item => item.opcode === "COMMAND_CALL")
    .map(item => item.operands.command);
  assert.deepEqual(commands, ["DATA.COUNT", "UI.SHOW", "UI.TEXT", "UI.TREE"]);
  const uiCalls = qir.initializer.blocks.flatMap(block => block.instructions)
    .filter(item => item.opcode === "COMMAND_CALL" && item.operands.command.startsWith("UI."));
  assert.ok(uiCalls.every(item => Array.isArray(item.operands.arguments) && item.operands.arguments.length === 1));

  const badCount = parse("DATA.CREATE(items, [1])\nDATA.COUNT(1)");
  assert.throws(
    () => lowerToQIR(badCount, { valid: true, functions: [] }),
    error => error.code === "QIR_E_COMMAND_ARGUMENT"
  );

  const badUiArity = parse("UI.SHOW(1, 2)");
  assert.throws(
    () => lowerToQIR(badUiArity, { valid: true, functions: [] }),
    error => error.code === "QIR_E_BAD_COMMAND_ARGUMENTS"
  );

  const badUiType = parse("UI.TEXT(42)");
  assert.throws(
    () => lowerToQIR(badUiType, { valid: true, functions: [] }),
    error => error.code === "QIR_E_COMMAND_ARGUMENT"
  );
});


test("lowers DATA.CREATE and DATA.SET using their registered contracts", () => {
  const qir = compile([
    "DATA.CREATE(value, 1)",
    "DATA.SET(value, 2)"
  ].join("\n"));
  assert.deepEqual(validateQIR(qir), []);

  const wrongArity = parse("DATA.CREATE(value, 1)\nDATA.SET(value)");
  assert.throws(
    () => lowerToQIR(wrongArity, { valid: true, functions: [] }),
    error => error.code === "QIR_E_BAD_COMMAND_ARGUMENTS"
  );

  const wrongType = parse('DATA.CREATE(value, 1)\nDATA.SET(value, "text")');
  assert.throws(
    () => lowerToQIR(wrongType, { valid: true, functions: [] }),
    error => error.code === "QIR_E_TYPE_MISMATCH"
  );
});

test("enforces DATA.SET_GLOBAL registered function and global-target constraints in QIR", () => {
  const valid = compile([
    "DATA.CREATE(value, 1)",
    "FUNCTION update()",
    "DATA.SET_GLOBAL(value, 2)",
    "END",
    "update()"
  ].join("\n"));
  assert.deepEqual(validateQIR(valid), []);

  const outsideFunction = parse("DATA.CREATE(value, 1)\nDATA.SET_GLOBAL(value, 2)");
  assert.throws(
    () => lowerToQIR(outsideFunction, { valid: true, functions: [] }),
    error => error.code === "QIR_E_GLOBAL_REQUIRED"
  );
});


test("lowers Group 2 DATA, STORE, FETCH, and COLLECTION into existing QIR 1.0 instructions", () => {
  const qir = compile([
    "◉(total, 1)",
    "◍(total, 2)",
    "⊛(items)",
    "◍(items, [1, \"two\", TRUE])",
    "◉(copy, ◌(total))"
  ].join("\n"));
  assert.equal(qir.version, "1.0");
  assert.deepEqual(validateQIR(parseQIR(serializeQIR(qir))), []);
  assert.deepEqual(qir.globals.map(item => [item.name, item.type]), [
    ["total", "NUM"], ["items", "LIST"], ["copy", "NUM"]
  ]);
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "MAKE_LIST" && item.operands.elements.length === 0));
  assert.ok(instructions.some(item => item.opcode === "STORE_GLOBAL"));
  assert.ok(instructions.some(item => item.opcode === "LOAD"));
});

test("lowers Group 2 bindings inside functions without implicit global writes", () => {
  const qir = compile([
    "FUNCTION update(seed)",
    "◉(localValue, seed)",
    "◍(localValue, ◌(localValue) + 1)",
    "RETURN ◌(localValue)",
    "END",
    "◉(result, update(4))"
  ].join("\n"));
  assert.deepEqual(validateQIR(qir), []);
  const fnInstructions = qir.functions[0].blocks.flatMap(block => block.instructions);
  assert.ok(fnInstructions.some(item => item.opcode === "STORE_LOCAL"));
  assert.ok(fnInstructions.some(item => item.opcode === "LOAD"));
  assert.equal(fnInstructions.some(item => item.opcode === "STORE_GLOBAL"), false);
});

test("lowers VALUE to immutable QIR 1.5 metadata and rejects repeated stores", () => {
  const module = compile("⊙(fixed, 7)");
  assert.equal(module.version, "1.5");
  assert.equal(module.globals[0].mutable, false);
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "DECLARE" && item.operands.mutable === false));
  assert.deepEqual(validateQIR(module), []);

  const block = module.initializer.blocks[0];
  const store = block.instructions.find(item => item.opcode === "STORE_GLOBAL");
  block.instructions.splice(block.instructions.length - 1, 0, {
    ...structuredClone(store),
    id: "inst_immutable_repeat"
  });
  assert.ok(validateQIR(module).some(item => item.code === "QIR_E_IMMUTABLE_WRITE"));
});

test("lowers local VALUE bindings as immutable declarations in QIR 1.5", () => {
  const module = compile([
    "FUNCTION readFixed()",
    "⊙(localFixed, 11)",
    "RETURN localFixed",
    "END",
    "DATA.CREATE(result, readFixed())"
  ].join("\n"));
  assert.equal(module.version, "1.5");
  const declarations = module.functions[0].blocks.flatMap(block => block.instructions)
    .filter(item => item.opcode === "DECLARE");
  assert.ok(declarations.some(item => item.operands.name === "localFixed" && item.operands.mutable === false));
  assert.deepEqual(validateQIR(module), []);
});

test("requires immutable globals to be declared before their single initialization", () => {
  const original = compile("⊙(fixed, 7)");
  const withoutDeclaration = structuredClone(original);
  const instructions = withoutDeclaration.initializer.blocks[0].instructions;
  const declarationIndex = instructions.findIndex(item => item.opcode === "DECLARE" && item.operands.mutable === false);
  instructions.splice(declarationIndex, 1);
  assert.ok(validateQIR(withoutDeclaration).some(item => item.code === "QIR_E_IMMUTABLE_DECLARE"));

  const storeBeforeDeclaration = structuredClone(original);
  const block = storeBeforeDeclaration.initializer.blocks[0];
  const declaration = block.instructions.find(item => item.opcode === "DECLARE" && item.operands.mutable === false);
  const store = block.instructions.find(item => item.opcode === "STORE_GLOBAL");
  block.instructions.splice(block.instructions.indexOf(store), 1);
  block.instructions.splice(block.instructions.indexOf(declaration), 0, store);
  assert.ok(validateQIR(storeBeforeDeclaration).some(item => item.code === "QIR_E_IMMUTABLE_DECLARE_ORDER"));
});

test("QIR 1.5 retains command features introduced by QIR 1.1 through 1.4", () => {
  const module = compile([
    "⊙(fixed, 7)",
    "DATA.CREATE(items, [1])",
    "DATA.CREATE(added, DATA.ADD(items, 2))",
    'UI.TEXT("ready")',
    'UI.TREE("{}")',
    'DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{}"))'
  ].join("\n"));
  assert.equal(module.version, "1.5");
  const commands = module.initializer.blocks.flatMap(block => block.instructions)
    .filter(item => item.opcode === "COMMAND_CALL")
    .map(item => item.operands.command);
  assert.deepEqual(commands, ["DATA.ADD", "UI.TEXT", "UI.TREE", "INTEGRATION.REQUEST"]);
  assert.deepEqual(validateQIR(module), []);
});

test("lowers RECORD declarations into immutable QIR 1.6 values", () => {
  const module = compile('⊚(profile, { name: "Ali", age: 53, active: TRUE, nested: { city: "Tartous" } })');
  assert.equal(module.version, "1.6");
  assert.equal(module.globals[0].type, "RECORD");
  assert.equal(module.globals[0].mutable, false);
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  const makeRecord = instructions.filter(item => item.opcode === "MAKE_RECORD");
  assert.equal(makeRecord.length, 2);
  const topRecord = makeRecord.find(item => item.operands.fields.length === 4);
  assert.deepEqual(topRecord.operands.fields.map(field => field.name), ["name", "age", "active", "nested"]);
  assert.deepEqual(validateQIR(module), []);
  assert.deepEqual(parseQIR(serializeQIR(module)), module);
});

test("rejects RECORD values in QIR versions before 1.6", () => {
  const module = compile('⊚(profile, { name: "Ali" })');
  module.version = "1.5";
  assert.ok(validateQIR(module).some(item => item.code === "QIR_E_GLOBAL_SCHEMA"));
});

test("QIR 1.6 retains command features from QIR 1.1 through 1.5", () => {
  const module = compile([
    '⊚(profile, { name: "Ali" })',
    "DATA.CREATE(items, [1, 2])",
    "DATA.CREATE(updated, DATA.ADD(items, 3))",
    'UI.TEXT("ready")',
    'UI.TREE("{}")'
  ].join("\n"));
  assert.equal(module.version, "1.6");
  const commands = module.initializer.blocks.flatMap(block => block.instructions)
    .filter(item => item.opcode === "COMMAND_CALL")
    .map(item => item.operands.command);
  assert.deepEqual(commands, ["DATA.ADD", "UI.TEXT", "UI.TREE"]);
  assert.deepEqual(validateQIR(module), []);
});

test("QIR 1.6 rejects duplicate or malformed RECORD field descriptors", () => {
  const module = compile('⊚(profile, { name: "Ali", age: 53 })');
  const makeRecord = module.initializer.blocks.flatMap(block => block.instructions)
    .find(item => item.opcode === "MAKE_RECORD");
  makeRecord.operands.fields[1].name = makeRecord.operands.fields[0].name;
  assert.ok(validateQIR(module).some(item => item.code === "QIR_E_RECORD_FIELD"));
});

test("QIR 1.6 rejects NULL values inside MAKE_RECORD", () => {
  const module = compile('⊚(profile, { name: "Ali" })');
  const instructions = module.initializer.blocks[0].instructions;
  const makeRecord = instructions.find(item => item.opcode === "MAKE_RECORD");
  instructions.splice(instructions.indexOf(makeRecord), 0, {
    id: "inst_injected_null", opcode: "CONST_NULL", type: "NULL",
    result: "v_injected_null", operands: {}, source: makeRecord.source
  });
  makeRecord.operands.fields[0].value = "v_injected_null";
  assert.ok(validateQIR(module).some(item => item.code === "QIR_E_RECORD_FIELD"));
});

test("lowers dynamic static UI trees through QIR 1.7 MAKE_UI_TREE", () => {
  const module = compile([
    '◉(title, "Hello from QX")',
    "△() {",
    "  ▱(main) {",
    "    ▰(heading, ◌(title))",
    "  }",
    "}"
  ].join("\n"));
  assert.equal(module.version, "1.7");
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  const makeTree = instructions.find(item => item.opcode === "MAKE_UI_TREE");
  assert.ok(makeTree);
  assert.equal(makeTree.type, "TXT");
  assert.equal(makeTree.operands.tree.children[0].children[0].children[0].kind, "text");
  assert.match(makeTree.operands.tree.children[0].children[0].children[0].valueRef, /^v_\d+$/);
  assert.deepEqual(validateQIR(module), []);
  assert.deepEqual(parseQIR(serializeQIR(module)), module);
});

test("QIR 1.7 rejects non-TXT UI tree references and duplicate component ids", () => {
  const module = compile([
    '◉(title, "Hello")',
    "◉(count, 1)",
    "△() { ▱(main) { ▰(heading, ◌(title)) } }"
  ].join("\n"));
  const makeTree = module.initializer.blocks[0].instructions.find(item => item.opcode === "MAKE_UI_TREE");
  makeTree.operands.tree.children[0].children[0].children[0].valueRef = "v_1";
  assert.ok(validateQIR(module).some(item => item.code === "QIR_E_UI_TREE_TEXT"));
  makeTree.operands.tree.children[0].children[0].id = "main";
  assert.ok(validateQIR(module).some(item => item.code === "QIR_E_UI_TREE_SCHEMA"));
});

test("QIR 1.7 retains QIR 1.6 RECORD and immutable binding support", () => {
  const module = compile([
    '⊚(profile, { name: "Ali" })',
    '△() { ▱(main) { ▰(heading, "Static") } }'
  ].join("\n"));
  assert.equal(module.version, "1.7");
  assert.ok(module.initializer.blocks.flatMap(block => block.instructions).some(item => item.opcode === "MAKE_RECORD"));
  assert.ok(module.initializer.blocks.flatMap(block => block.instructions).some(item => item.opcode === "MAKE_UI_TREE"));
  assert.equal(module.globals.find(item => item.name === "profile").mutable, false);
  assert.deepEqual(validateQIR(module), []);
});

test("lowers COMPUTE as a pure NUM expression using existing QIR arithmetic", () => {
  const module = compile("DATA.CREATE(total, ⧬(4 + 5))");
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "BINARY" && item.operands.operator === "+"));
  assert.equal(instructions.some(item => item.opcode === "COMPUTE"), false);
  assert.deepEqual(validateQIR(module), []);
});

test("lowers TRANSFORM through QIR 1.8 CAST with explicit primitive types", () => {
  const module = compile([
    'DATA.CREATE(text, ⧭(42, "TXT"))',
    'DATA.CREATE(number, ⧭("12.5", "NUM"))',
    'DATA.CREATE(flag, ⧭("TRUE", "BOOL"))'
  ].join("\n"));
  assert.equal(module.version, "1.8");
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  assert.equal(instructions.filter(item => item.opcode === "CAST").length, 3);
  assert.deepEqual(instructions.filter(item => item.opcode === "CAST").map(item => item.type), ["TXT", "NUM", "BOOL"]);
  assert.deepEqual(validateQIR(module), []);
});


test("lowers EXECUTE through existing QIR operations without an EXECUTE opcode", () => {
  const module = compile([
    '⟁("DATA.CREATE", total, 2)',
    '⟁("PROCESS.ADD", total, 3)',
    '⟁("UI.SHOW", total)'
  ].join("\n"));
  assert.equal(module.version, "1.2");
  assert.deepEqual(module.globals.map(item => item.name), ["total"]);
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "DECLARE" && item.operands.name === "total"));
  assert.ok(instructions.some(item => item.opcode === "BINARY" && item.operands.operator === "+"));
  assert.ok(instructions.some(item => item.opcode === "COMMAND_CALL" && item.operands.command === "UI.SHOW"));
  assert.equal(instructions.some(item => item.operands?.command === "EXECUTE"), false);
  assert.deepEqual(validateQIR(module), []);
  assert.deepEqual(parseQIR(serializeQIR(module)), module);
});


test("QIR lowerer independently rejects disabled EXECUTE command targets", () => {
  const ast = parse('⟁("UI.SHOW", "visible")');
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  ast.body[0].args[0].value = "QX.RUN";
  assert.throws(() => lowerToQIR(ast, semantic), error => error.code === "QIR_E_EXECUTE_COMMAND");
});


test("lowers PROCESS bodies sequentially without introducing a scope or opcode", () => {
  const module = compile([
    "⧫() {",
    "  DATA.CREATE(total, 2)",
    "  PROCESS.ADD(total, 3)",
    "}",
    "PROCESS.CALCULATE(total, total * 2)"
  ].join("\n"));
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "DECLARE" && item.operands.name === "total"));
  assert.ok(instructions.some(item => item.opcode === "BINARY" && item.operands.operator === "+"));
  assert.equal(instructions.some(item => item.opcode === "PROCESS"), false);
  assert.deepEqual(validateQIR(module), []);
});

test("collects module declarations nested in PROCESS before lowering later commands", () => {
  const module = compile([
    "⧫() {",
    "  ⧫() { DATA.CREATE(total, 2) }",
    "  PROCESS.ADD(total, 3)",
    "}",
    "PROCESS.CALCULATE(total, total * 2)"
  ].join("\n"));
  assert.deepEqual(module.globals.map(item => item.name), ["total"]);
  assert.deepEqual(validateQIR(module), []);
});

test("QIR lowerer rejects PROCESS with a missing body", () => {
  const ast = parse("⧫() { DATA.CREATE(total, 1) }");
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  ast.body[0].body = null;
  assert.throws(() => lowerToQIR(ast, semantic), error => error.code === "QIR_E_PROCESS_BODY");
});


test("lowers ACTION to a distinct QIR 1.9 ACTION_CALL", () => {
  const qir = compile('⧮("UI.DISPLAY", "ready")');
  assert.equal(qir.version, "1.9");
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  const action = instructions.find(item => item.opcode === "ACTION_CALL");
  assert.deepEqual(action.operands, { action: "UI.DISPLAY", arguments: [instructions.find(item => item.opcode === "CONST_TXT").result] });
  assert.equal(instructions.some(item => item.opcode === "COMMAND_CALL"), false);
  assert.deepEqual(validateQIR(qir), []);
  const invalid = structuredClone(qir);
  invalid.initializer.blocks.flatMap(block => block.instructions).find(item => item.opcode === "ACTION_CALL").operands.action = "UI.UNKNOWN";
  assert.ok(validateQIR(invalid).some(item => item.code === "QIR_E_ACTION_SCHEMA"));
});


test("QIR 1.9 ACTION preserves immutable RECORD lowering from earlier versions", () => {
  const qir = compile([
    '⊚(profile, {name: "Ali"})',
    '⧮("UI.DISPLAY", "ready")'
  ].join("\n"));
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  assert.equal(qir.version, "1.9");
  assert.ok(instructions.some(item => item.opcode === "MAKE_RECORD"));
  assert.ok(instructions.some(item => item.opcode === "ACTION_CALL"));
  assert.ok(instructions.some(item => item.opcode === "DECLARE" && item.operands.mutable === false));
  assert.deepEqual(validateQIR(qir), []);
});


test("lowers FINISH to the nearest PROCESS continuation using existing JUMP", () => {
  const module = compile(["⧫() {", '  UI.SHOW("before")', "  ⧯()", '  UI.SHOW("after")', "}", 'UI.SHOW("outside")'].join("\n"));
  const instructions = module.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "JUMP"));
  assert.equal(instructions.some(item => item.opcode === "FINISH"), false);
  assert.deepEqual(validateQIR(module), []);
});

test("lowers geometric condition chains and comparisons without a QIR version bump", () => {
  const qir = compile([
    "DATA.CREATE(status, 2)",
    'DATA.CREATE(selected, "none")',
    "⟡(⟤(status, 1)) {",
    '  DATA.SET(selected, "one")',
    "}",
    "⟣(⟤(status, 2)) {",
    '  DATA.SET(selected, "two")',
    "}",
    "⟢() {",
    '  DATA.SET(selected, "other")',
    "}"
  ].join("\n"));
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  assert.equal(qir.version, "1.0");
  assert.equal(instructions.filter(item => item.opcode === "BRANCH").length, 2);
  assert.deepEqual(
    instructions.filter(item => item.opcode === "BINARY").map(item => item.operands.operator),
    ["==", "=="]
  );
  assert.deepEqual(validateQIR(qir), []);
});

test("QIR 2.2 lowers Creation and Definition declarations as metadata", () => {
  const source = [
    "⬡(Application) {",
    '  ⬢(User, {name: "TXT", age: "NUM", active: "BOOL"})',
    "  ◈(UserCore, User)",
    "  ⬣(UserCard, UserCore)",
    '  ⟐(UserCore, "user-core")',
    "  ⟐(UserCard, 1001)",
    "  ⬠(UserCard)",
    "}"
  ].join("\n");

  const ast = parse(source);
  const semantic = analyze(ast);

  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));

  const qir = lowerToQIR(ast, semantic);

  assert.equal(qir.version, "2.2");
  assert.deepEqual(qir.creation_definitions_v2, semantic.creation_definitions_v2);
  assert.equal(qir.creation_definitions_v2.origin.name, "Application");
  assert.equal(qir.creation_definitions_v2.root.seed, "UserCard");
  assert.deepEqual(validateQIR(qir), []);
});

test("QIR 2.2 sorts multiple FORM metadata entries by name before validation", () => {
  const qir = compile([
    "⬡(Application) {",
    '  ⬢(Zebra, {name: "TXT"})',
    '  ⬢(Alpha, {count: "NUM"})',
    "  ◈(ZebraCore, Zebra)",
    "  ◈(AlphaCore, Alpha)",
    "  ⬣(RootSeed, AlphaCore)",
    "  ⬠(RootSeed)",
    "}"
  ].join("\n"));

  assert.deepEqual(
    qir.creation_definitions_v2.forms.map(form => form.name),
    ["Alpha", "Zebra"]
  );
  assert.deepEqual(validateQIR(qir), []);
});

test("QIR 2.2 does not lower Creation and Definition declarations into runtime instructions", () => {
  const qir = compile([
    "⬡(Application) {",
    '  ⬢(User, {name: "TXT"})',
    "  ◈(UserCore, User)",
    "  ⬣(UserCard, UserCore)",
    "  ⬠(UserCard)",
    "}"
  ].join("\n"));

  const instructions = qir.initializer.blocks.flatMap(
    block => block.instructions
  );

  assert.equal(qir.version, "2.2");
  assert.ok(instructions.every(item => item.opcode === "RETURN"));
});

test("QIR 2.2 preserves Creation and Definition metadata through serialization", () => {
  const qir = compile([
    "⬡(Application) {",
    '  ⬢(User, {name: "TXT"})',
    "  ◈(UserCore, User)",
    "  ⬣(UserCard, UserCore)",
    '  ⟐(UserCore, "user-core")',
    "  ⬠(UserCard)",
    "}"
  ].join("\n"));

  const restored = parseQIR(serializeQIR(qir));

  assert.deepEqual(restored, qir);
  assert.deepEqual(validateQIR(restored), []);
});

test("QIR 2.2 rejects invalid Creation and Definition metadata", () => {
  const qir = compile([
    "⬡(Application) {",
    '  ⬢(User, {name: "TXT"})',
    "  ◈(UserCore, User)",
    "  ⬣(UserCard, UserCore)",
    '  ⟐(UserCore, "user-core")',
    "  ⬠(UserCard)",
    "}"
  ].join("\n"));

  const invalidRoot = structuredClone(qir);
  invalidRoot.creation_definitions_v2.root.seed = "MissingSeed";

  assert.ok(
    validateQIR(invalidRoot).some(
      item => item.code === "QIR_E_CREATION_DEFINITIONS_V2"
    )
  );

  const duplicateIdentity = structuredClone(qir);
  duplicateIdentity.creation_definitions_v2.identities.push(
    structuredClone(duplicateIdentity.creation_definitions_v2.identities[0])
  );

  assert.ok(
    validateQIR(duplicateIdentity).some(
      item => item.code === "QIR_E_CREATION_DEFINITIONS_V2"
    )
  );

  const wrongVersion = structuredClone(qir);
  wrongVersion.version = "2.0";

  assert.ok(
    validateQIR(wrongVersion).some(
      item => item.code === "QIR_E_CREATION_DEFINITIONS_V2"
    )
  );
});

test("legacy QIR modules retain their version and omit Creation metadata", () => {
  const qir = compile("DATA.CREATE(total, 4 + 5)");

  assert.equal(qir.version, "1.0");
  assert.equal(
    Object.hasOwn(qir, "creation_definitions"),
    false
  );
  assert.deepEqual(validateQIR(qir), []);
});


test("lowers Group 11 diagnostics and exception handlers to QIR 2.5", () => {
  const qir = compile([
    'DATA.CREATE(message, "notice")',
    "⚠(message)",
    "⛒(message)",
    '⛕("audit", {count: 3, active: TRUE})',
    "⛓️‍💥() {",
    '  ⚠("normal protected path")',
    "  ⛑(normalError) {",
    '    ⛕("normal recovery", {code: normalError.code})',
    "  }",
    "}",
    "⛓️‍💥() {",
    '  ⛔("E_SAMPLE", message)',
    "  ⛑(error) {",
    '    ⛕("handled", {code: "E_SAMPLE"})',
    "  }",
    "}"
  ].join("\n"));
  assert.equal(qir.version, "2.5");
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  assert.ok(instructions.some(item => item.opcode === "DIAGNOSTIC"));
  assert.ok(instructions.some(item => item.opcode === "TRY_PUSH"));
  assert.ok(instructions.some(item => item.opcode === "TRY_POP"));
  assert.ok(instructions.some(item => item.opcode === "RAISE"));
  assert.deepEqual(validateQIR(qir), []);
});


test("Group 12 lifecycle plan lowers into validated QIR 2.6 metadata", () => {
  const qir = compile([
    "⬢⃝()",
    "⬟()",
    "⬤()",
    "⬣⃝()",
    "⬦()",
    "⬥()"
  ].join("\n"));

  assert.equal(qir.version, "2.6");
  assert.deepEqual(qir.project_lifecycle_v1.phases, [
    "compile", "build", "run", "package", "version", "deploy"
  ]);
  assert.equal(qir.project_lifecycle_v1.schema_version, "1.0");
  assert.equal(qir.project_lifecycle_v1.locations.length, 6);
  assert.deepEqual(validateQIR(qir), []);

  const roundTrip = parseQIR(serializeQIR(qir));
  assert.deepEqual(roundTrip.project_lifecycle_v1, qir.project_lifecycle_v1);
  assert.deepEqual(validateQIR(roundTrip), []);
});

test("QIR 2.6 emits explicit mutability metadata for mutable and immutable globals", () => {
  const qir = compile([
    "⬢⃝()",
    "⬟()",
    "⬤()",
    "⬣⃝()",
    "⬦()",
    "⬥()",
    "DATA.CREATE(total, 7)",
    "⊙(fixed, 11)",
    "FUNCTION echo(value)",
    "RETURN value",
    "END",
    "DATA.CREATE(result, echo(total))"
  ].join("\n"));

  assert.equal(qir.version, "2.6");
  assert.deepEqual(
    qir.globals.map(({ name, mutable }) => [name, mutable]),
    [["total", true], ["fixed", false], ["result", true]]
  );

  const declarations = [qir.initializer, ...qir.functions]
    .flatMap(fn => fn.blocks.flatMap(block => block.instructions))
    .filter(item => item.opcode === "DECLARE");
  assert.ok(declarations.length > 0);
  assert.ok(declarations.every(item => typeof item.operands.mutable === "boolean"));
  assert.ok(declarations.some(item => item.operands.name === "fixed" && item.operands.mutable === false));
  assert.deepEqual(validateQIR(qir), []);
  assert.deepEqual(validateQIR(parseQIR(serializeQIR(qir))), []);
});

test("QIR 2.6 rejects malformed project lifecycle metadata", () => {
  const qir = compile(["⬢⃝()", "⬟()", "⬤()"].join("\n"));
  const invalid = structuredClone(qir);
  invalid.project_lifecycle_v1.phases = ["compile", "run", "build"];
  assert.ok(validateQIR(invalid).some(item =>
    item.code === "QIR_E_PROJECT_LIFECYCLE_V1"
  ));
});

test("QIR lowering does not turn Group 12 lifecycle declarations into VM instructions", () => {
  const qir = compile(["⬢⃝()", "⬟()", "⬤()"].join("\n"));
  const instructions = qir.initializer.blocks.flatMap(block => block.instructions);
  assert.deepEqual(instructions.map(item => item.opcode), ["RETURN"]);
});
