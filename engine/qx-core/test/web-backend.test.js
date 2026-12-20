import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { buildWebProject, generateWebAssets, QXWebBuildError } from "../src/web-backend.js";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic-analyzer.js";
import { lowerToQIR } from "../src/qir.js";

test("builds deterministic assets from valid QX source", () => {
  const source='DATA.CREATE(total, 4 + 5)\nPROCESS.CALCULATE(total, total * 2)';
  const a=buildWebProject(source,{title:"QX Demo"}), b=buildWebProject(source,{title:"QX Demo"});
  assert.deepEqual(Object.keys(a.files).sort(),["app.js","index.html","styles.css"]);
  assert.equal(a.files["app.js"],b.files["app.js"]);
  assert.equal(a.files["index.html"],b.files["index.html"]);
  assert.match(a.files["app.js"],/"opcode":"BINARY"/);
  assert.match(a.files["index.html"],/Content-Security-Policy/);
  assert.equal(a.metadata.networkAccess,false);
});

test("records a deterministic SHA-256 digest of the exact QX source in build metadata", () => {
  const source = "DATA.CREATE(total, 4 + 5)";
  const first = buildWebProject(source);
  const second = buildWebProject(source);
  const changed = buildWebProject(source + "\nDATA.SET(total, 10)");
  const expected = "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
  assert.equal(first.metadata.sourceDigest, expected);
  assert.equal(second.metadata.sourceDigest, expected);
  assert.notEqual(changed.metadata.sourceDigest, expected);
});
test("uses safe text rendering and avoids dynamic code and network APIs",()=>{
  const p=buildWebProject('DATA.CREATE(label, "<script>")');
  assert.match(p.files["app.js"],/textContent/);
  assert.doesNotMatch(p.files["app.js"],/\beval\s*\(|new Function|fetch\s*\(|XMLHttpRequest/);
  assert.match(p.files["index.html"],/default-src 'none'/);
});

test("escapes title in generated HTML",()=>{
  const p=buildWebProject("DATA.CREATE(value, 1)",{title:'<img src=x onerror="alert(1)">'});
  assert.doesNotMatch(p.files["index.html"],/<h1><img/);
  assert.match(p.files["index.html"],/&lt;img/);
});

test("rejects semantically invalid QX source",()=>{
  assert.throws(()=>buildWebProject("DATA.CREATE(value, missing)"),
    e=>e instanceof QXWebBuildError&&e.code==="QX_WEB_SEMANTIC_ERROR"&&e.diagnostics.length>0);
});

test("rejects invalid QIR before generating assets",()=>{
  const ast=parse("DATA.CREATE(value, 1)"), qir=lowerToQIR(ast,analyze(ast));
  qir.initializer.blocks[0].instructions[0].opcode="HOST_ACCESS";
  assert.throws(()=>generateWebAssets(qir),e=>e instanceof QXWebBuildError&&e.code==="QX_WEB_INVALID_QIR");
});

test("rejects oversized titles",()=>{
  assert.throws(()=>buildWebProject("DATA.CREATE(value, 1)",{title:"x".repeat(121)}),
    e=>e instanceof QXWebBuildError&&e.code==="QX_WEB_INVALID_TITLE");
});


test("builds validated web assets from Group 2 geometric bindings", () => {
  const project = buildWebProject([
    "◉(total, 1)",
    "◍(total, ◌(total) + 1)",
    "⊛(items)",
    "◍(items, [1, 2])",
    "◉(count, DATA.COUNT(◌(items)))"
  ].join("\n"));
  assert.equal(project.metadata.networkAccess, false);
  assert.match(project.files["app.js"], /"opcode":"LOAD"/);
  assert.match(project.files["app.js"], /"opcode":"STORE_GLOBAL"/);
  assert.match(project.files["app.js"], /"opcode":"MAKE_LIST"/);
  assert.match(project.files["index.html"], /Content-Security-Policy/);
});

test("builds web assets for QIR 1.5 immutable VALUE bindings", () => {
  const project = buildWebProject("⊙(fixed, 7)");
  assert.match(project.files["app.js"], /"version":"1.5"/);
  assert.match(project.files["app.js"], /"mutable":false/);
  assert.match(project.files["app.js"], /QX_VM_IMMUTABLE_DECLARE/);
  assert.match(project.files["app.js"], /QX_VM_IMMUTABLE_REDECLARE/);
});

test("rejects QIR 1.5 immutable global initialization without DECLARE", () => {
  const ast = parse("⊙(fixed, 7)");
  const qir = lowerToQIR(ast, analyze(ast));
  const instructions = qir.initializer.blocks[0].instructions;
  const declarationIndex = instructions.findIndex(item => item.opcode === "DECLARE" && item.operands.mutable === false);
  instructions.splice(declarationIndex, 1);
  assert.throws(() => generateWebAssets(qir), error =>
    error instanceof QXWebBuildError && error.code === "QX_WEB_INVALID_QIR" &&
    error.diagnostics.some(item => item.code === "QIR_E_IMMUTABLE_DECLARE"));
});


test("emits Group 11 QIR 2.5 diagnostic and handler instructions into Web assets", () => {
  const project = buildWebProject([
    'DATA.CREATE(message, "notice")',
    "⚠(message)",
    "⛓️‍💥() {",
    '  ⛔("E_WEB", message)',
    "  ⛑(error) {",
    '    UI.SHOW("safe recovery")',
    "  }",
    "}"
  ].join("\n"));
  assert.equal(project.metadata.qirVersion, "2.5");
  assert.match(project.files["app.js"], /DIAGNOSTIC/);
  assert.match(project.files["app.js"], /TRY_PUSH/);
  assert.match(project.files["app.js"], /RAISE/);
});

test("rejects static browser builds for QIR 2.6 project lifecycle plans without a trusted host", () => {
  const source = ["⬢⃝()", "⬟()", "⬤()", "⬣⃝()", "⬦()", "⬥()"].join("\n");
  assert.throws(() => buildWebProject(source), error =>
    error instanceof QXWebBuildError &&
    error.code === "QX_WEB_PROJECT_LIFECYCLE_UNSUPPORTED" &&
    /trusted projectLifecycleHost/.test(error.message));
});
