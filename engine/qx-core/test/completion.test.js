import test from "node:test";
import assert from "node:assert/strict";
import { completeQXSource } from "../src/completion.js";

test("completes domains and registered commands from the canonical catalog", () => {
  const domain = completeQXSource("DA", 2);
  assert.ok(domain.suggestions.some(item => item.kind === "domain" && item.label === "DATA"));
  const command = completeQXSource("DATA.CR", 7);
  assert.equal(command.suggestions[0]?.label, "CREATE");
  assert.equal(command.suggestions[0]?.insertText, "CREATE()");
  assert.deepEqual(
    [command.suggestions[0].replaceStart, command.suggestions[0].replaceEnd, command.suggestions[0].cursorOffset],
    [5, 7, 7]
  );
});

test("uses lexer keyword metadata and never offers disabled commands", () => {
  assert.ok(completeQXSource("IF", 2).suggestions.some(item => item.kind === "keyword" && item.label === "IF"));
  assert.equal(completeQXSource("QX.", 3).suggestions.length, 0);
});

test("suppresses suggestions in comments and completed expressions", () => {
  assert.equal(completeQXSource("// comment", 10).context, "comment");
  assert.equal(completeQXSource("// comment", 10).suggestions.length, 0);
  assert.equal(completeQXSource("DATA.CREATE(total, 4)", 21).context, "expression");
  assert.equal(completeQXSource("DATA.CREATE(total, 4)", 21).suggestions.length, 0);
});

test("suggests parameter literals from the declared parameter type", () => {
  const result = completeQXSource("UI.TEXT(", 8);
  assert.equal(result.context, "parameter");
  assert.ok(result.suggestions.some(item => item.kind === "value" && item.insertText === '""' && item.detail === "TXT"));
});

test("suggests declared module bindings for identifier parameters", () => {
  const source = "DATA.CREATE(total, 4)\nDATA.SET(";
  const result = completeQXSource(source, source.length);
  assert.ok(result.suggestions.some(item => item.kind === "variable" && item.label === "total"));
});

test("suggests typed function-local variables inside their function", () => {
  const source = "FUNCTION calculate(amount)\nDATA.CREATE(localValue, 2)\nPROCESS.ADD(localValue, ";
  const result = completeQXSource(source, source.length);
  assert.ok(result.suggestions.some(item => item.kind === "variable" && item.label === "localValue" && item.detail === "NUM"));
});

test("keeps module and function mutation scopes distinct", () => {
  const functionMutation = "DATA.CREATE(globalTotal, 1)\nFUNCTION calculate()\nPROCESS.ADD(";
  const localOnly = completeQXSource(functionMutation, functionMutation.length);
  assert.equal(localOnly.suggestions.some(item => item.label === "globalTotal"), false);

  const globalMutation = "DATA.CREATE(globalTotal, 1)\nFUNCTION calculate()\nDATA.SET_GLOBAL(";
  const globals = completeQXSource(globalMutation, globalMutation.length);
  assert.ok(globals.suggestions.some(item => item.kind === "variable" && item.label === "globalTotal"));
});

test("infers same-type value suggestions from the target binding", () => {
  const source = "DATA.CREATE(total, 4)\nDATA.SET(total, ";
  const result = completeQXSource(source, source.length);
  assert.ok(result.suggestions.some(item => item.kind === "value" && item.detail === "NUM" && item.insertText === "0"));
});

test("searches the canonical geometric vocabulary by symbol name", () => {
  const result = completeQXSource("COLL", 4);
  assert.ok(result.suggestions.some(item => item.kind === "geometric" && item.label.includes("COLLECTION")));
  const statement = completeQXSource("", 0);
  assert.ok(statement.suggestions.some(item => item.kind === "geometric" && item.label.includes("ORIGIN")));
});

test("does not suggest immutable values as mutable assignment targets", () => {
  const source = "⊙(fixedValue, 1)\nDATA.SET(";
  const result = completeQXSource(source, source.length);
  assert.equal(result.suggestions.some(item => item.label === "fixedValue"), false);
});

test("rejects invalid cursor positions and oversized source without throwing", () => {
  assert.equal(completeQXSource("DATA.", 99).error.code, "QX_COMPLETION_CURSOR");
  assert.equal(completeQXSource("DATA.", -1).error.code, "QX_COMPLETION_CURSOR");
  assert.equal(completeQXSource("x".repeat(100001), 100001).error.code, "QX_SOURCE_LIMIT");
  assert.equal(completeQXSource(null).error.code, "QX_SOURCE_LIMIT");
});

test("bounds suggestion count and preserves unique suggestion identities", () => {
  const result = completeQXSource("", 0);
  assert.ok(result.suggestions.length <= 8);
  const keys = result.suggestions.map(item => item.kind + ":" + item.label);
  assert.equal(new Set(keys).size, keys.length);
});
