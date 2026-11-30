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

test("emits deterministic Creation and Definition V2 metadata for all six declarations", () => {
  const result = analyzeSource(`
    ⬡(Application) {
      ⬢(User, { name: "TXT", age: "NUM", active: "BOOL" })
      ◈(UserCore, User)
      ⬣(UserCard, UserCore)
      ⟐(UserCore, "Café")
      ⟐(UserCard, 1001)
      ⬠(UserCard)
    }
  `);

  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.declarationsV2, {
    schema_version: "2.2",
    origin: {
      id: "g1:ORIGIN:Application",
      name: "Application",
      source_order: 0
    },
    forms: [{
      id: "g1:FORM:User",
      name: "User",
      fields: [
        { name: "name", type: "TXT" },
        { name: "age", type: "NUM" },
        { name: "active", type: "BOOL" }
      ],
      source_order: 0
    }],
    cores: [{
      id: "g1:CORE:UserCore",
      name: "UserCore",
      form: "User",
      form_id: "g1:FORM:User",
      source_order: 1
    }],
    seeds: [{
      id: "g1:SEED:UserCard",
      name: "UserCard",
      core: "UserCore",
      core_id: "g1:CORE:UserCore",
      source_order: 2
    }],
    root: {
      id: "g1:ROOT:UserCard",
      seed: "UserCard",
      seed_id: "g1:SEED:UserCard",
      source_order: 5
    },
    identities: [
      {
        id: "g1:IDENTITY:UserCard",
        target: "UserCard",
        target_kind: "SEED",
        target_id: "g1:SEED:UserCard",
        value: { type: "NUM", value: 1001 },
        identity_key: "NUM:1001",
        source_order: 4
      },
      {
        id: "g1:IDENTITY:UserCore",
        target: "UserCore",
        target_kind: "CORE",
        target_id: "g1:CORE:UserCore",
        value: { type: "TXT", value: "Café" },
        identity_key: "TXT:Café",
        source_order: 3
      }
    ]
  });
});

test("rejects Group 1 declarations outside ORIGIN and non-declaration statements inside it", () => {
  const result = analyzeSource(`
    ⬢(Outside, { name: "TXT" })
    ⬡(Application) {
      DATA.CREATE(value, 1)
    }
  `);

  const codes = result.diagnostics.map(item => item.code);
  assert.ok(codes.includes("QX3130"));
  assert.ok(codes.includes("QX3131"));
  assert.ok(codes.includes("QX3140"));
});

test("rejects empty schemas, duplicate fields, and unsupported FORM field types", () => {
  const result = analyzeSource(`
    ⬡(Application) {
      ⬢(Empty, {})
      ⬢(Invalid, { name: "TXT", name: "NUM", tags: "LIST" })
      ◈(UserCore, Invalid)
      ⬣(UserCard, UserCore)
      ⬠(UserCard)
    }
  `);

  const codes = result.diagnostics.map(item => item.code);
  assert.ok(codes.includes("QX3142"));
  assert.ok(codes.includes("QX3144"));
  assert.ok(codes.includes("QX3145"));
});

test("rejects unresolved FORM, CORE, and ROOT references", () => {
  const result = analyzeSource(`
    ⬡(Application) {
      ◈(UserCore, MissingForm)
      ⬣(UserCard, MissingCore)
      ⬠(MissingSeed)
    }
  `);

  const codes = result.diagnostics.map(item => item.code);
  assert.ok(codes.includes("QX3154"));
  assert.ok(codes.includes("QX3155"));
  assert.ok(codes.includes("QX3157"));
});

test("rejects duplicate identity targets and values and targets outside CORE or SEED", () => {
  const result = analyzeSource(`
    ⬡(Application) {
      ⬢(User, { name: "TXT" })
      ◈(UserCore, User)
      ⬣(UserCard, UserCore)
      ⟐(UserCore, "same")
      ⟐(UserCore, "another")
      ⟐(UserCard, "same")
      ⟐(UnknownTarget, "unique")
      ⬠(UserCard)
    }
  `);

  const codes = result.diagnostics.map(item => item.code);
  assert.ok(codes.includes("QX3152"));
  assert.ok(codes.includes("QX3153"));
  assert.ok(codes.includes("QX3158"));
});
