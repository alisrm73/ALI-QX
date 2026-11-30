import test from "node:test";
import assert from "node:assert/strict";
import { analyze, parse } from "../src/index.js";

const check = source => analyze(parse(source));

test("infers primitive and heterogeneous list declaration types", () => {
  const result = check([
    'DATA.CREATE(title, "QX")',
    "DATA.CREATE(price, 12.5)",
    "DATA.CREATE(active, TRUE)",
    'DATA.CREATE(items, ["x", 1, FALSE])'
  ].join("\n"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.symbols.map(item => item.type), ["TXT", "NUM", "BOOL", "LIST"]);
});

test("rejects NULL as an initial value because it has no inferable base type", () => {
  const result = check("DATA.CREATE(value, NULL)");
  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3018");
});

test("rejects duplicate and undeclared variables", () => {
  const result = check(["DATA.CREATE(value, 1)", "DATA.CREATE(value, 2)", "DATA.SET(missing, 3)"].join("\n"));
  assert.deepEqual(result.diagnostics.map(item => item.code), ["QX3001", "QX3003"]);
});

test("enforces assignment type stability", () => {
  const result = check(['DATA.CREATE(value, 1)', 'DATA.SET(value, "text")'].join("\n"));
  assert.equal(result.diagnostics[0].code, "QX3022");
});

test("infers arithmetic, comparison, logic, and DATA.COUNT expression types", () => {
  const result = check([
    "DATA.CREATE(values, [1, 2])",
    "DATA.CREATE(total, DATA.COUNT(values) + 1)",
    "DATA.CREATE(ready, total >= 2 AND TRUE)"
  ].join("\n"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.symbols.map(item => item.type), ["LIST", "NUM", "BOOL"]);
});

test("rejects invalid operators and non-BOOL conditions", () => {
  const result = check([
    'DATA.CREATE(bad, 1 + "x")',
    "IF (1)\nEND",
    "DATA.CREATE(flag, TRUE AND 2)"
  ].join("\n"));
  assert.equal(result.valid, false);
  assert.deepEqual(result.diagnostics.map(item => item.code), ["QX3007", "QX3026", "QX3008"]);
});

test("validates CALCULATE and COMPARE target and expression types", () => {
  const result = check([
    "DATA.CREATE(total, 0)",
    "DATA.CREATE(ready, FALSE)",
    "PROCESS.CALCULATE(total, 2 + 3)",
    "PROCESS.COMPARE(ready, total > 3)"
  ].join("\n"));
  assert.equal(result.valid, true);
});

test("rejects unknown commands in expression position and does not invent return contracts", () => {
  const result = check("DATA.CREATE(value, UI.SHOW(1))");
  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].code, "QX3045");
});


test("validates UI.SHOW and UI.TEXT statement contracts", () => {
  const result = check([
    'UI.TEXT("Hello from QX")',
    "DATA.CREATE(items, [1, 2])",
    "UI.SHOW(items)",
    "UI.SHOW(TRUE)",
    "UI.SHOW(NULL)"
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));

  const badText = check("UI.TEXT(42)");
  assert.ok(badText.diagnostics.some(item => item.code === "QX3047"));
  const badArity = check('UI.SHOW("one", "two")');
  assert.ok(badArity.diagnostics.some(item => item.code === "QX3046"));
  const expression = check('DATA.CREATE(value, UI.TEXT("not a value"))');
  assert.ok(expression.diagnostics.some(item => item.code === "QX3045"));
});

test("does not cascade type diagnostics after an earlier ERROR", () => {
  const result = check([
    "DATA.CREATE(value, missing)",
    "DATA.SET(value, 1)",
    "IF (anotherMissing)",
    "END"
  ].join("\n"));
  assert.deepEqual(result.diagnostics.map(item => item.code), ["QX3003", "QX3003"]);
});

test("returns source locations in semantic diagnostics", () => {
  const result = check("\nDATA.CREATE(value, NULL)");
  assert.deepEqual(result.diagnostics[0].location, { line: 2, column: 20, offset: 20 });
});


test("infers parameter and return types from a function body without call sites", () => {
  const result = check("FUNCTION addOne(value)\n RETURN value + 1\nEND");
  assert.equal(result.valid, true);
  assert.deepEqual(result.functions[0], {
    name: "addOne", parameters: [{ name: "value", type: "NUM" }], returnType: "NUM", kind: "function"
  });
});

test("infers unused parameters from call sites, but rejects unresolved unused parameters", () => {
  const inferred = check("FUNCTION keep(value)\n RETURN 1\nEND\nDATA.CREATE(result, keep(\"x\"))");
  assert.equal(inferred.valid, true);
  assert.equal(inferred.functions[0].parameters[0].type, "TXT");
  const unresolved = check("FUNCTION keep(value)\n RETURN 1\nEND");
  assert.equal(unresolved.valid, false);
  assert.ok(unresolved.diagnostics.some(item => item.code === "QX3036"));
});

test("analyzes uncalled function bodies and rejects unknown types", () => {
  const result = check("FUNCTION unused(value)\n RETURN value\nEND");
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3036"));
});

test("infers forward and nested function calls", () => {
  const result = check([
    "FUNCTION outer(value)",
    " RETURN inner(value)",
    "END",
    "FUNCTION inner(item)",
    " RETURN item * 2",
    "END",
    "DATA.CREATE(answer, outer(3))"
  ].join("\n"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.functions.map(fn => fn.returnType), ["NUM", "NUM"]);
});

test("infers recursive function parameter and return types", () => {
  const result = check([
    "FUNCTION factorial(n)",
    " IF (n <= 1)",
    "  RETURN 1",
    " ELSE",
    "  RETURN n * factorial(n - 1)",
    " END",
    "END",
    "DATA.CREATE(answer, factorial(5))"
  ].join("\n"));
  assert.equal(result.valid, true);
  assert.equal(result.functions[0].returnType, "NUM");
  assert.equal(result.functions[0].parameters[0].type, "NUM");
});

test("requires compatible return types on every path and rejects fallthrough paths", () => {
  const mixed = check("FUNCTION choose(flag)\n IF (flag)\n RETURN 1\n ELSE\n RETURN \"x\"\n END\nEND");
  assert.equal(mixed.valid, false);
  assert.ok(mixed.diagnostics.some(item => item.code === "QX3038"));
  const partial = check("FUNCTION maybe(flag)\n IF (flag)\n RETURN 1\n END\nEND");
  assert.equal(partial.valid, false);
  assert.ok(partial.diagnostics.some(item => item.code === "QX3032"));
});

test("recognizes procedures without RETURN and prevents using them as values", () => {
  const procedure = check("FUNCTION log(value)\n\nEND\nlog(1)");
  assert.equal(procedure.valid, true);
  assert.equal(procedure.functions[0].kind, "procedure");
  const asValue = check("FUNCTION log(value)\n\nEND\nDATA.CREATE(result, log(1))");
  assert.equal(asValue.valid, false);
  assert.ok(asValue.diagnostics.some(item => item.code === "QX3018"));
});

test("defers geometric DATA parameter types until function call-site constraints resolve", () => {
  const result = check([
    "FUNCTION calculate(seed)",
    "◉(localValue, seed)",
    "◍(localValue, ◌(localValue) * 2)",
    "RETURN ◌(localValue)",
    "END",
    "◉(result, calculate(6))"
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.equal(result.functions[0].parameters[0].type, "NUM");
  assert.equal(result.functions[0].returnType, "NUM");
  assert.equal(result.symbols.find(item => item.name === "result").type, "NUM");
});

test("rejects unresolved FETCH-derived local parameter types without a call site", () => {
  const result = check([
    "FUNCTION readValue(value)",
    " ◉(localValue, value)",
    " RETURN ◌(localValue)",
    "END"
  ].join("\n"));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3036"));
});

test("infers types through DATA.COUNT and PROCESS commands inside functions", () => {
  const result = check([
    "FUNCTION countItems(items)",
    " DATA.CREATE(total, DATA.COUNT(items))",
    " DATA.CREATE(ready, FALSE)",
    " PROCESS.CALCULATE(total, total + 1)",
    " PROCESS.COMPARE(ready, total > 0)",
    " RETURN total",
    "END"
  ].join("\n"));
  assert.equal(result.valid, true);
  assert.equal(result.functions[0].parameters[0].type, "LIST");
  assert.equal(result.functions[0].returnType, "NUM");
});

test("all PROCESS commands reject module-global writes from functions", () => {
  for (const command of [
    "PROCESS.ADD(total, 1)",
    "PROCESS.CALCULATE(total, 2)",
    "PROCESS.COMPARE(flag, TRUE)"
  ]) {
    const source = [
      "DATA.CREATE(total, 0)",
      "DATA.CREATE(flag, FALSE)",
      "FUNCTION update()",
      command,
      "END"
    ].join("\n");
    const result = check(source);
    assert.equal(result.valid, false, command);
    assert.ok(result.diagnostics.some(item => item.code === "QX3020"), command);
  }
});

test("allows PROCESS commands on local variables inside functions", () => {
  const result = check([
    "FUNCTION update(value)",
    "DATA.CREATE(localNumber, value)",
    "DATA.CREATE(localFlag, FALSE)",
    "PROCESS.ADD(localNumber, 1)",
    "PROCESS.CALCULATE(localNumber, localNumber + 1)",
    "PROCESS.COMPARE(localFlag, localNumber > 0)",
    "RETURN localNumber",
    "END"
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
});

test("rejects incompatible call arguments and return types", () => {
  const result = check("FUNCTION add(value)\n RETURN value + 1\nEND\nDATA.CREATE(answer, add(\"x\"))");
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3007" || item.code === "QX3037"));
});

test("rejects procedure calls embedded in value expressions", () => {
  const result = check("FUNCTION log(value)\n\nEND\nDATA.CREATE(answer, log(1) + 2)");
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3039"));
});

test("rejects NULL return values as non-inferable function results", () => {
  const result = check("FUNCTION missing()\n RETURN NULL\nEND");
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3038"));
});

test("rejects procedure calls in value positions even through lists and forward returns", () => {
  const listValue = check([
    "DATA.CREATE(items, [log()])",
    "FUNCTION log()",
    ' UI.SHOW("x")',
    "END"
  ].join("\n"));
  assert.equal(listValue.valid, false);
  assert.ok(listValue.diagnostics.some(item => item.code === "QX3039"));

  const returnedProcedure = check([
    "FUNCTION outer()",
    " RETURN log()",
    "END",
    "FUNCTION log()",
    ' UI.SHOW("x")',
    "END"
  ].join("\n"));
  assert.equal(returnedProcedure.valid, false);
  assert.ok(returnedProcedure.diagnostics.some(item => item.code === "QX3039"));
  assert.ok(returnedProcedure.diagnostics.some(item => item.code === "QX3038"));
});


test("validates DATA.ADD and DATA.REMOVE expression contracts", () => {
  const valid = check([
    "DATA.CREATE(items, [1, 2])",
    "DATA.CREATE(added, DATA.ADD(items, NULL))",
    "DATA.CREATE(removed, DATA.REMOVE(added, 0))"
  ].join("\n"));
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));
  assert.deepEqual(valid.symbols.map(item => item.type), ["LIST", "LIST", "LIST"]);

  const badList = check("DATA.CREATE(items, 1)\nDATA.CREATE(result, DATA.ADD(items, 2))");
  assert.ok(badList.diagnostics.some(item => item.code === "QX3042"));
  const badIndex = check("DATA.CREATE(items, [1])\nDATA.CREATE(result, DATA.REMOVE(items, TRUE))");
  assert.ok(badIndex.diagnostics.some(item => item.code === "QX3043"));
  const wrongArity = check("DATA.CREATE(items, [])\nDATA.CREATE(result, DATA.ADD(items))");
  assert.ok(wrongArity.diagnostics.some(item => item.code === "QX3041"));
});

test("requires DATA.SET_GLOBAL to be inside a function", () => {
  const result = check("DATA.CREATE(value, 1)\nDATA.SET_GLOBAL(value, 2)");
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3021"));
});

test("validates PROCESS.ADD as a numeric increment of an existing NUM variable", () => {
  const valid = check("DATA.CREATE(count, 0)\nPROCESS.ADD(count, 1.5)");
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));
  assert.equal(valid.symbols[0].type, "NUM");

  const badTarget = check('DATA.CREATE(count, "0")\nPROCESS.ADD(count, 1)');
  assert.ok(badTarget.diagnostics.some(item => item.code === "QX3024"));
  const badAmount = check("DATA.CREATE(count, 0)\nPROCESS.ADD(count, TRUE)");
  assert.ok(badAmount.diagnostics.some(item => item.code === "QX3025"));
});

test("PROCESS.ADD does not bypass the explicit global-write rule inside functions", () => {
  const result = check([
    "DATA.CREATE(count, 0)",
    "FUNCTION increment()",
    "PROCESS.ADD(count, 1)",
    "END"
  ].join("\n"));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3020"));
});

test("accepts INTEGRATION.REQUEST as a TXT-valued expression", () => {
  const result = check('DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{\\\"id\\\":1}"))');
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.equal(result.symbols.find(item => item.name === "response").type, "TXT");
});

test("rejects malformed INTEGRATION.REQUEST arguments and statement use", () => {
  const wrongArity = check('DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup"))');
  assert.ok(wrongArity.diagnostics.some(item => item.code === "QX3050"));
  const wrongType = check('DATA.CREATE(response, INTEGRATION.REQUEST("demo", 7, "{}"))');
  assert.ok(wrongType.diagnostics.some(item => item.code === "QX3051"));
  const statement = check('INTEGRATION.REQUEST("demo", "lookup", "{}")');
  assert.ok(statement.diagnostics.some(item => item.code === "QX3052"));
});


test("validates UI statement arguments against their registered parameter types", () => {
  const showList = check("DATA.CREATE(items, [1])\nUI.SHOW(items)");
  assert.equal(showList.valid, true, JSON.stringify(showList.diagnostics));

  const wrongTextType = check("UI.TEXT(42)");
  assert.ok(wrongTextType.diagnostics.some(item => item.code === "QX3047"));

  const wrongTreeType = check("UI.TREE(42)");
  assert.ok(wrongTreeType.diagnostics.some(item => item.code === "QX3060"));

  const wrongArity = check('UI.TREE("{}", "{}")');
  assert.ok(wrongArity.diagnostics.some(item => item.code === "QX3046"));
});

test("validates DATA.COUNT statement arity and registered LIST parameter type", () => {
  const valid = check("DATA.CREATE(items, [1])\nDATA.COUNT(items)");
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));

  const wrongType = check("DATA.COUNT(1)");
  assert.ok(wrongType.diagnostics.some(item => item.code === "QX3014"));

  const wrongArity = check("DATA.COUNT()");
  assert.ok(wrongArity.diagnostics.some(item => item.code === "QX3013"));
});


test("derives DATA.CREATE and DATA.SET arity and value constraints from registry signatures", () => {
  const valid = check([
    'DATA.CREATE(title, "QX")',
    'DATA.SET(title, title + " Studio")',
    "DATA.CREATE(items, [1, TRUE])",
    "DATA.SET(items, [2, FALSE])"
  ].join("\n"));
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));

  const wrongCreateArity = check("DATA.CREATE(value)");
  assert.ok(wrongCreateArity.diagnostics.some(item => item.code === "QX3017"));
  const wrongCreateType = check("DATA.CREATE(value, NULL)");
  assert.ok(wrongCreateType.diagnostics.some(item => item.code === "QX3018"));
  const wrongSetArity = check("DATA.CREATE(value, 1)\nDATA.SET(value)");
  assert.ok(wrongSetArity.diagnostics.some(item => item.code === "QX3019"));
  const wrongSetType = check('DATA.CREATE(value, 1)\nDATA.SET(value, "text")');
  assert.ok(wrongSetType.diagnostics.some(item => item.code === "QX3022"));
});

test("enforces DATA.SET_GLOBAL registry scope and target-storage constraints", () => {
  const valid = check([
    "DATA.CREATE(value, 1)",
    "FUNCTION update()",
    "DATA.SET_GLOBAL(value, 2)",
    "END"
  ].join("\n"));
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));

  const outsideFunction = check("DATA.CREATE(value, 1)\nDATA.SET_GLOBAL(value, 2)");
  assert.ok(outsideFunction.diagnostics.some(item => item.code === "QX3021"));
  const localTarget = check([
    "FUNCTION update()",
    "DATA.CREATE(value, 1)",
    "DATA.SET_GLOBAL(value, 2)",
    "END"
  ].join("\n"));
  assert.ok(localTarget.diagnostics.some(item => item.code === "QX3021"));
});

test("accepts VALUE as an immutable binding and rejects STORE reassignment", () => {
  const valid = check("⊙(fixed, 7)");
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));
  const invalid = check("⊙(fixed, 7)\n◍(fixed, 8)");
  assert.equal(invalid.valid, false);
  assert.ok(invalid.diagnostics.some(item => item.code === "QX3028"));
});

test("rejects command-based mutation of immutable VALUE bindings", () => {
  for (const source of [
    "⊙(fixed, 7)\nDATA.SET(fixed, 8)",
    "⊙(fixed, 7)\nPROCESS.CALCULATE(fixed, 8)",
    "⊙(fixed, 7)\nPROCESS.ADD(fixed, 1)",
    "⊙(flag, TRUE)\nPROCESS.COMPARE(flag, FALSE)"
  ]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
    assert.ok(result.diagnostics.some(item => item.code === "QX3028"), source);
  }
});

test("accepts immutable RECORD declarations with unique typed fields", () => {
  const result = check([
    '⊚(profile, { name: "Ali", age: 53, active: TRUE, tags: ["qx", "engine"], nested: { city: "Tartous" } })',
    'FUNCTION echo(value)\nRETURN value\nEND',
    'echo(◌(profile))'
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.symbols.map(item => [item.name, item.type, item.kind]), [
    ["profile", "RECORD", "record"],
  ]);
});

test("rejects duplicate RECORD fields and NULL field values", () => {
  for (const source of [
    '⊚(profile, { name: "Ali", name: "Other" })',
    '⊚(profile, { name: NULL })'
  ]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
    assert.ok(result.diagnostics.some(item => item.code === "QX3028"), source);
    assert.equal(result.symbols.some(item => item.name === "profile"), false);
  }
});

test("keeps RECORD declarations immutable and FETCH expression-only", () => {
  const result = check([
    '⊚(profile, { name: "Ali" })',
    "FUNCTION echo(value)",
    "RETURN value",
    "END",
    'echo(⧬(profile))',
    '◍(profile, { name: "Other" })'
  ].join("\n"));
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3028"));
});

test("keeps RECORD literals out of DATA VALUE and equality contracts", () => {
  for (const source of [
    'DATA.CREATE(profile, { name: "Ali" })',
    '◉(profile, { name: "Ali" })',
    '⊙(profile, { name: "Ali" })',
    '⊚(profile, { name: "Ali" })\nDATA.CREATE(equal, profile == profile)'
  ]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
  }
});

test("accepts the approved static SCREEN, PANEL, and BLOCK hierarchy", () => {
  const result = check([
    '◉(title, "Dynamic heading")',
    "△() {",
    "  ▱(main) {",
    "    ▰(heading, ◌(title))",
    "    ▱(details) {",
    '      ▰(description, "Static text")',
    "    }",
    "  }",
    "}"
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
});

test("rejects duplicate UI ids, invalid nesting, and deferred Group 3 symbols", () => {
  const cases = [
    '△() { ▱(same) { ▰(same, "x") } }',
    ["△() {", '  ▰(text, "x")', "  ▱(text) {}", "}"].join("\n"),
    '△() { ◫(window) {} }',
    '△() { ⌑(button) {} }',
    '△() { ▤(layout) {} }',
    "▱(outside) {}",
    "△() { ▱(معرف) {} }",
    ["IF(TRUE)", "△() { ▱(inside) {} }", "END"].join("\n")
  ];
  for (const source of cases) {
    const result = check(source);
    assert.equal(result.valid, false, source);
    assert.ok(result.diagnostics.some(item => ["QX3070", "QX3071", "QX3073", "QX3074"].includes(item.code)), source);
  }
});

test("accepts COMPUTE as a pure NUM expression and rejects invalid usage", () => {
  const valid = check("DATA.CREATE(total, ⧬(4 + 5))");
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));
  const invalidSources = [
    'DATA.CREATE(total, ⧬("nine"))',
    "DATA.CREATE(total, ⧬())",
    "DATA.CREATE(total, ⧬(1, 2))",
    "⧬(1 + 2)"
  ];
  for (const source of invalidSources) {
    const result = check(source);
    assert.equal(result.valid, false, source);
  }
});

test("accepts only explicit supported primitive TRANSFORM conversions", () => {
  for (const source of [
    'DATA.CREATE(text, ⧭(42, "TXT"))',
    'DATA.CREATE(text, ⧭(TRUE, "TXT"))',
    'DATA.CREATE(number, ⧭("42.5", "NUM"))',
    'DATA.CREATE(flag, ⧭("FALSE", "BOOL"))',
    'DATA.CREATE(text, ⧭("already text", "TXT"))'
  ]) {
    const result = check(source);
    assert.equal(result.valid, true, source + ": " + JSON.stringify(result.diagnostics));
  }
  for (const source of [
    'DATA.CREATE(value, ⧭(42, "BOOL"))',
    'DATA.CREATE(value, ⧭(TRUE, "NUM"))',
    'DATA.CREATE(value, ⧭([1, 2], "TXT"))',
    'DATA.CREATE(value, ⧭({ name: "x" }, "TXT"))',
    'DATA.CREATE(value, ⧭("x", "LIST"))',
    'DATA.CREATE(value, ⧭(42))',
    'DATA.CREATE(value, ⧭(42, "TXT", "NUM"))'
  ]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
  }
});


test("accepts EXECUTE only for approved synchronous registered statement commands", () => {
  const result = check([
    '⟁("DATA.CREATE", total, 2)',
    '⟁("PROCESS.ADD", total, 3)',
    '⟁("UI.SHOW", total)'
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.symbols.map(item => item.name), ["total"]);
});

test("rejects malformed, noncanonical, disabled, asynchronous, and expression-only EXECUTE targets", () => {
  for (const source of [
    '⟁(command, 1)',
    '⟁("data.create", total, 1)',
    '⟁("QX.RUN", "program")',
    '⟁("INTEGRATION.REQUEST", "demo", "lookup", "{}")',
    '⟁("DATA.ADD", [1], 2)',
    '⟁("UNKNOWN.COMMAND", 1)',
    '⟁("البيانات.إنشاء", total, 1)',
    '⟁("DATA.CREATE")',
    '⟁("UI.TEXT", 42)',
    'DATA.CREATE(value, ⟁("UI.SHOW", "text"))',
    '⟁("UI.SHOW", "text") { UI.TEXT("body") }'
  ]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
  }
});


test("PROCESS executes its body sequentially in the current semantic scope", () => {
  const result = check([
    "⧫() {",
    "  DATA.CREATE(total, 2)",
    "  PROCESS.ADD(total, 3)",
    "}",
    "PROCESS.CALCULATE(total, total * 2)"
  ].join("\n"));
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.symbols.map(item => item.name), ["total"]);
  assert.equal(result.symbols[0].type, "NUM");
});

test("rejects PROCESS arguments and missing bodies", () => {
  for (const source of ["⧫(1) { }", "⧫()"]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
    assert.ok(result.diagnostics.some(item => ["QX3083", "QX3084"].includes(item.code)), JSON.stringify(result.diagnostics));
  }
});


test("rejects PROCESS when used as an expression", () => {
  const result = check("DATA.CREATE(value, ⧫())");
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some(item => item.code === "QX3028"));
});


test("accepts only registered synchronous ACTION calls with valid signatures", () => {
  assert.equal(check('⧮("UI.DISPLAY", "hello")').valid, true);
  for (const source of [
    '⧮("UI.UNKNOWN", "hello")',
    '⧮("UI.DISPLAY")',
    '⧮("UI.DISPLAY", 1, 2)',
    '⧮("UI.DISPLAY", {value: 1})'
  ]) assert.equal(check(source).valid, false, source);
});


test("FINISH is statement-only, requires a PROCESS context, and accepts no arguments or body", () => {
  const valid = check(["⧫() {", "  ⧯()", "}"].join("\n"));
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));
  for (const source of ["⧯()", "⧫() { ⧯(1) }", "⧫() { ⧯() { UI.SHOW(1) } }", "DATA.CREATE(value, ⧯())"]) {
    const result = check(source);
    assert.equal(result.valid, false, source);
  }
  assert.ok(check("⧯()").diagnostics.some(item => item.code === "QX3092"));
  assert.ok(check("⧫() { ⧯(1) }").diagnostics.some(item => item.code === "QX3090"));
});

test("validates geometric IF, ELSE_IF, ELSE chains and comparison contracts", () => {
  const valid = check([
    "DATA.CREATE(status, 2)",
    "DATA.CREATE(selected, FALSE)",
    "⟡(⟤(status, 1)) {",
    "  DATA.SET(selected, FALSE)",
    "}",
    "⟣(⟤(status, 2)) {",
    "  DATA.SET(selected, TRUE)",
    "}",
    "⟢() {",
    "  DATA.SET(selected, FALSE)",
    "}"
  ].join("\n"));
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));

  const badCondition = check("⟡(1) {\n  UI.SHOW(TRUE)\n}");
  assert.ok(badCondition.diagnostics.some(item => item.code === "QX3026"));

  const badListEquality = check("DATA.CREATE(flag, ⟤([1], [1]))");
  assert.ok(badListEquality.diagnostics.some(item => item.code === "QX3009"));

  const detachedElseIf = check("⟣(TRUE) {\n  UI.SHOW(TRUE)\n}");
  assert.ok(detachedElseIf.diagnostics.some(item => item.code === "QX3102"));

  const missingBody = check("⟡(TRUE)");
  assert.ok(missingBody.diagnostics.some(item => item.code === "QX3101"));

  const badElseArguments = check("⟡(TRUE) {\n  UI.SHOW(TRUE)\n}\n⟢(FALSE) {\n  UI.SHOW(FALSE)\n}");
  assert.ok(badElseArguments.diagnostics.some(item => item.code === "QX3103"));
});

test("rejects detached ELSE, malformed comparison arity, and incompatible ordered operands", () => {
  const detachedElse = check("⟢() {\n  UI.SHOW(TRUE)\n}");
  assert.ok(detachedElse.diagnostics.some(item => item.code === "QX3106"));

  const malformedEquality = check("DATA.CREATE(flag, ⟤(1))");
  assert.ok(malformedEquality.diagnostics.some(item => item.code === "QX3105"));

  const incompatibleOrder = check('DATA.CREATE(flag, ⟥(1, "2"))');
  assert.ok(incompatibleOrder.diagnostics.some(item => item.code === "QX3010"));
});


test("validates Group 11 diagnostic statements and exception recovery structure", () => {
  const valid = check([
    '⚠("warning")',
    '⛒("debug")',
    '⛕("event", {count: 3, active: TRUE, note: "ok"})',
    '⛔("E_SAMPLE", "recoverable")',
    "⛓️‍💥() {",
    '  ⛔("E_INNER", "handled")',
    "  ⛑(error) {",
    '    ⛕("handled", {code: "E_INNER"})',
    "  }",
    "}"
  ].join("\n"));
  assert.equal(valid.valid, true, JSON.stringify(valid.diagnostics));
});

test("rejects malformed Group 11 arguments and detached RECOVER clauses", () => {
  const badWarning = check('⚠(1)');
  assert.ok(badWarning.diagnostics.some(item => item.code === "QX3220"));
  const detached = check('⛑(error) {\n  UI.SHOW(TRUE)\n}');
  assert.ok(detached.diagnostics.some(item => item.code === "QX3236"));
  const misplaced = check([
    "⛓️‍💥() {",
    "  ⛑(error) {",
    "    UI.SHOW(TRUE)",
    "  }",
    "  UI.SHOW(FALSE)",
    "}"
  ].join("\n"));
  assert.ok(misplaced.diagnostics.some(item => item.code === "QX3232"));
});


test("requires exactly one final RECOVER clause and protects its error binding", () => {
  const missing = check('⛓️‍💥() {\n  UI.SHOW("protected")\n}');
  assert.ok(missing.diagnostics.some(item => item.code === "QX3231"));
  const duplicate = check([
    "⛓️‍💥() {",
    "  ⛑(first) {",
    '    UI.SHOW("first")',
    "  }",
    "  ⛑(second) {",
    '    UI.SHOW("second")',
    "  }",
    "}"
  ].join("\n"));
  assert.ok(duplicate.diagnostics.some(item => item.code === "QX3231"));
});
