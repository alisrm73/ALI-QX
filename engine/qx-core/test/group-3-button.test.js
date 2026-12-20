import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  analyze,
  buildWebProject,
  createDefaultUILock,
  createQIRRuntime,
  lowerToQIR,
  parse,
  validateQIR,
  validateUIComponentTree
} from "../src/index.js";

const source = [
  "⌯(SaveClicked, {})",
  '⌮(handleSave, {}, "BOOL") {',
  "  ⤷(TRUE)",
  "}",
  "⌰(SaveClicked, handleSave)",
  "△() {",
  '  ⌑(saveButton, "Save", SaveClicked)',
  "}"
].join("\n");

function compile(input = source) {
  const ast = parse(input);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  const qir = lowerToQIR(ast, semantic);
  assert.deepEqual(validateQIR(qir), []);
  return qir;
}

test("BUTTON preserves its geometric glyph and validates a same-module empty EVENT/TRIGGER", () => {
  const ast = parse(source);
  const button = ast.body.find(node => node.symbol === "SCREEN").body[0];
  assert.equal(button.symbol, "BUTTON");
  assert.equal(button.glyph, "⌑");
  assert.equal(analyze(ast).valid, true);
});

test("BUTTON lowers to a pinned UI.BUTTON node and dispatches its QX trigger", () => {
  const qir = compile();
  assert.equal(qir.version, "2.4");
  const runtime = createQIRRuntime(qir, { uiLock: createDefaultUILock() });
  const before = runtime.runSync();
  assert.equal(before.outputs[0].tree.children[0].type, "UI.BUTTON");
  assert.deepEqual(before.outputs[0].tree.children[0].props, {
    label: "Save",
    eventName: "SaveClicked"
  });
  const after = runtime.dispatchEvent("SaveClicked", {});
  assert.ok(after.instructionCount > before.instructionCount);
});

test("QIR rejects BUTTON references without a matching empty EVENT/TRIGGER pair", () => {
  const qir = compile();
  const malformed = structuredClone(qir);
  malformed.trigger_metadata_v1 = [];
  assert.ok(validateQIR(malformed).some(item => item.code === "QIR_E_UI_BUTTON_EVENT"));
});

test("UI lock 1.3.0 validates Button labels and exact event-name properties", () => {
  const lock = createDefaultUILock();
  const valid = validateUIComponentTree({
    schema: "QX.UI.TREE",
    version: "1.0",
    children: [{
      kind: "component",
      id: "saveButton",
      type: "UI.BUTTON",
      version: "1.0.0",
      props: { label: "Save", eventName: "SaveClicked" },
      children: []
    }]
  }, lock);
  assert.equal(valid.children[0].props.label, "Save");
  assert.equal(lock.components.find(item => item.type === "UI.BUTTON").registryRelease, "ui-registry-1.3.0");
  assert.throws(() => validateUIComponentTree({
    schema: "QX.UI.TREE", version: "1.0",
    children: [{
      kind: "component", id: "badButton", type: "UI.BUTTON", version: "1.0.0",
      props: { label: "", eventName: "SaveClicked" }, children: []
    }]
  }, lock), { code: "QX_UI_PROP_INVALID" });
});

test("Web renderer dispatches BUTTON events only after an explicit user click", () => {
  const project = buildWebProject(source, { uiLock: createDefaultUILock() });
  const app = project.files["app.js"];
  assert.match(app, /qx-ui-button/);
  assert.match(app, /element\.type="button"/);
  assert.match(app, /element\.textContent=node\.props\.label/);
  assert.match(app, /dispatchEvent\(node\.props\.eventName,\{\}\)/);

  const makeNode = () => ({
    children: [], listeners: {}, textContent: "", className: "",
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; },
    addEventListener(name, callback) { this.listeners[name] = callback; }
  });
  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()],
    ["qx-inputs", makeNode()]
  ]);
  const document = {
    getElementById: id => nodes.get(id) ?? null,
    createElement: () => makeNode(),
    createTextNode: value => ({ kind: "text", textContent: value })
  };
  const context = vm.createContext({ document, TextEncoder });
  vm.runInContext(app, context);

  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const button = nodes.get("qx-output").children.find(node => node.className === "qx-ui-button");
  assert.ok(button, "the native QX button should be rendered");
  assert.equal(typeof button.listeners.click, "function");
  button.listeners.click();
  assert.equal(nodes.get("qx-status").textContent, "Event SaveClicked completed");
});

test("BUTTON rejects missing, unbound, payload-bearing, and non-module events", () => {
  const missingEvent = source.replace('⌑(saveButton, "Save", SaveClicked)', '⌑(saveButton, "Save", MissingEvent)');
  assert.ok(analyze(parse(missingEvent)).diagnostics.some(item => item.code === "QX3075"));

  const payloadEvent = source.replace("⌯(SaveClicked, {})", '⌯(SaveClicked, {id: "NUM"})')
    .replace('⌮(handleSave, {}, "BOOL")', '⌮(handleSave, {id: "NUM"}, "BOOL")')
    .replace("⌑(saveButton, \"Save\", SaveClicked)", '⌑(saveButton, "Save", SaveClicked)');
  assert.ok(analyze(parse(payloadEvent)).diagnostics.some(item => item.code === "QX3075"));

  const unbound = source.replace("⌰(SaveClicked, handleSave)\n", "");
  assert.ok(analyze(parse(unbound)).diagnostics.some(item => item.code === "QX3075"));
});

test("BUTTON rejects invalid signatures, non-SCREEN placement, bodies, and duplicate IDs", () => {
  const invalid = [
    source.replace('⌑(saveButton, "Save", SaveClicked)', '⌑(saveButton, Save, SaveClicked)'),
    source.replace('⌑(saveButton, "Save", SaveClicked)', '⌑(saveButton, "Save", SaveClicked) {}'),
    source.replace('⌑(saveButton, "Save", SaveClicked)', '⌑(saveButton, "Save", SaveClicked, extra)'),
    source.replace('⌑(saveButton, "Save", SaveClicked)', '⌑(same, "Save", SaveClicked)\n  ⌑(same, "Again", SaveClicked)')
  ];
  for (const input of invalid) assert.equal(analyze(parse(input)).valid, false, input);

  const outside = [
    "⌯(SaveClicked, {})",
    '⌮(handleSave, {}, "BOOL") { ⤷(TRUE) }',
    "⌰(SaveClicked, handleSave)",
    '⌑(saveButton, "Save", SaveClicked)'
  ].join("\n");
  assert.equal(analyze(parse(outside)).valid, false);
});



test("Web BUTTON from a previous run cannot dispatch into a newer runtime session", () => {
  const project = buildWebProject(source, { uiLock: createDefaultUILock() });
  const makeNode = () => ({
    children: [], listeners: {}, textContent: "", className: "",
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; },
    addEventListener(name, callback) { this.listeners[name] = callback; }
  });
  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()],
    ["qx-inputs", makeNode()],
    ["qx-run-button", makeNode()]
  ]);
  const document = {
    getElementById: id => nodes.get(id) ?? null,
    createElement: () => makeNode(),
    createTextNode: value => ({ kind: "text", textContent: value })
  };
  const context = vm.createContext({ document, TextEncoder });
  vm.runInContext(project.files["app.js"], context);

  const runButton = nodes.get("qx-run-button");
  assert.equal(typeof runButton.listeners.click, "function");
  runButton.listeners.click();
  const previousButton = nodes.get("qx-output").children.find(node => node.className === "qx-ui-button");
  assert.ok(previousButton, "the first run should render its native QX button");

  runButton.listeners.click();
  const currentButton = nodes.get("qx-output").children.find(node => node.className === "qx-ui-button");
  assert.ok(currentButton, "the second run should render a fresh native QX button");
  assert.notEqual(currentButton, previousButton);

  previousButton.listeners.click();
  assert.match(nodes.get("qx-status").textContent, /^QX_EVENT_HOST_UNTRUSTED:/);
  assert.doesNotMatch(nodes.get("qx-status").textContent, /Event SaveClicked completed/);

  currentButton.listeners.click();
  assert.equal(nodes.get("qx-status").textContent, "Event SaveClicked completed");
});

test("Web BUTTON fails closed when the trusted host dispatch API is unavailable", () => {
  const project = buildWebProject(source, { uiLock: createDefaultUILock() });
  const makeNode = () => ({
    children: [], listeners: {}, textContent: "", className: "",
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; },
    addEventListener(name, callback) { this.listeners[name] = callback; }
  });
  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()],
    ["qx-inputs", makeNode()]
  ]);
  const document = {
    getElementById: id => nodes.get(id) ?? null,
    createElement: () => makeNode(),
    createTextNode: value => ({ kind: "text", textContent: value })
  };
  const context = vm.createContext({ document, TextEncoder });
  vm.runInContext(project.files["app.js"], context);

  const button = nodes.get("qx-output").children.find(node => node.className === "qx-ui-button");
  assert.ok(button, "the native QX button should be rendered");
  assert.equal(typeof context.qxRuntime?.dispatchEvent, "function");

  vm.runInContext("delete globalThis.qxRuntime", context);
  button.listeners.click();

  assert.match(nodes.get("qx-status").textContent, /^QX_EVENT_HOST_UNTRUSTED:/);
  assert.doesNotMatch(nodes.get("qx-status").textContent, /Event SaveClicked completed/);
});


test("Web BUTTON rejects a replaced trusted host dispatch API", () => {
  const project = buildWebProject(source, { uiLock: createDefaultUILock() });
  const makeNode = () => ({
    children: [], listeners: {}, textContent: "", className: "",
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; },
    addEventListener(name, callback) { this.listeners[name] = callback; }
  });
  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()],
    ["qx-inputs", makeNode()]
  ]);
  const document = {
    getElementById: id => nodes.get(id) ?? null,
    createElement: () => makeNode(),
    createTextNode: value => ({ kind: "text", textContent: value })
  };
  const context = vm.createContext({ document, TextEncoder });
  vm.runInContext(project.files["app.js"], context);

  const button = nodes.get("qx-output").children.find(node => node.className === "qx-ui-button");
  assert.ok(button, "the native QX button should be rendered");
  let replacementCalled = false;
  context.qxRuntime = Object.freeze({
    dispatchEvent() { replacementCalled = true; }
  });
  button.listeners.click();

  assert.equal(replacementCalled, false, "a replacement dispatch function must never be invoked");
  assert.match(nodes.get("qx-status").textContent, /^QX_EVENT_HOST_UNTRUSTED:/);
  assert.doesNotMatch(nodes.get("qx-status").textContent, /Event SaveClicked completed/);
});
