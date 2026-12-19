import { resolveCommand } from "./command-registry.js";
import { resolveAction } from "./action-registry.js";
import { adaptGeometricAst } from "./geometric-ast-adapter.js";
import { analyzeCreationDefinitions } from "./creation-definitions.js";
import { analyzeIntegrationDefinitions } from "./integration-definitions.js";
import { analyzeSecurityDefinitions } from "./security-definitions.js";
import { resolveUIComponent } from "./ui-component-runtime.js";
import { analyzeProjectLifecycle } from "./project-lifecycle-language.js";

const TYPES = new Set(["TXT", "NUM", "BOOL", "LIST", "RECORD"]);
const VALUE_TYPES = [...TYPES];
const GEOMETRIC_EXPRESSION_TYPES = new Set([
  "NumberLiteral", "StringLiteral", "BooleanLiteral", "NullLiteral", "Identifier",
  "GroupExpression", "ListLiteral", "RecordLiteral", "UnaryExpression", "BinaryExpression",
  "CommandCallExpression", "GeometricCallExpression", "CallExpression", "MemberExpression"
]);
const GEOMETRIC_ARGUMENT_SCHEMAS = Object.freeze({
  DATA: ["Identifier", "Expression"],
  STORE: ["Identifier", "Expression"],
  FETCH: ["Identifier"],
  VALUE: ["Identifier", "Expression"],
  RECORD: ["Identifier", "RecordLiteral"],
  COLLECTION: ["Identifier"]
});
const loc = node => node?.location ?? { line: 1, column: 1, offset: 0 };

class TypeCell {
  constructor(label = "") { this.parent = this; this.allowed = new Set(VALUE_TYPES); this.label = label; this.evidence = null; }
}
function root(cell) { if (cell.parent !== cell) cell.parent = root(cell.parent); return cell.parent; }
function unify(a, b, node) {
  const x = root(a), y = root(b); if (x === y) return;
  const common = new Set([...x.allowed].filter(type => y.allowed.has(type)));
  y.parent = x; x.allowed = common; x.evidence ??= y.evidence ?? node;
}
const concrete = type => { const c = new TypeCell(type); c.allowed = new Set([type]); return c; };
const typeOf = cell => { const r = root(cell); return r.allowed.size === 1 ? [...r.allowed][0] : "UNKNOWN"; };

class Scope {
  constructor(parent = null, kind = "module") { this.parent = parent; this.kind = kind; this.symbols = new Map(); }
  lookup(name) { for (let s = this; s; s = s.parent) if (s.symbols.has(name)) return { symbol: s.symbols.get(name), scope: s }; return null; }
}

export function analyze(program, options = {}) {
  const semanticProgram = adaptGeometricAst(program);
  const creationAnalysis = analyzeCreationDefinitions(semanticProgram);
  const integrationAnalysis = analyzeIntegrationDefinitions(semanticProgram);
  const securityAnalysis = analyzeSecurityDefinitions(semanticProgram);
  const projectLifecycleAnalysis = analyzeProjectLifecycle(semanticProgram);
  const diagnostics = [...creationAnalysis.diagnostics, ...integrationAnalysis.diagnostics, ...securityAnalysis.diagnostics, ...projectLifecycleAnalysis.diagnostics], moduleScope = new Scope(), functions = new Map();
  const reported = new Set();
  const report = (code, message, node) => {
    const l = loc(node), key = `${code}:${l.offset}:${message}`;
    if (!reported.has(key)) { reported.add(key); diagnostics.push({ code, message, location: l }); }
  };

  function geometricArguments(node, scope) {
    const schema = GEOMETRIC_ARGUMENT_SCHEMAS[node.symbol];
    const args = Array.isArray(node.args) ? node.args : [];
    if (!schema) {
      args.forEach(arg => expression(arg, scope));
      return;
    }

    if (args.length !== schema.length) {
      report(
        "QX3028",
        "Geometric symbol " + node.symbol + " expects exactly " + schema.length +
          " argument(s), received " + args.length,
        node
      );
    }

    args.forEach((arg, index) => {
      const expected = schema[index];
      if (!expected) {
        expression(arg, scope);
        return;
      }

      const valid = expected === "Identifier"
        ? arg?.type === "Identifier"
        : expected === "RecordLiteral"
          ? arg?.type === "RecordLiteral"
          : GEOMETRIC_EXPRESSION_TYPES.has(arg?.type);

      if (!valid) {
        report(
          "QX3028",
          "Geometric symbol " + node.symbol + " argument " + (index + 1) +
            " must be " + expected,
          arg ?? node
        );
      }

      // Identifier-designator positions are syntax-only here. Resolving their
      // names would add a declaration/existence rule not included in this contract.
      if (expected === "Expression" || (expected === "RecordLiteral" && !valid) || (!valid && GEOMETRIC_EXPRESSION_TYPES.has(arg?.type))) {
        expression(arg, scope);
      }
    });
  }
  const constrain = (cell, types, node, code, message) => {
    const r = root(cell);
    if (r.allowed.size === 1 && r.allowed.has("ERROR")) return true;
    const common = [...r.allowed].filter(type => types.includes(type));
    if (!common.length) { report(code, message, node); return false; }
    r.allowed = new Set(common); r.evidence ??= node; return true;
  };
  const join = (a, b, node, code = "QX3031", message = "Conflicting type constraints") => {
    const x = root(a), y = root(b);
    if (x === y) return true;
    if ((x.allowed.size === 1 && x.allowed.has("ERROR")) ||
        (y.allowed.size === 1 && y.allowed.has("ERROR"))) return true;
    if (![...x.allowed].some(type => y.allowed.has(type))) { report(code, message, node); return false; }
    unify(x, y, node); return true;
  };

  // MODULE is a compile-time, module-top-level declaration. Its metadata is
  // retained in semantic analysis; it does not alter runtime or QIR behavior.
  const moduleDeclarations = semanticProgram.body.filter(node => node.type === "ModuleDeclaration");
  let moduleMetadata = null;
  let moduleDeclarationSeen = false;
  for (const node of moduleDeclarations) {
    const duplicate = moduleDeclarationSeen;
    moduleDeclarationSeen = true;
    if (duplicate) {
      report("QX3182", "A source module may declare MODULE at most once", node);
      continue;
    }
    const args = node.geometricArgs ?? [];
    if (args.length !== 1 || args[0]?.type !== "Identifier") {
      report("QX3180", "MODULE expects exactly one Identifier argument", node);
      continue;
    }
    if (node.geometricBodyPresent || node.geometricAlternatePresent) {
      report("QX3181", "MODULE does not allow a body or alternate branch", node);
      continue;
    }
    moduleMetadata = { name: args[0].name, location: loc(node) };
  }

  // COMPONENT declarations resolve immutable host registry records at compile time only.
  const componentDeclarations = semanticProgram.body.filter(node => node.type === "GeometricComponentDeclaration");
  const componentMetadata = [];
  const componentAliases = new Set();
  for (const node of componentDeclarations) {
    const args = node.geometricArgs ?? [];
    const alias = args[0];
    const validSignature = args.length === 4 && alias?.type === "Identifier" &&
      args[1]?.type === "StringLiteral" && args[2]?.type === "StringLiteral" &&
      args[3]?.type === "StringLiteral";
    if (!validSignature) {
      report("QX3190", "COMPONENT expects (alias Identifier, component type StringLiteral, pinned version StringLiteral, registry release StringLiteral)", node);
      continue;
    }
    const aliasName = alias.name;
    if (componentAliases.has(aliasName)) {
      report("QX3193", "Duplicate COMPONENT alias in this source module: " + aliasName, alias);
      continue;
    }
    componentAliases.add(aliasName);
    if (node.geometricBodyPresent || node.geometricAlternatePresent) {
      report("QX3191", "COMPONENT declarations do not allow a body or alternate branch", node);
      continue;
    }
    try {
      const record = resolveUIComponent(args[1].value, args[2].value, args[3].value);
      componentMetadata.push({
        name: aliasName,
        type: record.type,
        contractVersion: record.contractVersion,
        registryRelease: record.registryRelease,
        schemaDigest: record.schemaDigest,
        location: loc(node)
      });
    } catch {
      report("QX3192", "COMPONENT does not resolve to an exact available host registry release", node);
    }
  }

  // EVENT declarations define module-local payload schemas at compile time only.
  // They never dispatch, subscribe, register listeners, or create handlers.
  const eventDeclarations = semanticProgram.body.filter(node => node.type === "GeometricEventDeclaration");
  const eventMetadata = [];
  const eventNames = new Set();
  for (const node of eventDeclarations) {
    const args = node.geometricArgs ?? [];
    const nameNode = args[0];
    const schemaNode = args[1];
    if (args.length !== 2 || nameNode?.type !== "Identifier" || schemaNode?.type !== "RecordLiteral") {
      report("QX3200", "EVENT expects (eventName Identifier, payload RecordLiteral)", node);
      continue;
    }
    const eventName = nameNode.name;
    if (eventNames.has(eventName)) {
      report("QX3203", "Duplicate EVENT name in this source module: " + eventName, nameNode);
      continue;
    }
    eventNames.add(eventName);
    if (node.geometricBodyPresent || node.geometricAlternatePresent) {
      report("QX3201", "EVENT declarations do not allow a body or alternate branch", node);
      continue;
    }
    const fields = [];
    const fieldNames = new Set();
    let validSchema = true;
    for (const field of schemaNode.fields ?? []) {
      if (fieldNames.has(field.name)) {
        report("QX3202", "Duplicate EVENT payload field: " + field.name, field);
        validSchema = false;
        continue;
      }
      fieldNames.add(field.name);
      const type = field.value?.type === "StringLiteral" ? field.value.value : null;
      if (!TYPES.has(type)) {
        report("QX3204", "EVENT payload field " + field.name + " must use NUM, TXT, BOOL, LIST, or RECORD", field.value ?? field);
        validSchema = false;
        continue;
      }
      fields.push({ name: field.name, type, location: loc(field) });
    }
    if (validSchema) {
      eventMetadata.push({
        name: eventName,
        payload: fields.map(({ name, type }) => ({ name, type })),
        location: loc(node)
      });
    }
  }

  // Register every function before analyzing bodies, enabling forward references.
  // Geometric Group 10 declarations carry explicit types; legacy FUNCTION keeps inference.
  for (const node of semanticProgram.body) if (node.type === "FunctionDeclaration") {
    if (functions.has(node.name)) {
      report("QX3001", "Duplicate function declaration: " + node.name, node);
      continue;
    }
    const params = (node.params ?? []).map(p => ({ node: p, cell: new TypeCell(`${node.name}.${p.name}`) }));
    const fn = {
      node, params, result: new TypeCell(`${node.name}.return`),
      returnNodes: [], valueReturnNodes: [], voidReturnNodes: [], valueUses: [],
      calls: [], isGeometric: node.geometricSymbol === "FUNCTION"
    };
    if (fn.isGeometric) {
      const args = node.geometricArgs ?? [];
      if (args.length !== 3 || args[0]?.type !== "Identifier" ||
          args[1]?.type !== "RecordLiteral" || args[2]?.type !== "StringLiteral") {
        report("QX3160", "FUNCTION expects (name Identifier, parameter RecordLiteral, return-type StringLiteral)", node);
      }
      if (!node.geometricBodyPresent) report("QX3161", "FUNCTION requires a body", node);
      if (node.geometricAlternatePresent) report("QX3162", "FUNCTION does not allow an alternate branch", node);
      const declared = node.declaredParameterTypes ?? [];
      const names = new Set();
      for (let i = 0; i < declared.length; i++) {
        const item = declared[i];
        if (!item.name || names.has(item.name)) {
          report("QX3163", "FUNCTION parameter names must be unique valid identifiers", item);
          continue;
        }
        names.add(item.name);
        if (!TYPES.has(item.type)) {
          report("QX3164", "FUNCTION parameter " + item.name + " has an unsupported type", item);
          continue;
        }
        if (fn.params[i]) fn.params[i].cell.allowed = new Set([item.type]);
      }
      if (!TYPES.has(node.declaredReturnType)) {
        report("QX3165", "FUNCTION return type must be one of NUM, TXT, BOOL, LIST, RECORD", node);
      } else {
        fn.result.allowed = new Set([node.declaredReturnType]);
      }
    }
    functions.set(node.name, fn);
  }

  function statementContains(parent, target) {
    if (!parent || typeof parent !== "object") return false;
    if (parent === target) return true;
    return Object.values(parent).some(value =>
      Array.isArray(value) ? value.some(item => statementContains(item, target)) :
      value && typeof value === "object" ? statementContains(value, target) : false);
  }

  function declare(scope, name, cell, node, kind = "variable") {
    if (scope.symbols.has(name)) { report("QX3001", "Duplicate declaration in the same scope: " + name, node); return null; }
    if (scope.kind === "function" && scope.parent?.symbols.has(name)) { report("QX3002", "A local name cannot shadow a module variable: " + name, node); return null; }
    const symbol = { name, cell, kind, location: loc(node) }; scope.symbols.set(name, symbol); return symbol;
  }

  function expression(node, scope, requireValue = true, expected = null) {
    if (!node) return concrete("NULL");
    let out;
    switch (node.type) {
      case "NumberLiteral": out = concrete("NUM"); break;
      case "StringLiteral": out = concrete("TXT"); break;
      case "BooleanLiteral": out = concrete("BOOL"); break;
      case "NullLiteral": out = concrete("NULL"); break;
      case "Identifier": {
        const found = scope.lookup(node.name);
        if (!found) { report("QX3003", "Undeclared identifier: " + node.name, node); out = concrete("ERROR"); }
        else out = found.symbol.cell;
        break;
      }
      case "MemberExpression": {
        const property = node.property?.name;
        const rootObject = node.object?.type === "MemberExpression" ? node.object.object : node.object;
        const rootBinding = rootObject?.type === "Identifier" ? scope.lookup(rootObject.name) : null;
        if (!rootBinding || rootBinding.symbol.kind !== "recover_error") {
          report("QX3237", "Only the read-only RECOVER error record exposes member fields", node);
          expression(node.object, scope);
          out = concrete("ERROR");
        } else if (node.object?.type === "MemberExpression" && node.object.property?.name === "location" &&
            ["line", "column", "offset"].includes(property)) {
          out = concrete("NUM");
        } else {
          const fields = { code: "TXT", message: "TXT", location: "RECORD" };
          if (!Object.hasOwn(fields, property)) {
            report("QX3238", "Unknown RECOVER error field: " + property, node.property ?? node);
            out = concrete("ERROR");
          } else if (node.object?.type === "MemberExpression") {
            report("QX3239", "Only location.line, location.column, and location.offset are nested RECOVER fields", node);
            out = concrete("ERROR");
          } else out = concrete(fields[property]);
        }
        break;
      }
      case "GroupExpression": out = expression(node.expression, scope, requireValue); break;
      case "ListLiteral": node.elements.forEach(e => expression(e, scope)); out = concrete("LIST"); break;
      case "RecordLiteral": {
        const names = new Set();
        let valid = true;
        for (const field of node.fields ?? []) {
          if (names.has(field.name)) {
            report("QX3028", "Duplicate RECORD field: " + field.name, field);
            valid = false;
          }
          names.add(field.name);
          const fieldType = typeOf(expression(field.value, scope));
          if (fieldType === "NULL" || fieldType === "ERROR") {
            report("QX3028", "RECORD field values must be non-NULL supported QX values", field.value);
            valid = false;
          }
        }
        out = concrete(valid ? "RECORD" : "ERROR");
        break;
      }
      case "UnaryExpression": {
        const arg = expression(node.argument, scope);
        if (node.operator === "NOT") { constrain(arg, ["BOOL"], node, "QX3004", "NOT requires BOOL"); out = concrete("BOOL"); }
        else { constrain(arg, ["NUM"], node, "QX3005", "Unary " + node.operator + " requires NUM"); out = concrete("NUM"); }
        break;
      }
      case "BinaryExpression": {
        const left = expression(node.left, scope), right = expression(node.right, scope), op = node.operator;
        if (["-", "*", "/", "%"].includes(op)) {
          constrain(left, ["NUM"], node.left, "QX3006", op + " requires two NUM operands");
          constrain(right, ["NUM"], node.right, "QX3006", op + " requires two NUM operands"); out = concrete("NUM");
        } else if (op === "+") {
          join(left, right, node, "QX3007", "+ requires two NUM operands or two TXT operands"); constrain(left, ["NUM", "TXT"], node, "QX3007", "+ requires two NUM operands or two TXT operands"); out = left;
        } else if (["AND", "OR"].includes(op)) {
          constrain(left, ["BOOL"], node.left, "QX3008", op + " requires two BOOL operands");
          constrain(right, ["BOOL"], node.right, "QX3008", op + " requires two BOOL operands"); out = concrete("BOOL");
        } else if (["==", "!="].includes(op)) {
          join(left, right, node, "QX3009", op + " requires operands of the same compatible type");
          const equalityTypes = node.geometricOperator === "EQUAL"
            ? ["NUM", "TXT", "BOOL"] : ["NUM", "TXT", "BOOL", "LIST"];
          constrain(left, equalityTypes, node, "QX3009",
            node.geometricOperator === "EQUAL"
              ? "Geometric EQUAL requires matching NUM, TXT, or BOOL operands"
              : op + " requires operands of the same compatible type");
          out = concrete("BOOL");
        } else if ([">", ">=", "<", "<="].includes(op)) {
          join(left, right, node, "QX3010", op + " requires two NUM operands or two TXT operands"); constrain(left, ["NUM", "TXT"], node, "QX3010", op + " requires two NUM operands or two TXT operands"); out = concrete("BOOL");
        } else out = concrete("ERROR");
        break;
      }
      case "CommandCallExpression": {
        const cmd = resolveCommand(node.domain, node.command);
        if (!cmd) { report("QX3011", "Unknown command: " + node.domain + "." + node.command, node); node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break; }
        if (cmd.id === "DATA.COUNT") {
          if (node.args.length !== cmd.signature.parameters.length) { report("QX3013", "DATA.COUNT expects exactly one argument", node); node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break; }
          const arg = expression(node.args[0], scope); constrain(arg, [cmd.signature.parameters[0].type], node.args[0], "QX3014", "DATA.COUNT expects LIST"); out = concrete(cmd.signature.result.type); break;
        }
        if (cmd.id === "DATA.ADD" || cmd.id === "DATA.REMOVE") {
          if (node.args.length !== cmd.signature.parameters.length) { report("QX3041", cmd.id + " expects exactly two arguments", node); node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break; }
          const list = expression(node.args[0], scope); constrain(list, [cmd.signature.parameters[0].type], node.args[0], "QX3042", cmd.id + " first argument must be LIST");
          const value = expression(node.args[1], scope);
          const valueParameter = cmd.signature.parameters[1];
          const acceptedValueTypes = valueParameter.types ?? [valueParameter.type];
          if (cmd.id === "DATA.ADD") constrain(value, acceptedValueTypes, node.args[1], "QX3062", "DATA.ADD value does not match its registered signature");
          if (cmd.id === "DATA.REMOVE") constrain(value, acceptedValueTypes, node.args[1], "QX3043", "DATA.REMOVE index must be NUM");
          out = concrete(cmd.signature.result.type); break;
        }
        if (cmd.id === "UI.SHOW" || cmd.id === "UI.TEXT" || cmd.id === "UI.TREE") {
          report("QX3045", cmd.id + " is a UI statement and cannot be used as an expression", node);
          node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break;
        }
        if (cmd.id === "INTEGRATION.REQUEST") {
          if (node.args.length !== cmd.signature.parameters.length) {
            report("QX3050", "INTEGRATION.REQUEST expects connector, operation, and JSON payload text", node);
            node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break;
          }
          node.args.forEach((arg, index) =>
            constrain(expression(arg, scope), [cmd.signature.parameters[index].type], arg, "QX3051", "INTEGRATION.REQUEST argument " + (index + 1) + " must be TXT"));
          out = concrete(cmd.signature.result.type); break;
        }
        report("QX3012", "This command has no approved value-returning expression contract", node); node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break;
      }
      case "GeometricCallExpression": {
        if (node.group === "EXECUTION_PROCESSING" && node.symbol === "COMPUTE") {
          const args = Array.isArray(node.args) ? node.args : [];
          if (args.length !== 1) {
            report("QX3028", "COMPUTE expects exactly one NUM expression", node);
            args.forEach(arg => expression(arg, scope));
            out = concrete("ERROR");
          } else {
            const value = expression(args[0], scope);
            constrain(value, ["NUM"], args[0], "QX3005", "COMPUTE requires a NUM expression");
            out = concrete("NUM");
          }
        } else if (node.group === "EXECUTION_PROCESSING" && ["PROCESS", "EXECUTE", "FINISH"].includes(node.symbol)) {
          report("QX3028", "Geometric symbol " + node.symbol + " is statement-only and cannot be used as an expression", node);
          geometricArguments(node, scope);
          out = concrete("ERROR");
        } else if (node.group === "EXECUTION_PROCESSING" && node.symbol === "TRANSFORM") {
          const args = Array.isArray(node.args) ? node.args : [];
          const targetNode = args[1];
          const targetType = targetNode?.type === "StringLiteral" ? targetNode.value : null;
          if (args.length !== 2 || !["NUM", "TXT", "BOOL"].includes(targetType)) {
            report("QX3028", 'TRANSFORM expects a value and a target type string: "NUM", "TXT", or "BOOL"', node);
            args.forEach(arg => expression(arg, scope));
            out = concrete("ERROR");
          } else {
            const source = expression(args[0], scope);
            const allowedSources = targetType === "TXT" ? ["NUM", "BOOL", "TXT"] :
              targetType === "NUM" ? ["TXT", "NUM"] : ["TXT", "BOOL"];
            constrain(source, allowedSources, args[0], "QX3005",
              "TRANSFORM cannot convert the source value to " + targetType);
            out = concrete(targetType);
          }
        } else if (node.group === "CONDITIONS_DECISIONS" &&
            ["EQUAL", "GREATER", "LESS"].includes(node.symbol)) {
          const args = Array.isArray(node.args) ? node.args : [];
          report("QX3105", node.symbol + " expects exactly two expression arguments", node);
          args.forEach(arg => expression(arg, scope));
          out = concrete("ERROR");
        } else if (node.group === "DATA_STORAGE" && node.symbol === "FETCH") {
          geometricArguments(node, scope);
          const reference = node.args?.[0];
          if (node.args?.length === 1 && reference?.type === "Identifier") {
            const found = scope.lookup(reference.name);
            if (!found) {
              report("QX3003", "Undeclared identifier: " + reference.name, reference);
              out = concrete("ERROR");
            } else if (!["data", "value", "collection", "record"].includes(found.symbol.kind)) {
              report("QX3028", "FETCH cannot read binding kind " + found.symbol.kind + ": " + reference.name, reference);
              out = concrete("ERROR");
            } else {
              out = found.symbol.cell;
            }
          } else {
            out = concrete("ERROR");
          }
        } else {
          if (node.group === "CREATION_DEFINITION" ||
              (node.group === "DATA_STORAGE" && node.symbol !== "FETCH")) {
            report("QX3028", "Geometric symbol " + node.symbol + " is statement-only and cannot be used as an expression", node);
          } else {
            report("QX3028", "Geometric symbol " + node.symbol + " has no approved semantic contract", node);
          }
          geometricArguments(node, scope);
          out = concrete("ERROR");
        }
        break;
      }
      case "CallExpression": {
        const fn = node.callee?.type === "Identifier" ? functions.get(node.callee.name) : null;
        if (node.geometricSymbol === "CALL" && node.callee?.type !== "Identifier") {
          report("QX3166", "CALL first argument must be a function Identifier", node.callee ?? node);
        }
        if (!fn) {
          report(node.geometricSymbol === "CALL" ? "QX3167" : "QX3033",
            "Unknown function: " + (node.callee?.name ?? "<expression>"), node.callee ?? node);
          node.args.forEach(a => expression(a, scope)); out = concrete("ERROR"); break;
        }
        if (requireValue) fn.valueUses.push(node);
        if (fn.isGeometric || node.geometricSymbol === "CALL") {
          const caller = [...functions.values()].find(candidate => candidate.node.body?.some(statement => statement === node || statementContains(statement, node)));
          if (caller) caller.calls.push(fn.node.name);
        }
        if (node.args.length !== fn.params.length) report(
          node.geometricSymbol === "CALL" ? "QX3168" : "QX3034",
          `${fn.node.name} expects ${fn.params.length} arguments, received ${node.args.length}`, node);
        node.args.forEach((arg, i) => {
          const actual = expression(arg, scope);
          if (fn.params[i]) join(fn.params[i].cell, actual, arg,
            node.geometricSymbol === "CALL" ? "QX3169" : "QX3037",
            `Argument ${i + 1} of ${fn.node.name} has an incompatible type`);
        });
        out = fn.result; break;
      }
      default: report("QX3016", "Unsupported expression node: " + node.type, node); out = concrete("ERROR");
    }
    if (expected) join(out, expected, node);
    return out;
  }

  function command(node, scope) {
    const cmd = resolveCommand(node.domain, node.command);
    if (!cmd) { report("QX3011", "Unknown command: " + node.domain + "." + node.command, node); node.args.forEach(a => expression(a, scope)); return; }
    if (cmd.id === "DATA.CREATE") {
      const signature = cmd.signature;
      if (node.args.length !== signature.parameters.length || node.args[0]?.type !== signature.parameters[0].type) {
        report("QX3017", "DATA.CREATE expects an identifier and an initial value", node);
        node.args.forEach(a => expression(a, scope));
        return;
      }
      const value = expression(node.args[1], scope), name = node.args[0].name;
      const parameter = signature.parameters[1];
      const acceptedTypes = parameter.types ?? (parameter.type ? [parameter.type] : []);
      if (parameter.notNull && typeOf(value) === "NULL") {
        report("QX3018", "DATA.CREATE cannot infer a variable type from NULL", node.args[1]);
        return;
      }
      if (acceptedTypes.length) constrain(value, acceptedTypes, node.args[1], "QX3018", "DATA.CREATE initial value must have an inferable type");
      declare(scope, name, value, node.args[0]);
      return;
    }
    if (cmd.id === "DATA.SET" || cmd.id === "DATA.SET_GLOBAL") {
      const signature = cmd.signature;
      if (node.args.length !== signature.parameters.length || node.args[0]?.type !== signature.parameters[0].type) {
        report("QX3019", cmd.id + " expects an identifier and a value", node);
        node.args.forEach(a => expression(a, scope));
        return;
      }
      const found = scope.lookup(node.args[0].name);
      if (!found) {
        report("QX3003", "Undeclared identifier: " + node.args[0].name, node.args[0]);
        expression(node.args[1], scope);
        return;
      }
      if (["value", "recover_error"].includes(found.symbol.kind)) report("QX3028", "Cannot reassign immutable binding: " + node.args[0].name, node.args[0]);
      if (cmd.id === "DATA.SET" && scope.kind === "function" && found.scope.kind !== "function")
        report("QX3020", "Use DATA.SET_GLOBAL to update a module variable inside a function", node);
      if (signature.result.scope === "function" && scope.kind !== "function")
        report("QX3021", "DATA.SET_GLOBAL is only valid inside a function", node);
      if (signature.result.targetScope === "module" && found.scope.kind !== "module")
        report("QX3021", "DATA.SET_GLOBAL requires an existing module variable", node.args[0]);
      join(found.symbol.cell, expression(node.args[1], scope), node.args[1], "QX3022", "Assigned value has a different type from variable " + node.args[0].name);
      return;
    }
    if (["PROCESS.ADD", "PROCESS.CALCULATE", "PROCESS.COMPARE"].includes(cmd.id)) {
      const required = cmd.signature.parameters[0].variableType;
      if (node.args.length !== cmd.signature.parameters.length || node.args[0]?.type !== "Identifier") { report("QX3023", cmd.id + " expects a target identifier and an expression", node); node.args.forEach(a => expression(a, scope)); return; }
      const found = scope.lookup(node.args[0].name);
      if (!found) report("QX3003", "Undeclared target: " + node.args[0].name, node.args[0]);
      else {
        if (found.symbol.kind === "value") report("QX3028", "Cannot modify immutable VALUE binding: " + node.args[0].name, node.args[0]);
        constrain(found.symbol.cell, [required], node.args[0], "QX3024", cmd.id + " target must be " + required);
        if (scope.kind === "function" && found.scope.kind !== "function")
          report("QX3020", "Use DATA.SET_GLOBAL inside a function to update a module variable", node);
      }
      constrain(expression(node.args[1], scope), [cmd.signature.parameters[1].resultType], node.args[1], "QX3025", cmd.id + " expression must produce " + cmd.signature.parameters[1].resultType); return;
    }
    if (cmd.id === "DATA.ADD" || cmd.id === "DATA.REMOVE") {
      report("QX3044", cmd.id + " is an expression and cannot be used as a command statement", node);
      node.args.forEach(a => expression(a, scope));
      return;
    }
    if (cmd.id === "DATA.COUNT") {
      if (node.args.length !== cmd.signature.parameters.length) {
        report("QX3013", "DATA.COUNT expects exactly one argument", node);
        node.args.forEach(a => expression(a, scope));
        return;
      }
      const parameter = cmd.signature.parameters[0];
      const expectedTypes = parameter.types ?? [parameter.type];
      constrain(expression(node.args[0], scope), expectedTypes, node.args[0], "QX3014", "DATA.COUNT expects LIST");
      return;
    }
    if (cmd.id === "UI.SHOW" || cmd.id === "UI.TEXT" || cmd.id === "UI.TREE") {
      if (node.args.length !== cmd.signature.parameters.length) {
        report("QX3046", cmd.id + " expects exactly one argument", node);
        node.args.forEach(a => expression(a, scope));
        return;
      }
      const diagnostics = {
        "UI.SHOW": ["QX3061", "UI.SHOW argument does not match its registered signature"],
        "UI.TEXT": ["QX3047", "UI.TEXT argument does not match its registered signature"],
        "UI.TREE": ["QX3060", "UI.TREE argument does not match its registered signature"]
      };
      node.args.forEach((arg, index) => {
        const parameter = cmd.signature.parameters[index];
        const value = expression(arg, scope);
        const acceptedTypes = parameter.types ?? (parameter.type ? [parameter.type] : null);
        const [code, message] = diagnostics[cmd.id];
        if (acceptedTypes) constrain(value, acceptedTypes, arg, code, message);
      });
      return;
    }
    if (cmd.id === "INTEGRATION.REQUEST") {
      report("QX3052", "INTEGRATION.REQUEST is a value-returning expression and cannot be used as a command statement", node);
      node.args.forEach(a => expression(a, scope));
      return;
    }
    if (!["DATA.CREATE", "DATA.SET", "DATA.SET_GLOBAL"].includes(cmd.id) && !cmd.enabled) {
      report("QX3040", "Command has no approved semantic contract: " + cmd.id, node);
      node.args.forEach(a => expression(a, scope));
      return;
    }
    node.args.forEach(a => expression(a, scope));
  }

  function execute(node, scope) {
    const args = Array.isArray(node.args) ? node.args : [];
    if (node.body !== null && node.body !== undefined) {
      report("QX3080", "EXECUTE does not allow a body", node);
    }
    if (node.alternate) report("QX3080", "EXECUTE does not allow an alternate branch", node);
    const commandNode = args[0];
    const commandId = commandNode?.type === "StringLiteral" ? commandNode.value : null;
    const separator = typeof commandId === "string" ? commandId.indexOf(".") : -1;
    if (separator <= 0 || separator !== commandId.lastIndexOf(".")) {
      report("QX3081", 'EXECUTE requires a canonical command id string such as "DATA.CREATE"', node);
      args.slice(1).forEach(arg => expression(arg, scope));
      return;
    }
    const domain = commandId.slice(0, separator);
    const name = commandId.slice(separator + 1);
    const registered = resolveCommand(domain, name);
    if (!registered || registered.id !== commandId || !registered.enabled ||
        registered.signatureStatus !== "specified" || !registered.signature ||
        registered.statementExecutable !== true || registered.signature.result?.asynchronous === true) {
      report("QX3082", "EXECUTE command is not an approved synchronous statement command: " + commandId, node);
      args.slice(1).forEach(arg => expression(arg, scope));
      return;
    }
    if (node.body !== null && node.body !== undefined || node.alternate) {
      args.slice(1).forEach(arg => expression(arg, scope));
      if (Array.isArray(node.body)) block(node.body, scope);
      if (node.alternate) block(Array.isArray(node.alternate) ? node.alternate : [node.alternate], scope);
      return;
    }
    command({
      type: "CommandStatement", domain: registered.domain, command: registered.name,
      args: args.slice(1), location: node.location
    }, scope);
  }

  function action(node, scope) {
    const args = Array.isArray(node.args) ? node.args : [];
    if (node.body !== null && node.body !== undefined) report("QX3086", "ACTION does not allow a body", node);
    if (node.alternate) report("QX3086", "ACTION does not allow an alternate branch", node);
    const actionNode = args[0];
    const actionId = actionNode?.type === "StringLiteral" ? actionNode.value : null;
    const registered = resolveAction(actionId);
    if (!registered || registered.id !== actionId || !registered.enabled ||
        registered.execution !== "SYNC" || !registered.signature) {
      report("QX3087", "ACTION requires an enabled, registered synchronous action id", actionNode ?? node);
      args.slice(1).forEach(arg => expression(arg, scope));
      return;
    }
    if (args.length !== registered.signature.parameters.length + 1) {
      report("QX3088", "ACTION " + actionId + " has an invalid argument count", node);
      args.slice(1).forEach(arg => expression(arg, scope));
      return;
    }
    if (node.body !== null && node.body !== undefined || node.alternate) {
      args.slice(1).forEach(arg => expression(arg, scope));
      return;
    }
    const value = expression(args[1], scope);
    constrain(value, registered.signature.parameters[0].types, args[1],
      "QX3089", "ACTION argument does not match the registered action signature");
  }

  let uiScreenCount = 0;
  const uiIds = new Set();

  function block(body, scope, fn = null, uiParent = null, allowScreen = false, processDepth = 0, loopDepth = 0) {
    let guaranteedReturn = false;
    for (const node of body) {
      if (creationAnalysis.consumed.has(node)) continue;
      if (integrationAnalysis.consumed.has(node)) continue;
      if (securityAnalysis.consumed.has(node)) continue;
      if (projectLifecycleAnalysis.consumed.has(node)) continue;
      if (uiParent && !(node.type === "GeometricStatement" && node.group === "INTERFACE_DESIGN")) {
        report("QX3070", "Only approved UI declarations are allowed inside a static UI tree", node);
        continue;
      }
      // Geometric statements without approved semantic contracts are rejected
      // uniformly, regardless of whether the adapter specialized their AST type.
      if (node.type === "GeometricStatement" || node.syntaxType === "GeometricStatement") {
        if (node.type === "ModuleDeclaration" || node.geometricSymbol === "MODULE") {
          report("QX3183", "MODULE declarations are allowed only at module top level", node);
          continue;
        }
        if (node.type === "GeometricEventDeclaration" || node.geometricSymbol === "EVENT") {
          report("QX3205", "EVENT declarations are allowed only at module top level", node);
          continue;
        }
        if (node.type === "GeometricTriggerDeclaration" || node.geometricSymbol === "TRIGGER") {
          report("QX3215", "TRIGGER declarations are allowed only at module top level", node);
          continue;
        }
        if (node.type === "GeometricComponentDeclaration" || node.geometricSymbol === "COMPONENT") {
          report("QX3194", "COMPONENT declarations are allowed only at module top level", node);
          continue;
        }
        if (node.group === "EXECUTION_PROCESSING") {
          if (node.symbol === "EXECUTE") {
            execute(node, scope);
          } else if (node.symbol === "ACTION") {
            action(node, scope);
          } else if (node.symbol === "PROCESS") {
            const args = Array.isArray(node.args) ? node.args : [];
            const hasBody = Array.isArray(node.body);
            if (args.length !== 0) {
              report("QX3083", "PROCESS expects no arguments", node);
              args.forEach(arg => expression(arg, scope));
            }
            if (!hasBody) report("QX3084", "PROCESS requires a body", node);
            if (node.alternate) report("QX3085", "PROCESS does not allow an alternate branch", node);
            // PROCESS deliberately reuses the caller's scope: declarations made
            // in the body remain visible after the block.
            if (hasBody && block(node.body, scope, fn, null, false, processDepth + 1, loopDepth)) guaranteedReturn = true;
          } else if (node.symbol === "FINISH") {
            const args = Array.isArray(node.args) ? node.args : [];
            if (args.length !== 0) {
              report("QX3090", "FINISH expects no arguments", node);
              args.forEach(arg => expression(arg, scope));
            }
            if (node.body !== null && node.body !== undefined)
              report("QX3091", "FINISH does not allow a body", node);
            if (node.alternate)
              report("QX3091", "FINISH does not allow an alternate branch", node);
            if (processDepth === 0)
              report("QX3092", "FINISH is only valid inside a PROCESS body", node);
          } else {
            report("QX3028", "Geometric execution symbol " + node.symbol + " has no approved statement contract", node);
            geometricArguments(node, scope);
          }
          continue;
        }
        if (node.group === "INTERFACE_DESIGN") {
          const args = Array.isArray(node.args) ? node.args : [];
          const hasBody = Array.isArray(node.body);
          if (node.alternate) report("QX3070", "Interface symbols do not allow alternate branches", node);
          if (node.symbol === "SCREEN") {
            if (fn || scope !== moduleScope || uiParent || !allowScreen) report("QX3070", "SCREEN is allowed only as a direct module-level statement", node);
            if (allowScreen && ++uiScreenCount > 1) report("QX3070", "A module may declare only one SCREEN", node);
            if (args.length !== 0) report("QX3070", "SCREEN expects no arguments", node);
            if (!hasBody) report("QX3070", "SCREEN requires a body", node);
            if (hasBody) block(node.body, scope, fn, "SCREEN");
          } else if (node.symbol === "WINDOW") {
            if (uiParent !== "SCREEN") report("QX3070", "WINDOW is allowed only as a direct child of SCREEN", node);
            if (args.length !== 2 || args[0]?.type !== "Identifier") {
              report("QX3070", "WINDOW expects an Identifier id and a TXT title expression", node);
              args.forEach((arg, index) => { if (index > 0) expression(arg, scope); });
            } else {
              if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(args[0].name)) report("QX3074", "UI node id must match the host component ID format", args[0]);
              else if (uiIds.has(args[0].name)) report("QX3071", "Duplicate UI node id: " + args[0].name, args[0]);
              else uiIds.add(args[0].name);
              constrain(expression(args[1], scope), ["TXT"], args[1], "QX3072", "WINDOW title must be TXT");
            }
            if (!hasBody || node.body.length === 0) report("QX3070", "WINDOW requires a non-empty body", node);
            if (hasBody) block(node.body, scope, fn, "WINDOW");
          } else if (node.symbol === "LAYOUT") {
            if (uiParent !== "SCREEN") report("QX3070", "LAYOUT is allowed only as a direct child of SCREEN", node);
            if (args.length !== 2 || args[0]?.type !== "Identifier" || args[1]?.type !== "StringLiteral" ||
                !["ROW", "COLUMN"].includes(args[1]?.value)) {
              report("QX3070", 'LAYOUT expects (Identifier id, "ROW" or "COLUMN")', node);
              args.forEach((arg, index) => { if (index > 1) expression(arg, scope); });
            } else {
              if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(args[0].name)) report("QX3074", "UI node id must match the host component ID format", args[0]);
              else if (uiIds.has(args[0].name)) report("QX3071", "Duplicate UI node id: " + args[0].name, args[0]);
              else uiIds.add(args[0].name);
            }
            if (!hasBody || node.body.length === 0) report("QX3070", "LAYOUT requires a non-empty body", node);
            if (hasBody) block(node.body, scope, fn, "LAYOUT");
          } else if (node.symbol === "BUTTON") {
            if (uiParent !== "SCREEN") report("QX3070", "BUTTON is allowed only as a direct child of SCREEN in V1", node);
            if (args.length !== 3 || args[0]?.type !== "Identifier" || args[2]?.type !== "Identifier") {
              report("QX3070", "BUTTON expects (Identifier id, TXT label, EVENT Identifier)", node);
              args.forEach((arg, index) => { if (index === 1) expression(arg, scope); });
            } else {
              if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(args[0].name)) report("QX3074", "UI node id must match the host component ID format", args[0]);
              else if (uiIds.has(args[0].name)) report("QX3071", "Duplicate UI node id: " + args[0].name, args[0]);
              else uiIds.add(args[0].name);
              constrain(expression(args[1], scope), ["TXT"], args[1], "QX3072", "BUTTON label must be TXT");
              if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(args[2].name)) report("QX3075", "BUTTON EVENT name must be a bounded QX Identifier", args[2]);
              const event = eventMetadata.find(item => item.name === args[2].name);
              if (!event) report("QX3075", "BUTTON event must resolve to a valid same-module EVENT", args[2]);
              else if (event.payload.length !== 0) report("QX3075", "BUTTON V1 requires an EVENT with an empty payload", args[2]);
              const triggerBound = semanticProgram.body.some(item =>
                item.type === "GeometricTriggerDeclaration" &&
                item.geometricArgs?.[0]?.type === "Identifier" &&
                item.geometricArgs[0].name === args[2].name);
              if (!triggerBound) report("QX3075", "BUTTON event requires an existing TRIGGER binding", args[2]);
            }
            if (hasBody) report("QX3070", "BUTTON does not allow a body", node);
          } else if (node.symbol === "PANEL") {
            if (!uiParent || !["SCREEN", "PANEL", "WINDOW", "LAYOUT"].includes(uiParent)) report("QX3070", "PANEL is allowed only inside SCREEN, PANEL, WINDOW, or LAYOUT", node);
            if (args.length !== 1 || args[0]?.type !== "Identifier") report("QX3070", "PANEL expects exactly one Identifier id", node);
            else if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(args[0].name)) report("QX3074", "UI node id must match the host component ID format", args[0]);
            else if (uiIds.has(args[0].name)) report("QX3071", "Duplicate UI node id: " + args[0].name, args[0]);
            else uiIds.add(args[0].name);
            if (!hasBody) report("QX3070", "PANEL requires a body", node);
            if (hasBody) block(node.body, scope, fn, "PANEL");
          } else if (node.symbol === "BLOCK") {
            if (!uiParent || !["SCREEN", "PANEL", "WINDOW", "LAYOUT"].includes(uiParent)) report("QX3070", "BLOCK is allowed only inside SCREEN, PANEL, WINDOW, or LAYOUT", node);
            if (args.length !== 2 || args[0]?.type !== "Identifier") {
              report("QX3070", "BLOCK expects an Identifier id and a TXT expression", node);
            } else {
              if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(args[0].name)) report("QX3074", "UI node id must match the host component ID format", args[0]);
              else if (uiIds.has(args[0].name)) report("QX3071", "Duplicate UI node id: " + args[0].name, args[0]);
              else uiIds.add(args[0].name);
              constrain(expression(args[1], scope), ["TXT"], args[1], "QX3072", "BLOCK content must be TXT");
            }
            if (hasBody) report("QX3070", "BLOCK does not allow a body", node);
          } else {
            report("QX3073", "Geometric UI symbol " + node.symbol + " is deferred and unavailable in this release", node);
          }
          continue;
        }
        if (node.group === "INPUT_OUTPUT") {
          const args = Array.isArray(node.args) ? node.args : [];
          const hasBody = node.body !== null && node.body !== undefined;
          if (hasBody) report("QX3094", node.symbol + " does not allow a body", node);
          if (node.alternate) report("QX3094", node.symbol + " does not allow an alternate branch", node);
          const arity = ({ INPUT: 1, OUTPUT: 1, READ: 2, WRITE: 2, DISPLAY: 1, RECEIVE: 2 })[node.symbol];
          if (arity === undefined) {
            report("QX3028", "Geometric input/output symbol " + node.symbol + " has no approved semantic contract", node);
            geometricArguments(node, scope);
            continue;
          }
          if (args.length !== arity) {
            report("QX3093", node.symbol + " expects exactly " + arity + " argument(s), received " + args.length, node);
            args.forEach(arg => expression(arg, scope));
            continue;
          }
          const targetBinding = targetNode => {
            if (targetNode?.type !== "Identifier") {
              report("QX3095", node.symbol + " target must be an Identifier", targetNode ?? node);
              return null;
            }
            const found = scope.lookup(targetNode.name);
            if (!found) {
              report("QX3003", "Undeclared identifier: " + targetNode.name, targetNode);
              return null;
            }
            if (!["data", "collection"].includes(found.symbol.kind)) {
              report("QX3096", node.symbol + " target must be a mutable DATA or COLLECTION binding", targetNode);
              return null;
            }
            return found.symbol;
          };
          if (node.symbol === "INPUT") {
            const target = targetBinding(args[0]);
            if (target) constrain(target.cell, ["TXT", "NUM", "BOOL"], args[0], "QX3097", "INPUT target must have type TXT, NUM, or BOOL");
          } else if (node.symbol === "OUTPUT" || node.symbol === "DISPLAY") {
            expression(args[0], scope);
          } else if (node.symbol === "READ" || node.symbol === "RECEIVE") {
            constrain(expression(args[0], scope), ["TXT"], args[0], "QX3098", node.symbol + " source must be TXT");
            targetBinding(args[1]);
          } else if (node.symbol === "WRITE") {
            constrain(expression(args[0], scope), ["TXT"], args[0], "QX3098", "WRITE destination must be TXT");
            expression(args[1], scope);
          }
          continue;
        }
        if (node.group === "ERRORS_DIAGNOSTICS") {
          const args = Array.isArray(node.args) ? node.args : [];
          const hasBody = Array.isArray(node.body);
          const hasAlternate = node.alternate !== null && node.alternate !== undefined;
          const textArgument = (arg, label) => {
            if (!arg) return false;
            constrain(expression(arg, scope), ["TXT"], arg, "QX3220",
              node.symbol + " " + label + " must be TXT");
            return true;
          };
          if (hasAlternate) report("QX3221", node.symbol + " does not allow an alternate branch", node);
          if (node.symbol === "WARNING" || node.symbol === "DEBUG") {
            if (args.length !== 1) report("QX3222", node.symbol + " expects exactly one TXT message", node);
            if (args[0]) textArgument(args[0], "message");
            for (const extra of args.slice(1)) expression(extra, scope);
            if (hasBody) report("QX3223", node.symbol + " does not allow a body", node);
          } else if (node.symbol === "ERROR") {
            if (args.length !== 2) report("QX3224", "ERROR expects a TXT code and TXT message", node);
            if (args[0]) textArgument(args[0], "code");
            if (args[1]) textArgument(args[1], "message");
            for (const extra of args.slice(2)) expression(extra, scope);
            if (hasBody) report("QX3223", "ERROR does not allow a body", node);
          } else if (node.symbol === "LOG") {
            if (args.length < 1 || args.length > 2) report("QX3225", "LOG expects a TXT message and an optional RECORD", node);
            if (args[0]) textArgument(args[0], "message");
            if (args[1]) {
              if (args[1].type !== "RecordLiteral") report("QX3226", "LOG fields must be a RECORD literal", args[1]);
              const fields = args[1].fields ?? [];
              const names = new Set();
              for (const field of fields) {
                if (names.has(field.name)) report("QX3227", "LOG field names must be unique", field);
                names.add(field.name);
                const value = expression(field.value, scope);
                if (field.value?.type !== "NullLiteral")
                  constrain(value, ["TXT", "NUM", "BOOL"], field.value, "QX3228",
                    "LOG fields must contain scalar TXT, NUM, BOOL, or NULL values");
              }
            }
            for (const extra of args.slice(2)) expression(extra, scope);
            if (hasBody) report("QX3223", "LOG does not allow a body", node);
          } else if (node.symbol === "EXCEPTION") {
            if (args.length !== 0) { report("QX3229", "EXCEPTION does not accept arguments", node); args.forEach(arg => expression(arg, scope)); }
            if (!hasBody) report("QX3230", "EXCEPTION requires a protected body", node);
            if (hasAlternate) report("QX3221", "EXCEPTION does not allow an alternate branch", node);
            const body = node.body ?? [];
            const recoveries = body.filter(item => item.group === "ERRORS_DIAGNOSTICS" && item.symbol === "RECOVER");
            if (recoveries.length !== 1) report("QX3231", "EXCEPTION requires exactly one final direct RECOVER clause", recoveries[1] ?? node);
            if (recoveries.length === 1 && body.at(-1) !== recoveries[0])
              report("QX3232", "RECOVER must be the final direct clause inside EXCEPTION", recoveries[0]);
            const recovery = recoveries[0] ?? null;
            const protectedBody = recovery ? body.filter(item => item !== recovery) : body;
            block(protectedBody, new Scope(scope, "exception"), fn, null, false, processDepth, loopDepth);
            if (recovery) {
              const recoverArgs = recovery.args ?? [];
              if (recoverArgs.length !== 1 || recoverArgs[0]?.type !== "Identifier")
                report("QX3233", "RECOVER expects exactly one error Identifier", recovery);
              if (!Array.isArray(recovery.body)) report("QX3234", "RECOVER requires a handler body", recovery);
              if (recovery.alternate) report("QX3235", "RECOVER does not allow an alternate branch", recovery);
              const handlerScope = new Scope(scope, "recover");
              if (recoverArgs[0]?.type === "Identifier")
                declare(handlerScope, recoverArgs[0].name, concrete("RECORD"), recoverArgs[0], "recover_error");
              block(recovery.body ?? [], handlerScope, fn, null, false, processDepth, loopDepth);
            }
          } else if (node.symbol === "RECOVER") {
            report("QX3236", "RECOVER is only valid as the final direct clause of EXCEPTION", node);
            if (hasBody) block(node.body, scope, fn, null, false, processDepth, loopDepth);
          }
          continue;
        }
        if (node.group === "DATA_STORAGE") {
          const hasBody = node.body !== null && node.body !== undefined;
          if (hasBody) {
            report("QX3028", "Geometric symbol " + node.symbol + " does not allow a body", node);
            if (Array.isArray(node.body)) block(node.body, scope, fn, null, false, processDepth, loopDepth);
          }
          if (node.alternate) {
            report("QX3028", "Geometric symbol " + node.symbol + " does not allow an alternate branch", node);
            block(Array.isArray(node.alternate) ? node.alternate : [node.alternate], scope, fn, null, false, processDepth, loopDepth);
          }
          geometricArguments(node, scope);
          const args = Array.isArray(node.args) ? node.args : [];
          if (node.symbol === "DATA" && args.length === 2 && args[0]?.type === "Identifier") {
            const value = expression(args[1], scope);
            const inferred = typeOf(value);
            if (inferred === "UNKNOWN" || ["NUM", "TXT", "BOOL", "LIST"].includes(inferred)) {
              // Function parameters and forward function results can be UNKNOWN
              // during the first pass. Preserve the shared TypeCell so call-site
              // constraints can resolve the binding before QIR lowering.
              declare(scope, args[0].name, value, args[0], "data");
            } else {
              report("QX3018", "DATA initial value must infer NUM, TXT, BOOL, or LIST", args[1]);
            }
          } else if (node.symbol === "STORE" && args.length === 2 && args[0]?.type === "Identifier") {
            const found = scope.lookup(args[0].name);
            const value = expression(args[1], scope);
            if (!found) {
              report("QX3003", "Undeclared identifier: " + args[0].name, args[0]);
            } else if (!["data", "collection"].includes(found.symbol.kind)) {
              report("QX3028", "STORE target is not a mutable DATA or COLLECTION binding: " + args[0].name, args[0]);
            } else {
              if (scope.kind === "function" && found.scope.kind !== "function")
                report("QX3020", "STORE cannot update a module binding from inside a function", node);
              join(found.symbol.cell, value, args[1], "QX3022", "Stored value has a different type from binding " + args[0].name);
            }
          } else if (node.symbol === "COLLECTION" && args.length === 1 && args[0]?.type === "Identifier") {
            declare(scope, args[0].name, concrete("LIST"), args[0], "collection");
          } else if (node.symbol === "VALUE" && args.length === 2 && args[0]?.type === "Identifier") {
            const value = expression(args[1], scope);
            const inferred = typeOf(value);
            if (!["NUM", "TXT", "BOOL", "LIST"].includes(inferred)) {
              report("QX3018", "VALUE initial value must infer NUM, TXT, BOOL, or LIST", args[1]);
            } else {
              declare(scope, args[0].name, value, args[0], "value");
            }
          } else if (node.symbol === "RECORD" && args.length === 2 && args[0]?.type === "Identifier" && args[1]?.type === "RecordLiteral") {
            const value = expression(args[1], scope);
            if (typeOf(value) === "RECORD") declare(scope, args[0].name, value, args[0], "record");
          } else if (node.symbol === "FETCH") {
            report("QX3028", "Geometric symbol FETCH is expression-only and cannot be used as a statement", node);
          } else if (!["DATA", "STORE", "COLLECTION", "VALUE", "RECORD", "FETCH"].includes(node.symbol)) {
            report("QX3028", "Geometric symbol " + node.symbol + " has no approved semantic contract", node);
          }
        } else {
          report("QX3028", "Geometric symbol " + node.symbol + " has no approved semantic contract", node);
          geometricArguments(node, scope);
          if (Array.isArray(node.body)) block(node.body, scope, fn, null, false, processDepth, loopDepth);
          if (node.alternate) block(Array.isArray(node.alternate) ? node.alternate : [node.alternate], scope, fn, null, false, processDepth, loopDepth);
        }
        continue;
      }
      switch (node.type) {
        case "GeometricElseBranch":
          report("QX3106", "ELSE is only valid as the final branch attached to IF or ELSE_IF", node);
          for (const arg of node.args ?? []) expression(arg, scope);
          if (Array.isArray(node.body)) block(node.body, scope, fn, null, false, processDepth, loopDepth);
          break;
        case "CommandStatement": command(node, scope); break;
        case "IfStatement": {
          if (node.geometricSymbol) {
            if (node.geometricArgs?.length !== 1) {
              report("QX3100", node.geometricSymbol + " expects exactly one BOOL condition", node);
              for (const arg of (node.geometricArgs ?? []).slice(1)) expression(arg, scope);
            }
            if (!node.geometricBodyPresent)
              report("QX3101", node.geometricSymbol + " requires a body", node);
            if (node.geometricSymbol === "ELSE_IF" && !node.geometricAttached)
              report("QX3102", "ELSE_IF is only valid as a branch attached to IF or ELSE_IF", node);
            const alternate = node.geometricAlternate;
            if (alternate?.symbol === "ELSE") {
              if (alternate.args?.length)
                report("QX3103", "ELSE does not accept arguments", alternate);
              if (!alternate.bodyPresent)
                report("QX3104", "ELSE requires a body", alternate);
              for (const arg of alternate.args ?? []) expression(arg, scope);
            }
          }
          constrain(expression(node.test, scope), ["BOOL"], node.test, "QX3026", "IF condition must be BOOL");
          const a = block(node.consequent, scope, fn, null, false, processDepth, loopDepth), b = node.alternate ? block(node.alternate, scope, fn, null, false, processDepth, loopDepth) : false;
          if (a && b) guaranteedReturn = true;
          break;
        }
        case "WhileStatement": {
          if (node.geometricSymbol === "LOOP") {
            const args = node.geometricArgs ?? [];
            if (args.length !== 1) {
              report("QX3110", "LOOP expects exactly one BOOL condition", node);
              args.slice(1).forEach(arg => expression(arg, scope));
            }
            if (!node.geometricBodyPresent) report("QX3111", "LOOP requires a body", node);
            if (node.geometricAlternatePresent) report("QX3112", "LOOP does not allow an alternate branch", node);
          }
          constrain(expression(node.test, scope), ["BOOL"], node.test, "QX3027",
            node.geometricSymbol === "LOOP" ? "LOOP condition must be BOOL" : "WHILE condition must be BOOL");
          block(node.body, scope, fn, null, false, processDepth, loopDepth + (node.geometricSymbol === "LOOP" ? 1 : 0));
          break;
        }
        case "RepeatStatement": {
          const args = node.geometricArgs ?? [];
          if (args.length !== 1) {
            report("QX3113", "REPEAT expects exactly one NUM count", node);
            args.slice(1).forEach(arg => expression(arg, scope));
          }
          if (!node.geometricBodyPresent) report("QX3114", "REPEAT requires a body", node);
          if (node.geometricAlternatePresent) report("QX3115", "REPEAT does not allow an alternate branch", node);
          constrain(expression(node.count, scope), ["NUM"], node.count, "QX3113", "REPEAT count must be NUM");
          block(node.body, scope, fn, null, false, processDepth, loopDepth + 1);
          break;
        }
        case "BreakStatement":
        case "ContinueStatement": {
          const isBreak = node.type === "BreakStatement";
          const args = node.geometricArgs ?? [];
          if (args.length) {
            report(isBreak ? "QX3116" : "QX3119",
              (isBreak ? "BREAK" : "CONTINUE") + " does not accept arguments", node);
            args.forEach(arg => expression(arg, scope));
          }
          if (node.geometricBodyPresent || node.geometricAlternatePresent)
            report(isBreak ? "QX3117" : "QX3120",
              (isBreak ? "BREAK" : "CONTINUE") + " does not allow a body or alternate", node);
          if (loopDepth === 0)
            report(isBreak ? "QX3118" : "QX3121",
              (isBreak ? "BREAK" : "CONTINUE") + " is only valid inside LOOP or REPEAT", node);
          break;
        }
        case "ReturnStatement": {
          if (node.geometricSymbol === "RETURN") {
            const args = node.geometricArgs ?? [];
            if (args.length > 1) {
              report("QX3122", "RETURN accepts at most one value", node);
              args.slice(1).forEach(arg => expression(arg, scope));
            }
            if (node.geometricBodyPresent || node.geometricAlternatePresent)
              report("QX3123", "RETURN does not allow a body or alternate", node);
          }
          const hasValue = node.argument !== null && node.argument !== undefined;
          const value = expression(node.argument, scope);
          if (!fn) report("QX3035", "RETURN is only valid inside a function", node);
          else {
            fn.returnNodes.push(node);
            if (hasValue) {
              fn.valueReturnNodes.push(node);
              join(fn.result, value, node.argument, "QX3038", `Return type conflicts with another return path in ${fn.node.name}`);
            } else {
              fn.voidReturnNodes.push(node);
            }
          }
          guaranteedReturn = true; break;
        }
        case "ExitStatement": {
          const args = node.geometricArgs ?? [];
          if (args.length) {
            report("QX3125", "EXIT does not accept arguments", node);
            args.forEach(arg => expression(arg, scope));
          }
          if (node.geometricBodyPresent || node.geometricAlternatePresent)
            report("QX3126", "EXIT does not allow a body or alternate", node);
          guaranteedReturn = true;
          break;
        }
        case "ExpressionStatement":
          // Legacy procedure calls remain statements. Geometric Group 10 CALL
          // is expression-only by its approved contract.
          if (node.expression?.geometricSymbol === "CALL")
            report("QX3170", "CALL is expression-only and cannot be a standalone statement", node);
          expression(node.expression, scope, node.expression?.type !== "CallExpression");
          break;
        case "FunctionDeclaration":
          report("QX3171", "FUNCTION declarations are allowed only at module top level", node);
          break;
        case "ModuleDeclaration":
          report("QX3183", "MODULE declarations are allowed only at module top level", node);
          break;
        default: report("QX3028", "Unsupported statement node: " + node.type, node);
      }
    }
    return guaranteedReturn;
  }

  // Module declarations are analyzed first to establish globals and function contracts.
  for (const node of semanticProgram.body) if (!["FunctionDeclaration", "ModuleDeclaration", "GeometricComponentDeclaration", "GeometricEventDeclaration", "GeometricTriggerDeclaration"].includes(node.type)) block([node], moduleScope, null, null, true);
  for (const fn of functions.values()) {
    const scope = new Scope(moduleScope, "function"); fn.scope = scope; fn.params.forEach(p => declare(scope, p.node.name, p.cell, p.node, "parameter"));
    const returnsAllPaths = block(fn.node.body, scope, fn);
    if (!fn.valueReturnNodes.length) {
      root(fn.result).allowed = new Set(["NULL"]);
    } else if (!returnsAllPaths) {
      report("QX3032", `Function ${fn.node.name} has a return path that can fall through without a value`, fn.node);
    }
  }

  for (const fn of functions.values()) {
    if (fn.voidReturnNodes.length && fn.valueReturnNodes.length)
      report("QX3038", `Function ${fn.node.name} cannot mix valueless and value-bearing return paths`, fn.node);
    if (fn.isGeometric && (fn.voidReturnNodes.length || !fn.valueReturnNodes.length))
      report("QX3172", "FUNCTION requires a value RETURN on every reachable completion path", fn.node);
  }

  // Group 10 V1 forbids direct and mutual recursion. Legacy FUNCTION syntax is unchanged.
  const visiting = new Set(), visited = new Set();
  function visitGeometricCalls(name, stack = []) {
    if (visiting.has(name)) {
      const cycle = [...stack, name];
      for (const member of new Set(cycle)) {
        const item = functions.get(member);
        if (item?.isGeometric) report("QX3173", "Recursive FUNCTION call cycle is not supported in V1", item.node);
      }
      return;
    }
    if (visited.has(name)) return;
    visiting.add(name);
    const item = functions.get(name);
    for (const target of item?.calls ?? []) visitGeometricCalls(target, [...stack, name]);
    visiting.delete(name);
    visited.add(name);
  }
  for (const fn of functions.values()) if (fn.isGeometric) visitGeometricCalls(fn.node.name);

  // Validate value use after every procedure/function result has been resolved;
  // this also handles forward calls and procedures returned through other functions.
  for (const fn of functions.values()) {
    if (!fn.valueReturnNodes.length && fn.valueUses.length)
      report("QX3039", `Procedure ${fn.node.name} is used where a returned value is required`, fn.valueUses[0]);
    if (fn.valueReturnNodes.length && typeOf(fn.result) === "NULL")
      report("QX3038", `Function ${fn.node.name} cannot return NULL as an inferable value`, fn.node);
  }

  // Resolve all constraints after the complete call graph and all function bodies have contributed evidence.
  const allCells = new Set();
  const collect = scope => { for (const symbol of scope.symbols.values()) allCells.add(root(symbol.cell)); };
  collect(moduleScope);
  for (const fn of functions.values()) {
    for (const p of fn.params) allCells.add(root(p.cell));
    allCells.add(root(fn.result));
  }
  for (const cell of allCells) if (root(cell).allowed.size > 1) {
    const r = root(cell);
    // Only report unresolved public function contracts and module symbols; locals are implementation details.
    if (r.label && (r.label.includes(".") || [...moduleScope.symbols.values()].some(s => root(s.cell) === r)))
      report("QX3036", `Cannot infer a unique type for ${r.label || "value"}`, r.evidence);
  }
  for (const symbol of moduleScope.symbols.values()) {
    const inferred = typeOf(symbol.cell);
    if (inferred === "NULL") report("QX3018", `DATA.CREATE cannot infer a variable type from NULL: ${symbol.name}`, { location: symbol.location });
    else if (inferred === "UNKNOWN") report("QX3036", `Cannot infer a unique type for module variable ${symbol.name}`, { location: symbol.location });
  }

  // TRIGGER binds a validated module-local EVENT schema to a geometric FUNCTION.
  // The resulting metadata is lowered only through the dedicated QIR 2.4 schema.
  const triggerMetadata = [];
  const triggerDeclarations = semanticProgram.body.filter(node => node.type === "GeometricTriggerDeclaration");
  const triggerBindings = new Set();
  const eventsByName = new Map(eventMetadata.map(event => [event.name, event]));
  for (const node of triggerDeclarations) {
    const args = node.geometricArgs ?? [];
    if (args.length !== 2 || args[0]?.type !== "Identifier" || args[1]?.type !== "Identifier") {
      report("QX3210", "TRIGGER expects exactly (eventName Identifier, handlerFunction Identifier)", node);
      continue;
    }
    if (node.geometricBodyPresent || node.geometricAlternatePresent) {
      report("QX3211", "TRIGGER does not allow a body or alternate branch", node);
      continue;
    }
    const eventName = args[0].name;
    const handlerName = args[1].name;
    if (triggerBindings.has(eventName)) {
      report("QX3212", "An EVENT may have at most one TRIGGER binding in V1: " + eventName, args[0]);
      continue;
    }
    triggerBindings.add(eventName);
    const event = eventsByName.get(eventName);
    if (!event) {
      report("QX3213", "TRIGGER event does not resolve to a valid same-module EVENT: " + eventName, args[0]);
      continue;
    }
    const handler = functions.get(handlerName);
    if (!handler || !handler.isGeometric) {
      report("QX3214", "TRIGGER handler must resolve to a same-module geometric FUNCTION: " + handlerName, args[1]);
      continue;
    }
    const eventFieldsByName = new Map(event.payload.map(field => [field.name, field.type]));
    const signatureMatches = handler.params.length === event.payload.length &&
      handler.params.every(parameter =>
        eventFieldsByName.has(parameter.node.name) &&
        typeOf(parameter.cell) === eventFieldsByName.get(parameter.node.name)
      );
    if (!signatureMatches) {
      report("QX3216", "TRIGGER handler parameters must exactly match EVENT payload field names and types", args[1]);
      continue;
    }
    triggerMetadata.push({
      event: eventName,
      handler: handlerName,
      payload: event.payload.map(({ name, type }) => ({ name, type })),
      location: loc(node)
    });
  }

  return {
    type: "SemanticAnalysis", valid: diagnostics.length === 0, diagnostics,
    creation_definitions: creationAnalysis.declarations,
    creation_definitions_v2: creationAnalysis.declarationsV2 ?? null,
    integration_definitions_v1: integrationAnalysis.declarations,
    security_definitions_v1: securityAnalysis.declarations,
    module_metadata: moduleMetadata,
    component_metadata: componentMetadata,
    event_metadata: eventMetadata,
    trigger_metadata: triggerMetadata,
    project_lifecycle_v1: projectLifecycleAnalysis.phases.length
      ? { phases: projectLifecycleAnalysis.phases, locations: projectLifecycleAnalysis.locations }
      : null,
    symbols: [...moduleScope.symbols.values()].map(({ name, cell, kind, location }) => ({ name, type: typeOf(cell), kind, location })),
    functions: [...functions.values()].map(fn => ({ name: fn.node.name, parameters: fn.params.map(p => ({ name: p.node.name, type: typeOf(p.cell) })), ...(options.includeFunctionSymbols === true ? { symbols: [...(fn.scope?.symbols.values() ?? [])].map(({ name, cell, kind, location }) => ({ name, type: typeOf(cell), kind, location })) } : {}), returnType: typeOf(fn.result), kind: typeOf(fn.result) === "NULL" ? "procedure" : "function" }))
  };
}
