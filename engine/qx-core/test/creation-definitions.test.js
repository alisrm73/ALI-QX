import test from "node:test";
import assert from "node:assert/strict";

import { parse } from "../src/parser.js";
import { adaptGeometricAst } from "../src/geometric-ast-adapter.js";
import { analyzeCreationDefinitions } from "../src/creation-definitions.js";

function analyzeSource(source) {
  const parsed = parse(source);
  const program = adaptGeometricAst(parsed.program ?? parsed);
  return analyzeCreationDefinitions(program);
}

test("rejects multiple ORIGIN declarations in one module", () => {
  const result = analyzeSource(`
    ⬡(First) {}
    ⬡(Second) {}
  `);

  assert.ok(result.diagnostics.some(item => item.code === "QX3130"));
  assert.equal(result.consumed.size, 2);
});

test("counts malformed ROOT declarations when detecting duplicates", () => {
  const result = analyzeSource(`
    ⬡(Application) {
      ⬢(User, {
        name: "TXT"
      })
      ◈(UserCore, User)
      ⬣(UserCard, UserCore)
      ⬠("invalid")
      ⬠(UserCard)
    }
  `);

  const codes = result.diagnostics.map(item => item.code);

  assert.ok(codes.includes("QX3148"), "malformed ROOT must be rejected");
  assert.ok(codes.includes("QX3149"), "second ROOT must be rejected");
  assert.equal(result.declarations.root, "UserCard");
});

test("accepts a single valid ROOT declaration", () => {
  const result = analyzeSource(`
    ⬡(Application) {
      ⬢(User, {
        name: "TXT"
      })
      ◈(UserCore, User)
      ⬣(UserCard, UserCore)
      ⬠(UserCard)
    }
  `);

  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.declarations.root, "UserCard");
});
