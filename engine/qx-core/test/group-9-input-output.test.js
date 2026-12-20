import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  analyze,
  parse,
  lowerToQIR,
  validateQIR,
  runQIR,
  runQIRAsync,
  buildWebProject,
  QXWebBuildError
} from "../src/index.js";

function compile(source) {
  const ast = parse(source);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  return lowerToQIR(ast, semantic);
}

function browserHarness() {
  const nodes = new Map();
  const makeNode = tag => {
    const node = {
      tag,
      children: [],
      textContent: "",
      className: "",
      value: "",
      checked: false,
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = [...items]; },
      addEventListener(type, listener) {
        this.listeners ??= {};
        this.listeners[type] = listener;
      }
    };
    Object.defineProperty(node, "id", {
      get() { return this._id; },
      set(value) { this._id = value; nodes.set(value, this); }
    });
    return node;
  };
  const output = makeNode("div");
  const status = makeNode("p");
  const button = makeNode("button");
  const inputs = makeNode("div");
  output.id = "qx-output";
  status.id = "qx-status";
  button.id = "qx-run-button";
  inputs.id = "qx-inputs";
  const document = {
    getElementById: id => nodes.get(id) ?? null,
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ textContent: value })
  };
  return { document, nodes, output, status, button, inputs };
}

test("Group 9 semantic analysis accepts all six approved I/O signatures", () => {
  const result = analyze(parse([
    '◉(payload, "seed")',
    "⊞(payload)",
    "⊟(payload)",
    '⊠("cache", payload)',
    '⊡("cache", payload)',
    "⊢(payload)",
    '⊣("remote", payload)'
  ].join("\n")));

  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
});

test("Group 9 semantic analysis rejects invalid arity, targets, types, bodies, and alternates", () => {
  const result = analyze(parse([
    "◉(payload, 1)",
    "⊞()",
    "⊞(missing)",
    "⊞(payload) {",
    "  ⊟(payload)",
    "}",
    "⊟(payload) {",
    "  ⊢(payload)",
    "}",
    "⊠(1, payload)",
    "⊡(1, payload)",
    "⊣(\"remote\", payload)"
  ].join("\n")));

  const codes = result.diagnostics.map(item => item.code);
  assert.ok(codes.includes("QX3093"), JSON.stringify(codes));
  assert.ok(codes.includes("QX3003"), JSON.stringify(codes));
  assert.ok(codes.includes("QX3094"), JSON.stringify(codes));
  assert.ok(codes.includes("QX3098"), JSON.stringify(codes));
});

test("Group 9 lowers all six operations to validated QIR 2.3 IO_CALL instructions", () => {
  const qir = compile([
    '◉(payload, "seed")',
    "⊞(payload)",
    "⊟(payload)",
    '⊠("cache", payload)',
    '⊡("cache", payload)',
    "⊢(payload)",
    '⊣("remote", payload)'
  ].join("\n"));

  const io = qir.initializer.blocks.flatMap(block => block.instructions)
    .filter(instruction => instruction.opcode === "IO_CALL");
  assert.equal(qir.version, "2.3");
  assert.deepEqual(io.map(instruction => instruction.operands.operation),
    ["INPUT", "OUTPUT", "READ", "WRITE", "DISPLAY", "RECEIVE"]);
  assert.deepEqual(validateQIR(qir), []);
});

test("QIR 2.3 remains compatible with Group 8 security metadata", () => {
  const qir = compile([
    "⛨()",
    '◉(payload, "seed")',
    "⊞(payload)"
  ].join("\n"));

  assert.equal(qir.version, "2.3");
  assert.equal(qir.security_definitions_v1.length, 1);
  assert.deepEqual(validateQIR(qir), []);
});

test("QIR validator rejects malformed IO_CALL schemas and targets", () => {
  const qir = compile('◉(payload, "seed")\n⊞(payload)');
  const badSchema = structuredClone(qir);
  const schemaCall = badSchema.initializer.blocks.flatMap(block => block.instructions)
    .find(instruction => instruction.opcode === "IO_CALL");
  schemaCall.operands.arguments = ["v_missing"];
  assert.ok(validateQIR(badSchema).some(item => item.code === "QIR_E_IO_SCHEMA"));

  const badTarget = structuredClone(qir);
  const targetCall = badTarget.initializer.blocks.flatMap(block => block.instructions)
    .find(instruction => instruction.opcode === "IO_CALL");
  targetCall.operands.target = "var_missing";
  assert.ok(validateQIR(badTarget).some(item => item.code === "QIR_E_IO_TARGET"));
});

test("VM executes synchronous INPUT, OUTPUT, and DISPLAY through the supplied ioHost", () => {
  const qir = compile([
    '◉(name, "seed")',
    "⊞(name)",
    "⊟(name)",
    "⊢(name)"
  ].join("\n"));
  const calls = [];
  const result = runQIR(qir, {
    ioHost: {
      input(name, type) {
        calls.push(["input", name, type]);
        return "Ali";
      }
    }
  });

  assert.deepEqual(calls, [["input", "name", "TXT"]]);
  assert.equal(result.globals.name, "Ali");
  assert.deepEqual(result.outputs.map(item => [item.component, item.value]),
    [["OUTPUT", "Ali"], ["DISPLAY", "Ali"]]);
});

test("VM executes asynchronous INPUT, WRITE, READ, and RECEIVE host operations", async () => {
  const qir = compile([
    '◉(payload, "seed")',
    "⊞(payload)",
    '⊡("cache", payload)',
    '⊠("cache", payload)',
    '⊣("remote", payload)',
    "⊟(payload)"
  ].join("\n"));
  const store = new Map();
  const calls = [];
  const result = await runQIRAsync(qir, {
    ioHost: {
      async input(name, type) {
        calls.push(["input", name, type]);
        return "entered";
      },
      async write(target, value) {
        calls.push(["write", target, value]);
        store.set(target, value);
      },
      async read(source) {
        calls.push(["read", source]);
        return store.get(source);
      },
      async receive(source) {
        calls.push(["receive", source]);
        return "received";
      }
    }
  });

  assert.equal(result.globals.payload, "received");
  assert.deepEqual(result.outputs.map(item => item.value), ["received"]);
  assert.deepEqual(calls, [
    ["input", "payload", "TXT"],
    ["write", "cache", "entered"],
    ["read", "cache"],
    ["receive", "remote"]
  ]);
});

test("VM requires a host method, async execution for Promise results, and exact host value types", () => {
  const qir = compile('◉(payload, "seed")\n⊞(payload)');
  assert.throws(() => runQIR(qir),
    error => error.code === "QX_VM_IO_HOST_UNAVAILABLE");
  assert.throws(() => runQIR(qir, {
    ioHost: { input: () => Promise.resolve("Ali") }
  }), error => error.code === "QX_VM_ASYNC_REQUIRED");
  assert.throws(() => runQIR(qir, {
    ioHost: { input: () => 42 }
  }), error => error.code === "QX_VM_IO_VALUE_TYPE");
});

test("Web Backend renders INPUT fields and separates OUTPUT from DISPLAY", () => {
  const project = buildWebProject([
    '◉(name, "seed")',
    "⊞(name)",
    "⊟(name)",
    "⊢(name)"
  ].join("\n"));
  const harness = browserHarness();
  vm.runInNewContext(project.files["app.js"], { document: harness.document });

  const field = harness.nodes.get("qx-input-var_0");
  assert.ok(field);
  assert.equal(field.type, "text");
  field.value = "Ali";
  harness.button.listeners.click();

  assert.equal(harness.status.textContent, "Execution completed");
  assert.equal(harness.output.children[0].tag, "pre");
  assert.equal(harness.output.children[0].textContent, "Ali");
  assert.equal(harness.output.children[1].tag, "p");
  assert.equal(harness.output.children[1].textContent, "Ali");
});

test("Web Backend supports local WRITE/READ and preserves UI commands in QIR 2.3", () => {
  const project = buildWebProject([
    '◉(payload, "seed")',
    '⊡("cache", "stored")',
    '⊠("cache", payload)',
    "⊟(payload)",
    'UI.TEXT("ready")',
    "UI.SHOW(payload)"
  ].join("\n"));
  assert.equal(project.metadata.qirVersion, "2.3");
  const harness = browserHarness();
  vm.runInNewContext(project.files["app.js"], { document: harness.document });
  harness.button.listeners.click();

  assert.equal(harness.status.textContent, "Execution completed");
  assert.equal(harness.output.children[0].textContent, "stored");
  assert.equal(harness.output.children[1].textContent, "ready");
  assert.equal(harness.output.children[2].children[0].textContent, "stored");
});

test("static Web Backend rejects RECEIVE without a trusted host runtime", () => {
  assert.throws(
    () => buildWebProject('◉(payload, "seed")\n⊣("remote", payload)'),
    error => error instanceof QXWebBuildError &&
      error.code === "QX_WEB_RECEIVE_UNSUPPORTED"
  );
});

test("Web Backend rejects oversized TXT INPUT using the VM text limit", () => {
  const project = buildWebProject(['◉(name, "seed")', "⊞(name)"].join("\n"));
  const harness = browserHarness();
  vm.runInNewContext(project.files["app.js"], { document: harness.document });
  harness.nodes.get("qx-input-var_0").value = "x".repeat(1_000_001);
  harness.button.listeners.click();
  assert.equal(harness.status.textContent, "Execution failed");
  assert.match(harness.output.children[0].textContent, /QX_VM_INVALID_TEXT/);
});

test("Web Backend rejects READ values that do not match the declared target type", () => {
  const project = buildWebProject([
    '◉(payload, "seed")',
    '⊡("cache", 42)',
    '⊠("cache", payload)'
  ].join("\n"));
  const harness = browserHarness();
  vm.runInNewContext(project.files["app.js"], { document: harness.document });
  harness.button.listeners.click();
  assert.equal(harness.status.textContent, "Execution failed");
  assert.match(harness.output.children[0].textContent, /QX_VM_IO_VALUE_TYPE/);
});
