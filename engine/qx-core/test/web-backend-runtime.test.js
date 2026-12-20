import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { buildWebProject, generateWebAssets, QXWebBuildError } from "../src/web-backend.js";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic-analyzer.js";
import { lowerToQIR } from "../src/qir.js";
import { createDefaultUILock } from "../src/ui-component-runtime.js";
import { createUIComponentRegistry } from "../src/ui-component-registry.js";
import { createUIComponentLifecycleRegistry } from "../src/ui-component-lifecycle.js";

test("generated browser runtime executes QIR and renders global results", () => {
  const project = buildWebProject('DATA.CREATE(total, ⧬(4 + 5))\nPROCESS.CALCULATE(total, total * 2)');
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const section = nodes.get("qx-output").children.find(node => node.className === "qx-value");
  assert.equal(section.children[0].textContent, "total");
  assert.equal(section.children[1].textContent, "18");
});

test("browser runtime uses DATA.SET_GLOBAL after local PROCESS calculations", () => {
  const project = buildWebProject([
    "DATA.CREATE(total, 1)",
    "FUNCTION update(amount)",
    "DATA.CREATE(nextTotal, total + amount)",
    "PROCESS.ADD(nextTotal, 1)",
    "PROCESS.CALCULATE(nextTotal, nextTotal * 2)",
    "DATA.SET_GLOBAL(total, nextTotal)",
    "END",
    "update(3)"
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const section = nodes.get("qx-output").children.find(node => node.className === "qx-value");
  assert.equal(section.children[0].textContent, "total");
  assert.equal(section.children[1].textContent, "10");
});

test("browser runtime executes functions and DATA.COUNT", () => {
  const project = buildWebProject([
    "FUNCTION add(a, b)",
    "RETURN a + b",
    "END",
    "DATA.CREATE(items, [add(2, 3), 7])",
    "DATA.CREATE(size, DATA.COUNT(items))"
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(node => [node.children[0].textContent, node.children[1].textContent]));
  assert.equal(values.get("items"), "[\n  5,\n  7\n]");
  assert.equal(values.get("size"), "2");
});

test("browser runtime executes branches, loops, and short-circuit control flow", () => {
  const project = buildWebProject([
    "DATA.CREATE(counter, 0)",
    "WHILE(counter < 3)",
    "PROCESS.CALCULATE(counter, counter + 1)",
    "END",
    "DATA.CREATE(flag, FALSE AND (1 / 0 > 0))",
    "DATA.CREATE(done, FALSE)",
    "IF(counter == 3)",
    "DATA.SET(done, TRUE)",
    "ELSE",
    "DATA.SET(done, FALSE)",
    "END"
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(node => [node.children[0].textContent, node.children[1].textContent]));
  assert.equal(values.get("counter"), "3");
  assert.equal(values.get("flag"), "false");
  assert.equal(values.get("done"), "true");
});

test("browser runtime surfaces source-aware execution errors", () => {
  const project = buildWebProject("DATA.CREATE(value, 4 / 0)");
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution failed");
  assert.match(nodes.get("qx-output").children[0].textContent, /QX_VM_DIVIDE_BY_ZERO/);
  assert.match(nodes.get("qx-output").children[0].textContent, /line 1/);
});


test("browser runtime executes immutable DATA.ADD and DATA.REMOVE", () => {
  const project = buildWebProject([
    "DATA.CREATE(items, [1, [2, 3], 4])",
    "DATA.CREATE(added, DATA.ADD(items, 5))",
    "DATA.CREATE(removed, DATA.REMOVE(added, 1))"
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(node => [node.children[0].textContent, node.children[1].textContent]));
  assert.equal(values.get("items"), "[\n  1,\n  [\n    2,\n    3\n  ],\n  4\n]");
  assert.equal(values.get("added"), "[\n  1,\n  [\n    2,\n    3\n  ],\n  4,\n  5\n]");
  assert.equal(values.get("removed"), "[\n  1,\n  4,\n  5\n]");
});

test("browser runtime reports an invalid DATA.REMOVE index", () => {
  const project = buildWebProject("DATA.CREATE(items, [1])\nDATA.CREATE(updated, DATA.REMOVE(items, 1))");
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution failed");
  assert.match(nodes.get("qx-output").children[0].textContent, /QX_VM_LIST_INDEX/);
});

test("browser runtime executes PROCESS.ADD increments", () => {
  const project = buildWebProject([
    "DATA.CREATE(count, 1)",
    "PROCESS.ADD(count, 2)",
    "FUNCTION increment(value)",
    "PROCESS.ADD(value, 3)",
    "RETURN value",
    "END",
    "DATA.CREATE(result, increment(4))"
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(node => [node.children[0].textContent, node.children[1].textContent]));
  assert.equal(values.get("count"), "3");
  assert.equal(values.get("result"), "7");
});

test("browser runtime renders validated UI.TREE with safe DOM text nodes", () => {
  const source = 'UI.TREE("{\\"schema\\":\\"QX.UI.TREE\\",\\"version\\":\\"1.0\\",\\"children\\":[{\\"kind\\":\\"component\\",\\"id\\":\\"heading\\",\\"type\\":\\"UI.HEADING\\",\\"version\\":\\"1.0.0\\",\\"props\\":{\\"level\\":1},\\"children\\":[{\\"kind\\":\\"text\\",\\"value\\":\\"<script>literal</script>\\"}]}]}")';
  const project = buildWebProject(source, { uiLock: createDefaultUILock() });
  const makeNode = tag => ({ tag, children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode("root")], ["qx-status", makeNode("status")]]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ nodeType: 3, textContent: value })
  };
  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const heading = nodes.get("qx-output").children[0];
  assert.equal(heading.tag, "h1");
  assert.equal(heading.children[0].textContent, "<script>literal</script>");
});

test("browser runtime renders the versioned static UI.DIVIDER component", () => {
  const uiTree = JSON.stringify({
    schema: "QX.UI.TREE",
    version: "1.0",
    children: [{
      kind: "component",
      id: "section",
      type: "UI.CONTAINER",
      version: "1.1.0",
      props: {},
      children: [{
        kind: "component",
        id: "divider",
        type: "UI.DIVIDER",
        version: "1.0.0",
        props: {},
        children: []
      }]
    }]
  });
  const project = buildWebProject("UI.TREE(" + JSON.stringify(uiTree) + ")", {
    uiLock: createDefaultUILock()
  });
  const makeNode = tag => ({
    tag, children: [], textContent: "", className: "",
    append(...items) { this.children.push(...items); }
  });
  const nodes = new Map([["qx-output", makeNode("root")], ["qx-status", makeNode("status")]]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ nodeType: 3, textContent: value })
  };
  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const container = nodes.get("qx-output").children[0];
  assert.equal(container.tag, "div");
  const divider = container.children[0];
  assert.equal(divider.tag, "hr");
  assert.equal(divider.className, "qx-ui-divider");
  assert.equal(divider.children.length, 0);
  assert.match(project.files["styles.css"], /qx-ui-divider/);
});

test("browser runtime continues rendering projects pinned to the legacy registry snapshot", () => {
  const legacyLock = {
    schema: "QX.UI.COMPONENT-LOCK",
    version: "1.0",
    components: [
      {
        type: "UI.CONTAINER",
        contractVersion: "1.0.0",
        schemaDigest: "sha256:6693f6a569739a270be14209ba18ae467a101823eb83e12028619ad4e86dadab",
        registryRelease: "ui-registry-1.0.0"
      },
      {
        type: "UI.HEADING",
        contractVersion: "1.0.0",
        schemaDigest: "sha256:c793f48ad34d9d73ba62c96cc4b42c061ecf7f845c46dffd87c3ac35a5e7b239",
        registryRelease: "ui-registry-1.0.0"
      },
      {
        type: "UI.TEXT_BLOCK",
        contractVersion: "1.0.0",
        schemaDigest: "sha256:1e385953ec61605090646609296cc53d7ed91db49d43f9e6497051963515ddcc",
        registryRelease: "ui-registry-1.0.0"
      }
    ]
  };
  const uiTree = JSON.stringify({
    schema: "QX.UI.TREE",
    version: "1.0",
    children: [{
      kind: "component",
      id: "legacy-root",
      type: "UI.CONTAINER",
      version: "1.0.0",
      props: {},
      children: [{
        kind: "component",
        id: "legacy-heading",
        type: "UI.HEADING",
        version: "1.0.0",
        props: { level: 1 },
        children: [{ kind: "text", value: "Legacy project" }]
      }]
    }]
  });
  const project = buildWebProject("UI.TREE(" + JSON.stringify(uiTree) + ")", {
    uiLock: legacyLock
  });
  const makeNode = tag => ({
    tag, children: [], textContent: "", className: "",
    append(...items) { this.children.push(...items); }
  });
  const nodes = new Map([["qx-output", makeNode("root")], ["qx-status", makeNode("status")]]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ nodeType: 3, textContent: value })
  };
  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  assert.equal(nodes.get("qx-output").children[0].children[0].tag, "h1");
});

test("browser build requires and validates the exact UI component lock", () => {
  assert.throws(() => buildWebProject('UI.TREE("{}")'), { code: "QX_WEB_UI_LOCK_REQUIRED" });
  const validLock = createDefaultUILock();
  const badLock = { ...validLock, components: validLock.components.map(entry => entry.type === "UI.HEADING"
    ? { ...entry, schemaDigest: "sha256:" + "0".repeat(64) } : entry) };
  assert.throws(() => buildWebProject('UI.TREE("{}")', { uiLock: badLock }), { code: "QX_WEB_UI_LOCK_INVALID" });
});

test("browser runtime renders UI.TEXT and UI.SHOW as safe accessible text", () => {
  const project = buildWebProject([
    'UI.TEXT("<script>alert(1)</script>")',
    "DATA.CREATE(items, [1, [2, 3], TRUE])",
    "UI.SHOW(items)",
    "UI.SHOW(NULL)"
  ].join("\n"));
  assert.equal(project.metadata.qirVersion, "1.2");
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const output = nodes.get("qx-output").children;
  const textNode = output.find(node => node.className === "qx-ui-text");
  assert.equal(textNode.textContent, "<script>alert(1)</script>");
  const shows = output.filter(node => node.className === "qx-ui-show");
  assert.equal(shows.length, 2);
  assert.equal(shows[0].children[0].textContent, "[\n  1,\n  [\n    2,\n    3\n  ],\n  true\n]");
  assert.equal(shows[1].children[0].textContent, "null");
});

test("browser runtime renders UI output produced inside a function", () => {
  const project = buildWebProject([
    "FUNCTION greet(name)",
    'UI.TEXT("Hello")',
    "UI.SHOW(name)",
    "END",
    'greet("QX")'
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const output = nodes.get("qx-output").children;
  assert.equal(output[0].textContent, "Hello");
  assert.equal(output[1].children[0].textContent, "QX");
});

test("static browser builds reject INTEGRATION.REQUEST without a trusted host bridge", () => {
  assert.throws(
    () => buildWebProject('DATA.CREATE(response, INTEGRATION.REQUEST("demo", "lookup", "{}"))'),
    error => error instanceof QXWebBuildError && error.code === "QX_WEB_INTEGRATION_UNSUPPORTED"
  );
});

test("static browser builds remain network-disabled for local UI programs", () => {
  const project = buildWebProject([
    'UI.TEXT("local only")',
    "DATA.CREATE(value, 7)"
  ].join("\n"));
  assert.equal(project.metadata.qirVersion, "1.2");
  assert.equal(project.metadata.networkAccess, false);
});



test("web backend produces byte-for-byte deterministic assets for identical inputs", () => {
  const source = [
    "DATA.CREATE(total, 4 + 5)",
    'UI.TEXT("Stable output")',
    "PROCESS.CALCULATE(total, total * 2)"
  ].join("\n");
  const first = buildWebProject(source, { title: "Deterministic QX Project" });
  const second = buildWebProject(source, { title: "Deterministic QX Project" });
  assert.deepEqual(Object.keys(first.files).sort(), ["app.js", "index.html", "styles.css"]);
  for (const name of Object.keys(first.files)) {
    assert.equal(first.files[name], second.files[name], name + " must be byte-for-byte deterministic");
  }
  assert.deepEqual(first.metadata, second.metadata);
});

test("web asset generation rejects invalid QIR before producing files", () => {
  const source = "DATA.CREATE(value, 1)";
  const ast = parse(source);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true);
  const qir = lowerToQIR(ast, semantic);
  qir.version = "999.0";
  assert.throws(
    () => generateWebAssets(qir),
    error => error instanceof QXWebBuildError &&
      error.code === "QX_WEB_INVALID_QIR" &&
      Array.isArray(error.diagnostics) &&
      error.diagnostics.length > 0
  );
});


test("browser runtime resolves multiple exact releases of one component through lifecycle registry", () => {
  const component = version => ({
    type: "UI.HEADING",
    contractVersion: version,
    renderer: "heading",
    props: { level: { type: "number", required: true, integer: true, minimum: 1, maximum: 6 } },
    children: { text: true, components: [] }
  });
  const registry = createUIComponentRegistry({ snapshots: [
    { registryRelease: "ui-registry-v1", components: [component("1.0.0")] },
    { registryRelease: "ui-registry-v2", components: [component("2.0.0")] }
  ] });
  const pins = [
    registry.resolve("UI.HEADING", "1.0.0", "ui-registry-v1"),
    registry.resolve("UI.HEADING", "2.0.0", "ui-registry-v2")
  ];
  const lifecycleRegistry = createUIComponentLifecycleRegistry({
    registry,
    lifecycle: pins.map(item => ({
      registryRelease: item.registryRelease, type: item.type,
      contractVersion: item.contractVersion, schemaDigest: item.schemaDigest,
      lifecycle: "active", supported: true
    })),
    hostPolicy: { revision: "host-policy-1", status: "available", entries: [] }
  });
  const uiLock = {
    schema: "QX.UI.COMPONENT-LOCK", version: "1.0",
    components: pins.map(({ type, contractVersion, schemaDigest, registryRelease }) =>
      ({ type, contractVersion, schemaDigest, registryRelease }))
      .sort((a,b) => a.type.localeCompare(b.type) || a.contractVersion.localeCompare(b.contractVersion))
  };
  const source = 'UI.TREE("{\\"schema\\":\\"QX.UI.TREE\\",\\"version\\":\\"1.0\\",\\"children\\":[{\\"kind\\":\\"component\\",\\"id\\":\\"old\\",\\"type\\":\\"UI.HEADING\\",\\"version\\":\\"1.0.0\\",\\"props\\":{\\"level\\":1},\\"children\\":[{\\"kind\\":\\"text\\",\\"value\\":\\"old release\\"}]},{\\"kind\\":\\"component\\",\\"id\\":\\"new\\",\\"type\\":\\"UI.HEADING\\",\\"version\\":\\"2.0.0\\",\\"props\\":{\\"level\\":2},\\"children\\":[{\\"kind\\":\\"text\\",\\"value\\":\\"new release\\"}]}]}")';
  const project = buildWebProject(source, { uiLock, uiLifecycleRegistry: lifecycleRegistry });
  const makeNode = tag => ({ tag, children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode("root")], ["qx-status", makeNode("status")]]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ nodeType: 3, textContent: value })
  };
  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  assert.deepEqual(nodes.get("qx-output").children.filter(node => /^h[1-6]$/.test(node.tag)).map(node => node.tag), ["h1", "h2"]);
  assert.equal(project.metadata.uiRegistryReleases.length, 2);
});

test("browser build rejects host-retired exact component pins before rendering", () => {
  const component = {
    type: "UI.HEADING", contractVersion: "1.0.0", renderer: "heading",
    props: { level: { type: "number", required: true, integer: true, minimum: 1, maximum: 6 } },
    children: { text: true, components: [] }
  };
  const registry = createUIComponentRegistry({
    snapshots: [{ registryRelease: "ui-registry-retired", components: [component] }]
  });
  const pin = registry.resolve("UI.HEADING", "1.0.0", "ui-registry-retired");
  const lifecycleRegistry = createUIComponentLifecycleRegistry({
    registry,
    lifecycle: [{
      registryRelease: pin.registryRelease, type: pin.type, contractVersion: pin.contractVersion,
      schemaDigest: pin.schemaDigest, lifecycle: "retired", supported: true
    }],
    hostPolicy: { revision: "host-policy-2", status: "available", entries: [] }
  });
  const uiLock = {
    schema: "QX.UI.COMPONENT-LOCK", version: "1.0",
    components: [{ type: pin.type, contractVersion: pin.contractVersion,
      schemaDigest: pin.schemaDigest, registryRelease: pin.registryRelease }]
  };
  assert.throws(
    () => buildWebProject('UI.TREE("{}")', { uiLock, uiLifecycleRegistry: lifecycleRegistry }),
    error => error instanceof QXWebBuildError &&
      error.code === "QX_WEB_UI_LOCK_INVALID" &&
      error.diagnostics[0].code === "QX_UI_RELEASE_RETIRED"
  );
});


test("browser build preserves deprecated-but-supported exact pins with a warning", () => {
  const component = {
    type: "UI.HEADING", contractVersion: "1.0.0", renderer: "heading",
    props: { level: { type: "number", required: true, integer: true, minimum: 1, maximum: 6 } },
    children: { text: true, components: [] }
  };
  const registry = createUIComponentRegistry({
    snapshots: [{ registryRelease: "ui-registry-deprecated", components: [component] }]
  });
  const pin = registry.resolve("UI.HEADING", "1.0.0", "ui-registry-deprecated");
  const lifecycleRegistry = createUIComponentLifecycleRegistry({
    registry,
    lifecycle: [{
      registryRelease: pin.registryRelease, type: pin.type, contractVersion: pin.contractVersion,
      schemaDigest: pin.schemaDigest, lifecycle: "deprecated", supported: true,
      deprecation: "Use the next reviewed heading release when ready"
    }],
    hostPolicy: { revision: "host-policy-deprecated-1", status: "available", entries: [] }
  });
  const uiLock = {
    schema: "QX.UI.COMPONENT-LOCK", version: "1.0",
    components: [{ type: pin.type, contractVersion: pin.contractVersion,
      schemaDigest: pin.schemaDigest, registryRelease: pin.registryRelease }]
  };
  const project = buildWebProject('UI.TREE("{}")', { uiLock, uiLifecycleRegistry: lifecycleRegistry });
  assert.equal(project.metadata.uiWarnings.length, 1);
  assert.equal(project.metadata.uiWarnings[0].code, "QX_UI_RELEASE_DEPRECATED");
  assert.equal(project.metadata.uiRegistryReleases[0].lifecycle, "deprecated");
});

test("browser runtime executes QIR 1.6 immutable RECORD values", () => {
  const project = buildWebProject([
    '⊚(profile, { name: "Ali", age: 53, active: TRUE, nested: { city: "Tartous" } })',
    "DATA.CREATE(items, [1])",
    "DATA.CREATE(added, DATA.ADD(items, 2))",
    'UI.TEXT("ready")'
  ].join("\n"));
  assert.match(project.files["app.js"], /"version":"1.6"/);
  assert.match(project.files["app.js"], /MAKE_RECORD/);
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const section = nodes.get("qx-output").children.find(node => node.className === "qx-value");
  assert.equal(section.children[0].textContent, "profile");
  assert.match(section.children[1].textContent, /"name": "Ali"/);
  assert.match(section.children[1].textContent, /"city": "Tartous"/);
  assert.ok(nodes.get("qx-output").children.some(node => node.className === "qx-ui-text" && node.textContent === "ready"));
});

test("browser runtime renders dynamic Group 3 UI trees through QIR 1.7", () => {
  const project = buildWebProject([
    '◉(title, "Dynamic browser text")',
    "△() {",
    "  ▱(main) {",
    "    ▰(heading, ◌(title))",
    "  }",
    "}"
  ].join("\n"), { uiLock: createDefaultUILock() });
  assert.equal(project.metadata.qirVersion, "1.7");
  assert.match(project.files["app.js"], /MAKE_UI_TREE/);
  const makeNode = (tag = "div") => ({
    tag, children: [], textContent: "", className: "",
    append(...items) { this.children.push(...items); }
  });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ kind: "text", textContent: value })
  };
  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const container = nodes.get("qx-output").children.find(node => node.className === "qx-ui-container");
  assert.ok(container);
  const textBlock = container.children.find(node => node.className === "qx-ui-text-block");
  assert.ok(textBlock);
  assert.equal(textBlock.children[0].textContent, "Dynamic browser text");
});

test("browser runtime executes explicit TRANSFORM conversions through QIR 1.8", () => {
  const project = buildWebProject([
    'DATA.CREATE(text, ⧭(42, "TXT"))',
    'DATA.CREATE(number, ⧭("12.5", "NUM"))',
    'DATA.CREATE(flag, ⧭("TRUE", "BOOL"))'
  ].join("\n"));
  assert.equal(project.metadata.qirVersion, "1.8");
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(section => [section.children[0].textContent, section.children[1].textContent]));
  assert.equal(values.get("text"), '"42"');
  assert.equal(values.get("number"), "12.5");
  assert.equal(values.get("flag"), "true");
});


test("browser runtime executes EXECUTE through existing registered command operations", () => {
  const project = buildWebProject([
    '⟁("DATA.CREATE", total, 2)',
    '⟁("PROCESS.ADD", total, 3)',
    '⟁("UI.SHOW", total)'
  ].join("\n"));
  assert.equal(project.metadata.qirVersion, "1.2");
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const output = nodes.get("qx-output").children.find(node => node.className === "qx-ui-show");
  assert.ok(output);
  assert.equal(output.children[0].textContent, "5");
});


test("browser runtime executes PROCESS sequentially in the surrounding scope", () => {
  const project = buildWebProject([
    "⧫() {",
    "  DATA.CREATE(total, 2)",
    "  PROCESS.ADD(total, 3)",
    "}",
    "PROCESS.CALCULATE(total, total * 2)"
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(section => [section.children[0].textContent, section.children[1].textContent]));
  assert.equal(values.get("total"), "10");
});


test("browser runtime requires an explicit host grant for ACTION", () => {
  const source = '⧮("UI.DISPLAY", "ready")';
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const execute = options => {
    const project = buildWebProject(source, options);
    const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
    const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
    vm.runInNewContext(project.files["app.js"], { document });
    return nodes;
  };
  const denied = execute();
  assert.equal(denied.get("qx-status").textContent, "Execution failed");
  assert.ok(denied.get("qx-output").children.some(node => node.className === "qx-error" && node.textContent.includes("QX_VM_ACTION_PERMISSION_DENIED")));
  const granted = execute({ grantedPermissions: ["ui.display"] });
  assert.equal(granted.get("qx-status").textContent, "Execution completed");
  const output = granted.get("qx-output").children.find(node => node.className === "qx-ui-show");
  assert.ok(output);
  assert.equal(output.children[0].textContent, "ready");
});


test("browser runtime FINISH exits the nearest PROCESS and resumes the parent", () => {
  const project = buildWebProject([
    "⧫() {", '  UI.SHOW("outer-before")', "  ⧫() {", '    UI.SHOW("inner-before")',
    "    ⧯()", '    UI.SHOW("inner-after")', "  }", '  UI.SHOW("outer-after-inner")',
    "  ⧯()", '  UI.SHOW("outer-after-finish")', "}", 'UI.SHOW("outside")'
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const shown = nodes.get("qx-output").children.filter(node => node.className === "qx-ui-show").map(node => node.children[0].textContent);
  assert.deepEqual(shown, ["outer-before", "inner-before", "outer-after-inner", "outside"]);
});

test("browser runtime executes geometric condition chains and FINISH inside IF", () => {
  const project = buildWebProject([
    "DATA.CREATE(score, 7)",
    'DATA.CREATE(result, "unset")',
    "⟡(⟤(score, 3)) {",
    '  DATA.SET(result, "equal")',
    "}",
    "⟣(⟥(score, 3)) {",
    '  DATA.SET(result, "greater")',
    "}",
    "⟢() {",
    '  DATA.SET(result, "less")',
    "}",
    "⧫() {",
    "  ⟡(TRUE) {",
    "    ⧯()",
    "  }",
    '  DATA.SET(result, "inside-after-finish")',
    "}",
    'DATA.SET(result, "outside-process")'
  ].join("\n"));
  const makeNode = () => ({ children: [], textContent: "", className: "", append(...items) { this.children.push(...items); } });
  const nodes = new Map([["qx-output", makeNode()], ["qx-status", makeNode()]]);
  const document = { getElementById: id => nodes.get(id), createElement: () => makeNode() };
  vm.runInNewContext(project.files["app.js"], { document });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const values = new Map(nodes.get("qx-output").children.filter(node => node.className === "qx-value")
    .map(node => [node.children[0].textContent, node.children[1].textContent]));
  assert.equal(values.get("result"), '"outside-process"');
});



test("browser runtime executes ACTION_CALL on QIR 2.2 with creation definitions", () => {
  const source = [
    "⬡(Application) {",
    '  ⬢(User, {name: "TXT", age: "NUM", active: "BOOL"})',
    "  ◈(UserCore, User)",
    "  ⬣(UserCard, UserCore)",
    '  ⟐(UserCore, "user-core")',
    "  ⟐(UserCard, 1001)",
    "  ⬠(UserCard)",
    "}",
    '⧮("UI.DISPLAY", "action-marker")'
  ].join("\n");
  const project = buildWebProject(source, { grantedPermissions: ["ui.display"] });
  const makeNode = tag => ({
    tag, children: [], textContent: "", className: "",
    append(...items) { this.children.push(...items); }
  });
  const nodes = new Map([
    ["qx-output", makeNode("root")],
    ["qx-status", makeNode("status")]
  ]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ nodeType: 3, textContent: value })
  };
  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");
  const output = nodes.get("qx-output").children.find(node => node.className === "qx-ui-show");
  assert.ok(output);
  assert.equal(output.children[0].textContent, "action-marker");
});

test("browser runtime executes UI commands and ACTION_CALL on QIR 2.6", () => {
  const tree = JSON.stringify({
    schema: "QX.UI.TREE",
    version: "1.0",
    children: [{
      kind: "component",
      id: "title",
      type: "UI.HEADING",
      version: "1.0.0",
      props: { level: 1 },
      children: [{ kind: "text", value: "tree-marker" }]
    }]
  });

  const source = [
    "⬢⃝()", "⬟()", "⬤()", "⬣⃝()", "⬦()", "⬥()",
    `UI.TREE(${JSON.stringify(tree)})`,
    'UI.TEXT("text-marker")',
    'UI.SHOW("show-marker")',
    '⧮("UI.DISPLAY", "action-marker")'
  ].join("\n");

  const ast = parse(source);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  const module = lowerToQIR(ast, semantic);
  assert.equal(module.version, "2.6");

  const project = buildWebProject(source, {
    uiLock: createDefaultUILock(),
    grantedPermissions: ["ui.display"]
  });

  const makeNode = tag => ({
    tag, children: [], textContent: "", className: "",
    append(...items) { this.children.push(...items); }
  });
  const nodes = new Map([
    ["qx-output", makeNode("root")],
    ["qx-status", makeNode("status")]
  ]);
  const document = {
    getElementById: id => nodes.get(id),
    createElement: tag => makeNode(tag),
    createTextNode: value => ({ nodeType: 3, textContent: value })
  };

  vm.runInNewContext(project.files["app.js"], { document, TextEncoder });
  assert.equal(nodes.get("qx-status").textContent, "Execution completed");

  const leafTexts = [];
  const visit = node => {
    if (node.children?.length) node.children.forEach(visit);
    else if (node.textContent) leafTexts.push(node.textContent);
  };
  visit(nodes.get("qx-output"));

  const markers = ["tree-marker", "text-marker", "show-marker", "action-marker"];
  const positions = markers.map(marker => leafTexts.indexOf(marker));
  assert.ok(positions.every(position => position >= 0),
    `Missing browser output: ${JSON.stringify({ markers, leafTexts })}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
});


test("browser runtime rejects registered ACTION handlers without support and performs no UI side effect", () => {
  const project = buildWebProject(
    '⧮("UI.DISPLAY", "must-not-render")',
    { grantedPermissions: ["ui.display"] }
  );

  const app = project.files["app.js"].replace(
    '"handler":"UI.SHOW"',
    '"handler":"TEST.UNSUPPORTED"'
  );
  assert.notEqual(app, project.files["app.js"], "test action handler must be replaced");

  const makeNode = () => ({
    children: [],
    textContent: "",
    className: "",
    listeners: {},
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    addEventListener(name, callback) { this.listeners[name] = callback; }
  });

  const nodes = new Map([
    ["qx-output", makeNode()],
    ["qx-status", makeNode()],
    ["qx-run-button", makeNode()],
    ["qx-inputs", makeNode()]
  ]);

  const document = {
    getElementById: id => nodes.get(id),
    createElement: () => makeNode()
  };

  vm.runInNewContext(app, { document });

  assert.equal(nodes.get("qx-status").textContent, "Ready to run");
  nodes.get("qx-run-button").listeners.click();

  assert.equal(nodes.get("qx-status").textContent, "Execution failed");
  const error = nodes.get("qx-output").children.find(node => node.className === "qx-error");
  assert.ok(error);
  assert.match(error.textContent, /QX_VM_ACTION_NOT_SUPPORTED/);
  assert.equal(
    nodes.get("qx-output").children.some(node => node.className === "qx-ui-show"),
    false,
    "unsupported action must not produce UI output"
  );
});
