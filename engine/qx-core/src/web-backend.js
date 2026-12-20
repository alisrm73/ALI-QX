import { createHash } from "node:crypto";
import { parse } from "./parser.js";
import { ACTION_REGISTRY } from "./action-registry.js";
import { analyze } from "./semantic-analyzer.js";
import { lowerToQIR, serializeQIR, validateQIR } from "./qir.js";
import { COMBINING_CLASS, UNICODE_VERSION } from "./unicode-data.js";
import { getUIComponentRegistry, validateUIComponentTree } from "./ui-component-runtime.js";
import { validateUIComponentTreeWithLifecycle } from "./ui-component-lifecycle.js";

export class QXWebBuildError extends Error {
  constructor(code, message, diagnostics = []) {
    super(message); this.name = "QXWebBuildError"; this.code = code; this.diagnostics = diagnostics;
  }
}
const LIMITS = Object.freeze({ maxInstructions: 100000, maxCallDepth: 128, maxListLength: 10000, maxStringLength: 1000000 });
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch]);
}
function browserRun(module, combiningClassEntries, uiLock, uiRegistry, grantedPermissions = [], actionDefinitions = []) {
  const localActionRegistry = actionDefinitions;
  const resolveAction = id => localActionRegistry.find(action => action.id === id) ?? null;
  const isPermissionGranted = (action, permissions) =>
    Boolean(action) && action.requiredPermissions.every(permission => permissions.includes(permission));
  const LIMITS = Object.freeze({ maxInstructions: 100000, maxCallDepth: 128, maxListLength: 10000, maxStringLength: 1000000 });
  const UNINITIALIZED = Symbol("QX_UNINITIALIZED");
  const PROGRAM_HALTED = Symbol("QX_PROGRAM_HALTED");
  const clone = value => Array.isArray(value) ? value.map(clone) : value && typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)])) : value;
  const combiningClasses = new Map(combiningClassEntries);
  const normalize = value => {
    if (typeof value !== "string") throw new TypeError("NFC input must be a string");
    const points = Array.from(value.normalize("NFD"), c => c.codePointAt(0));
    for (let i = 1; i < points.length; i++) {
      const current = combiningClasses.get(points[i]) ?? 0;
      if (current === 0) continue;
      let j = i;
      while (j > 0) {
        const previous = combiningClasses.get(points[j - 1]) ?? 0;
        if (previous === 0 || previous <= current) break;
        [points[j - 1], points[j]] = [points[j], points[j - 1]];
        j--;
      }
    }
    let ordered = "";
    for (let i = 0; i < points.length; i += 8192) ordered += String.fromCodePoint(...points.slice(i, i + 8192));
    return ordered.normalize("NFC");
  };
  function compareText(a,b) {
    const x=Array.from(normalize(a),c=>c.codePointAt(0)), y=Array.from(normalize(b),c=>c.codePointAt(0));
    for(let i=0;i<Math.min(x.length,y.length);i++) if(x[i]!==y[i]) return x[i]<y[i]?-1:1;
    return x.length===y.length?0:x.length<y.length?-1:1;
  }
  function fail(code,message,inst,ctx) {
    const e=new Error(message); e.code=code; e.location=inst&&inst.source||null; e.context=ctx||{}; throw e;
  }
  const globalsById=new Map(module.globals.map(x=>[x.id,x]));
  const globals=new Map(module.globals.map(x=>[x.id,UNINITIALIZED]));
  const globalMutability=new Map(module.globals.map(x=>[x.id,x.mutable!==false]));
  const initializedGlobals=new Set();
  const declaredImmutableGlobals=new Set();
  const functions=new Map([module.initializer,...module.functions].map(x=>[x.id,x]));
  const eventsById=new Map((module.event_metadata_v1||[]).map(event=>[event.id,event]));
  const triggersByEventId=new Map((module.trigger_metadata_v1||[]).map(trigger=>[trigger.event_id,trigger]));
  const activeEvents=new Set();
  let dispatchDepth=0;
  let instructionCount=0;
  const outputs=[];
  const diagnostics=[];
  const localStore=new Map();
  const ioValueType=value=>value===null?"NULL":typeof value==="string"?"TXT":typeof value==="number"&&Number.isFinite(value)?"NUM":typeof value==="boolean"?"BOOL":Array.isArray(value)?"LIST":value&&typeof value==="object"&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)?"RECORD":"INVALID";
  const grantedActionPermissions = Array.isArray(grantedPermissions) ? grantedPermissions : [];
  function validateUITree(treeJson, inst, ctx) {
    if (new TextEncoder().encode(treeJson).length > 65536) fail("QX_UI_TREE_INVALID", "UI component tree exceeds the byte limit", inst, ctx);
    let tree;
    try { tree = JSON.parse(treeJson); }
    catch { fail("QX_UI_TREE_INVALID", "UI component tree must be valid JSON", inst, ctx); }
    const registry = new Map((uiRegistry || []).map(entry => [entry.type + "@" + entry.contractVersion + "@" + entry.registryRelease, entry]));
    if (!uiLock || Object.getPrototypeOf(uiLock) !== Object.prototype || Object.keys(uiLock).sort().join(",") !== "components,schema,version" || uiLock.schema !== "QX.UI.COMPONENT-LOCK" || uiLock.version !== "1.0" || !Array.isArray(uiLock.components))
      fail("QX_UI_LOCK_INVALID", "Invalid UI component lock", inst, ctx);
    const pins = new Map();
    let previousType = null, previousVersion = null;
    for (const entry of uiLock.components) {
      if (!entry || Object.keys(entry).sort().join(",") !== "contractVersion,registryRelease,schemaDigest,type" ||
          typeof entry.type !== "string" || typeof entry.contractVersion !== "string" ||
          typeof entry.schemaDigest !== "string" || typeof entry.registryRelease !== "string")
        fail("QX_UI_LOCK_INVALID", "Invalid UI component lock entry", inst, ctx);
      if (previousType !== null && (entry.type < previousType || (entry.type === previousType && entry.contractVersion < previousVersion)))
        fail("QX_UI_LOCK_ORDER", "UI lock entries are not sorted", inst, ctx);
      previousType = entry.type; previousVersion = entry.contractVersion;
      const key = entry.type + "@" + entry.contractVersion;
      if (pins.has(key)) fail("QX_UI_LOCK_DUPLICATE", "Duplicate UI lock entry", inst, ctx);
      const registered = registry.get(entry.type + "@" + entry.contractVersion + "@" + entry.registryRelease);
      if (!registered) fail("QX_UI_RELEASE_UNAVAILABLE", "Exact UI component release is unavailable", inst, ctx);
      if (registered.lifecycle === "retired") fail("QX_UI_RELEASE_RETIRED", "Exact UI component release is retired", inst, ctx);
      if (registered.supported !== true) fail("QX_UI_RELEASE_UNAVAILABLE", "Exact UI component release is unsupported by this host", inst, ctx);
      if (entry.schemaDigest !== registered.schemaDigest)
        fail("QX_UI_DIGEST_MISMATCH", "UI component schema digest mismatch", inst, ctx);
      pins.set(key, entry);
    }
    if (!tree || Object.getPrototypeOf(tree) !== Object.prototype ||
        Object.keys(tree).sort().join(",") !== "children,schema,version" ||
        tree.schema !== "QX.UI.TREE" || tree.version !== "1.0" || !Array.isArray(tree.children))
      fail("QX_UI_TREE_INVALID", "Invalid UI component tree envelope", inst, ctx);
    const ids = new Set(); let count = 0, totalText = 0;
    function visit(node, depth, policy) {
      if (depth > 32) fail("QX_UI_TREE_DEPTH", "UI tree nesting limit exceeded", inst, ctx);
      if (++count > 1000) fail("QX_UI_TREE_NODES", "UI tree node limit exceeded", inst, ctx);
      if (!node || Object.getPrototypeOf(node) !== Object.prototype) fail("QX_UI_NODE_INVALID", "Invalid UI tree node", inst, ctx);
      if (node.kind === "text") {
        if (Object.keys(node).sort().join(",") !== "kind,value" || typeof node.value !== "string")
          fail("QX_UI_TEXT_INVALID", "Invalid UI text node", inst, ctx);
        if (policy && !policy.text) fail("QX_UI_CHILD_POLICY", "Text children are not permitted", inst, ctx);
        if (node.value.length > 10000 || (totalText += node.value.length) > 50000)
          fail("QX_UI_TEXT_LIMIT", "UI text limit exceeded", inst, ctx);
        return { kind: "text", value: node.value };
      }
      if (node.kind !== "component" || Object.keys(node).sort().join(",") !== "children,id,kind,props,type,version")
        fail("QX_UI_NODE_INVALID", "Invalid UI component node", inst, ctx);
      if (typeof node.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(node.id))
        fail("QX_UI_ID_INVALID", "Invalid UI component ID", inst, ctx);
      if (ids.has(node.id)) fail("QX_UI_ID_DUPLICATE", "Duplicate UI component ID", inst, ctx);
      ids.add(node.id);
      if (policy && !policy.components.includes(node.type)) fail("QX_UI_CHILD_POLICY", "Component child is not permitted", inst, ctx);
      const availableReleases = (uiRegistry || []).filter(entry => entry.type === node.type);
      if (availableReleases.length === 0) fail("QX_UI_UNKNOWN_COMPONENT", "Unknown UI component type", inst, ctx);
      const pin = pins.get(node.type + "@" + node.version);
      if (!pin) {
        if (!availableReleases.some(entry => entry.contractVersion === node.version))
          fail("QX_UI_VERSION_MISMATCH", "UI component version mismatch", inst, ctx);
        fail("QX_UI_LOCK_MISSING", "Missing exact UI component lock pin", inst, ctx);
      }
      const definition = registry.get(node.type + "@" + node.version + "@" + pin.registryRelease);
      if (!definition) fail("QX_UI_RELEASE_UNAVAILABLE", "Exact UI component release is unavailable", inst, ctx);
      if (!node.props || Object.getPrototypeOf(node.props) !== Object.prototype ||
          Object.keys(node.props).some(key => !Object.hasOwn(definition.props, key)) || Object.keys(node.props).length > 16)
        fail("QX_UI_PROPS_INVALID", "Invalid UI component properties", inst, ctx);
      if (new TextEncoder().encode(JSON.stringify(node.props)).length > 4096) fail("QX_UI_PROP_LIMIT", "UI component properties exceed the byte limit", inst, ctx);
      for (const [name, rule] of Object.entries(definition.props)) {
        const value = node.props[name];
        if (rule.required && value === undefined) fail("QX_UI_PROP_REQUIRED", "Missing UI component property", inst, ctx);
        if (value !== undefined && (typeof value !== rule.type || (rule.integer && !Number.isSafeInteger(value)) ||
            (rule.minimum !== undefined && value < rule.minimum) || (rule.maximum !== undefined && value > rule.maximum) ||
            (rule.enum !== undefined && !rule.enum.includes(value)) ||
            (rule.minLength !== undefined && value.length < rule.minLength) ||
            (rule.maxLength !== undefined && value.length > rule.maxLength)))
          fail("QX_UI_PROP_INVALID", "Invalid UI component property", inst, ctx);
      }
      if (!Array.isArray(node.children)) fail("QX_UI_CHILDREN_INVALID", "UI component children must be an array", inst, ctx);
      if (node.children.length < (definition.children.minComponents || 0)) fail("QX_UI_CHILDREN_INVALID", "UI component requires more child nodes", inst, ctx);
      return { kind: "component", id: node.id, type: node.type, version: node.version,
        props: { ...node.props }, children: node.children.map(child => visit(child, depth + 1, definition.children)) };
    }
    return { schema: "QX.UI.TREE", version: "1.0", children: tree.children.map(node => visit(node, 1, null)) };
  }
  function binary(op,a,b,inst,ctx) {
    const num=v=>{if(typeof v!=="number"||!Number.isFinite(v))fail("QX_VM_INVALID_NUMBER","Expected finite NUM",inst,ctx);return v;};
    const str=v=>{if(typeof v!=="string"||v.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","Expected bounded TXT",inst,ctx);return v;};
    switch(op) {
      case "+": return typeof a==="string"&&typeof b==="string"?str(a+b):num(num(a)+num(b));
      case "-": return num(num(a)-num(b));
      case "*": return num(num(a)*num(b));
      case "/": if(num(b)===0)fail("QX_VM_DIVIDE_BY_ZERO","Division by zero",inst,ctx); return num(num(a)/b);
      case "%": if(!Number.isInteger(num(a))||!Number.isInteger(num(b)))fail("QX_VM_REMAINDER_INTEGER","Remainder requires integers",inst,ctx); if(b===0)fail("QX_VM_DIVIDE_BY_ZERO","Remainder by zero",inst,ctx); return a%b;
      case "==": case "!=":
        if(Array.isArray(a)||Array.isArray(b))fail("QX_VM_LIST_EQUALITY_UNSPECIFIED","LIST equality is not defined in QIR V1",inst,ctx);
        {const eq=typeof a==="string"&&typeof b==="string"?normalize(a)===normalize(b):a===b;return op==="=="?eq:!eq;}
      case ">": case ">=": case "<": case "<=": {
        let c;
        if(typeof a==="number"&&typeof b==="number"){num(a);num(b);c=a<b?-1:a>b?1:0;}
        else if(typeof a==="string"&&typeof b==="string"){str(a);str(b);c=compareText(a,b);}
        else fail("QX_VM_INVALID_COMPARISON","Expected matching NUM or TXT",inst,ctx);
        return op===">"?c>0:op===">="?c>=0:op==="<"?c<0:c<=0;
      }
      case "AND": return a===true&&b===true;
      case "OR": return a===true||b===true;
      default: fail("QX_VM_UNKNOWN_OPERATOR","Unsupported operator: "+op,inst,ctx);
    }
  }
  function execute(fn,args,depth) {
    if(depth>LIMITS.maxCallDepth)fail("QX_VM_CALL_DEPTH_LIMIT","Maximum call depth exceeded",null,{function:fn.id});
    const blocks=new Map(fn.blocks.map(x=>[x.id,x])), vars=new Map(), values=new Map(), ctx={function:fn.id,block:null};
    const params=fn.blocks.flatMap(b=>b.instructions).filter(i=>i.opcode==="DECLARE"&&i.operands.parameter===true);
    if(params.length!==fn.parameters.length||args.length!==fn.parameters.length)fail("QX_VM_PARAMETER_MISMATCH","Function parameter mismatch",null,ctx);
    params.forEach((i,n)=>vars.set(i.operands.variable,clone(args[n])));
    const read=(id,i)=>{if(!values.has(id))fail("QX_VM_UNDEFINED_VALUE","Unavailable value: "+id,i,ctx);return values.get(id);};
    const readVar=(id,i)=>{const v=globalsById.has(id)?globals.get(id):vars.get(id);if(v===undefined||v===UNINITIALIZED)fail("QX_VM_UNINITIALIZED_VARIABLE","Uninitialized variable: "+id,i,ctx);return v;};
    const mutableVars=new Map(params.map(i=>[i.operands.variable,i.operands.mutable!==false]));
    const handlers=[];
    const initializedVars=new Set(params.map(i=>i.operands.variable));
    const declaredImmutableVars=new Set();
    const write=(id,v,i,g)=>{if(g){if(!globalsById.has(id))fail("QX_VM_UNKNOWN_GLOBAL","Unknown global: "+id,i,ctx);if(globalMutability.get(id)===false&&!declaredImmutableGlobals.has(id))fail("QX_VM_IMMUTABLE_DECLARE","Immutable global must be declared before initialization",i,ctx);if(globalMutability.get(id)===false&&initializedGlobals.has(id))fail("QX_VM_IMMUTABLE_WRITE","Cannot reassign an immutable global",i,ctx);globals.set(id,clone(v));initializedGlobals.add(id);}else{if(!vars.has(id))fail("QX_VM_UNKNOWN_LOCAL","Unknown local: "+id,i,ctx);if(mutableVars.get(id)===false&&!declaredImmutableVars.has(id))fail("QX_VM_IMMUTABLE_DECLARE","Immutable local must be declared before initialization",i,ctx);if(mutableVars.get(id)===false&&initializedVars.has(id))fail("QX_VM_IMMUTABLE_WRITE","Cannot reassign an immutable local",i,ctx);vars.set(id,clone(v));initializedVars.add(id);}};
    let blockId=fn.entry_block;
    while(true) {
      const block=blocks.get(blockId);if(!block)fail("QX_VM_INVALID_BLOCK","Unknown block: "+blockId,null,ctx);ctx.block=block.id;
      let transferred=false;
      for(const i of block.instructions) {
        if(++instructionCount>LIMITS.maxInstructions)fail("QX_VM_INSTRUCTION_LIMIT","Instruction budget exceeded",i,ctx);
        const o=i.operands||{};
        switch(i.opcode) {
          case "CONST_NUM": if(typeof o.value!=="number"||!Number.isFinite(o.value))fail("QX_VM_INVALID_NUMBER","Invalid number",i,ctx);values.set(i.result,o.value);break;
          case "CONST_TXT": if(typeof o.value!=="string"||o.value.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","Invalid text",i,ctx);values.set(i.result,o.value);break;
          case "CONST_BOOL": values.set(i.result,o.value);break;
          case "CONST_NULL": values.set(i.result,null);break;
          case "DECLARE": if(o.storage==="global"){if(!globalsById.has(o.variable))fail("QX_VM_UNKNOWN_GLOBAL","Unknown global",i,ctx);if(globalMutability.get(o.variable)===false){if(declaredImmutableGlobals.has(o.variable))fail("QX_VM_IMMUTABLE_REDECLARE","Cannot redeclare an immutable global",i,ctx);if(initializedGlobals.has(o.variable))fail("QX_VM_IMMUTABLE_WRITE","Cannot redeclare an initialized immutable global",i,ctx);declaredImmutableGlobals.add(o.variable);}globals.set(o.variable,UNINITIALIZED);if(globalMutability.get(o.variable)!==false)initializedGlobals.delete(o.variable);}else if(o.parameter!==true){if(o.mutable===false){if(declaredImmutableVars.has(o.variable))fail("QX_VM_IMMUTABLE_REDECLARE","Cannot redeclare an immutable local",i,ctx);if(initializedVars.has(o.variable))fail("QX_VM_IMMUTABLE_WRITE","Cannot redeclare an initialized immutable local",i,ctx);declaredImmutableVars.add(o.variable);}vars.set(o.variable,UNINITIALIZED);mutableVars.set(o.variable,o.mutable!==false);if(o.mutable!==false)initializedVars.delete(o.variable);}break;
          case "LOAD": values.set(i.result,readVar(o.variable,i));break;
          case "STORE_LOCAL": write(o.variable,read(o.value,i),i,false);break;
          case "STORE_GLOBAL": write(o.variable,read(o.value,i),i,true);break;
          case "UNARY": {const v=read(o.value,i);let r;if(o.operator==="NOT")r=!v;else if((o.operator==="+"||o.operator==="-")&&typeof v==="number"&&Number.isFinite(v))r=o.operator==="+"?v:-v;else fail("QX_VM_UNKNOWN_OPERATOR","Invalid unary operation",i,ctx);values.set(i.result,r);break;}
          case "BINARY": values.set(i.result,binary(o.operator,read(o.left,i),read(o.right,i),i,ctx));break;
          case "REPEAT_INIT": {
            const count = read(o.count,i);
            if(!Number.isSafeInteger(count)||count<0)fail("QX_VM_REPEAT_COUNT","REPEAT count must be a non-negative safe integer",i,ctx);
            values.set(i.result,count);break;
          }
          case "CAST": {const v=read(o.value,i);let r;if(o.target_type==="TXT"&&typeof v==="number"&&Number.isFinite(v))r=String(v);else if(o.target_type==="TXT"&&typeof v==="boolean")r=v?"TRUE":"FALSE";else if(o.target_type==="NUM"&&typeof v==="string"&&/^-?[0-9]+(?:\.[0-9]+)?$/.test(v)&&Number.isFinite(Number(v)))r=Number(v);else if(o.target_type==="BOOL"&&v==="TRUE")r=true;else if(o.target_type==="BOOL"&&v==="FALSE")r=false;else fail("QX_VM_TRANSFORM_INVALID","TRANSFORM source value cannot be converted to "+o.target_type,i,ctx);values.set(i.result,r);break;}
          case "MAKE_LIST": if(o.elements.length>LIMITS.maxListLength)fail("QX_VM_LIST_LIMIT","List limit exceeded",i,ctx);values.set(i.result,o.elements.map(id=>clone(read(id,i))));break;
          case "RECORD_GET": {const record=read(o.record,i);if(!record||typeof record!=="object"||Array.isArray(record)||(Object.getPrototypeOf(record)!==Object.prototype&&Object.getPrototypeOf(record)!==null)||!Object.hasOwn(record,o.field))fail("QX_VM_RECORD_FIELD","RECOVER error record field is unavailable",i,ctx);values.set(i.result,clone(record[o.field]));break;}
          case "MAKE_RECORD": if(o.fields.length>LIMITS.maxListLength)fail("QX_VM_RECORD_FIELD_LIMIT","Record field limit exceeded",i,ctx);values.set(i.result,Object.fromEntries(o.fields.map(field=>[field.name,clone(read(field.value,i))])));break;
          case "MAKE_UI_TREE": {
            let nodeCount=0,totalText=0;
            const materialize=(node,depth)=>{
              if(++nodeCount>1000||depth>32)fail("QX_VM_UI_TREE_LIMIT","UI tree resource limit exceeded",i,ctx);
              if(node.kind==="text"){
                const value=read(node.valueRef,i);
                if(typeof value!=="string"||value.length>10000||(totalText+=value.length)>50000)fail("QX_VM_UI_TREE_TEXT_LIMIT","UI tree text limit exceeded",i,ctx);
                return {kind:"text",value};
              }
              const props=node.type==="UI.WINDOW"?{title:read(node.props.titleRef,i)}:node.type==="UI.BUTTON"?{label:read(node.props.labelRef,i),eventName:node.props.eventName}:node.props;if(node.type==="UI.WINDOW"&&typeof props.title!=="string"||node.type==="UI.BUTTON"&&(typeof props.label!=="string"||typeof props.eventName!=="string"))fail("QX_VM_INVALID_TEXT","UI text or event binding is invalid",i,ctx);return {kind:"component",id:node.id,type:node.type,version:node.version,props,children:node.children.map(child=>materialize(child,depth+1))};
            };
            const tree={schema:o.tree.schema,version:o.tree.version,children:o.tree.children.map(child=>materialize(child,1))};
            const json=JSON.stringify(tree);
            if(json.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","UI tree JSON exceeds the text limit",i,ctx);
            values.set(i.result,json);break;
          }
          case "CALL": {const target=functions.get(o.function);if(!target)fail("QX_VM_UNKNOWN_FUNCTION","Unknown function",i,ctx);let r;try{r=execute(target,o.arguments.map(id=>clone(read(id,i))),depth+1);}catch(error){if(error?.qxLanguageError!==true||!handlers.length)throw error;const handler=handlers.pop();vars.set(handler.errorVariable,{...error.envelope,handled:true});initializedVars.add(handler.errorVariable);mutableVars.set(handler.errorVariable,false);blockId=handler.target;transferred=true;break;}if(r===PROGRAM_HALTED)return PROGRAM_HALTED;if(i.result)values.set(i.result,r);break;}
          case "ACTION_CALL": {
            const action=resolveAction(o.action);
            if(!action||!action.enabled||action.execution!=="SYNC")fail("QX_VM_ACTION_NOT_ALLOWED","Action is not registered and enabled",i,ctx);
            if(!isPermissionGranted(action,grantedActionPermissions))fail("QX_VM_ACTION_PERMISSION_DENIED","Host did not grant the required action permission",i,ctx);
            const args=o.arguments||[];
            if(action.handler==="UI.SHOW"&&args.length===1&&["1.9","2.0","2.1","2.2","2.3","2.4", "2.5","2.6"].includes(module.version)){outputs.push({component:"SHOW",value:clone(read(args[0],i)),source:i.source});break;}
            fail("QX_VM_ACTION_NOT_SUPPORTED","Registered action handler is unavailable",i,ctx);break;
          }
          case "COMMAND_CALL": {
            const args=o.arguments||[];
            if(o.command==="DATA.COUNT"&&args.length===1){const list=read(args[0],i);if(!Array.isArray(list))fail("QX_VM_COMMAND_ARGUMENT","DATA.COUNT requires LIST",i,ctx);if(i.result)values.set(i.result,list.length);break;}
            if(o.command==="DATA.ADD"&&args.length===2){const list=read(args[0],i),value=read(args[1],i);if(!Array.isArray(list))fail("QX_VM_COMMAND_ARGUMENT","DATA.ADD requires LIST",i,ctx);if(list.length>=LIMITS.maxListLength)fail("QX_VM_LIST_LIMIT","Maximum list length exceeded",i,ctx);values.set(i.result,[...list.map(clone),clone(value)]);break;}
            if(o.command==="DATA.REMOVE"&&args.length===2){const list=read(args[0],i),index=read(args[1],i);if(!Array.isArray(list))fail("QX_VM_COMMAND_ARGUMENT","DATA.REMOVE requires LIST",i,ctx);if(!Number.isSafeInteger(index)||index<0||index>=list.length)fail("QX_VM_LIST_INDEX","DATA.REMOVE index must be a valid zero-based integer within the list",i,ctx);values.set(i.result,list.filter((_,n)=>n!==index).map(clone));break;}
            if(o.command==="UI.TREE"&&args.length===1&&["1.4","1.5","1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4", "2.5","2.6"].includes(module.version)){
              const json=read(args[0],i);
              if(typeof json!=="string"||json.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","UI.TREE requires bounded TXT JSON",i,ctx);
              outputs.push({component:"TREE",tree:validateUITree(json,i,ctx),source:i.source});break;
            }
            if(o.command==="UI.SHOW"&&args.length===1&&["1.2","1.3","1.4","1.5","1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4", "2.5","2.6"].includes(module.version)){outputs.push({component:"SHOW",value:clone(read(args[0],i)),source:i.source});break;}
            if(o.command==="UI.TEXT"&&args.length===1&&["1.2","1.3","1.4","1.5","1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4", "2.5","2.6"].includes(module.version)){const value=read(args[0],i);if(typeof value!=="string"||value.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","UI.TEXT requires bounded TXT",i,ctx);outputs.push({component:"TEXT",value,source:i.source});break;}
            fail("QX_VM_COMMAND_NOT_ALLOWED","Command is not available in this QIR version",i,ctx);break;
          }
          case "IO_CALL": {
            const args=o.arguments||[];
            if(o.operation==="OUTPUT"||o.operation==="DISPLAY"){
              outputs.push({component:o.operation,value:clone(read(args[0],i)),source:i.source});break;
            }
            if(o.operation==="INPUT"){
              const field=document.getElementById("qx-input-"+o.target);
              if(!field)fail("QX_WEB_INPUT_UNAVAILABLE","Input field is unavailable",i,ctx);
              let value;
              if(o.target_type==="TXT"){value=field.value;if(value.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","Input exceeds the text limit",i,ctx);}
              else if(o.target_type==="NUM"){
                if(field.value.trim()==="")fail("QX_WEB_INPUT_INVALID","A numeric input value is required",i,ctx);
                value=Number(field.value);
                if(!Number.isFinite(value))fail("QX_WEB_INPUT_INVALID","Input must be a finite number",i,ctx);
              }else if(o.target_type==="BOOL")value=Boolean(field.checked);
              else fail("QX_WEB_INPUT_TYPE","Unsupported browser input type",i,ctx);
              write(o.target,value,i,globalsById.has(o.target));break;
            }
            if(o.operation==="WRITE"){
              const target=read(args[0],i);
              if(typeof target!=="string")fail("QX_VM_INVALID_TEXT","WRITE destination must be TXT",i,ctx);
              localStore.set(target,clone(read(args[1],i)));break;
            }
            if(o.operation==="READ"){
              const source=read(args[0],i);
              if(typeof source!=="string")fail("QX_VM_INVALID_TEXT","READ source must be TXT",i,ctx);
              if(!localStore.has(source))fail("QX_VM_IO_SOURCE_NOT_FOUND","No value exists at the requested local source",i,ctx);
              const value=clone(localStore.get(source));
              if(ioValueType(value)!==o.target_type)fail("QX_VM_IO_VALUE_TYPE","read returned a value that does not match the target type",i,ctx);
              if(typeof value==="string"&&value.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","READ value exceeds the text limit",i,ctx);
              write(o.target,value,i,globalsById.has(o.target));break;
            }
            if(o.operation==="RECEIVE")fail("QX_WEB_RECEIVE_UNSUPPORTED","RECEIVE requires a trusted host runtime",i,ctx);
            fail("QX_VM_IO_OPERATION","Unsupported I/O operation",i,ctx);break;
          }
          case "DIAGNOSTIC": {if(o.kind!=="DEBUG"||window.__QX_DEBUG_ENABLED__===true){const message=read(o.message,i);if(typeof message!=="string"||message.length>LIMITS.maxStringLength)fail("QX_VM_INVALID_TEXT","Diagnostic message must be bounded TXT",i,ctx);const fields=o.kind==="LOG"?Object.fromEntries((o.fields||[]).map(field=>[field.name,clone(read(field.value,i))])):undefined;diagnostics.push({kind:o.kind,code:null,message,...(o.kind==="LOG"?{fields}:{}),location:i.source||null,function:fn.id,handled:false});}break;}
          case "TRY_PUSH": handlers.push({target:o.target,errorVariable:o.error_variable});break;
          case "TRY_POP": if(!handlers.length)fail("QX_VM_HANDLER_STACK","Exception handler stack underflow",i,ctx);handlers.pop();break;
          case "RAISE": {const code=read(o.code,i),message=read(o.message,i);if(typeof code!=="string"||!code.length||code.length>LIMITS.maxStringLength||typeof message!=="string"||!message.length||message.length>LIMITS.maxStringLength)fail("QX_VM_ERROR_TEXT","ERROR code and message must be non-empty bounded TXT",i,ctx);const envelope={kind:"ERROR",code,message,location:i.source||null,function:fn.id,handled:handlers.length>0};const handler=handlers.pop();if(!handler){const error=Object.assign(new Error(o.message),{code:"QX_LANGUAGE_ERROR",qxLanguageError:true,envelope});throw error;}vars.set(handler.errorVariable,{code:envelope.code,message:envelope.message,location:envelope.location});initializedVars.add(handler.errorVariable);mutableVars.set(handler.errorVariable,false);blockId=handler.target;transferred=true;break;}
          case "BRANCH": {const v=read(o.condition,i);if(typeof v!=="boolean")fail("QX_VM_BRANCH_TYPE","BRANCH requires BOOL",i,ctx);blockId=v?o.true_target:o.false_target;transferred=true;break;}
          case "JUMP": blockId=o.target;transferred=true;break;
          case "RETURN": return Object.hasOwn(o,"value")?clone(read(o.value,i)):null;
          case "HALT": return PROGRAM_HALTED;
          default: fail("QX_VM_UNKNOWN_OPCODE","Unsupported opcode: "+i.opcode,i,ctx);
        }
        if(transferred)break;
      }
      if(!transferred)fail("QX_VM_MISSING_TERMINATOR","Block missing terminator",null,ctx);
    }
  }
  execute(module.initializer,[],1);
  function snapshot() {
    const result={};
    for(const item of module.globals){const v=globals.get(item.id);if(v!==UNINITIALIZED)result[item.name]=clone(v);}
    return {globals:result,outputs:outputs.map(item=>({...item})),diagnostics:diagnostics.map(item=>({...item})),instructionCount};
  }
  function dispatchEvent(eventName,payload) {
    if(typeof eventName!=="string"||!eventName)throw Object.assign(new Error("eventName must be a non-empty string"),{code:"QX_VM_UNKNOWN_EVENT"});
    const event=[...eventsById.values()].find(item=>item.name===eventName);
    if(!event)throw Object.assign(new Error("Unknown EVENT: "+eventName),{code:"QX_VM_UNKNOWN_EVENT"});
    const trigger=triggersByEventId.get(event.id);
    if(!trigger)throw Object.assign(new Error("EVENT has no TRIGGER binding: "+eventName),{code:"QX_VM_EVENT_UNBOUND"});
    if(activeEvents.has(event.id))throw Object.assign(new Error("Re-entrant dispatch of the same EVENT is not allowed"),{code:"QX_VM_EVENT_REENTRANT"});
    if(dispatchDepth>=LIMITS.maxCallDepth)throw Object.assign(new Error("Maximum event dispatch depth exceeded"),{code:"QX_VM_CALL_DEPTH_LIMIT"});
    const prototype=payload&&typeof payload==="object"?Object.getPrototypeOf(payload):null;
    if(!payload||typeof payload!=="object"||Array.isArray(payload)||(prototype!==Object.prototype&&prototype!==null))
      throw Object.assign(new Error("EVENT payload must be a plain RECORD"),{code:"QX_VM_EVENT_PAYLOAD"});
    const descriptors=Object.getOwnPropertyDescriptors(payload),keys=Reflect.ownKeys(payload);
    const expected=event.payload.map(field=>field.name);
    if(keys.length!==expected.length||keys.some(key=>typeof key!=="string"||!expected.includes(key)))
      throw Object.assign(new Error("EVENT payload must contain exactly the declared fields"),{code:"QX_VM_EVENT_PAYLOAD"});
    const valueType=value=>value===null?"NULL":typeof value==="string"?"TXT":
      typeof value==="number"&&Number.isFinite(value)?"NUM":typeof value==="boolean"?"BOOL":
      Array.isArray(value)?"LIST":value&&typeof value==="object"&&
      (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)?"RECORD":"INVALID";
    const copyEventValue=(value,depth=0,active=new WeakSet())=>{
      const invalid=message=>{throw Object.assign(new Error(message),{code:"QX_VM_EVENT_PAYLOAD"});};
      if(depth>32)invalid("EVENT payload nesting exceeds the runtime limit");
      if(value===null||typeof value==="boolean")return value;
      if(typeof value==="string"){if(value.length>LIMITS.maxStringLength)invalid("EVENT payload text exceeds the runtime limit");return value;}
      if(typeof value==="number"){if(!Number.isFinite(value))invalid("EVENT payload contains a non-finite NUM");return value;}
      if(!value||typeof value!=="object")invalid("EVENT payload contains an unsupported value");
      if(active.has(value))invalid("EVENT payload cannot contain circular values");
      active.add(value);
      try{
        const descriptors=Object.getOwnPropertyDescriptors(value);
        if(Array.isArray(value)){
          if(value.length>LIMITS.maxListLength)invalid("EVENT payload LIST exceeds the runtime limit");
          const keys=Reflect.ownKeys(value);
          if(keys.some(key=>key!=="length"&&(typeof key!=="string"||!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>=value.length)))
            invalid("EVENT payload LIST has unsupported properties");
          const items=[];
          for(let index=0;index<value.length;index++){
            const descriptor=descriptors[String(index)];
            if(!descriptor||!Object.hasOwn(descriptor,"value")||!descriptor.enumerable)
              invalid("EVENT payload LIST must contain only enumerable data items");
            items.push(copyEventValue(descriptor.value,depth+1,active));
          }
          return items;
        }
        const prototype=Object.getPrototypeOf(value);
        if(prototype!==Object.prototype&&prototype!==null)invalid("EVENT payload RECORD must be a plain object");
        const keys=Reflect.ownKeys(value);
        if(keys.length>LIMITS.maxListLength||keys.some(key=>typeof key!=="string"))
          invalid("EVENT payload RECORD exceeds the runtime limit or contains symbol keys");
        const entries=[];
        for(const key of keys){
          const descriptor=descriptors[key];
          if(!descriptor||!Object.hasOwn(descriptor,"value")||!descriptor.enumerable)
            invalid("EVENT payload RECORD must contain only enumerable data fields");
          entries.push([key,copyEventValue(descriptor.value,depth+1,active)]);
        }
        return Object.fromEntries(entries);
      }finally{active.delete(value);}
    };
    for(const field of event.payload){
      const descriptor=descriptors[field.name];
      if(!descriptor||!Object.hasOwn(descriptor,"value")||!descriptor.enumerable||valueType(descriptor.value)!==field.type)
        throw Object.assign(new Error("EVENT payload field has an invalid value or type: "+field.name),{code:"QX_VM_EVENT_PAYLOAD"});
    }
    const handler=functions.get(trigger.handler_function_id);
    if(!handler)throw Object.assign(new Error("TRIGGER handler function is unavailable"),{code:"QX_VM_EVENT_HANDLER"});
    const args=handler.parameters.map(parameter=>copyEventValue(descriptors[parameter.name].value));
    activeEvents.add(event.id);
    dispatchDepth++;
    try { execute(handler,args,dispatchDepth); return snapshot(); }
    finally { dispatchDepth--; activeEvents.delete(event.id); }
  }
  return {...snapshot(),dispatchEvent};
}
function browserEntry(module, runProgram, combiningClassEntries, uiLock, uiRegistry, grantedPermissions, actionDefinitions) {
const root=document.getElementById("qx-output");
const status=document.getElementById("qx-status");
const runButton=document.getElementById("qx-run-button");
let trustedRuntime=null;
 const inputRoot=document.getElementById("qx-inputs");
 const inputNames=new Map((module.globals||[]).map(item=>[item.id,item.name]));
 for(const fn of [module.initializer,...(module.functions||[])])for(const block of fn.blocks)for(const inst of block.instructions)
   if(inst.opcode==="DECLARE"&&inst.operands?.variable&&inst.operands?.name)inputNames.set(inst.operands.variable,inst.operands.name);
 const inputTargets=new Map();
 for(const fn of [module.initializer,...(module.functions||[])])for(const block of fn.blocks)for(const inst of block.instructions)
   if(inst.opcode==="IO_CALL"&&inst.operands?.operation==="INPUT")inputTargets.set(inst.operands.target,inst.operands.target_type);
 for(const [target,type] of inputTargets){
   const label=document.createElement("label");label.className="qx-input-label";label.textContent=inputNames.get(target)||"Input";
   const field=document.createElement("input");field.id="qx-input-"+target;field.className="qx-input";
   field.type=type==="NUM"?"number":type==="BOOL"?"checkbox":"text";
   if(type==="NUM")field.step="any";
   label.append(field);inputRoot.append(label);
 }
function run() {
  if(typeof root.replaceChildren==="function")root.replaceChildren();
  else if(Array.isArray(root.children))root.children.length=0;
  const host = typeof window === "undefined" ? globalThis : window;
  delete host.qxRuntime;
  trustedRuntime=null;
  status.textContent="Running QX program…";
  try {
    const result=runProgram(module, combiningClassEntries, uiLock, uiRegistry, grantedPermissions, actionDefinitions);
    if(["2.4","2.5"].includes(module.version)){trustedRuntime=Object.freeze({dispatchEvent:(eventName,payload)=>result.dispatchEvent(eventName,payload)});host.qxRuntime=trustedRuntime;}
    const runTrustedRuntime=trustedRuntime;
    status.textContent="Execution completed";
    for(const item of result.outputs||[]){
      if(item.component==="TEXT"){
        const text=document.createElement("p");text.className="qx-ui-text";text.textContent=item.value;root.append(text);
      }else if(item.component==="OUTPUT"||item.component==="DISPLAY"){
         const element=document.createElement(item.component==="OUTPUT"?"pre":"p");
         element.className=item.component==="OUTPUT"?"qx-io-output":"qx-io-display";
         element.textContent=typeof item.value==="string"?item.value:JSON.stringify(item.value,null,2);
         root.append(element);
       }else if(item.component==="TREE"){
        const registry=new Map((uiRegistry||[]).map(entry=>[entry.type+"@"+entry.contractVersion+"@"+entry.registryRelease,entry]));
        const renderNode=node=>{
          if(node.kind==="text")return document.createTextNode(node.value);
          const pin=(uiLock.components||[]).find(entry=>entry.type===node.type&&entry.contractVersion===node.version);
          const definition=pin&&registry.get(node.type+"@"+node.version+"@"+pin.registryRelease);
          let element;
          if(definition.renderer==="container"){element=document.createElement("div");element.className="qx-ui-container";}
          else if(definition.renderer==="text-block"){element=document.createElement("p");element.className="qx-ui-text-block";}
          else if(definition.renderer==="heading"){element=document.createElement("h"+node.props.level);element.className="qx-ui-heading";}
          else if(definition.renderer==="divider"){element=document.createElement("hr");element.className="qx-ui-divider";}
          else if(definition.renderer==="window"){element=document.createElement("section");element.className="qx-ui-window";const title=document.createElement("h2");title.textContent=node.props.title;element.append(title);}
          else if(definition.renderer==="layout"){element=document.createElement("div");element.className="qx-ui-layout";element.style.display="flex";element.style.flexDirection=node.props.direction==="ROW"?"row":"column";}
          else if(definition.renderer==="button"){element=document.createElement("button");element.type="button";element.className="qx-ui-button";element.textContent=node.props.label;element.addEventListener("click",()=>{try{if(!runTrustedRuntime||trustedRuntime!==runTrustedRuntime||host.qxRuntime!==runTrustedRuntime)throw Object.assign(new Error("Trusted host event API is unavailable, replaced, or belongs to a different run"),{code:"QX_EVENT_HOST_UNTRUSTED"});runTrustedRuntime.dispatchEvent(node.props.eventName,{});status.textContent="Event "+node.props.eventName+" completed";}catch(error){status.textContent=(error.code||"QX_EVENT_ERROR")+": "+error.message;}});}
          else throw new Error("Unsupported host UI renderer");
          for(const child of node.children)element.append(renderNode(child));
          return element;
        };
        for(const child of item.tree.children)root.append(renderNode(child));
      }else if(item.component==="SHOW"){
        const section=document.createElement("section");section.className="qx-ui-show";
        const pre=document.createElement("pre");pre.textContent=typeof item.value==="string"?item.value:JSON.stringify(item.value,null,2);
        section.append(pre);root.append(section);
      }
    }
    for(const diagnostic of result.diagnostics||[]){
      const detail=document.createElement("pre");
      detail.className="qx-diagnostic qx-diagnostic-"+String(diagnostic.kind||"info").toLowerCase();
      detail.textContent=(diagnostic.kind||"INFO")+(diagnostic.code?" ["+diagnostic.code+"]":"")+": "+diagnostic.message;
      root.append(detail);
    }
    const entries=Object.entries(result.globals);
    if(!entries.length&&!(result.outputs||[]).length){const p=document.createElement("p");p.textContent="Program completed. No UI output or global values were produced.";root.append(p);}
    for(const [name,value] of entries){
      const section=document.createElement("section");section.className="qx-value";
      const h=document.createElement("h2");h.textContent=name;
      const pre=document.createElement("pre");pre.textContent=JSON.stringify(value,null,2);
      section.append(h,pre);root.append(section);
    }
    const meta=document.createElement("p");meta.className="qx-meta";meta.textContent=result.instructionCount+" instructions executed";root.append(meta);
  } catch(error) {
    status.textContent="Execution failed";
    const detail=document.createElement("pre");detail.className="qx-error";
    detail.textContent=(error.code||"QX_RUNTIME_ERROR")+": "+error.message+(error.location?" (line "+error.location.line+", column "+error.location.column+")":"");
    root.append(detail);
  }
}
if(runButton){
  status.textContent="Ready to run";
  runButton.addEventListener("click",run);
}else{
  run();
}
}
export function compileQXSource(source) {
  if (typeof source !== "string") {
    throw new TypeError("QX source must be a string");
  }

  let ast;
  try {
    ast = parse(source);
  } catch (error) {
    throw new QXWebBuildError(
      error.code || "QX_WEB_PARSE_ERROR",
      error.message,
      error.location
        ? [{ code: error.code, message: error.message, location: error.location }]
        : []
    );
  }

  const semantic = analyze(ast);
  if (!semantic.valid) {
    throw new QXWebBuildError(
      "QX_WEB_SEMANTIC_ERROR",
      "QX source contains semantic errors",
      semantic.diagnostics
    );
  }

  const qir = lowerToQIR(ast, semantic);
  const diagnostics = validateQIR(qir);
  if (diagnostics.length) {
    throw new QXWebBuildError(
      "QX_WEB_INVALID_QIR",
      "Generated QIR failed validation",
      diagnostics
    );
  }

  return qir;
}

export function generateWebAssets(qir, options = {}) {
  const diagnostics=validateQIR(qir);
  if(diagnostics.length)throw new QXWebBuildError("QX_WEB_INVALID_QIR","Cannot build invalid QIR",diagnostics);
  const hasUITree=[qir.initializer,...qir.functions].some(fn=>
    fn.blocks.some(block=>block.instructions.some(inst=>inst.opcode==="COMMAND_CALL"&&inst.operands?.command==="UI.TREE")));
  let uiLock=null, uiRegistry=[], uiWarnings=[];
  if(hasUITree){
    if(!options.uiLock)throw new QXWebBuildError("QX_WEB_UI_LOCK_REQUIRED","UI.TREE requires the project's qx.ui-lock.json manifest");
    try{
      uiLock=typeof options.uiLock==="string"?JSON.parse(options.uiLock):options.uiLock;
      const emptyTree={schema:"QX.UI.TREE",version:"1.0",children:[]};
      if(options.uiLifecycleRegistry){
        const lifecycleResult=validateUIComponentTreeWithLifecycle(emptyTree,uiLock,options.uiLifecycleRegistry);
        uiWarnings=lifecycleResult.warnings;
        uiRegistry=options.uiLifecycleRegistry.listReleases().map(record=>{
          try{
            return {...options.uiLifecycleRegistry.resolve(record.type,record.contractVersion,record.registryRelease)};
          }catch(error){
            return {...record,lifecycle:error?.code==="QX_UI_RELEASE_RETIRED"?"retired":"unavailable",supported:false};
          }
        });
      }else{
        validateUIComponentTree(emptyTree,uiLock);
        const available=getUIComponentRegistry();
        uiRegistry=uiLock.components.map(pin=>{
          const definition=available.find(item=>item.type===pin.type&&item.contractVersion===pin.contractVersion&&item.registryRelease===pin.registryRelease);
          if(!definition)throw Object.assign(new Error("Exact UI component release is unavailable"),{code:"QX_UI_RELEASE_UNAVAILABLE"});
          return {...definition,lifecycle:"active",supported:true};
        });
      }
    }catch(error){
      throw new QXWebBuildError("QX_WEB_UI_LOCK_INVALID","UI component lock validation failed", [{ code: error.code || "QX_UI_LOCK_INVALID", message: "The supplied UI lock does not match the host registry" }]);
    }
  }
  if(qir.project_lifecycle_v1){
    throw new QXWebBuildError("QX_WEB_PROJECT_LIFECYCLE_UNSUPPORTED","Project lifecycle plans require a trusted projectLifecycleHost and cannot run in static browser builds");
  }
  const hasReceive=[qir.initializer,...qir.functions].some(fn=>
    fn.blocks.some(block=>block.instructions.some(inst=>inst.opcode==="IO_CALL"&&inst.operands?.operation==="RECEIVE")));
  if(hasReceive)throw new QXWebBuildError("QX_WEB_RECEIVE_UNSUPPORTED","RECEIVE requires a trusted host runtime and is not available in static browser builds");
  const hasIntegrationRequest=[qir.initializer,...qir.functions].some(fn=>
    fn.blocks.some(block=>block.instructions.some(inst=>inst.opcode==="COMMAND_CALL"&&inst.operands?.command==="INTEGRATION.REQUEST")));
  if(hasIntegrationRequest)throw new QXWebBuildError("QX_WEB_INTEGRATION_UNSUPPORTED","INTEGRATION.REQUEST requires a trusted host runtime and is not available in static browser builds");
  const title=typeof options.title==="string"&&options.title.trim()?options.title.trim():"QX Web Project";
  if(title.length>120)throw new QXWebBuildError("QX_WEB_INVALID_TITLE","Project title must be 120 characters or fewer");
  const grantedPermissions=options.grantedPermissions??[];
  if(!Array.isArray(grantedPermissions)||grantedPermissions.some(permission=>typeof permission!=="string"||!ACTION_REGISTRY.some(action=>action.requiredPermissions.includes(permission)))||new Set(grantedPermissions).size!==grantedPermissions.length)
    throw new QXWebBuildError("QX_WEB_INVALID_ACTION_PERMISSIONS","grantedPermissions must contain unique registered permission ids");
  const json=serializeQIR(qir).replace(/</g,"\\u003c");
  const appJS="const module = "+json+";\nconst combiningClasses = "+JSON.stringify([...COMBINING_CLASS.entries()])+";\nconst uiLock = "+JSON.stringify(uiLock)+";\nconst uiRegistry = "+JSON.stringify(uiRegistry)+";\nconst actionPermissions = "+JSON.stringify(grantedPermissions)+";\nconst actionDefinitions = "+JSON.stringify(ACTION_REGISTRY)+";\n("+browserEntry.toString()+")(module, ("+browserRun.toString()+"), combiningClasses, uiLock, uiRegistry, actionPermissions, actionDefinitions);\n";
  const html=[
    "<!doctype html>","<html lang=\"en\"><head>","<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'\">",
    "<title>"+escapeHTML(title)+"</title>","<link rel=\"stylesheet\" href=\"./styles.css\">",
    "<script defer src=\"./app.js\"></script>","</head><body><main class=\"qx-shell\">",
    "<header class=\"qx-header\"><p class=\"qx-eyebrow\">ALI-QX · WEB BACKEND</p><h1>"+escapeHTML(title)+"</h1>",
    "<p>Generated from a validated QIR module.</p><p id=\"qx-status\" class=\"qx-status\" role=\"status\" aria-live=\"polite\">Ready to run</p>",
    "<button id=\"qx-run-button\" class=\"qx-run-button\" type=\"button\">Run QX program</button></header>",
    "<div id=\"qx-inputs\" class=\"qx-inputs\"></div>","<div id=\"qx-output\" class=\"qx-output\" aria-live=\"polite\"></div>",
    "<footer>QX V1 · Local execution · No network integrations</footer></main></body></html>"
  ].join("\n");
  const css=[
    ":root { color-scheme: light; font-family: Inter, ui-sans-serif, system-ui, sans-serif; background: #f3f5f8; color: #172033; }",
    "* { box-sizing: border-box; } body { margin: 0; min-height: 100vh; }",
    ".qx-shell { width: min(880px, calc(100% - 32px)); margin: 48px auto; }",
    ".qx-header, .qx-value { background: #fff; border: 1px solid #e2e7ef; border-radius: 18px; padding: 24px; box-shadow: 0 8px 30px rgb(23 32 51 / 5%); }",
    ".qx-eyebrow, .qx-meta { color: #68758b; font-size: .78rem; letter-spacing: .08em; }",
    "h1 { margin: .25rem 0; font-size: clamp(1.8rem, 5vw, 2.6rem); } .qx-status { color: #176b46; font-weight: 650; } .qx-run-button { margin-top: 8px; padding: 11px 18px; border: 0; border-radius: 10px; background: #2457c5; color: #fff; font: inherit; font-weight: 650; cursor: pointer; } .qx-run-button:focus-visible { outline: 3px solid #91b4ff; outline-offset: 3px; } .qx-run-button:hover { background: #1946a8; }",
    ".qx-inputs { display: grid; gap: 12px; margin: 16px 0; }", ".qx-input-label { display: flex; align-items: center; justify-content: space-between; gap: 16px; background: #fff; padding: 12px 16px; border: 1px solid #e2e7ef; border-radius: 12px; }", ".qx-input { max-width: 320px; }", ".qx-io-output { white-space: pre-wrap; }", ".qx-output { display: grid; gap: 14px; margin-top: 18px; } .qx-ui-container { display: grid; gap: 12px; padding: 18px; border: 1px solid #e2e7ef; border-radius: 14px; background: #fff; } .qx-ui-text-block { margin: 0; line-height: 1.6; } .qx-ui-heading { margin: 0; } .qx-ui-divider { width: 100%; border: 0; border-top: 1px solid #e2e7ef; margin: 8px 0; } .qx-value h2 { margin: 0 0 12px; font-size: 1rem; } .qx-ui-text, .qx-ui-show { margin: 0; padding: 16px 18px; border: 1px solid #e2e7ef; border-radius: 12px; background: #fff; line-height: 1.6; overflow-wrap: anywhere; } .qx-ui-show pre { background: transparent; padding: 0; }",
    "pre { margin: 0; padding: 14px; border-radius: 10px; overflow: auto; background: #f5f7fa; white-space: pre-wrap; overflow-wrap: anywhere; }",
    ".qx-error { color: #9b2525; border: 1px solid #efcaca; background: #fff7f7; } footer { margin: 24px 4px; color: #758198; font-size: .8rem; }",
    "@media (max-width: 520px) { .qx-shell { margin: 18px auto; } .qx-header, .qx-value { padding: 18px; } }"
  ].join("\n");
  return Object.freeze({format:"QX_WEB_PROJECT_V1",files:Object.freeze({"index.html":html,"styles.css":css,"app.js":appJS}),
    metadata:Object.freeze({qirVersion:qir.version,unicodeVersion:UNICODE_VERSION,runtime:"browser-qir-compatible",networkAccess:false,...(hasUITree?{uiRegistryReleases:Object.freeze(uiLock.components.map(pin=>{const item=uiRegistry.find(record=>record.type===pin.type&&record.contractVersion===pin.contractVersion&&record.registryRelease===pin.registryRelease);return {type:item.type,contractVersion:item.contractVersion,registryRelease:item.registryRelease,lifecycle:item.lifecycle,supported:item.supported};})),uiWarnings:Object.freeze(uiWarnings)}:{})})});
}
export function buildWebProject(source, options = {}) {
  if (typeof source !== "string") throw new QXWebBuildError("QX_WEB_INVALID_SOURCE", "QX source must be a string");
  const result = generateWebAssets(compileQXSource(source), options);
  const sourceDigest = "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
  return Object.freeze({
    ...result,
    metadata: Object.freeze({ ...result.metadata, sourceDigest })
  });
}
