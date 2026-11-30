// Group 7 — Linking & Communication
// Declarative, workspace-local definitions only. No network or external I/O.

export const INTEGRATION_DEFINITION_SIGNATURES = Object.freeze({
  CONNECT: ["name", "target"],
  LINK: ["source", "target"],
  BIND: ["component", "data"],
  IMPORT: ["module"],
  EXPORT: ["entity"],
  API: ["name"],
});

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function analyzeIntegrationDefinitions(program) {
  const declarations = [];
  const diagnostics = [];
  const consumed = new Set();
  const declarationNames = new Map();
  const linkRelationships = new Set();
  const bindRelationships = new Set();
  const visited = new WeakSet();
  const reported = new Set();

  const report = (code, message, node) => {
    const location = node?.location ?? null;
    const key = `${code}:${location?.offset ?? ""}:${message}`;
    if (reported.has(key)) return;
    reported.add(key);
    diagnostics.push({ code, message, location });
  };

  const getIdentifier = (arg) =>
    arg?.type === "Identifier" &&
    typeof arg.name === "string" &&
    IDENTIFIER.test(arg.name)
      ? arg.name
      : null;

  const visit = (value) => {
    if (!value || typeof value !== "object" || visited.has(value)) return;
    visited.add(value);

    if (Array.isArray(value)) {
      for (const child of value) visit(child);
      return;
    }

    if (value.type === "GeometricStatement" &&
        value.group === "LINKING_COMMUNICATION") {
      consumed.add(value);

      const signature = INTEGRATION_DEFINITION_SIGNATURES[value.symbol];
      if (!signature) {
        report("QX3070", "Unknown Group 7 declaration.", value);
        return;
      }

      if (!Array.isArray(value.args) || value.args.length !== signature.length) {
        report(
          "QX3071",
          `${value.symbol} expects exactly ${signature.length} identifier argument(s).`,
          value
        );
        return;
      }

      const values = value.args.map(getIdentifier);
      if (values.some((item) => item === null)) {
        report("QX3072", `${value.symbol} arguments must be valid identifiers.`, value);
        return;
      }

      if (value.body != null || value.alternate != null) {
        report("QX3075", `${value.symbol} does not allow a body or alternate branch.`, value);
        return;
      }

      const primary = values[0];

      if (["CONNECT", "API", "IMPORT", "EXPORT"].includes(value.symbol)) {
        const key = `${value.symbol}:${primary}`;
        if (declarationNames.has(key)) {
          report("QX3073", `Duplicate ${value.symbol} declaration: ${primary}`, value);
          return;
        }
        declarationNames.set(key, value);
      }

      if (value.symbol === "LINK") {
        const key = `${values[0]}->${values[1]}`;
        if (linkRelationships.has(key)) {
          report("QX3074", `Duplicate LINK relationship: ${key}`, value);
          return;
        }
        linkRelationships.add(key);
      }

      if (value.symbol === "BIND") {
        const key = `${values[0]}->${values[1]}`;
        if (bindRelationships.has(key)) {
          report("QX3076", `Duplicate BIND relationship: ${key}`, value);
          return;
        }
        bindRelationships.add(key);
      }

      declarations.push({
        kind: value.symbol,
        fields: Object.fromEntries(
          signature.map((field, index) => [field, values[index]])
        ),
        source_order: declarations.length,
      });
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      if (["location", "parent", "tokens", "comments"].includes(key)) continue;
      if (child && typeof child === "object") visit(child);
    }
  };

  visit(program?.body ?? program?.statements ?? program);

  return {
    declarations,
    diagnostics,
    consumed,
    valid: diagnostics.length === 0,
  };
}
