import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { analyze, buildWebProject, createQIRRuntime, lowerToQIR, parse, parseQIR, serializeQIR, validateQIR } from "../src/index.js";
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
  const body = analyze(parse("⌰(UserCreated, handleUser) {}"));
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

test("lowers EVENT and TRIGGER into validated QIR 2.4 metadata", () => {
  const ast = parse(validSource);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  const qir = lowerToQIR(ast, semantic);
  assert.equal(qir.version, "2.4");
  assert.deepEqual(qir.event_metadata_v1, [{
    id: "event_0",
    name: "UserCreated",
    payload: [{ name: "id", type: "NUM" }, { name: "name", type: "TXT" }]
  }]);
  assert.deepEqual(qir.trigger_metadata_v1, [{
    event_id: "event_0",
    handler_function_id: "fn_1"
  }]);
  assert.deepEqual(validateQIR(qir), []);
});

test("EVENT-only source lowers to QIR 2.4 without an implicit TRIGGER", () => {
  const ast = parse('⌯(Heartbeat, {})');
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  const qir = lowerToQIR(ast, semantic);
  assert.equal(qir.version, "2.4");
  assert.deepEqual(qir.event_metadata_v1.map(event => event.name), ["Heartbeat"]);
  assert.deepEqual(qir.trigger_metadata_v1, []);
  const runtime = createQIRRuntime(qir);
  runtime.runSync();
  assert.throws(() => runtime.dispatchEvent("Heartbeat", {}),
    error => error.code === "QX_VM_EVENT_UNBOUND");
});

test("QIR 2.4 EVENT/TRIGGER metadata round-trips deterministically", () => {
  const ast = parse(validSource);
  const qir = lowerToQIR(ast, analyze(ast));
  const serialized = serializeQIR(qir);
  assert.equal(serializeQIR(parseQIR(serialized)), serialized);
});

test("QIR validator rejects duplicate handler parameter names", () => {
  const ast = parse(validSource);
  const qir = lowerToQIR(ast, analyze(ast));
  const malformed = structuredClone(qir);
  malformed.functions[0].parameters[1].name = malformed.functions[0].parameters[0].name;
  assert.ok(validateQIR(malformed).some(item => item.code === "QIR_E_EVENT_TRIGGER_SCHEMA"));
});

test("QIR 2.4 rejects NULL payload fields and asynchronous host operations in handlers", () => {
  const ast = parse(validSource);
  const qir = lowerToQIR(ast, analyze(ast));
  const nullPayload = structuredClone(qir);
  nullPayload.event_metadata_v1[0].payload[0].type = "NULL";
  assert.ok(validateQIR(nullPayload).some(item => item.code === "QIR_E_EVENT_TRIGGER_SCHEMA"));
  const asyncHandler = structuredClone(qir);
  asyncHandler.functions[0].blocks[0].instructions.unshift({
    id: "inst_async_probe",
    opcode: "IO_CALL",
    operands: { operation: "INPUT" },
    source: { line: 1, column: 1, offset: 0 }
  });
  assert.ok(validateQIR(asyncHandler).some(item => item.code === "QIR_E_EVENT_TRIGGER_SCHEMA"));
});

test("VM runtime dispatches only exact EVENT payloads through the bound handler", () => {
  const ast = parse(validSource);
  const qir = lowerToQIR(ast, analyze(ast));
  const runtime = createQIRRuntime(qir);
  const before = runtime.runSync();
  const after = runtime.dispatchEvent("UserCreated", { name: "Ali", id: 73 });
  assert.ok(after.instructionCount > before.instructionCount);
  assert.throws(() => runtime.dispatchEvent("Missing", { id: 73, name: "Ali" }),
    error => error.code === "QX_VM_UNKNOWN_EVENT");
  assert.throws(() => runtime.dispatchEvent("UserCreated", { id: "73", name: "Ali" }),
    error => error.code === "QX_VM_EVENT_PAYLOAD");
  assert.throws(() => runtime.dispatchEvent("UserCreated", { id: 73 }),
    error => error.code === "QX_VM_EVENT_PAYLOAD");
  assert.throws(() => runtime.dispatchEvent("UserCreated", { id: 73, name: "Ali", extra: true }),
    error => error.code === "QX_VM_EVENT_PAYLOAD");
  const inherited = Object.assign(Object.create({ extra: true }), { id: 73, name: "Ali" });
  assert.throws(() => runtime.dispatchEvent("UserCreated", inherited),
    error => error.code === "QX_VM_EVENT_PAYLOAD");
});

test("VM TRIGGER handler calls share the configured call-depth budget", () => {
  const source = [
    '⌯(Ready, {})',
    '⌮(helper, {}, "BOOL") {',
    '  ⤷(TRUE)',
    '}',
    '⌮(handler, {}, "BOOL") {',
    '  ⤷(⌘(helper))',
    '}',
    '⌰(Ready, handler)'
  ].join("\n");
  const ast = parse(source);
  const qir = lowerToQIR(ast, analyze(ast));
  const runtime = createQIRRuntime(qir, { limits: { maxCallDepth: 1 } });
  runtime.runSync();
  assert.throws(() => runtime.dispatchEvent("Ready", {}),
    error => error.code === "QX_VM_CALL_DEPTH_LIMIT");
});

test("VM rejects cyclic nested EVENT RECORD payloads within the dispatch boundary", () => {
  const source = [
    '⌯(UserCreated, {details: "RECORD"})',
    '⌮(handleUser, {details: "RECORD"}, "BOOL") {',
    '  ⤷(TRUE)',
    '}',
    '⌰(UserCreated, handleUser)'
  ].join("\n");
  const qir = lowerToQIR(parse(source), analyze(parse(source)));
  const runtime = createQIRRuntime(qir);
  runtime.runSync();
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => runtime.dispatchEvent("UserCreated", { details: cyclic }),
    error => error.code === "QX_VM_EVENT_PAYLOAD");
});

test("Web build exposes only an explicit host dispatch API for QIR 2.4", () => {
  const assets = buildWebProject(validSource);
  assert.equal(assets.metadata.qirVersion, "2.4");
  assert.match(assets.files["app.js"], /host\.qxRuntime/);
  assert.match(assets.files["app.js"], /dispatchEvent/);
  assert.match(assets.files["app.js"], /dispatchDepth>=LIMITS\.maxCallDepth/);
  assert.equal((assets.files["app.js"].match(/addEventListener/g) || []).length, 1);
  assert.ok(assets.files["app.js"].includes('runButton.addEventListener("click",run)'));
  assert.doesNotMatch(assets.files["app.js"], /setTimeout|setInterval|new EventSource|new WebSocket/);
});

test("Web TRIGGER host dispatch works without a window global", () => {
  const assets = buildWebProject(validSource);
  const makeNode = () => ({
    children: [], textContent: "", className: "",
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; }
  });
  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()],
    ["qx-inputs", makeNode()]
  ]);
  const document = {
    getElementById: id => nodes.get(id) ?? null,
    createElement: () => makeNode()
  };
  const context = vm.createContext({ document });
  vm.runInContext(assets.files["app.js"], context);
  assert.equal(typeof context.qxRuntime?.dispatchEvent, "function");
  const payload = vm.runInContext('({ id: 73, name: "Ali" })', context);
  assert.doesNotThrow(() => context.qxRuntime.dispatchEvent("UserCreated", payload));
});

test("QIR 2.4 rejects malformed or unversioned EVENT/TRIGGER metadata", () => {
  const qir = lowerToQIR(parse(validSource), analyze(parse(validSource)));
  const malformed = structuredClone(qir);
  malformed.trigger_metadata_v1[0].event_id = "missing";
  assert.ok(validateQIR(malformed).some(item => item.code === "QIR_E_EVENT_TRIGGER_SCHEMA"));
  const unversioned = structuredClone(qir);
  delete unversioned.event_metadata_v1;
  delete unversioned.trigger_metadata_v1;
  unversioned.event_metadata = [];
  assert.ok(validateQIR(unversioned).some(item => item.code === "QIR_E_TRIGGER_VERSION_GATE"));
});
