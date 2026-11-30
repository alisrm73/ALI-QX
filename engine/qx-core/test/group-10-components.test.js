import test from "node:test";
import assert from "node:assert/strict";
import { analyze, getUIComponentRegistry, parse } from "../src/index.js";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";

const validSource = '⌭(Heading, "UI.HEADING", "1.0.0", "ui-registry-1.1.0")';

test("adapts COMPONENT without changing the parser AST", () => {
  const raw = parse(validSource);
  const adapted = adaptGeometricAst(raw);
  assert.equal(raw.body[0].type, "GeometricStatement");
  assert.equal(adapted.body[0].type, "GeometricComponentDeclaration");
  assert.equal(adapted.body[0].syntaxType, "GeometricStatement");
  assert.equal(adapted.body[0].geometricGlyph, "⌭");
});

test("resolves exact COMPONENT type, version, and registry release as compile-time metadata", () => {
  const before = getUIComponentRegistry();
  const result = analyze(parse(validSource));
  const after = getUIComponentRegistry();
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.component_metadata.map(({ name, type, contractVersion, registryRelease }) =>
    ({ name, type, contractVersion, registryRelease })), [{
      name: "Heading",
      type: "UI.HEADING",
      contractVersion: "1.0.0",
      registryRelease: "ui-registry-1.1.0"
    }]);
  assert.equal(result.component_metadata[0].schemaDigest, before.find(item =>
    item.type === "UI.HEADING" && item.contractVersion === "1.0.0" &&
    item.registryRelease === "ui-registry-1.1.0").schemaDigest);
  assert.deepEqual(after, before);
});

test("rejects malformed COMPONENT signatures and body forms", () => {
  assert.ok(analyze(parse('⌭(Heading, "UI.HEADING", "1.0.0")')).diagnostics.some(item => item.code === "QX3190"));
  assert.ok(analyze(parse(validSource + " {\n  ◉(item, 1)\n}")).diagnostics.some(item => item.code === "QX3191"));
});

test("rejects unavailable exact component versions or registry releases", () => {
  const missingVersion = analyze(parse('⌭(Heading, "UI.HEADING", "9.0.0", "ui-registry-1.1.0")'));
  assert.equal(missingVersion.valid, false);
  assert.ok(missingVersion.diagnostics.some(item => item.code === "QX3192"));
  const missingRegistry = analyze(parse('⌭(Heading, "UI.HEADING", "1.0.0", "missing-registry")'));
  assert.ok(missingRegistry.diagnostics.some(item => item.code === "QX3192"));
});

test("rejects duplicate COMPONENT aliases", () => {
  const result = analyze(parse([
    '⌭(Heading, "UI.HEADING", "1.0.0", "ui-registry-1.1.0")',
    '⌭(Heading, "UI.TEXT_BLOCK", "1.0.0", "ui-registry-1.1.0")'
  ].join("\n")));
  assert.ok(result.diagnostics.some(item => item.code === "QX3193"));
});

test("rejects COMPONENT declarations nested inside a function", () => {
  const result = analyze(parse([
    '⌮(identity, {value: "NUM"}, "NUM") {',
    '  ⌭(Heading, "UI.HEADING", "1.0.0", "ui-registry-1.1.0")',
    '  ⤷(value)',
    '}'
  ].join("\n")));
  assert.ok(result.diagnostics.some(item => item.code === "QX3194"));
});
