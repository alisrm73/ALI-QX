import { GEOMETRIC_SYMBOL_BY_GLYPH } from "./geometric-symbols.js";

const DIAGNOSTIC_NODE_TYPES = Object.freeze({
  WARNING: "WarningStatement", ERROR: "ErrorStatement", EXCEPTION: "ExceptionStatement",
  RECOVER: "RecoverClause", DEBUG: "DebugStatement", LOG: "LogStatement"
});

const DEFINITION_NODE_TYPES = Object.freeze({
  ORIGIN: "OriginDeclaration",
  FORM: "FormDefinition",
  CORE: "CoreEntityDeclaration",
  SEED: "ComponentDeclaration",
  ROOT: "RootSelectionDeclaration",
  IDENTITY: "IdentityDeclaration"
});

function cloneAndAdapt(value) {
  if (Array.isArray(value)) return value.map(cloneAndAdapt);
  if (!value || typeof value !== "object") return value;

  const cloned = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, cloneAndAdapt(child)])
  );

  if (value.type === "GeometricCallExpression" &&
      value.group === "CONDITIONS_DECISIONS" &&
      ["EQUAL", "GREATER", "LESS"].includes(value.symbol) &&
      Array.isArray(value.args) && value.args.length === 2) {
    return {
      type: "BinaryExpression",
      operator: value.symbol === "EQUAL" ? "==" : value.symbol === "GREATER" ? ">" : "<",
      left: cloned.args[0],
      right: cloned.args[1],
      geometricOperator: value.symbol,
      location: cloned.location
    };
  }

  if (value.type === "GeometricCallExpression" &&
      value.group === "CALLS_COMPONENTS" && value.symbol === "CALL") {
    const args = Array.isArray(cloned.args) ? cloned.args : [];
    return {
      type: "CallExpression",
      callee: args[0] ?? null,
      args: args.slice(1),
      geometricSymbol: "CALL",
      geometricGlyph: value.glyph,
      geometricArgs: args,
      syntaxType: "GeometricCallExpression",
      location: cloned.location
    };
  }

  if (value.type !== "GeometricStatement") return cloned;

  if (value.group === "CALLS_COMPONENTS" && value.symbol === "CALL") {
    const args = Array.isArray(cloned.args) ? cloned.args : [];
    const call = {
      type: "CallExpression",
      callee: args[0] ?? null,
      args: args.slice(1),
      geometricSymbol: "CALL",
      geometricGlyph: value.glyph,
      geometricArgs: args,
      syntaxType: "GeometricCallExpression",
      location: cloned.location
    };
    return {
      type: "ExpressionStatement",
      expression: call,
      syntaxType: "GeometricCallStatement",
      location: cloned.location
    };
  }

  if (value.group === "CONDITIONS_DECISIONS") {
    if (value.symbol === "ELSE") {
      return {
        type: "GeometricElseBranch",
        symbol: value.symbol,
        args: cloned.args,
        body: cloned.body,
        bodyPresent: Array.isArray(value.body),
        location: cloned.location
      };
    }
    if (value.symbol === "IF" || value.symbol === "ELSE_IF") {
      const alternateNode = cloned.alternate;
      const alternate = alternateNode?.type === "GeometricElseBranch"
        ? (Array.isArray(alternateNode.body) ? alternateNode.body : [])
        : alternateNode ? [alternateNode] : null;
      if (alternateNode?.type === "IfStatement") alternateNode.geometricAttached = true;
      return {
        type: "IfStatement",
        test: cloned.args?.[0] ?? null,
        consequent: Array.isArray(cloned.body) ? cloned.body : [],
        alternate,
        geometricSymbol: value.symbol,
        geometricArgs: cloned.args,
        geometricBodyPresent: Array.isArray(value.body),
        geometricAttached: false,
        geometricAlternate: alternateNode ? {
          symbol: alternateNode.symbol ?? alternateNode.geometricSymbol,
          args: alternateNode.args ?? alternateNode.geometricArgs ?? [],
          bodyPresent: alternateNode.bodyPresent ?? alternateNode.geometricBodyPresent ?? false,
          location: alternateNode.location
        } : null,
        location: cloned.location
      };
    }
  }

  if (value.group === "LOOPS_FLOW") {
    const args = Array.isArray(cloned.args) ? cloned.args : [];
    const metadata = {
      geometricSymbol: value.symbol,
      geometricGlyph: value.glyph,
      geometricArgs: args,
      geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined,
      location: cloned.location
    };

    switch (value.symbol) {
      case "LOOP":
        return {
          type: "WhileStatement",
          test: args[0] ?? null,
          body: Array.isArray(value.body) ? cloned.body : [],
          ...metadata
        };
      case "REPEAT":
        return {
          type: "RepeatStatement",
          count: args[0] ?? null,
          body: Array.isArray(value.body) ? cloned.body : [],
          ...metadata
        };
      case "BREAK":
        return { type: "BreakStatement", ...metadata };
      case "CONTINUE":
        return { type: "ContinueStatement", ...metadata };
      case "RETURN":
        return {
          type: "ReturnStatement",
          argument: args[0] ?? null,
          ...metadata
        };
      case "EXIT":
        return { type: "ExitStatement", ...metadata };
      default:
        return cloned;
    }
  }

  if (value.group === "CALLS_COMPONENTS" && value.symbol === "MODULE") {
    return {
      ...cloned,
      type: "ModuleDeclaration",
      geometricSymbol: "MODULE",
      geometricGlyph: value.glyph,
      geometricArgs: Array.isArray(cloned.args) ? cloned.args : [],
      geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined,
      syntaxType: "GeometricStatement"
    };
  }

  if (value.group === "CALLS_COMPONENTS" && value.symbol === "COMPONENT") {
    return {
      ...cloned,
      type: "GeometricComponentDeclaration",
      geometricSymbol: "COMPONENT",
      geometricGlyph: value.glyph,
      geometricArgs: Array.isArray(cloned.args) ? cloned.args : [],
      geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined,
      syntaxType: "GeometricStatement"
    };
  }

  if (value.group === "CALLS_COMPONENTS" && value.symbol === "EVENT") {
    return {
      ...cloned,
      type: "GeometricEventDeclaration",
      geometricSymbol: "EVENT",
      geometricGlyph: value.glyph,
      geometricArgs: Array.isArray(cloned.args) ? cloned.args : [],
      geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined,
      syntaxType: "GeometricStatement"
    };
  }

  if (value.group === "CALLS_COMPONENTS" && value.symbol === "TRIGGER") {
    return {
      ...cloned,
      type: "GeometricTriggerDeclaration",
      geometricSymbol: "TRIGGER",
      geometricGlyph: value.glyph,
      geometricArgs: Array.isArray(cloned.args) ? cloned.args : [],
      geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined,
      syntaxType: "GeometricStatement"
    };
  }

  if (value.group === "CALLS_COMPONENTS" && value.symbol === "FUNCTION") {
    const args = Array.isArray(cloned.args) ? cloned.args : [];
    const nameNode = args[0] ?? null;
    const schema = args[1]?.type === "RecordLiteral" ? args[1].fields : [];
    return {
      ...cloned,
      type: "FunctionDeclaration",
      name: nameNode?.type === "Identifier" ? nameNode.name : null,
      body: Array.isArray(cloned.body) ? cloned.body : [],
      params: schema.map(field => ({
        type: "Identifier",
        name: field.name,
        location: field.location ?? field.value?.location ?? cloned.location
      })),
      declaredParameterTypes: schema.map(field => ({
        name: field.name,
        type: field.value?.type === "StringLiteral" ? field.value.value : null,
        location: field.location ?? cloned.location
      })),
      declaredReturnType: args[2]?.type === "StringLiteral" ? args[2].value : null,
      geometricArgs: args,
      geometricSymbol: "FUNCTION",
      geometricGlyph: value.glyph,
      geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined,
      syntaxType: "GeometricStatement"
    };
  }

  const registered = GEOMETRIC_SYMBOL_BY_GLYPH.get(value.glyph);
  const diagnosticType = DIAGNOSTIC_NODE_TYPES[value.symbol];
  if (diagnosticType && registered?.name === value.symbol && registered?.group === "ERRORS_DIAGNOSTICS" && value.group === "ERRORS_DIAGNOSTICS") {
    return { ...cloned, type: diagnosticType, syntaxType: "GeometricStatement", geometricSymbol: value.symbol, geometricGlyph: value.glyph,
      geometricArgs: Array.isArray(cloned.args) ? cloned.args : [], geometricBodyPresent: Array.isArray(value.body),
      geometricAlternatePresent: value.alternate !== null && value.alternate !== undefined };
  }
  const specializedType = DEFINITION_NODE_TYPES[value.symbol];

  if (
    !registered ||
    registered.name !== value.symbol ||
    registered.group !== "CREATION_DEFINITION" ||
    value.group !== "CREATION_DEFINITION" ||
    !specializedType
  ) {
    return cloned;
  }

  return {
    ...cloned,
    type: specializedType,
    parentType: "DefinitionDeclaration",
    syntaxType: "GeometricStatement"
  };
}

/**
 * Creates a non-mutating semantic-AST view of the parser AST.
 *
 * Approved geometric declarations, conditional statements, and condition
 * expressions receive their semantic AST forms. Original symbol identity,
 * source locations, branch metadata, and malformed nodes remain available
 * for precise semantic diagnostics. Other geometric symbols stay syntactic.
 */
export function adaptGeometricAst(program) {
  if (!program || program.type !== "Program" || !Array.isArray(program.body)) {
    throw new TypeError("adaptGeometricAst expects a QX Program AST");
  }
  const adapted = cloneAndAdapt(program);
  adapted.body = adapted.body.map((node, index) => {
    const source = program.body[index];
    if (source?.type === "GeometricCallExpression" &&
        source.group === "CALLS_COMPONENTS" && source.symbol === "CALL") {
      return {
        type: "ExpressionStatement",
        expression: node,
        syntaxType: "GeometricCallExpression",
        location: node.location
      };
    }
    return node;
  });
  return adapted;
}
