import { validateQIR } from "./qir.js";
import { resolveAction, isPermissionGranted } from "./action-registry.js";
import { normalizeNFC } from "./unicode.js";
import { validateUIComponentTree } from "./ui-component-runtime.js";

const UNINITIALIZED = Symbol("QX_UNINITIALIZED");
const PROGRAM_HALTED = Symbol("QX_PROGRAM_HALTED");
const DEFAULT_LIMITS = Object.freeze({
  maxInstructions: 100_000,
  maxCallDepth: 128,
  maxListLength: 10_000,
  maxStringLength: 1_000_000
});

export class QXVMError extends Error {
  constructor(code, message, instruction = null, context = {}) {
    super(message);
    this.name = "QXVMError";
    this.code = code;
    this.location = instruction?.source ?? null;
    this.function = context.function ?? null;
    this.block = context.block ?? null;
    this.instruction = instruction?.id ?? null;
  }
}

class QXLanguageError extends QXVMError {
  constructor(envelope, instruction, context) {
    super("QX_LANGUAGE_ERROR", envelope.message, instruction, context);
    this.name = "QXLanguageError";
    this.envelope = envelope;
  }
}

function checkedLimits(overrides = {}) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 1)
      throw new TypeError(name + " must be a positive safe integer");
  }
  return limits;
}

function compareCodePoints(left, right) {
  const a = Array.from(normalizeNFC(left), char => char.codePointAt(0));
  const b = Array.from(normalizeNFC(right), char => char.codePointAt(0));
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null))
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneValue(item)]));
  return value;
}

function freezeHostSnapshot(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(freezeHostSnapshot));
  if (value && typeof value === "object" &&
      (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, freezeHostSnapshot(item)])
    ));
  }
  return value;
}

function createQIRExecution(module, options = {}) {
  const diagnostics = validateQIR(module);
  if (diagnostics.length) {
    const error = new Error(diagnostics[0].message);
    error.name = "QIRValidationError";
    error.diagnostics = diagnostics;
    throw error;
  }

  const limits = checkedLimits(options.limits);
  const functions = new Map([module.initializer, ...module.functions].map(fn => [fn.id, fn]));
  const eventsById = new Map((module.event_metadata_v1 ?? []).map(event => [event.id, event]));
  const triggersByEventId = new Map((module.trigger_metadata_v1 ?? []).map(trigger => [trigger.event_id, trigger]));
  const activeEvents = new Set();
  let dispatchDepth = 0;
  let initialized = false;
  const globalsById = new Map(module.globals.map(item => [item.id, item]));
  const globals = new Map(module.globals.map(item => [item.id, UNINITIALIZED]));
  const globalMutability = new Map(module.globals.map(item => [item.id, item.mutable !== false]));
  const initializedGlobals = new Set();
  const declaredImmutableGlobals = new Set();
  const state = { instructions: 0 };
  const outputs = [];
  const runtimeDiagnostics = [];
  const grantedPermissions = Array.isArray(options.grantedPermissions) ? options.grantedPermissions : [];
  const integrationBroker = options.integrationBroker;
  const ioHost = options.ioHost;
  const usesProjectLifecycle = Object.hasOwn(module, "project_lifecycle_v1");
  const skipProjectLifecycle = options.skipProjectLifecycle === true;
  const projectLifecycleHost = options.projectLifecycleHost;
  let projectLifecycleCompleted = false;
  let projectLifecycleResult = null;
  const variableNames = new Map(module.globals.map(item => [item.id, item.name]));
  for (const fn of [module.initializer, ...module.functions]) for (const block of fn.blocks) for (const inst of block.instructions)
    if (inst.opcode === "DECLARE" && inst.operands?.variable && inst.operands?.name) variableNames.set(inst.operands.variable, inst.operands.name);
  const usesIntegration = [module.initializer, ...module.functions].some(fn =>
    fn.blocks.some(block => block.instructions.some(inst => inst.opcode === "COMMAND_CALL" && inst.operands?.command === "INTEGRATION.REQUEST")));

  const runtimeError = (code, message, instruction, context) =>
    new QXVMError(code, message, instruction, context);

  function readValue(frame, id, instruction) {
    if (!frame.values.has(id))
      throw runtimeError("QX_VM_UNDEFINED_VALUE", "Runtime value is not available: " + id, instruction, frame.context);
    return frame.values.get(id);
  }

  function readVariable(frame, id, instruction) {
    const value = globalsById.has(id) ? globals.get(id) : frame.variables.get(id);
    if (value === undefined || value === UNINITIALIZED)
      throw runtimeError("QX_VM_UNINITIALIZED_VARIABLE", "Variable is not initialized: " + id, instruction, frame.context);
    return value;
  }

  function writeVariable(frame, id, value, instruction, global) {
    if (global) {
      if (!globalsById.has(id))
        throw runtimeError("QX_VM_UNKNOWN_GLOBAL", "Unknown global variable: " + id, instruction, frame.context);
      if (globalMutability.get(id) === false && !declaredImmutableGlobals.has(id))
        throw runtimeError("QX_VM_IMMUTABLE_DECLARE", "Immutable global must be declared before initialization", instruction, frame.context);
      if (globalMutability.get(id) === false && initializedGlobals.has(id))
        throw runtimeError("QX_VM_IMMUTABLE_WRITE", "Cannot reassign an immutable global", instruction, frame.context);
      globals.set(id, value);
      initializedGlobals.add(id);
    } else {
      if (!frame.variables.has(id))
        throw runtimeError("QX_VM_UNKNOWN_LOCAL", "Unknown local variable: " + id, instruction, frame.context);
      if (frame.mutableVariables.get(id) === false && !frame.declaredImmutableVariables.has(id))
        throw runtimeError("QX_VM_IMMUTABLE_DECLARE", "Immutable local must be declared before initialization", instruction, frame.context);
      if (frame.mutableVariables.get(id) === false && frame.initializedVariables.has(id))
        throw runtimeError("QX_VM_IMMUTABLE_WRITE", "Cannot reassign an immutable local", instruction, frame.context);
      frame.variables.set(id, value);
      frame.initializedVariables.add(id);
    }
  }

  function ensureNumber(value, instruction, frame) {
    if (typeof value !== "number" || !Number.isFinite(value))
      throw runtimeError("QX_VM_INVALID_NUMBER", "Numeric operation requires a finite NUM value", instruction, frame.context);
    return value;
  }

  function ensureString(value, instruction, frame) {
    if (typeof value !== "string")
      throw runtimeError("QX_VM_INVALID_TEXT", "Text operation requires TXT", instruction, frame.context);
    if (value.length > limits.maxStringLength)
      throw runtimeError("QX_VM_STRING_LIMIT", "String length limit exceeded", instruction, frame.context);
    return value;
  }

  function executeBinary(operator, left, right, instruction, frame) {
    switch (operator) {
      case "+":
        if (typeof left === "string" && typeof right === "string") {
          const result = left + right;
          return ensureString(result, instruction, frame);
        }
        return ensureNumber(ensureNumber(left, instruction, frame) + ensureNumber(right, instruction, frame), instruction, frame);
      case "-": return ensureNumber(ensureNumber(left, instruction, frame) - ensureNumber(right, instruction, frame), instruction, frame);
      case "*": return ensureNumber(ensureNumber(left, instruction, frame) * ensureNumber(right, instruction, frame), instruction, frame);
      case "/": {
        const divisor = ensureNumber(right, instruction, frame);
        if (divisor === 0) throw runtimeError("QX_VM_DIVIDE_BY_ZERO", "Division by zero", instruction, frame.context);
        return ensureNumber(ensureNumber(left, instruction, frame) / divisor, instruction, frame);
      }
      case "%": {
        const dividend = ensureNumber(left, instruction, frame);
        const divisor = ensureNumber(right, instruction, frame);
        if (!Number.isInteger(dividend) || !Number.isInteger(divisor))
          throw runtimeError("QX_VM_REMAINDER_INTEGER", "Remainder requires integer NUM operands", instruction, frame.context);
        if (divisor === 0) throw runtimeError("QX_VM_DIVIDE_BY_ZERO", "Remainder by zero", instruction, frame.context);
        return dividend % divisor;
      }
      case "==":
      case "!=": {
        if (Array.isArray(left) || Array.isArray(right))
          throw runtimeError("QX_VM_LIST_EQUALITY_UNSPECIFIED", "LIST equality is not defined by QIR V1 runtime semantics", instruction, frame.context);
        const equal = typeof left === "string" && typeof right === "string"
          ? normalizeNFC(left) === normalizeNFC(right)
          : left === right;
        return operator === "==" ? equal : !equal;
      }
      case ">":
      case ">=":
      case "<":
      case "<=": {
        let comparison;
        if (typeof left === "number" && typeof right === "number") {
          ensureNumber(left, instruction, frame); ensureNumber(right, instruction, frame);
          comparison = left < right ? -1 : left > right ? 1 : 0;
        } else if (typeof left === "string" && typeof right === "string") {
          ensureString(left, instruction, frame); ensureString(right, instruction, frame);
          comparison = compareCodePoints(left, right);
        } else {
          throw runtimeError("QX_VM_INVALID_COMPARISON", "Ordered comparison requires two NUM values or two TXT values", instruction, frame.context);
        }
        if (operator === ">") return comparison > 0;
        if (operator === ">=") return comparison >= 0;
        if (operator === "<") return comparison < 0;
        return comparison <= 0;
      }
      case "AND": return left === true && right === true;
      case "OR": return left === true || right === true;
      default: throw runtimeError("QX_VM_UNKNOWN_OPERATOR", "Unsupported binary operator: " + operator, instruction, frame.context);
    }
  }

  function* executeFunction(fn, args, depth) {
    if (depth > limits.maxCallDepth)
      throw new QXVMError("QX_VM_CALL_DEPTH_LIMIT", "Maximum function call depth exceeded", null, { function: fn.id });

    const blocks = new Map(fn.blocks.map(block => [block.id, block]));
    const variables = new Map();
    const values = new Map();
    const context = { function: fn.id, block: null };
    const parameterDeclarations = fn.blocks.flatMap(block => block.instructions)
      .filter(instruction => instruction.opcode === "DECLARE" && instruction.operands.parameter === true);

    if (parameterDeclarations.length !== fn.parameters.length || args.length !== fn.parameters.length)
      throw new QXVMError("QX_VM_PARAMETER_MISMATCH", "Function parameter layout does not match its arguments", null, context);

    const mutableVariables = new Map(parameterDeclarations.map(instruction => [instruction.operands.variable, instruction.operands.mutable !== false]));
    const initializedVariables = new Set(parameterDeclarations.map(instruction => instruction.operands.variable));
    const declaredImmutableVariables = new Set();
    parameterDeclarations.forEach((instruction, index) => variables.set(instruction.operands.variable, args[index]));
    const frame = { variables, values, context, mutableVariables, initializedVariables, declaredImmutableVariables, handlers: [] };

    let blockId = fn.entry_block;
    while (true) {
      const block = blocks.get(blockId);
      if (!block) throw new QXVMError("QX_VM_INVALID_BLOCK", "Execution reached an unknown basic block: " + blockId, null, context);
      context.block = block.id;
      let transferred = false;

      for (const instruction of block.instructions) {
        state.instructions++;
        if (state.instructions > limits.maxInstructions)
          throw runtimeError("QX_VM_INSTRUCTION_LIMIT", "Maximum instruction count exceeded", instruction, context);

        const op = instruction.operands ?? {};
        switch (instruction.opcode) {
          case "CONST_NUM": values.set(instruction.result, ensureNumber(op.value, instruction, frame)); break;
          case "CONST_TXT": values.set(instruction.result, ensureString(op.value, instruction, frame)); break;
          case "CONST_BOOL": values.set(instruction.result, op.value); break;
          case "CONST_NULL": values.set(instruction.result, null); break;
          case "DECLARE":
            if (op.storage === "global") {
              if (!globalsById.has(op.variable))
                throw runtimeError("QX_VM_UNKNOWN_GLOBAL", "Unknown global declaration: " + op.variable, instruction, context);
              if (globalMutability.get(op.variable) === false) {
                if (declaredImmutableGlobals.has(op.variable))
                  throw runtimeError("QX_VM_IMMUTABLE_REDECLARE", "Cannot redeclare an immutable global", instruction, context);
                if (initializedGlobals.has(op.variable))
                  throw runtimeError("QX_VM_IMMUTABLE_WRITE", "Cannot redeclare an initialized immutable global", instruction, context);
                declaredImmutableGlobals.add(op.variable);
              }
              globals.set(op.variable, UNINITIALIZED);
              if (globalMutability.get(op.variable) !== false) initializedGlobals.delete(op.variable);
            } else if (op.parameter !== true) {
              if (op.mutable === false) {
                if (frame.declaredImmutableVariables.has(op.variable))
                  throw runtimeError("QX_VM_IMMUTABLE_REDECLARE", "Cannot redeclare an immutable local", instruction, context);
                if (frame.initializedVariables.has(op.variable))
                  throw runtimeError("QX_VM_IMMUTABLE_WRITE", "Cannot redeclare an initialized immutable local", instruction, context);
                frame.declaredImmutableVariables.add(op.variable);
              }
              variables.set(op.variable, UNINITIALIZED);
              frame.mutableVariables.set(op.variable, op.mutable !== false);
              if (op.mutable !== false) frame.initializedVariables.delete(op.variable);
            }
            break;
          case "LOAD": values.set(instruction.result, readVariable(frame, op.variable, instruction)); break;
          case "STORE_LOCAL": writeVariable(frame, op.variable, readValue(frame, op.value, instruction), instruction, false); break;
          case "STORE_GLOBAL": writeVariable(frame, op.variable, readValue(frame, op.value, instruction), instruction, true); break;
          case "UNARY": {
            const value = readValue(frame, op.value, instruction);
            let result;
            if (op.operator === "NOT") result = !value;
            else if (op.operator === "+") result = ensureNumber(value, instruction, frame);
            else if (op.operator === "-") result = -ensureNumber(value, instruction, frame);
            else throw runtimeError("QX_VM_UNKNOWN_OPERATOR", "Unsupported unary operator: " + op.operator, instruction, context);
            values.set(instruction.result, result);
            break;
          }
          case "BINARY":
            values.set(instruction.result, executeBinary(op.operator, readValue(frame, op.left, instruction), readValue(frame, op.right, instruction), instruction, frame));
            break;
          case "REPEAT_INIT": {
            const count = readValue(frame, op.count, instruction);
            if (!Number.isSafeInteger(count) || count < 0)
              throw runtimeError("QX_VM_REPEAT_COUNT", "REPEAT count must be a non-negative safe integer", instruction, context);
            values.set(instruction.result, count);
            break;
          }
          case "CAST": {
            const value = readValue(frame, op.value, instruction);
            let result;
            if (op.target_type === "TXT" && typeof value === "number" && Number.isFinite(value)) result = String(value);
            else if (op.target_type === "TXT" && typeof value === "boolean") result = value ? "TRUE" : "FALSE";
            else if (op.target_type === "NUM" && typeof value === "string" && /^-?[0-9]+(?:\.[0-9]+)?$/.test(value) && Number.isFinite(Number(value))) result = Number(value);
            else if (op.target_type === "BOOL" && value === "TRUE") result = true;
            else if (op.target_type === "BOOL" && value === "FALSE") result = false;
            else throw runtimeError("QX_VM_TRANSFORM_INVALID", "TRANSFORM source value cannot be converted to " + op.target_type, instruction, frame.context);
            values.set(instruction.result, result);
            break;
          }
          case "MAKE_LIST": {
            if (op.elements.length > limits.maxListLength)
              throw runtimeError("QX_VM_LIST_LIMIT", "Maximum list length exceeded", instruction, context);
            values.set(instruction.result, op.elements.map(id => cloneValue(readValue(frame, id, instruction))));
            break;
          }
          case "RECORD_GET": {
            const record = readValue(frame, op.record, instruction);
            if (!record || typeof record !== "object" || Array.isArray(record) ||
                (Object.getPrototypeOf(record) !== Object.prototype && Object.getPrototypeOf(record) !== null) ||
                !Object.hasOwn(record, op.field))
              throw runtimeError("QX_VM_RECORD_FIELD", "RECOVER error record field is unavailable", instruction, context);
            values.set(instruction.result, cloneValue(record[op.field]));
            break;
          }
          case "MAKE_RECORD": {
            if (op.fields.length > limits.maxListLength)
              throw runtimeError("QX_VM_RECORD_FIELD_LIMIT", "Maximum record field count exceeded", instruction, context);
            values.set(instruction.result, Object.fromEntries(op.fields.map(field => [field.name, cloneValue(readValue(frame, field.value, instruction))])));
            break;
          }
          case "MAKE_UI_TREE": {
            let nodeCount = 0, totalText = 0;
            const materialize = (node, depth) => {
              if (++nodeCount > 1000 || depth > 32) throw runtimeError("QX_VM_UI_TREE_LIMIT", "UI tree resource limit exceeded", instruction, context);
              if (node.kind === "text") {
                const value = ensureString(readValue(frame, node.valueRef, instruction), instruction, frame);
                if (value.length > 10000 || (totalText += value.length) > 50000) throw runtimeError("QX_VM_UI_TREE_TEXT_LIMIT", "UI tree text limit exceeded", instruction, context);
                return { kind: "text", value };
              }
              const props = node.type === "UI.WINDOW" ? { title: ensureString(readValue(frame, node.props.titleRef, instruction), instruction, frame) } : node.type === "UI.BUTTON" ? { label: ensureString(readValue(frame, node.props.labelRef, instruction), instruction, frame), eventName: node.props.eventName } : node.props;
              return { kind: "component", id: node.id, type: node.type, version: node.version, props, children: node.children.map(child => materialize(child, depth + 1)) };
            };
            const tree = { schema: op.tree.schema, version: op.tree.version, children: op.tree.children.map(child => materialize(child, 1)) };
            const json = JSON.stringify(tree);
            if (json.length > limits.maxStringLength) throw runtimeError("QX_VM_INVALID_TEXT", "UI tree JSON exceeds the text limit", instruction, context);
            values.set(instruction.result, json);
            break;
          }
          case "CALL": {
            const target = functions.get(op.function);
            if (!target) throw runtimeError("QX_VM_UNKNOWN_FUNCTION", "Unknown function: " + op.function, instruction, context);
            const callArgs = op.arguments.map(id => cloneValue(readValue(frame, id, instruction)));
            let result;
            try {
              result = yield* executeFunction(target, callArgs, depth + 1);
            } catch (error) {
              if (!(error instanceof QXLanguageError) || !frame.handlers.length) throw error;
              const handler = frame.handlers.pop();
              frame.variables.set(handler.errorVariable, Object.freeze({ code: error.envelope.code, message: error.envelope.message, location: error.envelope.location }));
              frame.initializedVariables.add(handler.errorVariable);
              frame.mutableVariables.set(handler.errorVariable, false);
              blockId = handler.target;
              transferred = true;
              break;
            }
            if (result === PROGRAM_HALTED) return PROGRAM_HALTED;
            if (instruction.result) values.set(instruction.result, result);
            break;
          }
          case "ACTION_CALL": {
            const action = resolveAction(op.action);
            if (!action || !action.enabled || action.execution !== "SYNC")
              throw runtimeError("QX_VM_ACTION_NOT_ALLOWED", "Action is not registered and enabled", instruction, context);
            if (!isPermissionGranted(action, grantedPermissions))
              throw runtimeError("QX_VM_ACTION_PERMISSION_DENIED", "Host did not grant the required action permission", instruction, context);
            const args = op.arguments ?? [];
            if (action.handler === "UI.SHOW" && args.length === 1 && ["1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
              outputs.push(Object.freeze({ component: "SHOW", value: cloneValue(readValue(frame, args[0], instruction)), source: instruction.source }));
              break;
            }
            throw runtimeError("QX_VM_ACTION_NOT_SUPPORTED", "Registered action handler is unavailable", instruction, context);
          }
          case "COMMAND_CALL": {
            const args = op.arguments ?? [];
            if (op.command === "DATA.COUNT" && args.length === 1) {
              const list = readValue(frame, args[0], instruction);
              if (!Array.isArray(list)) throw runtimeError("QX_VM_COMMAND_ARGUMENT", "DATA.COUNT requires LIST", instruction, context);
              if (instruction.result) values.set(instruction.result, list.length);
              break;
            }
            if (op.command === "DATA.ADD" && args.length === 2) {
              const list = readValue(frame, args[0], instruction), value = readValue(frame, args[1], instruction);
              if (!Array.isArray(list)) throw runtimeError("QX_VM_COMMAND_ARGUMENT", "DATA.ADD requires LIST as its first argument", instruction, context);
              if (list.length >= limits.maxListLength) throw runtimeError("QX_VM_LIST_LIMIT", "Maximum list length exceeded", instruction, context);
              values.set(instruction.result, [...list.map(cloneValue), cloneValue(value)]);
              break;
            }
            if (op.command === "DATA.REMOVE" && args.length === 2) {
              const list = readValue(frame, args[0], instruction), index = readValue(frame, args[1], instruction);
              if (!Array.isArray(list)) throw runtimeError("QX_VM_COMMAND_ARGUMENT", "DATA.REMOVE requires LIST as its first argument", instruction, context);
              if (!Number.isSafeInteger(index) || index < 0 || index >= list.length)
                throw runtimeError("QX_VM_LIST_INDEX", "DATA.REMOVE index must be a valid zero-based integer within the list", instruction, context);
              values.set(instruction.result, list.filter((_, itemIndex) => itemIndex !== index).map(cloneValue));
              break;
            }
            if (op.command === "INTEGRATION.REQUEST" && args.length === 3 && ["1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
              if (typeof integrationBroker?.request !== "function")
                throw runtimeError("QX_VM_INTEGRATION_UNAVAILABLE", "No trusted integration broker was supplied", instruction, context);
              const connector = ensureString(readValue(frame, args[0], instruction), instruction, frame);
              const operation = ensureString(readValue(frame, args[1], instruction), instruction, frame);
              const payloadJson = ensureString(readValue(frame, args[2], instruction), instruction, frame);
              let response;
              try {
                response = yield Promise.resolve(integrationBroker.request(connector, operation, payloadJson));
              } catch (error) {
                if (error?.code === "QX_INTEGRATION_INVALID_RESPONSE")
                  throw runtimeError("QX_VM_INTEGRATION_RESPONSE", "Integration broker returned an invalid response", instruction, context);
                throw runtimeError("QX_VM_INTEGRATION_FAILED", "Integration request failed", instruction, context);
              }
              if (typeof response !== "string")
                throw runtimeError("QX_VM_INTEGRATION_RESPONSE", "Integration broker returned an invalid response", instruction, context);
              ensureString(response, instruction, frame);
              try { JSON.parse(response); }
              catch { throw runtimeError("QX_VM_INTEGRATION_RESPONSE", "Integration broker returned invalid JSON", instruction, context); }
              values.set(instruction.result, response);
              break;
            }
            if (op.command === "UI.TREE" && args.length === 1 && ["1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
              if (!options.uiLock)
                throw runtimeError("QX_VM_UI_LOCK_REQUIRED", "UI.TREE requires the project's qx.ui-lock.json manifest", instruction, context);
              const treeJson = ensureString(readValue(frame, args[0], instruction), instruction, frame);
              let tree;
              try { tree = validateUIComponentTree(treeJson, options.uiLock); }
              catch (error) {
                throw runtimeError(error?.code || "QX_VM_UI_TREE_INVALID", "UI component tree validation failed: " + (error?.message || "invalid tree"), instruction, context);
              }
              outputs.push(Object.freeze({ component: "TREE", tree, source: instruction.source }));
              break;
            }
            if (op.command === "UI.SHOW" && args.length === 1 && ["1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
              outputs.push(Object.freeze({ component: "SHOW", value: cloneValue(readValue(frame, args[0], instruction)), source: instruction.source }));
              break;
            }
            if (op.command === "UI.TEXT" && args.length === 1 && ["1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "2.0", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6"].includes(module.version)) {
              const value = readValue(frame, args[0], instruction);
              if (typeof value !== "string") throw runtimeError("QX_VM_INVALID_TEXT", "UI.TEXT requires TXT", instruction, context);
              ensureString(value, instruction, frame);
              outputs.push(Object.freeze({ component: "TEXT", value, source: instruction.source }));
              break;
            }
            throw runtimeError("QX_VM_COMMAND_NOT_ALLOWED", "Command is not available in this QIR version", instruction, context);
          }
          case "IO_CALL": {
            const operation = op.operation;
            const args = op.arguments ?? [];
            const hostCall = (method, ...values) => {
              if (typeof ioHost?.[method] !== "function")
                throw runtimeError("QX_VM_IO_HOST_UNAVAILABLE", "The trusted I/O host does not provide " + method, instruction, context);
              return ioHost[method](...values);
            };
            const valueType = value => value === null ? "NULL" :
              typeof value === "string" ? "TXT" :
              typeof value === "number" && Number.isFinite(value) ? "NUM" :
              typeof value === "boolean" ? "BOOL" :
              Array.isArray(value) ? "LIST" :
              value && typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) ? "RECORD" : "INVALID";
            const assignHostValue = (value, method) => {
              if (valueType(value) !== op.target_type)
                throw runtimeError("QX_VM_IO_VALUE_TYPE", method + " returned a value that does not match the target type", instruction, context);
              if (typeof value === "string") ensureString(value, instruction, frame);
              if (typeof value === "number") ensureNumber(value, instruction, frame);
              writeVariable(frame, op.target, cloneValue(value), instruction, globalsById.has(op.target));
            };
            if (operation === "OUTPUT" || operation === "DISPLAY") {
              outputs.push(Object.freeze({ component: operation, value: cloneValue(readValue(frame, args[0], instruction)), source: instruction.source }));
              break;
            }
            if (operation === "INPUT") {
              const name = variableNames.get(op.target);
              if (!name) throw runtimeError("QX_VM_IO_TARGET", "Unknown input target", instruction, context);
              const value = yield hostCall("input", name, op.target_type);
              assignHostValue(value, "input");
              break;
            }
            if (operation === "READ" || operation === "RECEIVE") {
              const source = ensureString(readValue(frame, args[0], instruction), instruction, frame);
              const value = yield hostCall(operation === "READ" ? "read" : "receive", source);
              assignHostValue(value, operation.toLowerCase());
              break;
            }
            if (operation === "WRITE") {
              const target = ensureString(readValue(frame, args[0], instruction), instruction, frame);
              const value = cloneValue(readValue(frame, args[1], instruction));
              yield hostCall("write", target, value);
              break;
            }
            throw runtimeError("QX_VM_IO_OPERATION", "Unsupported I/O operation: " + operation, instruction, context);
          }
          case "DIAGNOSTIC": {
            if (op.kind !== "DEBUG" || options.debugEnabled === true) {
              const fields = op.kind === "LOG" ? Object.fromEntries((op.fields ?? []).map(field =>
                [field.name, cloneValue(readValue(frame, field.value, instruction))])) : undefined;
              runtimeDiagnostics.push(Object.freeze({ kind: op.kind, code: null, message: ensureString(readValue(frame, op.message, instruction), instruction, frame),
                ...(op.kind === "LOG" ? { fields: Object.freeze(fields) } : {}),
                location: instruction.source ?? null, function: fn.id, handled: false }));
            }
            break;
          }
          case "TRY_PUSH":
            frame.handlers.push({ target: op.target, errorVariable: op.error_variable });
            break;
          case "TRY_POP":
            if (!frame.handlers.length) throw runtimeError("QX_VM_HANDLER_STACK", "Exception handler stack underflow", instruction, context);
            frame.handlers.pop();
            break;
          case "RAISE": {
            const errorCode = ensureString(readValue(frame, op.code, instruction), instruction, frame);
            const errorMessage = ensureString(readValue(frame, op.message, instruction), instruction, frame);
            if (!errorCode.length || !errorMessage.length) throw runtimeError("QX_VM_ERROR_TEXT", "ERROR code and message must be non-empty TXT", instruction, context);
            const languageError = Object.freeze({ kind: "ERROR", code: errorCode, message: errorMessage,
              location: instruction.source ?? null, function: fn.id, handled: frame.handlers.length > 0 });
            const handler = frame.handlers.pop();
            if (!handler) throw new QXLanguageError(languageError, instruction, context);
            frame.variables.set(handler.errorVariable, Object.freeze({ code: languageError.code, message: languageError.message, location: languageError.location }));
            frame.initializedVariables.add(handler.errorVariable);
            frame.mutableVariables.set(handler.errorVariable, false);
            blockId = handler.target;
            transferred = true;
            break;
          }
          case "BRANCH": {
            const condition = readValue(frame, op.condition, instruction);
            if (typeof condition !== "boolean")
              throw runtimeError("QX_VM_BRANCH_TYPE", "BRANCH condition must be BOOL", instruction, context);
            blockId = condition ? op.true_target : op.false_target;
            transferred = true;
            break;
          }
          case "JUMP": blockId = op.target; transferred = true; break;
          case "RETURN":
            return Object.hasOwn(op, "value") ? cloneValue(readValue(frame, op.value, instruction)) : null;
          case "HALT":
            return PROGRAM_HALTED;
          default:
            throw runtimeError("QX_VM_UNKNOWN_OPCODE", "Unsupported QIR opcode: " + instruction.opcode, instruction, context);
        }
        if (transferred) break;
      }
      if (!transferred)
        throw new QXVMError("QX_VM_MISSING_TERMINATOR", "Basic block ended without a control-flow transfer", null, context);
    }
  }

  function resultSnapshot() {
    const resultGlobals = {};
    for (const global of module.globals) {
      const value = globals.get(global.id);
      if (value !== UNINITIALIZED) resultGlobals[global.name] = cloneValue(value);
    }
    return Object.freeze({
      globals: Object.freeze(resultGlobals),
      outputs: Object.freeze(outputs.map(item => Object.freeze({ ...item }))),
      diagnostics: Object.freeze(runtimeDiagnostics.map(item => Object.freeze({ ...item }))),
      instructionCount: state.instructions,
      ...(projectLifecycleCompleted
        ? { projectLifecycle: freezeHostSnapshot(projectLifecycleResult) }
        : {})
    });
  }

  function runSync() {
    if (initialized) return resultSnapshot();
    if (usesProjectLifecycle && !skipProjectLifecycle)
      throw new QXVMError("QX_VM_ASYNC_REQUIRED", "QIR module contains a project lifecycle plan; call runQIRAsync", null, { function: module.initializer.id });
    if (usesIntegration)
      throw new QXVMError("QX_VM_ASYNC_REQUIRED", "QIR module uses INTEGRATION.REQUEST; call runQIRAsync", null, { function: module.initializer.id });
    const generator = executeFunction(module.initializer, [], 1);
    let step = generator.next();
    while (!step.done) {
      if (step.value && typeof step.value.then === "function")
        throw new QXVMError("QX_VM_ASYNC_REQUIRED", "QIR module requires asynchronous execution", null, { function: module.initializer.id });
      step = generator.next(step.value);
    }
    initialized = true;
    return resultSnapshot();
  }

  async function runAsync() {
    if (initialized) return resultSnapshot();
    if (usesIntegration && typeof integrationBroker?.request !== "function")
      throw new QXVMError("QX_VM_INTEGRATION_UNAVAILABLE", "No trusted integration broker was supplied", null, { function: module.initializer.id });
    if (usesProjectLifecycle && !skipProjectLifecycle && !projectLifecycleCompleted) {
      if (typeof projectLifecycleHost?.execute !== "function")
        throw new QXVMError("QX_VM_PROJECT_LIFECYCLE_UNAVAILABLE", "No trusted project lifecycle host capability was supplied", null, { function: module.initializer.id });
      const plan = module.project_lifecycle_v1;
      const request = Object.freeze({
        phases: Object.freeze([...plan.phases]),
        locations: Object.freeze(plan.locations.map(location => Object.freeze({ ...location }))),
        signal: options.signal ?? null
      });
      const hostResult = await projectLifecycleHost.execute(request);
      if (!hostResult || typeof hostResult !== "object" || Array.isArray(hostResult) ||
          (Object.getPrototypeOf(hostResult) !== Object.prototype &&
            Object.getPrototypeOf(hostResult) !== null)) {
        throw new QXVMError("QX_VM_PROJECT_LIFECYCLE_RESULT_INVALID", "Project lifecycle host must return a plain result record", null, { function: module.initializer.id });
      }
      projectLifecycleResult = freezeHostSnapshot(hostResult);
      projectLifecycleCompleted = true;
    }
    const generator = executeFunction(module.initializer, [], 1);
    let step = generator.next();
    while (!step.done) {
      try { step = generator.next(await step.value); }
      catch (error) { step = generator.throw(error); }
    }
    initialized = true;
    return resultSnapshot();
  }

  function dispatchEvent(eventName, payload) {
    if (typeof eventName !== "string" || !eventName)
      throw new TypeError("eventName must be a non-empty string");
    const event = [...eventsById.values()].find(item => item.name === eventName);
    if (!event)
      throw new QXVMError("QX_VM_UNKNOWN_EVENT", "Unknown EVENT: " + eventName);
    const trigger = triggersByEventId.get(event.id);
    if (!trigger)
      throw new QXVMError("QX_VM_EVENT_UNBOUND", "EVENT has no TRIGGER binding: " + eventName);
    if (activeEvents.has(event.id))
      throw new QXVMError("QX_VM_EVENT_REENTRANT", "Re-entrant dispatch of the same EVENT is not allowed");
    if (dispatchDepth >= limits.maxCallDepth)
      throw new QXVMError("QX_VM_CALL_DEPTH_LIMIT", "Maximum event dispatch depth exceeded");
    const prototype = payload && typeof payload === "object" ? Object.getPrototypeOf(payload) : null;
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
        (prototype !== Object.prototype && prototype !== null))
      throw new QXVMError("QX_VM_EVENT_PAYLOAD", "EVENT payload must be a plain RECORD");
    const descriptors = Object.getOwnPropertyDescriptors(payload);
    const suppliedKeys = Reflect.ownKeys(payload);
    const expectedKeys = event.payload.map(field => field.name);
    if (suppliedKeys.length !== expectedKeys.length ||
        suppliedKeys.some(key => typeof key !== "string" || !expectedKeys.includes(key)))
      throw new QXVMError("QX_VM_EVENT_PAYLOAD", "EVENT payload must contain exactly the declared fields");
    const typeOfValue = value => value === null ? "NULL" :
      typeof value === "string" ? "TXT" :
      typeof value === "number" && Number.isFinite(value) ? "NUM" :
      typeof value === "boolean" ? "BOOL" :
      Array.isArray(value) ? "LIST" :
      value && typeof value === "object" &&
        (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) ? "RECORD" : "INVALID";
    const copyEventValue = (value, depth = 0, active = new WeakSet()) => {
      const invalid = message => { throw new QXVMError("QX_VM_EVENT_PAYLOAD", message); };
      if (depth > 32) invalid("EVENT payload nesting exceeds the runtime limit");
      if (value === null || typeof value === "boolean") return value;
      if (typeof value === "string") {
        if (value.length > limits.maxStringLength) invalid("EVENT payload text exceeds the runtime limit");
        return value;
      }
      if (typeof value === "number") {
        if (!Number.isFinite(value)) invalid("EVENT payload contains a non-finite NUM");
        return value;
      }
      if (!value || typeof value !== "object") invalid("EVENT payload contains an unsupported value");
      if (active.has(value)) invalid("EVENT payload cannot contain circular values");
      active.add(value);
      try {
        const descriptors = Object.getOwnPropertyDescriptors(value);
        if (Array.isArray(value)) {
          if (value.length > limits.maxListLength) invalid("EVENT payload LIST exceeds the runtime limit");
          const keys = Reflect.ownKeys(value);
          if (keys.some(key => key !== "length" &&
              (typeof key !== "string" || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)))
            invalid("EVENT payload LIST has unsupported properties");
          const items = [];
          for (let index = 0; index < value.length; index++) {
            const descriptor = descriptors[String(index)];
            if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable)
              invalid("EVENT payload LIST must contain only enumerable data items");
            items.push(copyEventValue(descriptor.value, depth + 1, active));
          }
          return items;
        }
        const prototype = Object.getPrototypeOf(value);
        if (prototype !== Object.prototype && prototype !== null)
          invalid("EVENT payload RECORD must be a plain object");
        const keys = Reflect.ownKeys(value);
        if (keys.length > limits.maxListLength || keys.some(key => typeof key !== "string"))
          invalid("EVENT payload RECORD exceeds the runtime limit or contains symbol keys");
        const entries = [];
        for (const key of keys) {
          const descriptor = descriptors[key];
          if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable)
            invalid("EVENT payload RECORD must contain only enumerable data fields");
          entries.push([key, copyEventValue(descriptor.value, depth + 1, active)]);
        }
        return Object.fromEntries(entries);
      } finally {
        active.delete(value);
      }
    };
    for (const field of event.payload) {
      const descriptor = descriptors[field.name];
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable ||
          typeOfValue(descriptor.value) !== field.type)
        throw new QXVMError("QX_VM_EVENT_PAYLOAD", "EVENT payload field has an invalid value or type: " + field.name);
    }
    const handler = functions.get(trigger.handler_function_id);
    if (!handler)
      throw new QXVMError("QX_VM_EVENT_HANDLER", "TRIGGER handler function is unavailable");
    const args = handler.parameters.map(parameter => copyEventValue(descriptors[parameter.name].value));
    if (!initialized) runSync();
    activeEvents.add(event.id);
    dispatchDepth++;
    try {
      const generator = executeFunction(handler, args, dispatchDepth);
      let step = generator.next();
      while (!step.done) {
        throw new QXVMError("QX_VM_TRIGGER_ASYNC_UNSUPPORTED", "TRIGGER handlers must complete synchronously");
      }
      return resultSnapshot();
    } finally {
      dispatchDepth--;
      activeEvents.delete(event.id);
    }
  }

  return Object.freeze({ runSync, runAsync, dispatchEvent });
}

export function createQIRRuntime(module, options = {}) {
  return createQIRExecution(module, options);
}

export function runQIR(module, options = {}) {
  return createQIRExecution(module, options).runSync();
}

export async function runQIRAsync(module, options = {}) {
  return createQIRExecution(module, options).runAsync();
}
