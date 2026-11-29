const NODE_TYPES = Object.freeze({
  ORIGIN: "OriginDeclaration",
  FORM: "FormDefinition",
  CORE: "CoreEntityDeclaration",
  SEED: "ComponentDeclaration",
  ROOT: "RootSelectionDeclaration",
  IDENTITY: "IdentityDeclaration"
});

const GROUP1_TYPES = new Set(Object.values(NODE_TYPES));
const FIELD_TYPES = new Set(["TXT", "NUM", "BOOL"]);

const locationOf = node =>
  node?.location ?? { line: 1, column: 1, offset: 0 };

export function analyzeCreationDefinitions(program) {
  const diagnostics = [];
  const reported = new Set();

  const report = (code, message, node) => {
    const location = locationOf(node);
    const key = `${code}:${location.offset}:${message}`;

    if (!reported.has(key)) {
      reported.add(key);
      diagnostics.push({
        code,
        message,
        location
      });
    }
  };

  const declarations = {
    origin: null,
    forms: [],
    cores: [],
    seeds: [],
    root: null,
    identities: []
  };

  const topLevel = Array.isArray(program?.body) ? program.body : [];
  const origins = topLevel.filter(node => node?.type === NODE_TYPES.ORIGIN);
  const topLevelGroup1 = topLevel.filter(node => GROUP1_TYPES.has(node?.type));

  if (!origins.length && !topLevelGroup1.length) {
    return { declarations: null, diagnostics, consumed: new Set() };
  }

  if (origins.length !== 1) {
    report(
      "QX3130",
      `A module using creation definitions requires exactly one ORIGIN; found ${origins.length}`,
      origins[1] ?? topLevelGroup1[0] ?? program
    );
  }

  const origin = origins[0] ?? null;
  const consumed = new Set(topLevelGroup1);

  for (const node of topLevelGroup1) {
    if (node.type !== NODE_TYPES.ORIGIN) {
      report(
        "QX3131",
        "Creation definitions must be direct declarations inside ORIGIN",
        node
      );
    }
  }

  if (!origin) {
    return { declarations, diagnostics, consumed };
  }

  if (origins.length === 1) {
    consumed.add(origin);
  }

  if (origin.args?.length !== 1 || origin.args[0]?.type !== "Identifier") {
    report("QX3132", "ORIGIN expects exactly one Identifier name", origin);
  } else {
    declarations.origin = origin.args[0].name;
  }

  if (!Array.isArray(origin.body)) {
    report("QX3133", "ORIGIN requires a declaration body", origin);
    return { declarations, diagnostics, consumed };
  }

  if (origin.alternate !== null && origin.alternate !== undefined) {
    report("QX3134", "ORIGIN does not allow an alternate branch", origin);
  }

  const names = new Map();
  const identitiesByTarget = new Set();
  const identityValues = new Set();
  let rootCount = 0;

  const registerName = (name, kind, node) => {
    if (typeof name !== "string" || !name.length) {
      report("QX3135", `${kind} requires a valid name`, node);
      return false;
    }

    if (names.has(name)) {
      report(
        "QX3136",
        `Duplicate creation-definition name: ${name}`,
        node
      );
      return false;
    }

    names.set(name, { kind, node });
    return true;
  };

  const checkDeclarationShape = (node, expectedArgs, label) => {
    if (node.args?.length !== expectedArgs) {
      report(
        "QX3137",
        `${label} expects exactly ${expectedArgs} argument(s)`,
        node
      );
    }

    if (node.body !== null && node.body !== undefined) {
      report("QX3138", `${label} does not allow a body`, node);
    }

    if (node.alternate !== null && node.alternate !== undefined) {
      report("QX3139", `${label} does not allow an alternate branch`, node);
    }
  };

  for (const node of origin.body) {
    if (!GROUP1_TYPES.has(node?.type) || node.type === NODE_TYPES.ORIGIN) {
      report(
        "QX3140",
        "ORIGIN may contain only direct FORM, CORE, SEED, ROOT and IDENTITY declarations",
        node ?? origin
      );
      continue;
    }

    switch (node.type) {
      case NODE_TYPES.FORM: {
        checkDeclarationShape(node, 2, "FORM");

        const [nameNode, schema] = node.args ?? [];

        if (nameNode?.type !== "Identifier") {
          report("QX3141", "FORM name must be an Identifier", nameNode ?? node);
          break;
        }

        const name = nameNode.name;
        if (!registerName(name, "FORM", node)) break;

        if (schema?.type !== "RecordLiteral" || !Array.isArray(schema.fields) || !schema.fields.length) {
          report("QX3142", "FORM requires a non-empty RecordLiteral schema", schema ?? node);
          break;
        }

        const fields = [];
        const fieldNames = new Set();

        for (const field of schema.fields) {
          if (!field || typeof field.name !== "string" || !field.name.length) {
            report("QX3143", "FORM field requires a valid name", field ?? schema);
            continue;
          }

          if (fieldNames.has(field.name)) {
            report("QX3144", `Duplicate FORM field: ${field.name}`, field);
            continue;
          }

          fieldNames.add(field.name);

          if (
            field.value?.type !== "StringLiteral" ||
            !FIELD_TYPES.has(field.value.value)
          ) {
            report(
              "QX3145",
              `FORM field ${field.name} must use "TXT", "NUM" or "BOOL"`,
              field.value ?? field
            );
            continue;
          }

          fields.push({
            name: field.name,
            type: field.value.value
          });
        }

        declarations.forms.push({ name, fields });
        break;
      }

      case NODE_TYPES.CORE: {
        checkDeclarationShape(node, 2, "CORE");
        const [nameNode, formNode] = node.args ?? [];

        if (nameNode?.type !== "Identifier" || formNode?.type !== "Identifier") {
          report("QX3146", "CORE expects a name and a FORM reference", node);
          break;
        }

        if (registerName(nameNode.name, "CORE", node)) {
          declarations.cores.push({
            name: nameNode.name,
            form: formNode.name
          });
        }
        break;
      }

      case NODE_TYPES.SEED: {
        checkDeclarationShape(node, 2, "SEED");
        const [nameNode, coreNode] = node.args ?? [];

        if (nameNode?.type !== "Identifier" || coreNode?.type !== "Identifier") {
          report("QX3147", "SEED expects a name and a CORE reference", node);
          break;
        }

        if (registerName(nameNode.name, "SEED", node)) {
          declarations.seeds.push({
            name: nameNode.name,
            core: coreNode.name
          });
        }
        break;
      }

      case NODE_TYPES.ROOT: {
        rootCount += 1;
        checkDeclarationShape(node, 1, "ROOT");
        const [seedNode] = node.args ?? [];

        if (rootCount > 1) {
          report("QX3149", "ORIGIN allows exactly one ROOT declaration", node);
        }

        if (seedNode?.type !== "Identifier") {
          report("QX3148", "ROOT expects exactly one SEED reference", node);
          break;
        }

        if (declarations.root === null) {
          declarations.root = seedNode.name;
        }
        break;
      }

      case NODE_TYPES.IDENTITY: {
        checkDeclarationShape(node, 2, "IDENTITY");
        const [targetNode, valueNode] = node.args ?? [];

        if (targetNode?.type !== "Identifier") {
          report("QX3150", "IDENTITY target must be an Identifier", targetNode ?? node);
          break;
        }

        let value;

        if (valueNode?.type === "StringLiteral" && valueNode.value.length > 0) {
          value = { type: "TXT", value: valueNode.value.normalize("NFC") };
        } else if (
          valueNode?.type === "NumberLiteral" &&
          Number.isSafeInteger(valueNode.value)
        ) {
          value = { type: "NUM", value: valueNode.value };
        } else {
          report(
            "QX3151",
            "IDENTITY value must be a non-empty TXT literal or safe-integer NUM literal",
            valueNode ?? node
          );
          break;
        }

        if (identitiesByTarget.has(targetNode.name)) {
          report(
            "QX3152",
            `Duplicate IDENTITY target: ${targetNode.name}`,
            targetNode
          );
          break;
        }

        const identityKey = `${value.type}:${String(value.value)}`;

        if (identityValues.has(identityKey)) {
          report("QX3153", "IDENTITY values must be unique within ORIGIN", valueNode);
          break;
        }

        identitiesByTarget.add(targetNode.name);
        identityValues.add(identityKey);

        declarations.identities.push({
          target: targetNode.name,
          value
        });
        break;
      }
    }
  }

  const forms = new Set(declarations.forms.map(item => item.name));
  const cores = new Set(declarations.cores.map(item => item.name));
  const seeds = new Set(declarations.seeds.map(item => item.name));

  for (const core of declarations.cores) {
    if (!forms.has(core.form)) {
      report(
        "QX3154",
        `CORE ${core.name} references an unknown FORM: ${core.form}`,
        names.get(core.name)?.node ?? origin
      );
    }
  }

  for (const seed of declarations.seeds) {
    if (!cores.has(seed.core)) {
      report(
        "QX3155",
        `SEED ${seed.name} references an unknown CORE: ${seed.core}`,
        names.get(seed.name)?.node ?? origin
      );
    }
  }

  if (declarations.root === null) {
    report("QX3156", "ORIGIN requires exactly one ROOT declaration", origin);
  } else if (!seeds.has(declarations.root)) {
    report(
      "QX3157",
      `ROOT references an unknown SEED: ${declarations.root}`,
      origin
    );
  }

  for (const identity of declarations.identities) {
    if (!cores.has(identity.target) && !seeds.has(identity.target)) {
      report(
        "QX3158",
        `IDENTITY target must reference a CORE or SEED: ${identity.target}`,
        origin
      );
    }
  }


  const stableNameOrder = (a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

  const stableId = (kind, name) =>
    `g1:${kind}:${encodeURIComponent(name)}`;

  const sourceOrder = (type, name) =>
    origin.body.findIndex(node =>
      node?.type === type &&
      node.args?.[0]?.name === name
    );

  const formIds = new Map(
    declarations.forms.map(item => [
      item.name,
      stableId("FORM", item.name)
    ])
  );

  const coreIds = new Map(
    declarations.cores.map(item => [
      item.name,
      stableId("CORE", item.name)
    ])
  );

  const seedIds = new Map(
    declarations.seeds.map(item => [
      item.name,
      stableId("SEED", item.name)
    ])
  );

  const declarationsV2 = {
    schema_version: "2.2",

    origin: {
      id: stableId("ORIGIN", declarations.origin),
      name: declarations.origin,
      source_order: topLevel.indexOf(origin)
    },

    forms: declarations.forms
      .map(item => ({
        id: formIds.get(item.name),
        name: item.name,
        fields: item.fields.map(field => ({ ...field })),
        source_order: sourceOrder(NODE_TYPES.FORM, item.name)
      }))
      .sort((a, b) => a.target < b.target ? -1 : a.target > b.target ? 1 : 0),

    cores: declarations.cores
      .map(item => ({
        id: coreIds.get(item.name),
        name: item.name,
        form: item.form,
        form_id: formIds.get(item.form) ?? null,
        source_order: sourceOrder(NODE_TYPES.CORE, item.name)
      }))
      .sort(stableNameOrder),

    seeds: declarations.seeds
      .map(item => ({
        id: seedIds.get(item.name),
        name: item.name,
        core: item.core,
        core_id: coreIds.get(item.core) ?? null,
        source_order: sourceOrder(NODE_TYPES.SEED, item.name)
      }))
      .sort(stableNameOrder),

    root: declarations.root === null ? null : {
      id: stableId("ROOT", declarations.root),
      seed: declarations.root,
      seed_id: seedIds.get(declarations.root) ?? null,
      source_order: sourceOrder(NODE_TYPES.ROOT, declarations.root)
    },

    identities: declarations.identities
      .map(item => {
        const targetId =
          coreIds.get(item.target) ??
          seedIds.get(item.target) ??
          null;

        const targetKind = coreIds.has(item.target)
          ? "CORE"
          : seedIds.has(item.target)
            ? "SEED"
            : null;

        return {
          id: stableId("IDENTITY", item.target),
          target: item.target,
          target_kind: targetKind,
          target_id: targetId,
          value: { ...item.value },
          identity_key:
            `${item.value.type}:${String(item.value.value)}`,
          source_order: origin.body.findIndex(node =>
            node?.type === NODE_TYPES.IDENTITY &&
            node.args?.[0]?.name === item.target
          )
        };
      })
      .sort((a, b) => a.target < b.target ? -1 : a.target > b.target ? 1 : 0)
  };

  return {
    declarations,
    declarationsV2,
    diagnostics,
    consumed
  };
}
