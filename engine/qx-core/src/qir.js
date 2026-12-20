import { resolveCommand } from "./command-registry.js";
import { resolveAction } from "./action-registry.js";
import { adaptGeometricAst } from "./geometric-ast-adapter.js";

function opTree(input) {
  const valueRefs = [], eventNames = []; let nodes = 0, valid = true; const ids = new Set();
  const exact = (object, keys) => object && Object.getPrototypeOf(object) === Object.prototype && Object.keys(object).sort().join(",") === keys.slice().sort().join(",");
  const visit = (node, depth) => {
    if (++nodes > 1000 || depth > 32 || !node || typeof node !== "object") { valid = false; return; }
    if (node.kind === "text") {
      if (!exact(node, ["kind", "valueRef"]) || typeof node.valueRef !== "string" || !/^v_[0-9]+$/.test(node.valueRef)) valid = false;
      else valueRefs.push(node.valueRef);
      return;
    }
    if (!exact(node, ["kind", "id", "type", "version", "props", "children"]) ||
        !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(node.id ?? "") ||
        !["UI.CONTAINER", "UI.TEXT_BLOCK", "UI.WINDOW", "UI.LAYOUT", "UI.BUTTON"].includes(node.type) ||
        node.version !== "1.0.0" || !node.props || Object.getPrototypeOf(node.props) !== Object.prototype ||
        !Array.isArray(node.children) || ids.has(node.id)) { valid = false; return; }
    ids.add(node.id);
    if (node.type === "UI.CONTAINER" || node.type === "UI.TEXT_BLOCK") {
      if (Object.keys(node.props).length !== 0) valid = false;
    } else if (node.type === "UI.WINDOW") {
      if (!exact(node.props, ["titleRef"]) || typeof node.props.titleRef !== "string" || !/^v_[0-9]+$/.test(node.props.titleRef)) valid = false;
      else valueRefs.push(node.props.titleRef);
    } else if (node.type === "UI.LAYOUT") {
      if (!exact(node.props, ["direction"]) || !["ROW", "COLUMN"].includes(node.props.direction)) valid = false;
    } else if (node.type === "UI.BUTTON") {
      if (!exact(node.props, ["labelRef", "eventName"]) ||
          typeof node.props.labelRef !== "string" || !/^v_[0-9]+$/.test(node.props.labelRef) ||
          typeof node.props.eventName !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(node.props.eventName) ||
          node.children.length !== 0) valid = false;
      else { valueRefs.push(node.props.labelRef); eventNames.push(node.props.eventName); }
    }
    if (node.type === "UI.TEXT_BLOCK" && (node.children.length !== 1 || node.children.some(child => child?.kind !== "text"))) valid = false;
    if (["UI.CONTAINER", "UI.WINDOW", "UI.LAYOUT"].includes(node.type) && node.children.some(child => child?.kind !== "component")) valid = false;
    if (["UI.WINDOW", "UI.LAYOUT"].includes(node.type) &&
        (node.children.length === 0 || node.children.some(child => !["UI.CONTAINER", "UI.TEXT_BLOCK"].includes(child?.type)))) valid = false;
    for (const child of node.children) visit(child, depth + 1);
  };
  if (!exact(input, ["schema", "version", "children"]) || input.schema !== "QX.UI.TREE" || input.version !== "1.0" || !Array.isArray(input.children)) valid = false;
  else for (const child of input.children) { if (child?.kind !== "component") valid = false; visit(child, 1); }
  return { valid, valueRefs, eventNames };
}
function validCreationDefinitions(value) {
  const exact = (object, keys) =>
    object !== null &&
    typeof object === "object" &&
    !Array.isArray(object) &&
    Object.getPrototypeOf(object) === Object.prototype &&
    Object.keys(object).sort().join(",") === [...keys].sort().join(",");

  const validName = name =>
    typeof name === "string" &&
    name.length > 0 &&
    name.normalize("NFC") === name;

  if (!exact(value, ["origin", "forms", "cores", "seeds", "root", "identities"])) return false;
  if (!validName(value.origin) || !Array.isArray(value.forms) ||
      !Array.isArray(value.cores) || !Array.isArray(value.seeds) ||
      !Array.isArray(value.identities) || !validName(value.root)) return false;

  const names = new Set();
  const addName = name => {
    if (!validName(name) || names.has(name)) return false;
    names.add(name);
    return true;
  };

  const forms = new Set();
  for (const form of value.forms) {
    if (!exact(form, ["name", "fields"]) || !addName(form.name) ||
        !Array.isArray(form.fields) || form.fields.length === 0) return false;

    forms.add(form.name);
    const fields = new Set();
    for (const field of form.fields) {
      if (!exact(field, ["name", "type"]) || !validName(field.name) ||
          fields.has(field.name) ||
          !["TXT", "NUM", "BOOL"].includes(field.type)) return false;
      fields.add(field.name);
    }
  }

  const cores = new Set();
  for (const core of value.cores) {
    if (!exact(core, ["name", "form"]) || !addName(core.name) ||
        !forms.has(core.form)) return false;
    cores.add(core.name);
  }

  const seeds = new Set();
  for (const seed of value.seeds) {
    if (!exact(seed, ["name", "core"]) || !addName(seed.name) ||
        !cores.has(seed.core)) return false;
    seeds.add(seed.name);
  }

  if (!seeds.has(value.root)) return false;

  const targets = new Set();
  const identityValues = new Set();

  for (const identity of value.identities) {
    if (!exact(identity, ["target", "value"]) ||
        !(cores.has(identity.target) || seeds.has(identity.target)) ||
        targets.has(identity.target) ||
        !exact(identity.value, ["type", "value"])) return false;

    targets.add(identity.target);
    const item = identity.value;

    if (item.type === "TXT") {
      if (typeof item.value !== "string" || item.value.length === 0 ||
          item.value.normalize("NFC") !== item.value) return false;
    } else if (item.type === "NUM") {
      if (!Number.isSafeInteger(item.value)) return false;
    } else {
      return false;
    }

    const key = JSON.stringify([item.type, item.value]);
    if (identityValues.has(key)) return false;
    identityValues.add(key);
  }

  return true;
}

function validIntegrationDefinitionsV1(value) {
  const signatures = {
    CONNECT: ["name", "target"],
    LINK: ["source", "target"],
    BIND: ["component", "data"],
    IMPORT: ["module"],
    EXPORT: ["entity"],
    API: ["name"],
  };
  if (!Array.isArray(value)) return false;
  return value.every((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const keys = Object.keys(item).sort();
    if (keys.join(",") !== "fields,kind,source_order") return false;
    const signature = signatures[item.kind];
    if (!signature || item.source_order !== index) return false;
    if (!item.fields || typeof item.fields !== "object" || Array.isArray(item.fields)) return false;
    if (Object.keys(item.fields).sort().join(",") !== [...signature].sort().join(",")) return false;
    return signature.every(key =>
      typeof item.fields[key] === "string" &&
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(item.fields[key])
    );
  });
}

function validSecurityDefinitionsV1(value) {
  const signatures = {
    SECURITY: [],
    AUTH: ["identity"],
    PERMISSION: ["subject", "action"],
    ACCESS: ["subject", "resource"],
    ENCRYPT: ["data"],
    VALIDATE: ["data"],
  };
  if (!Array.isArray(value)) return false;
  return value.every((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    if (Object.keys(item).sort().join(",") !== "fields,kind,source_order") return false;
    const signature = signatures[item.kind];
    if (!signature || item.source_order !== index) return false;
    if (!item.fields || typeof item.fields !== "object" || Array.isArray(item.fields)) return false;
    if (Object.keys(item.fields).sort().join(",") !== [...signature].sort().join(",")) return false;
    return signature.every((key) =>
      typeof item.fields[key] === "string" &&
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(item.fields[key])
    );
  });
}

function validCreationDefinitionsV2(value) {
  const exact = (object, keys) =>
    object !== null &&
    typeof object === "object" &&
    !Array.isArray(object) &&
    Object.getPrototypeOf(object) === Object.prototype &&
    Object.keys(object).sort().join(",") === [...keys].sort().join(",");

  const validName = name =>
    typeof name === "string" &&
    name.length > 0 &&
    name.normalize("NFC") === name;

  const stableId = (kind, name) =>
    "g1:" + kind + ":" + encodeURIComponent(name);

  const validOrder = order =>
    Number.isSafeInteger(order) && order >= 0;

  const sorted = (items, key = "name") =>
    items.every((item, index) =>
      index === 0 || items[index - 1][key] < item[key]
    );

  if (!exact(value, [
    "schema_version", "origin", "forms", "cores",
    "seeds", "root", "identities"
  ])) return false;

  if (
    value.schema_version !== "2.2" ||
    !exact(value.origin, ["id", "name", "source_order"]) ||
    !validName(value.origin.name) ||
    value.origin.id !== stableId("ORIGIN", value.origin.name) ||
    !validOrder(value.origin.source_order) ||
    !Array.isArray(value.forms) ||
    !Array.isArray(value.cores) ||
    !Array.isArray(value.seeds) ||
    !Array.isArray(value.identities) ||
    !exact(value.root, ["id", "seed", "seed_id", "source_order"])
  ) return false;

  const sourceOrders = new Set();

  const addOrder = order => {
    if (!validOrder(order) || sourceOrders.has(order)) return false;
    sourceOrders.add(order);
    return true;
  };

  const names = new Set();

  const addName = name => {
    if (!validName(name) || names.has(name)) return false;
    names.add(name);
    return true;
  };

  if (
    !sorted(value.forms) ||
    !sorted(value.cores) ||
    !sorted(value.seeds) ||
    !sorted(value.identities, "target")
  ) return false;

  const forms = new Map();

  for (const form of value.forms) {
    if (
      !exact(form, ["id", "name", "fields", "source_order"]) ||
      !addName(form.name) ||
      form.id !== stableId("FORM", form.name) ||
      !addOrder(form.source_order) ||
      !Array.isArray(form.fields) ||
      form.fields.length === 0
    ) return false;

    const fields = new Set();

    for (const field of form.fields) {
      if (
        !exact(field, ["name", "type"]) ||
        !validName(field.name) ||
        fields.has(field.name) ||
        !["TXT", "NUM", "BOOL"].includes(field.type)
      ) return false;

      fields.add(field.name);
    }

    forms.set(form.name, form.id);
  }

  const cores = new Map();

  for (const core of value.cores) {
    if (
      !exact(core, ["id", "name", "form", "form_id", "source_order"]) ||
      !addName(core.name) ||
      core.id !== stableId("CORE", core.name) ||
      !addOrder(core.source_order) ||
      !forms.has(core.form) ||
      core.form_id !== forms.get(core.form)
    ) return false;

    cores.set(core.name, core.id);
  }

  const seeds = new Map();

  for (const seed of value.seeds) {
    if (
      !exact(seed, ["id", "name", "core", "core_id", "source_order"]) ||
      !addName(seed.name) ||
      seed.id !== stableId("SEED", seed.name) ||
      !addOrder(seed.source_order) ||
      !cores.has(seed.core) ||
      seed.core_id !== cores.get(seed.core)
    ) return false;

    seeds.set(seed.name, seed.id);
  }

  if (
    !validName(value.root.seed) ||
    !seeds.has(value.root.seed) ||
    value.root.id !== stableId("ROOT", value.root.seed) ||
    value.root.seed_id !== seeds.get(value.root.seed) ||
    !addOrder(value.root.source_order)
  ) return false;

  const targets = new Set();
  const identityValues = new Set();

  for (const identity of value.identities) {
    if (
      !exact(identity, [
        "id", "target", "target_kind", "target_id",
        "value", "identity_key", "source_order"
      ]) ||
      !validName(identity.target) ||
      !addOrder(identity.source_order) ||
      !exact(identity.value, ["type", "value"])
    ) return false;

    const expectedTargetId =
      cores.get(identity.target) ?? seeds.get(identity.target) ?? null;

    const expectedKind = cores.has(identity.target)
      ? "CORE"
      : seeds.has(identity.target) ? "SEED" : null;

    if (
      !expectedTargetId ||
      targets.has(identity.target) ||
      identity.target_id !== expectedTargetId ||
      identity.target_kind !== expectedKind ||
      identity.id !== stableId("IDENTITY", identity.target)
    ) return false;

    targets.add(identity.target);

    const item = identity.value;

    if (item.type === "TXT") {
      if (
        typeof item.value !== "string" ||
        item.value.length === 0 ||
        item.value.normalize("NFC") !== item.value
      ) return false;
    } else if (item.type === "NUM") {
      if (!Number.isSafeInteger(item.value)) return false;
    } else {
      return false;
    }

    const key = item.type + ":" + String(item.value);

    if (
      identity.identity_key !== key ||
      identityValues.has(key)
    ) return false;

    identityValues.add(key);
  }

  return true;
}

const VALUE_TYPES = new Set(["NUM", "TXT", "BOOL", "LIST", "NULL", "RECORD"]);
const validType = (type, version) => VALUE_TYPES.has(type) && (type !== "RECORD" || ["1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(version));
const locationOf = node => {
  const value = node?.location ?? { line: 1, column: 1, offset: 0 };
  return { line: value.line, column: value.column, offset: value.offset };
};
const fail = (code, message, node = null) => {
  const error = new Error(message);
  error.name = "QIRDiagnostic";
  error.code = code;
  error.location = locationOf(node);
  throw error;
};

function inferExpression(node, variables, functions) {
  if (!node) return "NULL";
  switch (node.type) {
    case "NumberLiteral": return "NUM";
    case "StringLiteral": return "TXT";
    case "BooleanLiteral": return "BOOL";
    case "NullLiteral": return "NULL";
    case "Identifier": {
      const found = variables.get(node.name);
      if (!found) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown variable " + node.name, node);
      return found.type;
    }
    case "GroupExpression": return inferExpression(node.expression, variables, functions);
    case "ListLiteral": node.elements.forEach(item => inferExpression(item, variables, functions)); return "LIST";
    case "RecordLiteral": node.fields.forEach(field => inferExpression(field.value, variables, functions)); return "RECORD";
    case "UnaryExpression": return node.operator === "NOT" ? "BOOL" : "NUM";
    case "BinaryExpression":
      if (["AND", "OR", "==", "!=", ">", ">=", "<", "<="].includes(node.operator)) return "BOOL";
      if (node.operator === "+" && inferExpression(node.left, variables, functions) === "TXT") return "TXT";
      return "NUM";
    case "CallExpression": {
      const name = node.callee?.name;
      const fn = functions.get(name);
      if (!fn) fail("QIR_E_UNKNOWN_FUNCTION", "Unknown function " + name, node);
      return fn.returnType;
    }
    case "CommandCallExpression": {
      const cmd = resolveCommand(node.domain, node.command);
      if (cmd?.id === "DATA.COUNT") return "NUM";
      if (cmd?.id === "DATA.ADD" || cmd?.id === "DATA.REMOVE") return "LIST";
      if (cmd?.id === "INTEGRATION.REQUEST") return "TXT";
      fail("QIR_E_COMMAND_NOT_ALLOWED", "Command has no approved QIR expression contract", node);
    }
    case "GeometricCallExpression": {
      if (node.group === "EXECUTION_PROCESSING" && node.symbol === "COMPUTE") {
        if (node.args?.length !== 1)
          fail("QIR_E_GEOMETRIC_ARGUMENT", "COMPUTE requires exactly one NUM expression", node);
        const type = inferExpression(node.args[0], variables, functions);
        if (type !== "NUM")
          fail("QIR_E_GEOMETRIC_ARGUMENT", "COMPUTE requires a NUM expression", node.args[0]);
        return "NUM";
      }
      if (node.group === "EXECUTION_PROCESSING" && node.symbol === "TRANSFORM") {
        if (node.args?.length !== 2 || node.args[1]?.type !== "StringLiteral" || !["NUM", "TXT", "BOOL"].includes(node.args[1].value))
          fail("QIR_E_GEOMETRIC_ARGUMENT", 'TRANSFORM expects a value and target type "NUM", "TXT", or "BOOL"', node);
        const source = inferExpression(node.args[0], variables, functions);
        const target = node.args[1].value;
        const allowed = target === "TXT" ? ["NUM", "BOOL", "TXT"] : target === "NUM" ? ["TXT", "NUM"] : ["TXT", "BOOL"];
        if (!allowed.includes(source)) fail("QIR_E_GEOMETRIC_ARGUMENT", "TRANSFORM cannot convert " + source + " to " + target, node.args[0]);
        return target;
      }
      if (node.group === "DATA_STORAGE" && node.symbol === "FETCH" && node.args?.length === 1 && node.args[0]?.type === "Identifier") {
        const found = variables.get(node.args[0].name);
        if (!found) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown variable " + node.args[0].name, node.args[0]);
        return found.type;
      }
      fail("QIR_E_UNSUPPORTED_GEOMETRIC_EXPRESSION", "Geometric expression has no approved QIR lowering", node);
    }
    default: fail("QIR_E_UNSUPPORTED_AST", "Unsupported expression " + node.type, node);
  }
}

class FunctionBuilder {
  constructor(owner, descriptor) {
    this.owner = owner;
    this.descriptor = descriptor;
    this.id = descriptor.id;
    this.variables = new Map();
    this.blocks = [];
    this.blockCounter = 0;
    this.instructionCounter = 0;
    this.valueCounter = 0;
    this.variableCounter = 0;
    this.current = this.newBlock();
    this.entry = this.current.id;
    this.tempCounter = 0;
    this.processExitTargets = [];
    this.loopTargets = [];
    for (const param of descriptor.parameters) {
      const variable = this.addVariable(param.name, param.type, "local", true);
      this.emit("DECLARE", { variable: variable.id, name: param.name, storage: "local", declared_type: param.type, parameter: true, ...((owner.usesImmutable || owner.usesGroup11) ? { mutable: true } : {}) }, null, null, param.node);
    }
  }
  newBlock() {
    const block = { id: "bb_" + this.blockCounter++, instructions: [] };
    this.blocks.push(block);
    return block;
  }
  emit(opcode, operands = {}, type = null, result = null, node = null) {
    const instruction = {
      id: "inst_" + this.instructionCounter++,
      opcode,
      ...(result ? { result, type } : {}),
      operands,
      source: locationOf(node)
    };
    this.current.instructions.push(instruction);
    return result;
  }
  value() { return "v_" + this.valueCounter++; }
  terminate(opcode, operands, node) {
    if (!this.current) fail("QIR_E_NO_CURRENT_BLOCK", "No active basic block", node);
    if (this.current.instructions.length && ["BRANCH", "JUMP", "RETURN", "HALT"].includes(this.current.instructions.at(-1).opcode))
      fail("QIR_E_DOUBLE_TERMINATOR", "Basic block already terminated", node);
    this.emit(opcode, operands, null, null, node);
    this.current = null;
  }
  switchTo(block) { this.current = block; }
  addVariable(name, type, storage = "local", parameter = false, mutable = true) {
    const id = storage === "global" ? this.owner.globalsByName.get(name)?.id : "var_" + this.id + "_" + this.variableCounter++;
    if (!id) fail("QIR_E_UNKNOWN_VARIABLE", "Missing global declaration " + name);
    const value = { id, name, type, storage, parameter, mutable };
    this.variables.set(name, value);
    return value;
  }
  ensureActive(node) {
    if (!this.current) {
      this.current = this.newBlock();
      this.terminate("JUMP", { target: this.current.id }, node);
    }
  }
  lowerExpression(node) {
    switch (node.type) {
      case "NumberLiteral": {
        const result = this.value(); this.emit("CONST_NUM", { value: node.value }, "NUM", result, node); return { value: result, type: "NUM" };
      }
      case "StringLiteral": {
        const result = this.value(); this.emit("CONST_TXT", { value: node.value }, "TXT", result, node); return { value: result, type: "TXT" };
      }
      case "BooleanLiteral": {
        const result = this.value(); this.emit("CONST_BOOL", { value: node.value }, "BOOL", result, node); return { value: result, type: "BOOL" };
      }
      case "NullLiteral": {
        const result = this.value(); this.emit("CONST_NULL", {}, "NULL", result, node); return { value: result, type: "NULL" };
      }
      case "Identifier": {
        const variable = this.variables.get(node.name) ?? this.owner.globalVariable(node.name, this);
        if (!variable) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown variable " + node.name, node);
        const result = this.value(); this.emit("LOAD", { variable: variable.id }, variable.type, result, node); return { value: result, type: variable.type };
      }
      case "MemberExpression": {
        const record = this.lowerExpression(node.object);
        const field = node.property?.name;
        const fieldTypes = { code: "TXT", message: "TXT", location: "RECORD", line: "NUM", column: "NUM", offset: "NUM" };
        if (record.type !== "RECORD" || !Object.hasOwn(fieldTypes, field))
          fail("QIR_E_RECORD_FIELD", "Unsupported or invalid RECOVER error field access", node);
        const result = this.value();
        this.emit("RECORD_GET", { record: record.value, field }, fieldTypes[field], result, node);
        return { value: result, type: fieldTypes[field] };
      }
      case "GroupExpression": return this.lowerExpression(node.expression);
      case "ListLiteral": {
        const elements = node.elements.map(item => this.lowerExpression(item).value);
        const result = this.value(); this.emit("MAKE_LIST", { elements }, "LIST", result, node); return { value: result, type: "LIST" };
      }
      case "RecordLiteral": {
        const fields = node.fields.map(field => ({ name: field.name, value: this.lowerExpression(field.value).value }));
        const result = this.value(); this.emit("MAKE_RECORD", { fields }, "RECORD", result, node); return { value: result, type: "RECORD" };
      }
      case "UnaryExpression": {
        const arg = this.lowerExpression(node.argument);
        const result = this.value(); this.emit("UNARY", { operator: node.operator, value: arg.value }, node.operator === "NOT" ? "BOOL" : "NUM", result, node);
        return { value: result, type: node.operator === "NOT" ? "BOOL" : "NUM" };
      }
      case "BinaryExpression": return ["AND", "OR"].includes(node.operator) ? this.lowerShortCircuit(node) : this.lowerBinary(node);
      case "CallExpression": {
        const fn = this.owner.functionsByName.get(node.callee.name);
        if (!fn) fail("QIR_E_UNKNOWN_FUNCTION", "Unknown function " + node.callee.name, node);
        const args = node.args.map(arg => this.lowerExpression(arg).value);
        if (fn.returnType === "NULL") {
          this.emit("CALL", { function: fn.id, arguments: args }, null, null, node);
          return { value: null, type: "NULL" };
        }
        const result = this.value(); this.emit("CALL", { function: fn.id, arguments: args }, fn.returnType, result, node);
        return { value: result, type: fn.returnType };
      }
      case "GeometricCallExpression": {
        if (node.group === "EXECUTION_PROCESSING" && node.symbol === "COMPUTE") {
          if (node.args?.length !== 1)
            fail("QIR_E_GEOMETRIC_ARGUMENT", "COMPUTE requires exactly one NUM expression", node);
          const value = this.lowerExpression(node.args[0]);
          if (value.type !== "NUM")
            fail("QIR_E_GEOMETRIC_ARGUMENT", "COMPUTE requires a NUM expression", node.args[0]);
          return value;
        }
        if (node.group === "EXECUTION_PROCESSING" && node.symbol === "TRANSFORM") {
          if (node.args?.length !== 2 || node.args[1]?.type !== "StringLiteral" || !["NUM", "TXT", "BOOL"].includes(node.args[1].value))
            fail("QIR_E_GEOMETRIC_ARGUMENT", 'TRANSFORM expects a value and target type "NUM", "TXT", or "BOOL"', node);
          const source = this.lowerExpression(node.args[0]);
          const target = node.args[1].value;
          const allowed = target === "TXT" ? ["NUM", "BOOL", "TXT"] : target === "NUM" ? ["TXT", "NUM"] : ["TXT", "BOOL"];
          if (!allowed.includes(source.type)) fail("QIR_E_GEOMETRIC_ARGUMENT", "TRANSFORM cannot convert " + source.type + " to " + target, node.args[0]);
          if (source.type === target) return source;
          const result = this.value();
          this.emit("CAST", { value: source.value, target_type: target }, target, result, node);
          return { value: result, type: target };
        }
        if (node.group !== "DATA_STORAGE" || node.symbol !== "FETCH" || node.args?.length !== 1 || node.args[0]?.type !== "Identifier")
          fail("QIR_E_UNSUPPORTED_GEOMETRIC_EXPRESSION", "Geometric expression has no approved QIR lowering", node);
        const variable = this.variables.get(node.args[0].name) ?? this.owner.globalVariable(node.args[0].name, this);
        if (!variable) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown variable " + node.args[0].name, node.args[0]);
        const result = this.value();
        this.emit("LOAD", { variable: variable.id }, variable.type, result, node);
        return { value: result, type: variable.type };
      }
      case "CommandCallExpression": {
        const cmd = resolveCommand(node.domain, node.command);
        if (!cmd || !["DATA.COUNT", "DATA.ADD", "DATA.REMOVE", "INTEGRATION.REQUEST"].includes(cmd.id)) fail("QIR_E_COMMAND_NOT_ALLOWED", "Command has no approved QIR expression contract", node);
        const signature = cmd.signature;
        if (!signature || node.args.length !== signature.parameters.length) {
          fail("QIR_E_BAD_COMMAND_ARGUMENTS", cmd.id + " does not match its registered parameter count", node);
        }
        const args = node.args.map(arg => this.lowerExpression(arg));
        for (let index = 0; index < signature.parameters.length; index++) {
          const parameter = signature.parameters[index];
          const acceptedTypes = parameter.types ?? (parameter.type ? [parameter.type] : null);
          if (acceptedTypes && !acceptedTypes.includes(args[index].type)) {
            fail("QIR_E_COMMAND_ARGUMENT", cmd.id + " argument " + (index + 1) + " does not match its registered type", node.args[index]);
          }
        }
        const resultType = signature.result.type;
        const result = this.value();
        this.emit("COMMAND_CALL", { command: cmd.id, arguments: args.map(arg => arg.value) }, resultType, result, node);
        return { value: result, type: resultType };
      }
      default: fail("QIR_E_UNSUPPORTED_AST", "Unsupported expression " + node.type, node);
    }
  }
  lowerBinary(node) {
    const left = this.lowerExpression(node.left), right = this.lowerExpression(node.right);
    const result = this.value();
    const type = ["==", "!=", ">", ">=", "<", "<="].includes(node.operator) ? "BOOL" :
      node.operator === "+" && left.type === "TXT" ? "TXT" : "NUM";
    this.emit("BINARY", { operator: node.operator, left: left.value, right: right.value }, type, result, node);
    return { value: result, type };
  }
  lowerShortCircuit(node) {
    const left = this.lowerExpression(node.left);
    const tempName = "$qir_sc_" + this.tempCounter++;
    const temp = this.addVariable(tempName, "BOOL");
    this.emit("DECLARE", { variable: temp.id, name: tempName, storage: "local", declared_type: "BOOL", generated: true, ...((this.owner.usesImmutable || this.owner.usesGroup11) ? { mutable: true } : {}) }, null, null, node);
    const evalRight = this.newBlock(), shortcut = this.newBlock(), merge = this.newBlock();
    if (node.operator === "AND") this.terminate("BRANCH", { condition: left.value, true_target: evalRight.id, false_target: shortcut.id }, node);
    else this.terminate("BRANCH", { condition: left.value, true_target: shortcut.id, false_target: evalRight.id }, node);
    this.switchTo(shortcut);
    const constant = this.value();
    this.emit("CONST_BOOL", { value: node.operator === "OR" }, "BOOL", constant, node);
    this.emit("STORE_LOCAL", { variable: temp.id, value: constant }, null, null, node);
    this.terminate("JUMP", { target: merge.id }, node);
    this.switchTo(evalRight);
    const right = this.lowerExpression(node.right);
    this.emit("STORE_LOCAL", { variable: temp.id, value: right.value }, null, null, node);
    this.terminate("JUMP", { target: merge.id }, node);
    this.switchTo(merge);
    const result = this.value(); this.emit("LOAD", { variable: temp.id }, "BOOL", result, node);
    return { value: result, type: "BOOL" };
  }
  store(variable, value, node) {
    if (variable.storage === "global") this.emit("STORE_GLOBAL", { variable: variable.id, value }, null, null, node);
    else this.emit("STORE_LOCAL", { variable: variable.id, value }, null, null, node);
  }
  lowerCommand(node) {
    const command = resolveCommand(node.domain, node.command);
    if (!command) fail("QIR_E_UNKNOWN_COMMAND", "Unknown command", node);
    const args = node.args;
    switch (command.id) {
      case "DATA.CREATE": {
        const signature = command.signature;
        if (!signature || args.length !== signature.parameters.length || args[0]?.type !== signature.parameters[0].type)
          fail("QIR_E_BAD_COMMAND_ARGUMENTS", "DATA.CREATE does not match its registered signature", node);
        const value = this.lowerExpression(args[1]);
        const parameter = signature.parameters[1];
        const acceptedTypes = parameter.types ?? (parameter.type ? [parameter.type] : null);
        if (parameter.notNull && value.type === "NULL") fail("QIR_E_NULL_VARIABLE", "Cannot infer variable type from NULL", args[1]);
        if (acceptedTypes && !acceptedTypes.includes(value.type))
          fail("QIR_E_COMMAND_ARGUMENT", "DATA.CREATE initial value does not match its registered type", args[1]);
        const storage = this.descriptor.kind === "module_initializer" ? "global" : "local";
        const variable = this.addVariable(args[0].name, value.type, storage);
        this.emit("DECLARE", { variable: variable.id, name: variable.name, storage, declared_type: value.type, ...((this.owner.usesImmutable || this.owner.usesGroup11) ? { mutable: true } : {}) }, null, null, node);
        this.store(variable, value.value, node); return;
      }
      case "DATA.SET":
      case "DATA.SET_GLOBAL": {
        const signature = command.signature;
        if (!signature || args.length !== signature.parameters.length || args[0]?.type !== signature.parameters[0].type)
          fail("QIR_E_BAD_COMMAND_ARGUMENTS", command.id + " does not match its registered signature", node);
        const variable = this.variables.get(args[0].name) ?? this.owner.globalVariable(args[0].name, this);
        if (!variable) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown target " + args[0].name, args[0]);
        if (variable.mutable === false) fail("QIR_E_IMMUTABLE_WRITE", "Cannot modify immutable VALUE binding", args[0]);
        if (signature.result.scope === "function" &&
            (this.descriptor.kind !== "function" || variable.storage !== signature.result.targetStorage))
          fail("QIR_E_GLOBAL_REQUIRED", "DATA.SET_GLOBAL requires a module global and must be used inside a function", args[0]);
        if (command.id === "DATA.SET" && variable.storage === "global" && this.descriptor.kind !== "module_initializer")
          fail("QIR_E_GLOBAL_WRITE", "Use DATA.SET_GLOBAL inside functions", node);
        const value = this.lowerExpression(args[1]);
        const valueParameter = signature.parameters[1];
        const acceptedTypes = valueParameter.types ?? (valueParameter.sameTypeAsTarget ? null : valueParameter.type ? [valueParameter.type] : null);
        const expectedType = valueParameter.sameTypeAsTarget ? variable.type : valueParameter.resultType;
        if ((acceptedTypes && !acceptedTypes.includes(value.type)) || (expectedType && value.type !== expectedType))
          fail("QIR_E_TYPE_MISMATCH", "Stored value type mismatch", node);
        this.store(variable, value.value, node);
        return;
      }
      case "PROCESS.ADD":
      case "PROCESS.CALCULATE":
      case "PROCESS.COMPARE": {
        if (args.length !== 2 || args[0].type !== "Identifier") fail("QIR_E_BAD_COMMAND_ARGUMENTS", command.id + " expects target and value", node);
        const variable = this.variables.get(args[0].name) ?? this.owner.globalVariable(args[0].name, this);
        if (!variable) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown target " + args[0].name, args[0]);
        if (variable.mutable === false) fail("QIR_E_IMMUTABLE_WRITE", "Cannot modify immutable VALUE binding", args[0]);
        const expected = command.signature.parameters[1].resultType;
        const expectedTarget = command.signature.parameters[0].variableType;
        if (variable.type !== expectedTarget) fail("QIR_E_TYPE_MISMATCH", "Stored target type mismatch", args[0]);
        if (variable.storage === "global" && this.descriptor.kind !== "module_initializer")
          fail("QIR_E_GLOBAL_WRITE", "Use DATA.SET_GLOBAL inside functions", node);
        const value = this.lowerExpression(args[1]);
        if (value.type !== expected) fail("QIR_E_TYPE_MISMATCH", "Stored value type mismatch", node);
        if (command.id === "PROCESS.ADD") {
          const current = this.value(); this.emit("LOAD", { variable: variable.id }, "NUM", current, args[0]);
          const sum = this.value(); this.emit("BINARY", { operator: "+", left: current, right: value.value }, "NUM", sum, node);
          this.store(variable, sum, node);
        } else this.store(variable, value.value, node);
        return;
      }
      case "DATA.COUNT": {
        const signature = command.signature;
        if (args.length !== signature.parameters.length) fail("QIR_E_BAD_COMMAND_ARGUMENTS", "DATA.COUNT expects one argument", node);
        const value = this.lowerExpression(args[0]);
        const parameter = signature.parameters[0];
        const acceptedTypes = parameter.types ?? (parameter.type ? [parameter.type] : null);
        if (acceptedTypes && !acceptedTypes.includes(value.type)) fail("QIR_E_COMMAND_ARGUMENT", "DATA.COUNT argument does not match its registered type", args[0]);
        this.emit("COMMAND_CALL", { command: "DATA.COUNT", arguments: [value.value] }, null, null, node); return;
      }
      case "UI.SHOW":
      case "UI.TEXT":
      case "UI.TREE": {
        if (args.length !== command.signature.parameters.length) fail("QIR_E_BAD_COMMAND_ARGUMENTS", command.id + " expects one argument", node);
        const values = args.map((arg, index) => {
          const value = this.lowerExpression(arg);
          const parameter = command.signature.parameters[index];
          const expectedTypes = parameter.types ?? (parameter.type ? [parameter.type] : null);
          if (expectedTypes && !expectedTypes.includes(value.type)) {
            fail("QIR_E_COMMAND_ARGUMENT", command.id + " argument " + (index + 1) + " does not match its registered type", arg);
          }
          return value.value;
        });
        this.emit("COMMAND_CALL", { command: command.id, arguments: values }, null, null, node);
        return;
      }
      default: fail("QIR_E_COMMAND_NOT_ALLOWED", "Command has no approved QIR lowering: " + command.id, node);
    }
  }
  containsFinishForCurrentProcess(statements) {
    for (const node of statements ?? []) {
      if (node?.type === "GeometricStatement" && node.group === "EXECUTION_PROCESSING") {
        if (node.symbol === "FINISH") return true;
        if (node.symbol === "PROCESS") continue;
      }
      if (node?.type === "IfStatement" &&
          (this.containsFinishForCurrentProcess(node.consequent) ||
           this.containsFinishForCurrentProcess(node.alternate))) return true;
      if (node?.type === "WhileStatement" &&
          this.containsFinishForCurrentProcess(node.body)) return true;
      if (node?.type === "RepeatStatement" &&
          this.containsFinishForCurrentProcess(node.body)) return true;
    }
    return false;
  }
  lowerFinish(node) {
    const args = Array.isArray(node.args) ? node.args : [];
    if (args.length !== 0) fail("QIR_E_FINISH_ARGUMENTS", "FINISH does not accept arguments", node);
    if (node.body !== null && node.body !== undefined || node.alternate)
      fail("QIR_E_FINISH_BODY", "FINISH does not allow a body or alternate branch", node);
    const target = this.processExitTargets.at(-1);
    if (!target) fail("QIR_E_FINISH_CONTEXT", "FINISH is only valid inside a PROCESS body", node);
    target.used = true;
    this.terminate("JUMP", { target: target.block.id }, node);
  }
  lowerProcess(node) {
    const args = Array.isArray(node.args) ? node.args : [];
    if (args.length !== 0) fail("QIR_E_PROCESS_ARGUMENTS", "PROCESS does not accept arguments", node);
    if (!Array.isArray(node.body)) fail("QIR_E_PROCESS_BODY", "PROCESS requires a body", node);
    if (node.alternate) fail("QIR_E_PROCESS_ALTERNATE", "PROCESS does not allow an alternate branch", node);
    if (!this.containsFinishForCurrentProcess(node.body)) {
      for (const statement of node.body) this.lowerStatement(statement);
      return;
    }
    const exitBlock = this.newBlock();
    const exitTarget = { block: exitBlock, used: false };
    this.processExitTargets.push(exitTarget);
    for (const statement of node.body) this.lowerStatement(statement);
    this.processExitTargets.pop();
    if (!exitTarget.used) {
      this.blocks.splice(this.blocks.indexOf(exitBlock), 1);
      return;
    }
    if (this.current) this.terminate("JUMP", { target: exitBlock.id }, node);
    this.switchTo(exitBlock);
  }
  lowerExecute(node) {
    const args = Array.isArray(node.args) ? node.args : [];
    const commandNode = args[0];
    const commandId = commandNode?.type === "StringLiteral" ? commandNode.value : null;
    const separator = typeof commandId === "string" ? commandId.indexOf(".") : -1;
    if (separator <= 0 || separator !== commandId.lastIndexOf("."))
      fail("QIR_E_EXECUTE_COMMAND", "EXECUTE requires a canonical command id string", node);
    const registered = resolveCommand(commandId.slice(0, separator), commandId.slice(separator + 1));
    if (!registered || registered.id !== commandId || !registered.enabled ||
        registered.signatureStatus !== "specified" || !registered.signature ||
        registered.statementExecutable !== true || registered.signature.result?.asynchronous === true)
      fail("QIR_E_EXECUTE_COMMAND", "EXECUTE command is not an approved synchronous statement command", node);
    if (node.body !== null && node.body !== undefined || node.alternate)
      fail("QIR_E_EXECUTE_BODY", "EXECUTE does not allow a body or alternate branch", node);
    this.lowerCommand({
      type: "CommandStatement", domain: registered.domain, command: registered.name,
      args: args.slice(1), location: node.location
    });
  }
  lowerAction(node) {
    const args = Array.isArray(node.args) ? node.args : [];
    const idNode = args[0];
    const actionId = idNode?.type === "StringLiteral" ? idNode.value : null;
    const action = resolveAction(actionId);
    if (!action || action.id !== actionId || !action.enabled || action.execution !== "SYNC" || !action.signature)
      fail("QIR_E_ACTION_NOT_ALLOWED", "ACTION id is not registered and enabled", idNode ?? node);
    if (args.length !== action.signature.parameters.length + 1 || node.body !== null && node.body !== undefined || node.alternate)
      fail("QIR_E_ACTION_ARGUMENTS", "ACTION arguments or body do not match the registered action", node);
    const values = args.slice(1).map((arg, index) => {
      const value = this.lowerExpression(arg);
      const accepted = action.signature.parameters[index].types;
      if (!accepted.includes(value.type))
        fail("QIR_E_ACTION_ARGUMENT", "ACTION argument does not match its registered type", arg);
      return value.value;
    });
    this.emit("ACTION_CALL", { action: action.id, arguments: values }, null, null, node);
  }
  lowerStaticUI(node) {
    const buildChildren = (items) => items.map(item => {
      if (item.symbol === "PANEL") {
        return { kind: "component", id: item.args[0].name, type: "UI.CONTAINER", version: "1.0.0", props: {}, children: buildChildren(item.body ?? []) };
      }
      if (item.symbol === "BLOCK") {
        const content = this.lowerExpression(item.args[1]);
        if (content.type !== "TXT") fail("QIR_E_UI_TEXT_TYPE", "BLOCK content must produce TXT", item.args[1]);
        return { kind: "component", id: item.args[0].name, type: "UI.TEXT_BLOCK", version: "1.0.0", props: {}, children: [{ kind: "text", valueRef: content.value }] };
      }
      if (item.symbol === "WINDOW") {
        const title = this.lowerExpression(item.args[1]);
        if (title.type !== "TXT") fail("QIR_E_UI_TEXT_TYPE", "WINDOW title must produce TXT", item.args[1]);
        return { kind: "component", id: item.args[0].name, type: "UI.WINDOW", version: "1.0.0", props: { titleRef: title.value }, children: buildChildren(item.body ?? []) };
      }
      if (item.symbol === "LAYOUT") {
        return { kind: "component", id: item.args[0].name, type: "UI.LAYOUT", version: "1.0.0", props: { direction: item.args[1].value }, children: buildChildren(item.body ?? []) };
      }
      if (item.symbol === "BUTTON") {
        const label = this.lowerExpression(item.args[1]);
        if (label.type !== "TXT") fail("QIR_E_UI_TEXT_TYPE", "BUTTON label must produce TXT", item.args[1]);
        return { kind: "component", id: item.args[0].name, type: "UI.BUTTON", version: "1.0.0", props: { labelRef: label.value, eventName: item.args[2].name }, children: [] };
      }
      fail("QIR_E_UNSUPPORTED_AST", "Unsupported child in static UI tree", item);
    });
    const tree = { schema: "QX.UI.TREE", version: "1.0", children: buildChildren(node.body ?? []) };
    const value = this.value();
    this.emit("MAKE_UI_TREE", { tree }, "TXT", value, node);
    this.emit("COMMAND_CALL", { command: "UI.TREE", arguments: [value] }, null, null, node);
  }
  lowerStatement(node) {
    if (!this.current) return;
    if (node?.syntaxType === "GeometricStatement" && node.group === "ERRORS_DIAGNOSTICS") {
      const args = node.args ?? [];
      if (node.symbol === "WARNING" || node.symbol === "DEBUG" || node.symbol === "LOG") {
        const message = this.lowerExpression(args[0]);
        if (message.type !== "TXT") fail("QIR_E_DIAGNOSTIC_TYPE", "Diagnostic message must be TXT", args[0]);
        if (node.symbol === "LOG") {
          const fields = (args[1]?.fields ?? []).map(field => {
            const value = this.lowerExpression(field.value);
            if (!["TXT", "NUM", "BOOL", "NULL"].includes(value.type))
              fail("QIR_E_DIAGNOSTIC_FIELDS", "LOG fields must be scalar values", field.value);
            return { name: field.name, value: value.value };
          });
          this.emit("DIAGNOSTIC", { kind: "LOG", message: message.value, fields }, null, null, node);
        } else this.emit("DIAGNOSTIC", { kind: node.symbol, message: message.value }, null, null, node);
        return;
      }
      if (node.symbol === "ERROR") {
        const code = this.lowerExpression(args[0]), message = this.lowerExpression(args[1]);
        if (code.type !== "TXT" || message.type !== "TXT")
          fail("QIR_E_RAISE_TYPE", "ERROR code and message must be TXT", node);
        this.terminate("RAISE", { code: code.value, message: message.value }, node); return;
      }
      if (node.symbol === "EXCEPTION") {
        const body = node.body ?? [];
        const recovery = body.at(-1)?.symbol === "RECOVER" ? body.at(-1) : null;
        if (!recovery) { body.forEach(statement => this.lowerStatement(statement)); return; }
        const handler = this.newBlock(), merge = this.newBlock();
        const errorName = recovery.args[0].name;
        const errorKey = "\u0000qx_recover_" + this.tempCounter++;
        const errorVariable = this.addVariable(errorKey, "RECORD", "local", false, false);
        errorVariable.name = errorName;
        this.emit("DECLARE", { variable: errorVariable.id, name: errorName, storage: "local", declared_type: "RECORD", mutable: false }, null, null, recovery);
        this.emit("TRY_PUSH", { target: handler.id, error_variable: errorVariable.id }, null, null, node);
        for (const statement of body.slice(0, -1)) this.lowerStatement(statement);
        const protectedFalls = !!this.current;
        if (protectedFalls) { this.emit("TRY_POP", {}, null, null, node); this.terminate("JUMP", { target: merge.id }, node); }
        this.switchTo(handler);
        const previousErrorBinding = this.variables.get(errorName);
        this.variables.set(errorName, errorVariable);
        for (const statement of recovery.body ?? []) this.lowerStatement(statement);
        if (previousErrorBinding) this.variables.set(errorName, previousErrorBinding);
        else this.variables.delete(errorName);
        const handlerFalls = !!this.current;
        if (handlerFalls) this.terminate("JUMP", { target: merge.id }, recovery);
        if (protectedFalls || handlerFalls) this.switchTo(merge);
        else { this.blocks.splice(this.blocks.indexOf(merge), 1); this.current = null; }
        return;
      }
      return;
    }
    switch (node.type) {
      case "CommandStatement": return this.lowerCommand(node);
      case "GeometricStatement": {
        if (node.group === "EXECUTION_PROCESSING") {
          if (node.symbol === "PROCESS") return this.lowerProcess(node);
          if (node.symbol === "FINISH") return this.lowerFinish(node);
          if (node.symbol === "EXECUTE") return this.lowerExecute(node);
          if (node.symbol === "ACTION") return this.lowerAction(node);
          fail("QIR_E_UNSUPPORTED_GEOMETRIC_STATEMENT", "Unsupported geometric execution statement " + node.symbol, node);
        }
        if (node.group === "INTERFACE_DESIGN" && node.symbol === "SCREEN") {
          this.lowerStaticUI(node);
          return;
        }
        // Group 7 declarations are module metadata, not runtime instructions.
        if (node.group === "LINKING_COMMUNICATION" ||
            node.group === "SECURITY_PERMISSIONS") return;
        if (node.group === "INPUT_OUTPUT") {
          const args = node.args ?? [];
          const targetVariable = target => {
            const variable = this.variables.get(target.name) ?? this.owner.globalVariable(target.name, this);
            if (!variable) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown I/O target " + target.name, target);
            if (variable.mutable === false) fail("QIR_E_IMMUTABLE_WRITE", "I/O cannot update an immutable binding", target);
            return variable;
          };
          const emitIO = (operation, operands) => this.emit("IO_CALL", { operation, ...operands }, null, null, node);
          if (node.symbol === "INPUT") {
            const variable = targetVariable(args[0]);
            emitIO("INPUT", { arguments: [], target: variable.id, target_type: variable.type });
            return;
          }
          if (node.symbol === "OUTPUT" || node.symbol === "DISPLAY") {
            const value = this.lowerExpression(args[0]);
            emitIO(node.symbol, { arguments: [value.value] });
            return;
          }
          if (node.symbol === "READ" || node.symbol === "RECEIVE") {
            const source = this.lowerExpression(args[0]);
            const variable = targetVariable(args[1]);
            emitIO(node.symbol, { arguments: [source.value], target: variable.id, target_type: variable.type });
            return;
          }
          if (node.symbol === "WRITE") {
            const target = this.lowerExpression(args[0]);
            const value = this.lowerExpression(args[1]);
            emitIO("WRITE", { arguments: [target.value, value.value] });
            return;
          }
          fail("QIR_E_UNSUPPORTED_AST", "Unsupported Group 9 symbol " + node.symbol, node);
        }
        if (node.group !== "DATA_STORAGE") fail("QIR_E_UNSUPPORTED_AST", "Unsupported geometric statement " + node.symbol, node);
        const args = node.args ?? [];
        if (["DATA", "VALUE", "RECORD"].includes(node.symbol) && args.length === 2 && args[0]?.type === "Identifier") {
          const value = this.lowerExpression(args[1]);
          if (!VALUE_TYPES.has(value.type) || value.type === "NULL")
            fail("QIR_E_NULL_VARIABLE", "Cannot infer geometric DATA type", args[1]);
          const storage = this.descriptor.kind === "module_initializer" ? "global" : "local";
          const mutable = !["VALUE", "RECORD"].includes(node.symbol);
          const variable = this.addVariable(args[0].name, value.type, storage, false, mutable);
          this.emit("DECLARE", { variable: variable.id, name: variable.name, storage, declared_type: value.type, ...((this.owner.usesImmutable || this.owner.usesGroup11) ? { mutable } : {}) }, null, null, node);
          this.store(variable, value.value, node);
          return;
        }
        if (node.symbol === "STORE" && args.length === 2 && args[0]?.type === "Identifier") {
          const variable = this.variables.get(args[0].name) ?? this.owner.globalVariable(args[0].name, this);
          if (!variable) fail("QIR_E_UNKNOWN_VARIABLE", "Unknown target " + args[0].name, args[0]);
          if (variable.mutable === false) fail("QIR_E_IMMUTABLE_WRITE", "Cannot modify immutable VALUE binding", args[0]);
          if (variable.storage === "global" && this.descriptor.kind !== "module_initializer")
            fail("QIR_E_GLOBAL_WRITE", "Geometric STORE cannot update a module binding inside a function", node);
          const value = this.lowerExpression(args[1]);
          if (value.type !== variable.type) fail("QIR_E_TYPE_MISMATCH", "Geometric STORE value type mismatch", args[1]);
          this.store(variable, value.value, node);
          return;
        }
        if (node.symbol === "COLLECTION" && args.length === 1 && args[0]?.type === "Identifier") {
          const storage = this.descriptor.kind === "module_initializer" ? "global" : "local";
          const variable = this.addVariable(args[0].name, "LIST", storage);
          const empty = this.value();
          this.emit("MAKE_LIST", { elements: [] }, "LIST", empty, node);
          this.emit("DECLARE", { variable: variable.id, name: variable.name, storage, declared_type: "LIST", ...((this.owner.usesImmutable || this.owner.usesGroup11) ? { mutable: true } : {}) }, null, null, node);
          this.store(variable, empty, node);
          return;
        }
        fail("QIR_E_UNSUPPORTED_AST", "Geometric symbol has no approved QIR statement lowering: " + node.symbol, node);
      }
      case "ExpressionStatement": {
        if (node.expression.type === "CallExpression" && this.owner.functionsByName.get(node.expression.callee.name)?.returnType === "NULL") {
          const fn = this.owner.functionsByName.get(node.expression.callee.name);
          const args = node.expression.args.map(arg => this.lowerExpression(arg).value);
          this.emit("CALL", { function: fn.id, arguments: args }, null, null, node); return;
        }
        this.lowerExpression(node.expression); return;
      }
      case "ReturnStatement": {
        if (node.argument === null || node.argument === undefined) {
          this.terminate("RETURN", {}, node);
        } else {
          const value = this.lowerExpression(node.argument);
          this.terminate("RETURN", { value: value.value }, node);
        }
        return;
      }
      case "BreakStatement": {
        const target = this.loopTargets.at(-1);
        if (!target) fail("QIR_E_LOOP_CONTROL_CONTEXT", "BREAK is only valid inside LOOP or REPEAT", node);
        this.terminate("JUMP", { target: target.breakBlock.id }, node);
        return;
      }
      case "ContinueStatement": {
        const target = this.loopTargets.at(-1);
        if (!target) fail("QIR_E_LOOP_CONTROL_CONTEXT", "CONTINUE is only valid inside LOOP or REPEAT", node);
        this.terminate("JUMP", { target: target.continueBlock.id }, node);
        return;
      }
      case "ExitStatement":
        this.terminate("HALT", {}, node);
        return;
      case "IfStatement": {
        const condition = this.lowerExpression(node.test);
        const yes = this.newBlock(), no = this.newBlock(), merge = this.newBlock();
        this.terminate("BRANCH", { condition: condition.value, true_target: yes.id, false_target: no.id }, node);
        this.switchTo(yes); node.consequent.forEach(statement => this.lowerStatement(statement));
        const yesFalls = !!this.current;
        if (yesFalls) this.terminate("JUMP", { target: merge.id }, node);
        this.switchTo(no); (node.alternate ?? []).forEach(statement => this.lowerStatement(statement));
        const noFalls = !!this.current;
        if (noFalls) this.terminate("JUMP", { target: merge.id }, node);
        if (yesFalls || noFalls) this.switchTo(merge);
        else { this.blocks.splice(this.blocks.indexOf(merge), 1); this.current = null; }
        return;
      }
      case "WhileStatement": {
        const conditionBlock = this.newBlock(), bodyBlock = this.newBlock(), exitBlock = this.newBlock();
        this.terminate("JUMP", { target: conditionBlock.id }, node);
        this.switchTo(conditionBlock);
        const condition = this.lowerExpression(node.test);
        this.terminate("BRANCH", { condition: condition.value, true_target: bodyBlock.id, false_target: exitBlock.id }, node);
        const geometricLoop = node.geometricSymbol === "LOOP";
        if (geometricLoop) this.loopTargets.push({ breakBlock: exitBlock, continueBlock: conditionBlock });
        this.switchTo(bodyBlock); node.body.forEach(statement => this.lowerStatement(statement));
        if (geometricLoop) this.loopTargets.pop();
        if (this.current) this.terminate("JUMP", { target: conditionBlock.id }, node);
        this.switchTo(exitBlock); return;
      }
      case "RepeatStatement": {
        const count = this.lowerExpression(node.count);
        if (count.type !== "NUM") fail("QIR_E_REPEAT_COUNT", "REPEAT count must be NUM", node.count);
        const checkedCount = this.value();
        this.emit("REPEAT_INIT", { count: count.value }, "NUM", checkedCount, node);
        const counter = this.addVariable("\u0000qx_repeat_" + this.tempCounter++, "NUM", "local");
        this.emit("DECLARE", { variable: counter.id, name: counter.name, storage: "local", declared_type: "NUM", ...((this.owner.usesImmutable || this.owner.usesGroup11) ? { mutable: true } : {}) }, null, null, node);
        this.store(counter, checkedCount, node);

        const conditionBlock = this.newBlock(), bodyBlock = this.newBlock();
        const advanceBlock = this.newBlock(), exitBlock = this.newBlock();
        this.terminate("JUMP", { target: conditionBlock.id }, node);

        this.switchTo(conditionBlock);
        const currentCount = this.value();
        this.emit("LOAD", { variable: counter.id }, "NUM", currentCount, node);
        const zero = this.value();
        this.emit("CONST_NUM", { value: 0 }, "NUM", zero, node);
        const hasRemaining = this.value();
        this.emit("BINARY", { operator: ">", left: currentCount, right: zero }, "BOOL", hasRemaining, node);
        this.terminate("BRANCH", { condition: hasRemaining, true_target: bodyBlock.id, false_target: exitBlock.id }, node);

        this.loopTargets.push({ breakBlock: exitBlock, continueBlock: advanceBlock });
        this.switchTo(bodyBlock);
        node.body.forEach(statement => this.lowerStatement(statement));
        this.loopTargets.pop();
        if (this.current) this.terminate("JUMP", { target: advanceBlock.id }, node);

        this.switchTo(advanceBlock);
        const previousCount = this.value();
        this.emit("LOAD", { variable: counter.id }, "NUM", previousCount, node);
        const one = this.value();
        this.emit("CONST_NUM", { value: 1 }, "NUM", one, node);
        const nextCount = this.value();
        this.emit("BINARY", { operator: "-", left: previousCount, right: one }, "NUM", nextCount, node);
        this.store(counter, nextCount, node);
        this.terminate("JUMP", { target: conditionBlock.id }, node);

        this.switchTo(exitBlock);
        return;
      }
      default: fail("QIR_E_UNSUPPORTED_AST", "Unsupported statement " + node.type, node);
    }
  }
  finish(body) {
    for (const statement of body) this.lowerStatement(statement);
    if (this.current) {
      if (this.descriptor.returnType !== "NULL") fail("QIR_E_MISSING_RETURN", "Value-returning function falls through");
      this.terminate("RETURN", {}, this.descriptor.node);
    }
    return {
      id: this.id, kind: this.descriptor.kind, name: this.descriptor.name,
      parameters: this.descriptor.parameters.map((param, index) => ({ id: "arg_" + index, name: param.name, type: param.type })),
      return_type: this.descriptor.returnType, entry_block: this.entry, blocks: this.blocks
    };
  }
}

class ModuleLowerer {
  constructor(program, analysis) {
    if (!program || program.type !== "Program" || !Array.isArray(program.body)) fail("QIR_E_BAD_AST", "Expected Program AST");
    if (!analysis || analysis.valid !== true) fail("QIR_E_SEMANTIC_ERRORS", "QIR lowering requires successful semantic analysis");
    this.program = program;
    this.analysis = analysis;
    this.creationDefinitions = analysis.creation_definitions ?? null;
    this.creationDefinitionsV2 = analysis.creation_definitions_v2 ?? null;
    this.integrationDefinitionsV1 = analysis.integration_definitions_v1 ?? null;
    this.securityDefinitionsV1 = analysis.security_definitions_v1 ?? null;
    this.projectLifecycleV1 = analysis.project_lifecycle_v1 ?? null;
    this.eventMetadataV1 = (analysis.event_metadata ?? []).map((event, index) => ({
      id: "event_" + index,
      name: event.name,
      payload: event.payload.map(({ name, type }) => ({ name, type }))
    }));
    this.triggerMetadata = analysis.trigger_metadata ?? [];
    this.globals = [];
    this.globalsByName = new Map();
    this.functionsByName = new Map();
    this.functionDescriptors = [];
    const containsSymbol = (node, symbols) => Array.isArray(node) ? node.some(item => containsSymbol(item, symbols)) : !!node && typeof node === "object" && (node.type === "GeometricStatement" && symbols.includes(node.symbol) || Object.values(node).some(value => containsSymbol(value, symbols)));
    const containsRecordLiteral = node => Array.isArray(node) ? node.some(containsRecordLiteral) : !!node && typeof node === "object" && (node.type === "RecordLiteral" || Object.values(node).some(containsRecordLiteral));
    this.usesRecord = containsSymbol(program, ["RECORD"]) || containsRecordLiteral(program);
    const containsTransform = node => Array.isArray(node) ? node.some(containsTransform) :
      !!node && typeof node === "object" &&
      (node.type === "GeometricCallExpression" && node.group === "EXECUTION_PROCESSING" && node.symbol === "TRANSFORM" ||
       Object.values(node).some(containsTransform));
    this.usesTransform = containsTransform(program);
    this.usesAction = containsSymbol(program, ["ACTION"]);
    // QIR 2.3 inherits the explicit global mutability field introduced in QIR 1.5.
    this.usesGroup9 = containsSymbol(program, ["INPUT", "OUTPUT", "READ", "WRITE", "DISPLAY", "RECEIVE"]);
    const containsAdaptedSymbol = (node, symbol) => Array.isArray(node) ? node.some(item => containsAdaptedSymbol(item, symbol)) :
      !!node && typeof node === "object" && (node.geometricSymbol === symbol || Object.values(node).some(value => containsAdaptedSymbol(value, symbol)));
    this.usesRepeat = containsAdaptedSymbol(program, "REPEAT");
    this.usesHalt = containsAdaptedSymbol(program, "EXIT");
    this.usesGroup11 = ["WARNING", "ERROR", "EXCEPTION", "RECOVER", "DEBUG", "LOG"].some(symbol => containsAdaptedSymbol(program, symbol));
    this.usesStaticUI = containsSymbol(program, ["SCREEN"]);
    // QIR 2.6 requires explicit mutability metadata for every global and DECLARE.
    this.usesImmutable = this.usesRecord || this.usesStaticUI || this.usesTransform || this.usesAction || this.usesRepeat || this.usesHalt || this.usesGroup9 || containsSymbol(program, ["VALUE"]) || !!this.projectLifecycleV1;
    this.collectFunctions();
    this.collectGlobals();
  }
  collectFunctions() {
    const signatures = new Map(this.analysis.functions.map(fn => [fn.name, fn]));
    let index = 1;
    for (const node of this.program.body.filter(item => item.type === "FunctionDeclaration")) {
      const signature = signatures.get(node.name);
      if (!signature) fail("QIR_E_FUNCTION_SIGNATURE", "Missing semantic signature for " + node.name, node);
      const descriptor = {
        id: "fn_" + index++, kind: "function", name: node.name, node,
        returnType: signature.returnType,
        parameters: node.params.map((param, i) => ({ node: param, name: param.name, type: signature.parameters[i]?.type }))
      };
      if (descriptor.parameters.some(param => !VALUE_TYPES.has(param.type)) || !VALUE_TYPES.has(descriptor.returnType))
        fail("QIR_E_FUNCTION_SIGNATURE", "Unresolved function signature", node);
      this.functionsByName.set(node.name, descriptor);
      this.functionDescriptors.push(descriptor);
    }
  }
  collectGlobals() {
    const variables = new Map();
    const functions = new Map([...this.functionsByName].map(([name, fn]) => [name, fn]));
    // PROCESS is transparent to module scope. Collect declarations from its
    // body before lowering so commands inside the block can resolve globals.
    const moduleStatements = [];
    const collectProcessBody = statements => {
      for (const statement of statements ?? []) {
        if (statement.type === "GeometricStatement" &&
            statement.group === "EXECUTION_PROCESSING" && statement.symbol === "PROCESS" &&
            Array.isArray(statement.body)) {
          collectProcessBody(statement.body);
        } else if (statement.type === "IfStatement") {
          collectProcessBody(statement.consequent);
          collectProcessBody(statement.alternate ?? []);
        } else if (statement.type === "WhileStatement" || statement.type === "RepeatStatement") {
          collectProcessBody(statement.body);
        } else {
          moduleStatements.push(statement);
        }
      }
    };
    collectProcessBody(this.program.body);
    for (const node of moduleStatements) {
      let name = null, type = null;
      if (node.type === "CommandStatement") {
        const command = resolveCommand(node.domain, node.command);
        if (command?.id === "DATA.CREATE" && node.args[0]?.type === "Identifier" && node.args.length === 2) {
          name = node.args[0].name;
          type = inferExpression(node.args[1], variables, functions);
        }
      } else if (node.type === "GeometricStatement" && node.group === "EXECUTION_PROCESSING" && node.symbol === "EXECUTE") {
        const args = node.args ?? [];
        const commandId = args[0]?.type === "StringLiteral" ? args[0].value : null;
        const separator = typeof commandId === "string" ? commandId.indexOf(".") : -1;
        const command = separator > 0 && separator === commandId.lastIndexOf(".")
          ? resolveCommand(commandId.slice(0, separator), commandId.slice(separator + 1))
          : null;
        if (command?.id === "DATA.CREATE" && command.statementExecutable && commandId === command.id &&
            args.length === 3 && args[1]?.type === "Identifier") {
          name = args[1].name;
          type = inferExpression(args[2], variables, functions);
        }
      } else if (node.type === "GeometricStatement" && node.group === "DATA_STORAGE") {
        const args = node.args ?? [];
        if (["DATA", "VALUE", "RECORD"].includes(node.symbol) && args.length === 2 && args[0]?.type === "Identifier") {
          name = args[0].name;
          type = inferExpression(args[1], variables, functions);
        } else if (node.symbol === "COLLECTION" && args.length === 1 && args[0]?.type === "Identifier") {
          name = args[0].name;
          type = "LIST";
        }
      }
      if (name === null) continue;
      if (!VALUE_TYPES.has(type) || type === "NULL") fail("QIR_E_NULL_VARIABLE", "Cannot infer global type", node);
      const id = "var_" + this.globals.length;
      const hasImmutableDeclaration = statements => (statements ?? []).some(node =>
        node.type === "GeometricStatement" && ["VALUE", "RECORD"].includes(node.symbol) && node.args?.[0]?.name === name ||
        node.type === "IfStatement" && (hasImmutableDeclaration(node.consequent) || hasImmutableDeclaration(node.alternate)) ||
        (node.type === "WhileStatement" || node.type === "RepeatStatement") && hasImmutableDeclaration(node.body) ||
        node.type === "GeometricStatement" && node.symbol === "PROCESS" && hasImmutableDeclaration(node.body)
      );
      const immutable = hasImmutableDeclaration(this.program.body);
      const item = { id, name, type, storage: "global", ...((this.usesImmutable || this.usesGroup11) ? { mutable: !immutable } : {}) };
      this.globals.push(item); this.globalsByName.set(item.name, item); variables.set(item.name, item);
    }
  }
  globalVariable(name, builder) {
    const global = this.globalsByName.get(name);
    if (!global) return null;
    const local = builder.variables.get(name);
    if (local) return local;
    return builder.addVariable(name, global.type, "global", false, global.mutable !== false);
  }
  lower() {
    const initializerDescriptor = { id: "fn_0", kind: "module_initializer", name: null, parameters: [], returnType: "NULL", node: this.program };
    const initializerBuilder = new FunctionBuilder(this, initializerDescriptor);
    const topLevel = this.program.body.filter(node => !["FunctionDeclaration", "OriginDeclaration", "ModuleDeclaration", "GeometricEventDeclaration", "GeometricTriggerDeclaration"].includes(node.type) && !(node.type === "GeometricStatement" && node.group === "BUILD_RUNTIME"));
    const initializer = initializerBuilder.finish(topLevel);
    const functions = this.functionDescriptors.map(descriptor => {
      const builder = new FunctionBuilder(this, descriptor);
      return builder.finish(descriptor.node.body);
    });
    const instructions = [initializer, ...functions].flatMap(fn => fn.blocks.flatMap(block => block.instructions));
    const usesUI = instructions.some(inst => ["UI.SHOW", "UI.TEXT"].includes(inst.operands?.command));
    const usesUITree = instructions.some(inst => inst.operands?.command === "UI.TREE");
    const usesListOperations = instructions.some(inst => ["DATA.ADD", "DATA.REMOVE"].includes(inst.operands?.command));
    const usesIntegration = instructions.some(inst => inst.operands?.command === "INTEGRATION.REQUEST");
    const usesGroup9 = instructions.some(inst => inst.opcode === "IO_CALL");
    const hasEventMetadata = this.eventMetadataV1.length > 0;
    const triggerMetadataV1 = this.triggerMetadata.map(trigger => ({
      event_id: this.eventMetadataV1.find(event => event.name === trigger.event)?.id,
      handler_function_id: this.functionsByName.get(trigger.handler)?.id
    }));
    return {
      format: "QIR", version: this.projectLifecycleV1 ? "2.6" : this.usesGroup11 ? "2.5" : hasEventMetadata ? "2.4" : usesGroup9 ? "2.3" : this.creationDefinitionsV2 || this.integrationDefinitionsV1?.length || this.securityDefinitionsV1?.length ? "2.2" : this.creationDefinitions ? "2.1" : this.usesHalt || this.usesRepeat ? "2.0" : this.usesAction ? "1.9" : this.usesTransform ? "1.8" : this.usesStaticUI ? "1.7" : this.usesRecord ? "1.6" : this.usesImmutable ? "1.5" : usesUITree ? "1.4" : usesIntegration ? "1.3" : usesUI ? "1.2" : usesListOperations ? "1.1" : "1.0", module_id: "module_0", unicode_version: "18.0.0",
      globals: this.globals, ...(this.creationDefinitionsV2 ? { creation_definitions_v2: this.creationDefinitionsV2 } : this.creationDefinitions ? { creation_definitions: this.creationDefinitions } : {}), ...(this.integrationDefinitionsV1?.length ? { integration_definitions_v1: this.integrationDefinitionsV1 } : {}), ...(this.securityDefinitionsV1?.length ? { security_definitions_v1: this.securityDefinitionsV1 } : {}), ...(this.projectLifecycleV1 ? { project_lifecycle_v1: { schema_version: "1.0", phases: [...this.projectLifecycleV1.phases], locations: this.projectLifecycleV1.locations.map(location => ({ line: location.line, column: location.column, offset: location.offset })) } } : {}), ...(hasEventMetadata ? { event_metadata_v1: this.eventMetadataV1, trigger_metadata_v1: triggerMetadataV1 } : {}), initializer, functions
    };
  }
}

export function lowerToQIR(program, semanticAnalysis) {
  const semanticProgram = adaptGeometricAst(program);
  const module = new ModuleLowerer(semanticProgram, semanticAnalysis).lower();
  const diagnostics = validateQIR(module);
  if (diagnostics.length) {
    const error = new Error(diagnostics[0].message);
    error.name = "QIRValidationError";
    error.diagnostics = diagnostics;
    throw error;
  }
  return module;
}

function validEventTriggerMetadata(module) {
  const events = module.event_metadata_v1;
  const triggers = module.trigger_metadata_v1;
  if (!Array.isArray(events) || !events.length || !Array.isArray(triggers) ||
      !Array.isArray(module.functions)) return false;
  const exactKeys = (value, keys) => value && typeof value === "object" &&
    !Array.isArray(value) && Object.keys(value).sort().join(",") === [...keys].sort().join(",");
  const eventIds = new Set(), eventNames = new Set(), eventsById = new Map();
  for (const event of events) {
    if (!exactKeys(event, ["id", "name", "payload"]) ||
        typeof event.id !== "string" || !event.id ||
        typeof event.name !== "string" || !event.name ||
        eventIds.has(event.id) || eventNames.has(event.name) ||
        !Array.isArray(event.payload) || event.payload.length > 10000) return false;
    eventIds.add(event.id);
    eventNames.add(event.name);
    const fieldNames = new Set();
    for (const field of event.payload) {
      if (!exactKeys(field, ["name", "type"]) ||
          typeof field.name !== "string" || !field.name ||
          fieldNames.has(field.name) || !["NUM", "TXT", "BOOL", "LIST", "RECORD"].includes(field.type)) return false;
      fieldNames.add(field.name);
    }
    eventsById.set(event.id, event);
  }
  const functionsById = new Map();
  for (const fn of module.functions) {
    if (!fn || typeof fn !== "object" || typeof fn.id !== "string" ||
        !fn.id || functionsById.has(fn.id)) return false;
    functionsById.set(fn.id, fn);
  }
  const boundEvents = new Set();
  for (const trigger of triggers) {
    if (!exactKeys(trigger, ["event_id", "handler_function_id"]) ||
        !eventIds.has(trigger.event_id) || boundEvents.has(trigger.event_id) ||
        typeof trigger.handler_function_id !== "string") return false;
    boundEvents.add(trigger.event_id);
    const event = eventsById.get(trigger.event_id);
    const handler = functionsById.get(trigger.handler_function_id);
    if (!handler || !Array.isArray(handler.parameters) ||
        handler.parameters.length !== event.payload.length) return false;
    const payloadTypes = new Map(event.payload.map(field => [field.name, field.type]));
    const parameterNames = new Set();
    if (!handler.parameters.every(parameter => {
      if (!parameter || typeof parameter.name !== "string" ||
          parameterNames.has(parameter.name) || !payloadTypes.has(parameter.name) ||
          payloadTypes.get(parameter.name) !== parameter.type) return false;
      parameterNames.add(parameter.name);
      return true;
    }) || parameterNames.size !== payloadTypes.size) return false;

    // Event handlers are synchronous in V1. Reject any transitive operation
    // that can yield to an asynchronous host capability.
    const pending = [handler.id], visited = new Set();
    while (pending.length) {
      const functionId = pending.pop();
      if (visited.has(functionId)) continue;
      visited.add(functionId);
      const current = functionsById.get(functionId);
      if (!current || !Array.isArray(current.blocks)) return false;
      for (const block of current.blocks) {
        if (!block || !Array.isArray(block.instructions)) return false;
        for (const instruction of block.instructions) {
        const operation = instruction.operands?.operation;
        if (instruction.opcode === "IO_CALL" && !["OUTPUT", "DISPLAY"].includes(operation)) return false;
        if (instruction.opcode === "COMMAND_CALL" && instruction.operands?.command === "INTEGRATION.REQUEST") return false;
        if (instruction.opcode === "CALL" && typeof instruction.operands?.function === "string")
          pending.push(instruction.operands.function);
        }
      }
    }
  }
  return true;
}

function validProjectLifecycleV1(value) {
  const order = ["compile", "build", "run", "package", "version", "deploy"];
  const dependencies = {
    compile: [],
    build: ["compile"],
    run: ["build"],
    package: ["build", "run"],
    version: ["package"],
    deploy: ["package", "version"]
  };
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).sort().join(",") !== "locations,phases,schema_version" ||
      value.schema_version !== "1.0" || !Array.isArray(value.phases) ||
      !Array.isArray(value.locations) || value.phases.length === 0 ||
      value.phases.length !== value.locations.length) return false;
  const indexes = value.phases.map(phase => order.indexOf(phase));
  if (indexes.some((index, position) => index < 0 ||
      position > 0 && index <= indexes[position - 1])) return false;
  const included = new Set(value.phases);
  for (const phase of value.phases) {
    if (dependencies[phase].some(required => !included.has(required))) return false;
  }
  return value.locations.every(location =>
    location && typeof location === "object" && !Array.isArray(location) &&
    Object.keys(location).sort().join(",") === "column,line,offset" &&
    Number.isSafeInteger(location.line) && location.line >= 1 &&
    Number.isSafeInteger(location.column) && location.column >= 1 &&
    Number.isSafeInteger(location.offset) && location.offset >= 0
  );
}

export function validateQIR(module) {
  const diagnostics = [];
  const report = (code, message, location = null, extra = {}) =>
    diagnostics.push({ code, severity: "ERROR", message, location, ...extra });
  if (!module || module.format !== "QIR" || !["1.0", "1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || module.unicode_version !== "18.0.0") {
    report("QIR_E_SCHEMA", "Invalid QIR module header"); return diagnostics;
  }
  const hasProjectLifecycleV1 = Object.hasOwn(module, "project_lifecycle_v1");
  if (hasProjectLifecycleV1 || module.version === "2.6") {
    if (module.version !== "2.6" || !hasProjectLifecycleV1 ||
        !validProjectLifecycleV1(module.project_lifecycle_v1)) {
      report("QIR_E_PROJECT_LIFECYCLE_V1", "QIR 2.6 requires a valid, versioned project lifecycle plan");
    }
  }
  const hasEventMetadataV1 = Object.hasOwn(module, "event_metadata_v1");
  const hasTriggerMetadataV1 = Object.hasOwn(module, "trigger_metadata_v1");
  if (Object.hasOwn(module, "event_metadata") || Object.hasOwn(module, "trigger_metadata")) {
    report("QIR_E_TRIGGER_VERSION_GATE", "Unversioned EVENT/TRIGGER metadata is not supported");
  }
  if (hasEventMetadataV1 || hasTriggerMetadataV1 || module.version === "2.4") {
    if (!["2.4", "2.5", "2.6"].includes(module.version) || !hasEventMetadataV1 || !hasTriggerMetadataV1 ||
        !validEventTriggerMetadata(module)) {
      report("QIR_E_EVENT_TRIGGER_SCHEMA", "QIR 2.4 requires valid, versioned EVENT and TRIGGER metadata");
    }
  }
  if (Object.hasOwn(module, "creation_definitions") &&
      (!["2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !validCreationDefinitions(module.creation_definitions))) {
    report("QIR_E_CREATION_DEFINITIONS", "Invalid creation definitions metadata or unsupported QIR version");
  }
  if (Object.hasOwn(module, "creation_definitions_v2") &&
      (!["2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) ||
       !validCreationDefinitionsV2(module.creation_definitions_v2))) {
    report("QIR_E_CREATION_DEFINITIONS_V2", "Invalid Creation and Definition V2 metadata or unsupported QIR version");
  }
  if (Object.hasOwn(module, "integration_definitions_v1") &&
      (!["2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !validIntegrationDefinitionsV1(module.integration_definitions_v1))) {
    report("QIR_E_INTEGRATION_DEFINITIONS_V1", "Invalid Group 7 integration definitions metadata or unsupported QIR version");
  }
  if (Object.hasOwn(module, "security_definitions_v1") &&
      (!["2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !validSecurityDefinitionsV1(module.security_definitions_v1))) {
    report("QIR_E_SECURITY_DEFINITIONS_V1", "Invalid Group 8 security definitions metadata or unsupported QIR version");
  }
  const functions = [module.initializer, ...(module.functions ?? [])];
  const functionIds = new Set(), globalIds = new Set(), globalNames = new Set();
  for (const global of module.globals ?? []) {
    if (!global?.id || globalIds.has(global.id) || globalNames.has(global.name) || !validType(global.type, module.version) || global.storage !== "global" || ["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) && typeof global.mutable !== "boolean" || !["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) && Object.hasOwn(global, "mutable"))
      report("QIR_E_GLOBAL_SCHEMA", "Invalid or duplicate global declaration");
    globalIds.add(global.id); globalNames.add(global.name);
  }
  const functionById = new Map(functions.map(fn => [fn.id, fn]));
  const flowByFunction = new Map();
  const valueTypesByFunction = new Map();
  const immutableDeclarationLocations = new Map();
  for (const fn of functions) {
    if (!fn || functionIds.has(fn.id) || !Array.isArray(fn.blocks) || !fn.blocks.length) {
      report("QIR_E_FUNCTION_SCHEMA", "Invalid function or duplicate function id"); continue;
    }
    functionIds.add(fn.id);
    if (!validType(fn.return_type, module.version) || !Array.isArray(fn.parameters) ||
        fn.parameters.some(parameter => !parameter || !validType(parameter.type, module.version)))
      report("QIR_E_FUNCTION_SCHEMA", "Function parameter or return type is invalid for this QIR version", null, { function: fn.id });
    const blocks = new Map(fn.blocks.map(block => [block.id, block]));
    if (!blocks.has(fn.entry_block)) report("QIR_E_ENTRY_BLOCK", "Entry block does not exist", null, { function: fn.id });
    const valueTypes = new Map(), valueLocations = new Map(), instructionIds = new Set(), variableTypes = new Map();
    valueTypesByFunction.set(fn.id, valueTypes);
    const definedVariables = new Set();
    const declaredVariables = new Set();
    for (const global of module.globals ?? []) { variableTypes.set(global.id, global.type); definedVariables.add(global.id); }
    const predecessors = new Map(fn.blocks.map(block => [block.id, new Set()]));
    for (const block of fn.blocks) {
      if (!Array.isArray(block.instructions) || !block.instructions.length) {
        report("QIR_E_EMPTY_BLOCK", "Basic block must end with a terminator", null, { function: fn.id, block: block.id }); continue;
      }
      for (let i = 0; i < block.instructions.length; i++) {
        const inst = block.instructions[i];
        if (!inst.id || instructionIds.has(inst.id)) report("QIR_E_INSTRUCTION_ID", "Duplicate or missing instruction id", inst.source, { function: fn.id, block: block.id });
        instructionIds.add(inst.id);
        const terminal = ["BRANCH", "JUMP", "RETURN", "HALT", "RAISE"].includes(inst.opcode);
        if (terminal && i !== block.instructions.length - 1) report("QIR_E_TERMINATOR_POSITION", "Terminator must be last", inst.source, { function: fn.id, block: block.id });
        if (i === block.instructions.length - 1 && !terminal) report("QIR_E_MISSING_TERMINATOR", "Block must end with BRANCH, JUMP, RETURN, or HALT", inst.source, { function: fn.id, block: block.id });
        if (inst.result) {
          if (valueTypes.has(inst.result) || !validType(inst.type, module.version)) report("QIR_E_VALUE_TYPE", "Duplicate value or invalid result type", inst.source, { function: fn.id, block: block.id });
          valueTypes.set(inst.result, inst.type);
          valueLocations.set(inst.result, { block: block.id, index: i });
        }
        if (inst.opcode === "CONST_NUM" && (typeof inst.operands.value !== "number" || !Number.isFinite(inst.operands.value) || inst.type !== "NUM"))
          report("QIR_E_CONSTANT_TYPE", "CONST_NUM requires a finite number and NUM result", inst.source);
        if (inst.opcode === "CONST_TXT" && (typeof inst.operands.value !== "string" || inst.type !== "TXT"))
          report("QIR_E_CONSTANT_TYPE", "CONST_TXT requires a string and TXT result", inst.source);
        if (inst.opcode === "CONST_BOOL" && (typeof inst.operands.value !== "boolean" || inst.type !== "BOOL"))
          report("QIR_E_CONSTANT_TYPE", "CONST_BOOL requires a boolean and BOOL result", inst.source);
        if (inst.opcode === "CONST_NULL" && (inst.type !== "NULL" || Object.keys(inst.operands).length !== 0))
          report("QIR_E_CONSTANT_TYPE", "CONST_NULL has no operands and produces NULL", inst.source);
        if (inst.opcode === "MAKE_UI_TREE") {
          const tree = opTree(inst.operands?.tree);
          if (!["1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || inst.type !== "TXT" || !tree.valid) report("QIR_E_UI_TREE_SCHEMA", "MAKE_UI_TREE requires QIR 1.7, a TXT result, and a valid bounded tree descriptor", inst.source);
          if (tree.valid && tree.eventNames.some(name => {
            const event = (module.event_metadata_v1 ?? []).find(item => item.name === name);
            return !event || event.payload.length !== 0 || !(module.trigger_metadata_v1 ?? []).some(item => item.event_id === event.id);
          })) report("QIR_E_UI_BUTTON_EVENT", "UI.BUTTON requires a same-module empty EVENT with a valid TRIGGER binding", inst.source);

        }
        if (inst.opcode === "CAST") {
          const sourceType = valueTypes.get(inst.operands?.value);
          const targetType = inst.operands?.target_type;
          const allowed = targetType === "TXT" ? ["NUM", "BOOL"] :
            targetType === "NUM" ? ["TXT"] : targetType === "BOOL" ? ["TXT"] : [];
          if (!["1.8", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !allowed.includes(sourceType) || inst.type !== targetType ||
              Object.keys(inst.operands ?? {}).sort().join(",") !== "target_type,value")
            report("QIR_E_TRANSFORM_SCHEMA", "CAST requires QIR 1.8 and an approved primitive conversion", inst.source);
        }
        if (inst.opcode === "MAKE_RECORD") {
          const fields = inst.operands?.fields;
          const names = new Set();
          if (!["1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || inst.type !== "RECORD" || !Array.isArray(fields) || fields.length > 10000) {
            report("QIR_E_RECORD_SCHEMA", "MAKE_RECORD requires QIR 1.6 or later, a RECORD result, and a bounded fields array", inst.source);
          } else {
            for (const field of fields) {
              if (!field || Object.keys(field).sort().join(",") !== "name,value" || typeof field.name !== "string" || !field.name.length || field.name.normalize("NFC") !== field.name || typeof field.value !== "string" || names.has(field.name.normalize("NFC"))) {
                report("QIR_E_RECORD_FIELD", "MAKE_RECORD fields require unique NFC-normalized names and value references", inst.source);
                continue;
              }
              names.add(field.name.normalize("NFC"));
            }
          }
        }

        if (inst.opcode === "DECLARE") {
          const { variable, declared_type: type, storage } = inst.operands ?? {};
          if (!variable || !validType(type, module.version) || !["local", "global"].includes(storage) || ["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) && typeof inst.operands?.mutable !== "boolean" || !["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) && Object.hasOwn(inst.operands ?? {}, "mutable")) report("QIR_E_DECLARE", "Invalid DECLARE", inst.source);
          else if (declaredVariables.has(variable)) report("QIR_E_DUPLICATE_DECLARE", "Variable is declared more than once in a function", inst.source);
          else {
            declaredVariables.add(variable);
            variableTypes.set(variable, type); definedVariables.add(variable);
            if (storage === "global" && ["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
              const descriptor = (module.globals ?? []).find(item => item.id === variable);
              if (!descriptor || descriptor.mutable !== inst.operands.mutable)
                report("QIR_E_IMMUTABLE_SCHEMA", "Global DECLARE mutability differs from its module descriptor", inst.source);
            }
            if (["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) && inst.operands.mutable === false) {
              if (immutableDeclarationLocations.has(variable)) {
                report("QIR_E_IMMUTABLE_DECLARE", "Immutable binding must have exactly one DECLARE instruction", inst.source, { function: fn.id, variable });
              } else {
                immutableDeclarationLocations.set(variable, { functionId: fn.id, blockId: block.id, index: i, storage });
              }
            }
          }
        }
        if (inst.opcode === "IO_CALL") {
          const op = inst.operands ?? {};
          const operation = op.operation;
          const args = op.arguments;
          const hasTarget = ["INPUT", "READ", "RECEIVE"].includes(operation);
          const expectedKeys = hasTarget ? "arguments,operation,target,target_type" : "arguments,operation";
          const expectedArgs = ({ INPUT: 0, OUTPUT: 1, READ: 1, WRITE: 2, DISPLAY: 1, RECEIVE: 1 })[operation];
          const argumentTypes = Array.isArray(args) ? args.map(id => valueTypes.get(id)) : [];
          const argumentTypesMatch =
            (operation === "READ" || operation === "RECEIVE") ? argumentTypes[0] === "TXT" :
            operation === "WRITE" ? argumentTypes[0] === "TXT" && argumentTypes[1] !== undefined :
            operation === "INPUT" ? true :
            ["OUTPUT", "DISPLAY"].includes(operation) ? argumentTypes[0] !== undefined : false;
          if (!["2.3", "2.4", "2.5", "2.6"].includes(module.version) || !["INPUT", "OUTPUT", "READ", "WRITE", "DISPLAY", "RECEIVE"].includes(operation) ||
              !Array.isArray(args) || args.length !== expectedArgs || !argumentTypesMatch ||
              Object.keys(op).sort().join(",") !== expectedKeys || inst.result || inst.type) {
            report("QIR_E_IO_SCHEMA", "IO_CALL requires QIR 2.3 and an exact operation-specific schema", inst.source);
          } else if (hasTarget) {
            const targetType = variableTypes.get(op.target);
            if (!definedVariables.has(op.target) || !targetType || targetType !== op.target_type ||
                (operation === "INPUT" && !["TXT", "NUM", "BOOL"].includes(targetType))) {
              report("QIR_E_IO_TARGET", "IO_CALL target must be an existing mutable binding with the declared target type", inst.source);
            }
          }
        }
        if (inst.opcode === "BRANCH") {
          const { true_target, false_target } = inst.operands ?? {};
          if (blocks.has(true_target)) predecessors.get(true_target).add(block.id); else report("QIR_E_BRANCH_TARGET", "Invalid true branch target", inst.source);
          if (blocks.has(false_target)) predecessors.get(false_target).add(block.id); else report("QIR_E_BRANCH_TARGET", "Invalid false branch target", inst.source);
        }
        if (inst.opcode === "JUMP") {
          const target = inst.operands?.target;
          if (blocks.has(target)) predecessors.get(target).add(block.id); else report("QIR_E_JUMP_TARGET", "Invalid jump target", inst.source);
        }
        if (inst.opcode === "TRY_PUSH") {
          const target = inst.operands?.target;
          if (blocks.has(target)) predecessors.get(target).add(block.id); else report("QIR_E_HANDLER_TARGET", "Invalid exception handler target", inst.source);
        }
        if (inst.opcode === "HALT" && (!["2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || Object.keys(inst.operands ?? {}).length !== 0))
          report("QIR_E_HALT_SCHEMA", "HALT requires QIR 2.0 and no operands", inst.source);
        if (inst.opcode === "REPEAT_INIT") {
          if (!["2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || inst.type !== "NUM" || Object.keys(inst.operands ?? {}).sort().join(",") !== "count")
            report("QIR_E_REPEAT_INIT_SCHEMA", "REPEAT_INIT requires QIR 2.0, a NUM result, and one count reference", inst.source);
          if (valueTypes.get(inst.operands?.count) !== "NUM")
            report("QIR_E_REPEAT_INIT_TYPE", "REPEAT_INIT count must reference NUM", inst.source);
        }
        if (inst.opcode === "RETURN") {
          const hasValue = Object.hasOwn(inst.operands ?? {}, "value");
          if (fn.return_type === "NULL" && hasValue) report("QIR_E_RETURN_TYPE", "Procedure cannot return a value", inst.source);
          if (fn.return_type !== "NULL" && !hasValue) report("QIR_E_RETURN_TYPE", "Function must return a value", inst.source);
          if (hasValue && valueTypes.has(inst.operands.value) && valueTypes.get(inst.operands.value) !== fn.return_type) report("QIR_E_RETURN_TYPE", "RETURN value type differs from function return type", inst.source);
        }
        if (inst.opcode === "RECORD_GET") {
          const op = inst.operands ?? {};
          const fieldTypes = { code: "TXT", message: "TXT", function: "TXT", location: "RECORD", handled: "BOOL", line: "NUM", column: "NUM", offset: "NUM" };
          if (!["2.5", "2.6"].includes(module.version) || Object.keys(op).sort().join(",") !== "field,record" ||
              !Object.hasOwn(fieldTypes, op.field) || valueTypes.get(op.record) !== "RECORD" || inst.type !== fieldTypes[op.field])
            report("QIR_E_RECORD_GET_SCHEMA", "RECORD_GET requires a valid QIR 2.5+ RECOVER error field access", inst.source);
        }
        if (inst.opcode === "DIAGNOSTIC") {
          const op = inst.operands ?? {};
          const keys = Object.keys(op).sort().join(",");
          const expected = op.kind === "LOG" ? "fields,kind,message" : "kind,message";
          const fieldsValid = op.kind !== "LOG" || Array.isArray(op.fields) && op.fields.every((field, index) =>
            field && Object.keys(field).sort().join(",") === "name,value" && typeof field.name === "string" &&
            op.fields.findIndex(item => item?.name === field.name) === index &&
            typeof field.value === "string" && valueTypes.has(field.value) &&
            ["TXT", "NUM", "BOOL", "NULL"].includes(valueTypes.get(field.value)));
          if (!["2.5", "2.6"].includes(module.version) || !["WARNING", "DEBUG", "LOG"].includes(op.kind) || keys !== expected ||
              typeof op.message !== "string" || valueTypes.get(op.message) !== "TXT" || !fieldsValid)
            report("QIR_E_DIAGNOSTIC_SCHEMA", "Invalid Group 11 diagnostic instruction", inst.source);
        }
        if (inst.opcode === "TRY_PUSH" && (!["2.5", "2.6"].includes(module.version) || Object.keys(inst.operands ?? {}).sort().join(",") !== "error_variable,target" || !variableTypes.has(inst.operands?.error_variable) || variableTypes.get(inst.operands?.error_variable) !== "RECORD"))
          report("QIR_E_HANDLER_SCHEMA", "TRY_PUSH requires QIR 2.5+, a handler target, and a RECORD error binding", inst.source);
        if (inst.opcode === "TRY_POP" && (!["2.5", "2.6"].includes(module.version) || Object.keys(inst.operands ?? {}).length !== 0))
          report("QIR_E_HANDLER_SCHEMA", "TRY_POP requires QIR 2.5+ and no operands", inst.source);
        if (inst.opcode === "RAISE" && (!["2.5", "2.6"].includes(module.version) || Object.keys(inst.operands ?? {}).sort().join(",") !== "code,message" || valueTypes.get(inst.operands.code) !== "TXT" || valueTypes.get(inst.operands.message) !== "TXT"))
          report("QIR_E_RAISE_SCHEMA", "RAISE requires QIR 2.5+ and TXT code/message operands", inst.source);
        if (!["CONST_NUM","CONST_TXT","CONST_BOOL","CONST_NULL","DECLARE","LOAD","STORE_LOCAL","STORE_GLOBAL","UNARY","BINARY","CAST","MAKE_LIST","MAKE_RECORD","RECORD_GET","MAKE_UI_TREE","CALL","COMMAND_CALL","ACTION_CALL","IO_CALL","REPEAT_INIT","BRANCH","JUMP","RETURN","HALT","DIAGNOSTIC","TRY_PUSH","TRY_POP","RAISE"].includes(inst.opcode))
          report("QIR_E_UNKNOWN_OPCODE", "Unknown opcode " + inst.opcode, inst.source);
      }
    }
    const reachable = new Set([fn.entry_block]), queue = [fn.entry_block];
    while (queue.length) {
      const id = queue.shift(), block = blocks.get(id); if (!block) continue;
      const term = block.instructions.at(-1);
      const targets = term?.opcode === "JUMP" ? [term.operands.target] :
        term?.opcode === "BRANCH" ? [term.operands.true_target, term.operands.false_target] :
        block.instructions.filter(inst => inst.opcode === "TRY_PUSH").map(inst => inst.operands.target);
      for (const target of targets) if (blocks.has(target) && !reachable.has(target)) { reachable.add(target); queue.push(target); }
    }
    const predecessorsOf = id => [...(predecessors.get(id) ?? [])].filter(p => reachable.has(p));
    const dominators = new Map();
    for (const id of reachable) dominators.set(id, id === fn.entry_block ? new Set([id]) : new Set(reachable));
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of reachable) {
        if (id === fn.entry_block) continue;
        const preds = predecessorsOf(id);
        let next = preds.length ? new Set(dominators.get(preds[0])) : new Set();
        for (const pred of preds.slice(1)) next = new Set([...next].filter(value => dominators.get(pred).has(value)));
        next.add(id);
        const old = dominators.get(id);
        if (old.size !== next.size || [...old].some(value => !next.has(value))) { dominators.set(id, next); changed = true; }
      }
    }
    // Forward must-analysis: a variable is initialized at a block only if every
    // reachable predecessor initializes it before control reaches that block.
    const trackedVariables = new Set();
    for (const block of fn.blocks) for (const inst of block.instructions) {
      if (inst.opcode === "DECLARE" && inst.operands?.storage === "local") trackedVariables.add(inst.operands.variable);
    }
    if (fn.id === "fn_0") for (const global of globalIds) trackedVariables.add(global);
    const universe = new Set(trackedVariables);
    const inStates = new Map(), outStates = new Map();
    for (const id of reachable) {
      inStates.set(id, id === fn.entry_block ? new Set() : new Set(universe));
      outStates.set(id, new Set(universe));
    }
    const transferBlock = (blockId, input) => {
      const state = new Set(input);
      for (const inst of blocks.get(blockId)?.instructions ?? []) {
        const op = inst.operands ?? {};
        if (inst.opcode === "DECLARE" && trackedVariables.has(op.variable)) {
          if (op.parameter === true) state.add(op.variable);
          else state.delete(op.variable);
        } else if ((inst.opcode === "STORE_LOCAL" || inst.opcode === "STORE_GLOBAL") && trackedVariables.has(op.variable)) {
          state.add(op.variable);
        } else if (inst.opcode === "TRY_PUSH" && trackedVariables.has(op.error_variable)) {
          // The exceptional successor receives an initialized immutable error envelope.
          state.add(op.error_variable);
        }
      }
      return state;
    };
    const sameSet = (a, b) => a.size === b.size && [...a].every(value => b.has(value));
    let flowChanged = true, flowRounds = 0;
    while (flowChanged && flowRounds++ < Math.max(4, reachable.size * 4)) {
      flowChanged = false;
      for (const id of reachable) {
        let nextIn;
        if (id === fn.entry_block) nextIn = new Set();
        else {
          const preds = predecessorsOf(id);
          nextIn = preds.length ? new Set(outStates.get(preds[0])) : new Set();
          for (const pred of preds.slice(1)) nextIn = new Set([...nextIn].filter(value => outStates.get(pred).has(value)));
        }
        const nextOut = transferBlock(id, nextIn);
        if (!sameSet(inStates.get(id), nextIn) || !sameSet(outStates.get(id), nextOut)) {
          inStates.set(id, nextIn); outStates.set(id, nextOut); flowChanged = true;
        }
      }
    }
    flowByFunction.set(fn.id, { trackedVariables, inStates });
    const flow = flowByFunction.get(fn.id);
    // Immutable bindings use a may-have-been-initialized analysis: if any
    // incoming path has already written the binding, another STORE is invalid.
    const immutableVariables = new Set((module.globals ?? []).filter(item => item.mutable === false).map(item => item.id));
    for (const block of fn.blocks) for (const inst of block.instructions ?? [])
      if (inst.opcode === "DECLARE" && inst.operands?.mutable === false) immutableVariables.add(inst.operands.variable);
    const maybeIn = new Map(), maybeOut = new Map();
    const initiallyWritten = fn.kind === "module_initializer" ? new Set() :
      new Set((module.globals ?? []).filter(item => item.mutable === false).map(item => item.id));
    for (const id of reachable) { maybeIn.set(id, new Set(initiallyWritten)); maybeOut.set(id, new Set(initiallyWritten)); }
    let maybeChanged = true, maybeRounds = 0;
    while (maybeChanged && maybeRounds++ < Math.max(4, reachable.size * 4)) {
      maybeChanged = false;
      for (const id of reachable) {
        const preds = predecessorsOf(id);
        const nextIn = new Set(initiallyWritten);
        for (const pred of preds) for (const variable of maybeOut.get(pred) ?? []) nextIn.add(variable);
        const nextOut = new Set(nextIn);
        for (const inst of blocks.get(id)?.instructions ?? []) {
          const op = inst.operands ?? {};
          if ((inst.opcode === "STORE_LOCAL" || inst.opcode === "STORE_GLOBAL") && immutableVariables.has(op.variable)) nextOut.add(op.variable);
        }
        const same = (a,b) => a.size === b.size && [...a].every(x => b.has(x));
        if (!same(maybeIn.get(id), nextIn) || !same(maybeOut.get(id), nextOut)) {
          maybeIn.set(id, nextIn); maybeOut.set(id, nextOut); maybeChanged = true;
        }
      }
    }

    for (const block of fn.blocks) {
      const initializedVariables = new Set(flow.inStates.get(block.id) ?? []);
      const possiblyInitializedImmutable = new Set(maybeIn.get(block.id) ?? initiallyWritten);
      const seen = new Set();
      let instructionIndex = 0;
      for (const inst of block.instructions) {
        const currentInstructionIndex = instructionIndex++;
        const refs = [];
        const op = inst.operands ?? {};
        if (inst.opcode === "LOAD") refs.push(op.variable);
        if (inst.opcode === "STORE_LOCAL" || inst.opcode === "STORE_GLOBAL") refs.push(op.variable);
        if (inst.opcode === "UNARY" || inst.opcode === "CAST") refs.push(op.value);
        if (inst.opcode === "REPEAT_INIT") refs.push(op.count);
        if (inst.opcode === "BINARY") refs.push(op.left, op.right);
        if (inst.opcode === "MAKE_LIST") refs.push(...(op.elements ?? []));
        if (inst.opcode === "MAKE_RECORD") refs.push(...(op.fields ?? []).map(field => field?.value));
        if (inst.opcode === "MAKE_UI_TREE") for (const id of opTree(op.tree).valueRefs) if (valueTypes.get(id) !== "TXT") report("QIR_E_UI_TREE_TEXT", "UI tree text references must resolve to TXT values", inst.source);
        if (inst.opcode === "MAKE_UI_TREE") refs.push(...opTree(op.tree).valueRefs);
        if (inst.opcode === "CALL" || inst.opcode === "COMMAND_CALL" || inst.opcode === "ACTION_CALL") refs.push(...(op.arguments ?? []));
        if (inst.opcode === "IO_CALL") refs.push(...(op.arguments ?? []));
        if (inst.opcode === "RECORD_GET") refs.push(op.record);
        if (inst.opcode === "DIAGNOSTIC") { refs.push(op.message); if (op.kind === "LOG") refs.push(...(op.fields ?? []).map(field => field.value)); }
        if (inst.opcode === "RAISE") refs.push(op.code, op.message);
        if (inst.opcode === "BRANCH") refs.push(op.condition);
        if (inst.opcode === "STORE_LOCAL" || inst.opcode === "STORE_GLOBAL") refs.push(op.value);
        if (inst.opcode === "RETURN" && Object.hasOwn(op, "value")) refs.push(op.value);
        for (const ref of refs) if (typeof ref === "string" && ref.startsWith("v_") && !valueTypes.has(ref))
          report("QIR_E_UNDEFINED_VALUE", "Use of undefined value " + ref, inst.source, { function: fn.id, block: block.id });
        if (inst.opcode === "DECLARE" && op.parameter === true) initializedVariables.add(op.variable);
        if (inst.opcode === "IO_CALL" && op.target &&
            (!definedVariables.has(op.target) || immutableVariables.has(op.target) ||
             variableTypes.get(op.target) !== op.target_type)) {
          report("QIR_E_IO_TARGET", "IO_CALL target must be an existing mutable binding with the declared target type", inst.source);
        }
        if (inst.opcode === "LOAD") {
          if (!definedVariables.has(op.variable)) report("QIR_E_UNDECLARED_VARIABLE", "LOAD before DECLARE", inst.source);
          if (variableTypes.has(op.variable) && inst.type !== variableTypes.get(op.variable)) report("QIR_E_LOAD_TYPE", "LOAD result type differs from variable type", inst.source);
          else if (flow?.inStates.has(block.id) && flow.trackedVariables.has(op.variable) && !initializedVariables.has(op.variable))
            report("QIR_E_UNINITIALIZED_LOAD", "Variable may be read before initialization on every incoming path", inst.source);
        }
        if (["STORE_LOCAL","STORE_GLOBAL"].includes(inst.opcode) && !definedVariables.has(op.variable))
          report("QIR_E_UNDECLARED_VARIABLE", "STORE before DECLARE", inst.source);
        if (["STORE_LOCAL","STORE_GLOBAL"].includes(inst.opcode) && immutableVariables.has(op.variable)) {
          const declaration = immutableDeclarationLocations.get(op.variable);
          if (!declaration) {
            report("QIR_E_IMMUTABLE_DECLARE", "Immutable binding must be declared before initialization", inst.source, { function: fn.id, block: block.id, variable: op.variable });
          } else if (declaration.functionId !== fn.id ||
              (declaration.blockId === block.id
                ? declaration.index >= currentInstructionIndex
                : !dominators.get(block.id)?.has(declaration.blockId))) {
            report("QIR_E_IMMUTABLE_DECLARE_ORDER", "Immutable binding must be declared on every path before its initialization", inst.source, { function: fn.id, block: block.id, variable: op.variable });
          }
          if (possiblyInitializedImmutable.has(op.variable))
            report("QIR_E_IMMUTABLE_WRITE", "Immutable variable cannot be assigned more than once", inst.source, { function: fn.id, block: block.id, variable: op.variable });
          possiblyInitializedImmutable.add(op.variable);
        }
        if (inst.opcode === "IO_CALL" && op.target && flow?.trackedVariables.has(op.target)) initializedVariables.add(op.target);
        if (inst.opcode === "DECLARE" && flow?.trackedVariables.has(op.variable)) {
          if (op.parameter === true) initializedVariables.add(op.variable);
          else initializedVariables.delete(op.variable);
        }
        if (["STORE_LOCAL","STORE_GLOBAL"].includes(inst.opcode) && flow?.trackedVariables.has(op.variable))
          initializedVariables.add(op.variable);
        if (inst.opcode === "BRANCH" && valueTypes.get(op.condition) !== "BOOL") report("QIR_E_BRANCH_TYPE", "BRANCH condition must be BOOL", inst.source);
        if (inst.opcode === "LOAD" && !variableTypes.has(op.variable)) report("QIR_E_UNDECLARED_VARIABLE", "LOAD references an unknown variable", inst.source);
        if (inst.opcode === "STORE_LOCAL" && globalIds.has(op.variable)) report("QIR_E_STORAGE_KIND", "STORE_LOCAL cannot write a global", inst.source);
        if (inst.opcode === "STORE_GLOBAL" && !globalIds.has(op.variable)) report("QIR_E_STORAGE_KIND", "STORE_GLOBAL requires a module global", inst.source);
        if (inst.opcode === "STORE_LOCAL" || inst.opcode === "STORE_GLOBAL") {
          if (!valueTypes.has(op.value) || variableTypes.get(op.variable) !== valueTypes.get(op.value)) report("QIR_E_STORE_TYPE", "Stored value type does not match variable type", inst.source);
        }
        if (inst.opcode === "CAST") refs.push(op.value);
        if (inst.opcode === "CAST") {
          const sourceType = valueTypes.get(op.value);
          const targetType = op.target_type;
          const allowed = targetType === "TXT" ? ["NUM", "BOOL"] :
            targetType === "NUM" ? ["TXT"] : targetType === "BOOL" ? ["TXT"] : [];
          if (!["1.8", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !allowed.includes(sourceType) || inst.type !== targetType)
            report("QIR_E_TRANSFORM_TYPE", "CAST source and target types are incompatible", inst.source);
        }
        if (inst.opcode === "UNARY") {
          const expected = op.operator === "NOT" ? "BOOL" : "NUM";
          if (valueTypes.get(op.value) !== expected || inst.type !== expected) report("QIR_E_UNARY_TYPE", "Invalid unary operand or result type", inst.source);
        }
        if (inst.opcode === "BINARY") {
          const left = valueTypes.get(op.left), right = valueTypes.get(op.right);
          const comparisons = ["==", "!=", ">", ">=", "<", "<="];
          const valid = op.operator === "+" ? left === right && ["NUM", "TXT"].includes(left) :
            ["AND", "OR"].includes(op.operator) ? left === "BOOL" && right === "BOOL" :
            ["==", "!="].includes(op.operator) ? left === right && ["NUM", "TXT", "BOOL", "LIST"].includes(left) :
            comparisons.includes(op.operator) ? left === right && ["NUM", "TXT"].includes(left) :
            ["-", "*", "/", "%"].includes(op.operator) ? left === "NUM" && right === "NUM" : false;
          const expected = comparisons.includes(op.operator) || ["AND", "OR"].includes(op.operator) ? "BOOL" : op.operator === "+" && left === "TXT" ? "TXT" : "NUM";
          if (!valid || inst.type !== expected) report("QIR_E_BINARY_TYPE", "Invalid binary operand or result types", inst.source);
        }
        if (inst.opcode === "COMMAND_CALL") {
          const args = op.arguments ?? [];
          const [domain, name] = (op.command ?? "").split(".");
          const command = resolveCommand(domain, name);
          const signature = command?.signature;
          const parameterTypes = signature?.parameters.map(parameter =>
            parameter.types ?? (parameter.type ? [parameter.type] : null)
          ) ?? [];
          const argumentsMatch = Boolean(signature) &&
            args.length === signature.parameters.length &&
            parameterTypes.every((types, index) =>
              types !== null && types.includes(valueTypes.get(args[index]))
            );
          const resultMatches = signature?.result?.kind === "value"
            ? (op.command === "DATA.COUNT" && !inst.result && !inst.type) || (Boolean(inst.result) && inst.type === signature.result.type)
            : Boolean(signature) && !inst.result && !inst.type;
          if (op.command === "DATA.COUNT") {
            if (!argumentsMatch || !resultMatches) report("QIR_E_COMMAND_SIGNATURE", "DATA.COUNT requires its registered signature", inst.source);
          } else if (op.command === "DATA.ADD") {
            if (!["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !argumentsMatch || !resultMatches) report("QIR_E_COMMAND_SIGNATURE", "DATA.ADD requires its registered signature in QIR 1.1 or later", inst.source);
          } else if (op.command === "DATA.REMOVE") {
            if (!["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !argumentsMatch || !resultMatches) report("QIR_E_COMMAND_SIGNATURE", "DATA.REMOVE requires its registered signature in QIR 1.1 or later", inst.source);
          } else if (op.command === "UI.SHOW") {
            if (!["1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !argumentsMatch || !resultMatches) report("QIR_E_COMMAND_SIGNATURE", "UI.SHOW requires its registered signature in QIR 1.2 or later", inst.source);
          } else if (op.command === "UI.TEXT") {
            if (!["1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !argumentsMatch || !resultMatches) report("QIR_E_COMMAND_SIGNATURE", "UI.TEXT requires its registered signature in QIR 1.2 or later", inst.source);
          } else if (op.command === "UI.TREE") {
            if (!["1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !argumentsMatch || !resultMatches)
              report("QIR_E_COMMAND_SIGNATURE", "UI.TREE requires its registered signature in QIR 1.4", inst.source);
          } else if (op.command === "INTEGRATION.REQUEST") {
            if (!["1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !argumentsMatch || !resultMatches)
              report("QIR_E_COMMAND_SIGNATURE", "INTEGRATION.REQUEST requires its registered signature in QIR 1.3 or later", inst.source);
          } else {
            report("QIR_E_COMMAND_NOT_ALLOWED", "Command is not allowed in QIR", inst.source);
          }
        }
        if (inst.opcode === "ACTION_CALL") {
          const action = resolveAction(op.action);
          const args = op.arguments ?? [];
          const parameters = action?.signature?.parameters ?? [];
          const argumentsMatch = Boolean(action) && args.length === parameters.length &&
            parameters.every((parameter, index) => parameter.types?.includes(valueTypes.get(args[index])));
          if (!["1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) || !action || !action.enabled || action.execution !== "SYNC" ||
              !argumentsMatch || inst.result || inst.type ||
              Object.keys(op).sort().join(",") !== "action,arguments")
            report("QIR_E_ACTION_SCHEMA", "ACTION_CALL requires QIR 1.9 and an enabled registered synchronous action signature", inst.source);
        }
        if (inst.result) seen.add(inst.result);
      }
    }
    for (const block of fn.blocks) {
      if (!reachable.has(block.id)) continue;
      for (let instIndex = 0; instIndex < block.instructions.length; instIndex++) {
        const inst = block.instructions[instIndex];
        const op = inst.operands ?? {};
        const refs = [];
        if (inst.opcode === "UNARY" || inst.opcode === "CAST") refs.push(op.value);
        if (inst.opcode === "BINARY") refs.push(op.left, op.right);
        if (inst.opcode === "MAKE_LIST") refs.push(...(op.elements ?? []));
        if (inst.opcode === "MAKE_RECORD") {
          refs.push(...(op.fields ?? []).map(field => field?.value));
          for (const field of op.fields ?? []) {
            if (valueTypes.get(field?.value) === "NULL")
              report("QIR_E_RECORD_FIELD", "RECORD fields cannot contain NULL values", inst.source);
          }
        }
        if (inst.opcode === "CALL" || inst.opcode === "COMMAND_CALL") refs.push(...(op.arguments ?? []));
        if (inst.opcode === "BRANCH") refs.push(op.condition);
        for (const ref of refs) {
          if (!valueTypes.has(ref)) continue;
          const definition = valueLocations.get(ref);
          if (definition?.block === block.id && definition.index >= instIndex)
            report("QIR_E_USE_BEFORE_DEFINITION", "Value is used before its definition in the same block", inst.source, { function: fn.id, block: block.id });
          else if (definition && definition.block !== block.id && !dominators.get(block.id)?.has(definition.block))
            report("QIR_E_DOMINANCE", "Value definition does not dominate use", inst.source, { function: fn.id, block: block.id });
        }
      }
    }
  }
  if (["1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
    for (const global of module.globals ?? []) {
      if (global.mutable !== false) continue;
      const declaration = immutableDeclarationLocations.get(global.id);
      if (!declaration || declaration.functionId !== module.initializer.id || declaration.storage !== "global") {
        report("QIR_E_IMMUTABLE_DECLARE", "Every immutable global must be declared exactly once by the module initializer", null, { variable: global.id });
      }
    }
  }
  // Compute transitive global-read requirements across function calls.
  const requiredGlobals = new Map();
  for (const fn of functions) {
    const reads = new Set();
    for (const block of fn.blocks ?? []) for (const inst of block.instructions ?? [])
      if (inst.opcode === "LOAD" && globalIds.has(inst.operands?.variable)) reads.add(inst.operands.variable);
    requiredGlobals.set(fn.id, reads);
  }
  let readsChanged = true, readsRounds = 0;
  while (readsChanged && readsRounds++ < functions.length * 4 + 4) {
    readsChanged = false;
    for (const fn of functions) {
      const reads = requiredGlobals.get(fn.id);
      for (const block of fn.blocks ?? []) for (const inst of block.instructions ?? []) {
        if (inst.opcode !== "CALL") continue;
        for (const global of requiredGlobals.get(inst.operands?.function) ?? [])
          if (!reads.has(global)) { reads.add(global); readsChanged = true; }
      }
    }
  }
  const initFlow = flowByFunction.get(module.initializer.id);
  for (const block of module.initializer.blocks ?? []) {
    let state = new Set(initFlow?.inStates.get(block.id) ?? []);
    for (const inst of block.instructions ?? []) {
      const op = inst.operands ?? {};
      if (inst.opcode === "CALL") for (const global of requiredGlobals.get(op.function) ?? [])
        if (!state.has(global)) report("QIR_E_GLOBAL_READ_BEFORE_CALL", "Function may read a global before it is initialized", inst.source, { global });
      if (inst.opcode === "DECLARE" && globalIds.has(op.variable)) state.delete(op.variable);
      else if (inst.opcode === "STORE_GLOBAL" && globalIds.has(op.variable)) state.add(op.variable);
    }
  }

  for (const fn of functions) {
    for (const block of fn.blocks ?? []) for (const inst of block.instructions ?? []) {
      if (inst.opcode === "CALL") {
        const target = functionById.get(inst.operands?.function);
        const args = inst.operands?.arguments ?? [];
        if (!target) report("QIR_E_CALL_TARGET", "CALL references an unknown function", inst.source);
        else {
          if (args.length !== target.parameters.length) report("QIR_E_CALL_ARITY", "CALL argument count mismatch", inst.source);
          else args.forEach((arg, index) => {
            const actual = valueTypesByFunction.get(fn.id)?.get(arg);
            if (actual && actual !== target.parameters[index].type) report("QIR_E_CALL_TYPE", "CALL argument type mismatch at position " + (index + 1), inst.source);
          });
          if (inst.result && (target.return_type === "NULL" || inst.type !== target.return_type))
            report("QIR_E_CALL_RESULT", "CALL result is incompatible with target function return type", inst.source);
          if (!inst.result && target.return_type !== "NULL")
            report("QIR_E_CALL_RESULT", "Value-returning CALL must capture its result", inst.source);
        }
      }
      if (inst.opcode === "COMMAND_CALL" && !["DATA.COUNT", ...(["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) ? ["DATA.ADD", "DATA.REMOVE"] : []), ...(["1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) ? ["UI.SHOW", "UI.TEXT"] : []), ...(["1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) ? ["INTEGRATION.REQUEST"] : []), ...(["1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version) ? ["UI.TREE"] : [])].includes(inst.operands?.command))
        report("QIR_E_COMMAND_NOT_ALLOWED", "Command is not allowed by this QIR version", inst.source);
    }
  }
  return diagnostics;
}

export function serializeQIR(module) {
  const diagnostics = validateQIR(module);
  if (diagnostics.length) {
    const error = new Error(diagnostics[0].message);
    error.name = "QIRValidationError";
    error.diagnostics = diagnostics;
    throw error;
  }
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  return JSON.stringify(canonical(module));
}

export function parseQIR(serialized) {
  let module;
  try { module = JSON.parse(serialized); }
  catch (error) { fail("QIR_E_INVALID_JSON", "Invalid QIR JSON: " + error.message); }
  const diagnostics = validateQIR(module);
  if (diagnostics.length) {
    const error = new Error(diagnostics[0].message);
    error.name = "QIRValidationError";
    error.diagnostics = diagnostics;
    throw error;
  }
  return module;
}
