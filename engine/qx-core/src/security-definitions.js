// Group 8 — Security & Permissions
// Declarative definitions only. No authentication, encryption, or access enforcement.
export const SECURITY_DEFINITION_SIGNATURES = Object.freeze({
  SECURITY: [],
  AUTH: ["identity"],
  PERMISSION: ["subject", "action"],
  ACCESS: ["subject", "resource"],
  ENCRYPT: ["data"],
  VALIDATE: ["data"],
});

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function analyzeSecurityDefinitions(program) {
  const declarations = [];
  const diagnostics = [];
  const consumed = new Set();
  const seen = new Set();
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

    if (
      value.type === "GeometricStatement" &&
      value.group === "SECURITY_PERMISSIONS"
    ) {
      consumed.add(value);
      const signature = SECURITY_DEFINITION_SIGNATURES[value.symbol];

      if (!signature) {
        report("QX3080", "Unknown Group 8 declaration.", value);
        return;
      }

      if (!Array.isArray(value.args) || value.args.length !== signature.length) {
        report(
          "QX3081",
          `${value.symbol} expects exactly ${signature.length} identifier argument(s).`,
          value
        );
        return;
      }

      const values = value.args.map(getIdentifier);
      if (values.some((item) => item === null)) {
        report("QX3082", `${value.symbol} arguments must be valid identifiers.`, value);
        return;
      }

      if (value.body != null || value.alternate != null) {
        report("QX3083", `${value.symbol} does not allow a body or alternate branch.`, value);
        return;
      }

      const fields = Object.fromEntries(
        signature.map((field, index) => [field, values[index]])
      );
      const key = JSON.stringify([value.symbol, ...values]);

      if (seen.has(key)) {
        report("QX3084", `Duplicate ${value.symbol} declaration.`, value);
        return;
      }
      seen.add(key);

      declarations.push({
        kind: value.symbol,
        fields,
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
