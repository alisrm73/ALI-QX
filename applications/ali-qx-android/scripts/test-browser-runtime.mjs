import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash as nodeCreateHash } from "node:crypto";

const engineDir = resolve(process.argv[2] || "applications/ali-qx-android/app/src/main/assets/qx-core");
const importModule = name => import(pathToFileURL(resolve(engineDir, name)).href);
const browserCrypto = await importModule("browser-crypto.js");
assert.equal(
  browserCrypto.createHash("sha256").update("abc", "utf8").digest("hex"),
  nodeCreateHash("sha256").update("abc", "utf8").digest("hex"),
  "browser SHA-256 adapter must match Node crypto"
);

const [{ tokenize }, { parse }, { analyze }, { lowerToQIR, validateQIR }, { runQIR }, uiRuntime, { completeQXSource }] =
  await Promise.all([
    importModule("lexer.js"),
    importModule("parser.js"),
    importModule("semantic-analyzer.js"),
    importModule("qir.js"),
    importModule("vm.js"),
    importModule("ui-component-runtime.js"),
    importModule("completion.js")
  ]);

const source = "DATA.CREATE(total, 4 + 5)";
const tokens = tokenize(source);
assert.ok(Array.isArray(tokens) && tokens.length > 0, "lexer must return tokens");
const ast = parse(source);
const semantic = analyze(ast);
assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
const qir = lowerToQIR(ast, semantic);
assert.deepEqual(validateQIR(qir), [], "QIR validation must pass");
const execution = runQIR(qir);
assert.equal(execution.globals.total, 9, "QX VM must execute the arithmetic fixture");

const uiLock = uiRuntime.createDefaultUILock();
assert.ok(uiLock && typeof uiLock === "object", "UI registry lock must load through the browser crypto adapter");

const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(resolve(engineDir, "engine-manifest.json"), "utf8"));
assert.equal(manifest.modules.length, 19);
assert.equal(manifest.runtime, "Android WebView local assets");
console.log("PASS: browser SHA-256 adapter, lexer, parser, completion, semantic analysis, QIR validation, VM execution and UI registry bootstrap");

// Exercise the exact API surface consumed by the native Android Activity.
globalThis.window = {};
await import(pathToFileURL(resolve(engineDir, "../runtime.js")).href);
assert.equal(window.QXEngineReady, true, "native runtime bridge must finish initialization");
assert.equal(typeof window.QXEngine?.analyze, "function", "native bridge must expose analyze()");
assert.equal(typeof window.QXEngine?.run, "function", "native bridge must expose run()");
assert.equal(typeof window.QXEngine?.complete, "function", "native bridge must expose complete()");
assert.equal(typeof window.QXProjectModel?.createDraft, "function",
  "Android runtime must expose the canonical QX Project Model");
assert.equal(typeof window.QXProjectModel?.submitForReview, "function");
assert.equal(typeof window.QXProjectModel?.approve, "function");
const modelDraft = window.QXProjectModel.createDraft({
  projectId: "android-runtime-project",
  target: "android",
  title: "Android runtime project",
  description: "Project Model SHA-256 compatibility fixture",
  requirements: ["Keep project data isolated"],
  pages: [{ id: "home", title: "Home" }]
});
assert.match(modelDraft.digest, /^sha256:[0-9a-f]{64}$/);
const modelReview = window.QXProjectModel.submitForReview(modelDraft);
assert.equal(modelReview.project.status, "ready_for_review");
assert.deepEqual(modelReview.diagnostics, []);
const modelApproved = window.QXProjectModel.approve(modelReview.project, modelReview.project.digest);
assert.equal(modelApproved.status, "approved");
assert.equal(modelApproved.approval.digest, modelApproved.digest);
assert.equal(window.QXProjectModel.assertApproved(modelApproved, modelApproved.digest), modelApproved);


const domainCompletions = completeQXSource("DATA.", 5);
assert.equal(domainCompletions.status, "ok");
assert.ok(domainCompletions.suggestions.some(item => item.label === "CREATE" && item.insertText === "CREATE()"),
  "domain context must suggest registered DATA commands");
const prefixCompletions = completeQXSource("DATA.CR", 7);
assert.equal(prefixCompletions.suggestions[0]?.label, "CREATE",
  "command prefix must narrow suggestions to the matching registered command");
assert.equal(prefixCompletions.suggestions[0]?.replaceStart, 5);
assert.equal(prefixCompletions.suggestions[0]?.replaceEnd, 7);
assert.ok(completeQXSource("DA", 2).suggestions.some(item => item.kind === "domain" && item.label === "DATA"),
  "partial domain names must complete from the canonical domain registry");
assert.ok(completeQXSource("IF", 2).suggestions.some(item => item.kind === "keyword" && item.label === "IF"),
  "keywords must be suggested from the canonical lexer catalog");
assert.equal(completeQXSource("QX.", 3).suggestions.length, 0,
  "disabled or unsigned commands must never be offered as executable completions");
assert.equal(completeQXSource("DATA.CREATE(", 12).suggestions.length, 0,
  "completion must not offer statement commands inside argument expressions");
assert.equal(completeQXSource("// comment", 10).suggestions.length, 0,
  "comments must not receive code completions");
assert.equal(completeQXSource("x".repeat(100001), 100001).error.code, "QX_SOURCE_LIMIT");
assert.equal(completeQXSource("DATA.", 99).error.code, "QX_COMPLETION_CURSOR");

const bridgeCompletions = window.QXEngine.complete("DATA.CR", 7);
assert.equal(bridgeCompletions.status, "ok", "native runtime must expose registry-backed completion");
assert.equal(bridgeCompletions.suggestions[0]?.label, "CREATE");

const bridgeTokens = window.QXEngine.tokenize(source);
assert.equal(bridgeTokens.status, "ok", "native tokenize() must expose real QX lexer tokens");
const numberToken = bridgeTokens.tokens.find(token => token.type === "NUMBER");
assert.ok(numberToken, "native tokenize() must preserve numeric token types");
assert.equal(source.slice(numberToken.offset, numberToken.endOffset), numberToken.raw,
  "native lexer offsets must map exactly to source text");

assert.equal(window.QXEngine.tokenize(null).error.code, "QX_SOURCE_LIMIT",
  "native tokenize() must reject non-text input");
assert.equal(window.QXEngine.tokenize("x".repeat(100001)).error.code, "QX_SOURCE_LIMIT",
  "native tokenize() must enforce the source-size guard");

const bridgeAnalysis = window.QXEngine.analyze(source);
assert.equal(bridgeAnalysis.status, "ok", "native analyze() must return a valid QX compilation");
assert.equal(bridgeAnalysis.summary.globals, 1);

const bridgeExecution = window.QXEngine.run(source);
assert.equal(bridgeExecution.status, "execution-completed", "native run() must complete valid QX source");
assert.equal(bridgeExecution.execution.globals.total, 9);

assert.equal(
  window.QXEngine.analyze(null).error.code,
  "QX_SOURCE_LIMIT",
  "native analyze() must reject non-text input"
);
assert.equal(
  window.QXEngine.run("x".repeat(100001)).error.code,
  "QX_SOURCE_LIMIT",
  "native run() must enforce the source-size limit"
);

console.log("PASS: native Android runtime bridge initialization, analyze/run API, execution result and source-size guards");



// Context-aware completion: typed values, declared variables, function locals,
// and the canonical geometric vocabulary are all sourced locally.
const valueSuggestions = completeQXSource("UI.TEXT(", 8);
assert.ok(valueSuggestions.suggestions.some(item => item.insertText === '""' && item.detail === "TXT"),
  "TXT parameters must offer a safe empty string literal");
const globalTargetSuggestions = completeQXSource("DATA.CREATE(total, 4)\nDATA.SET(", "DATA.CREATE(total, 4)\nDATA.SET(".length);
assert.ok(globalTargetSuggestions.suggestions.some(item => item.kind === "variable" && item.label === "total"),
  "identifier parameters requiring an existing binding must suggest module variables");
const localSource = "FUNCTION calculate(amount)\nDATA.CREATE(localValue, 2)\nPROCESS.ADD(localValue, ";
const localSuggestions = completeQXSource(localSource, localSource.length);
assert.ok(localSuggestions.suggestions.some(item => item.kind === "variable" && item.label === "localValue" && item.detail === "NUM"),
  "typed expression parameters must suggest visible function-local variables");
const geometricSuggestionsResult = completeQXSource("", 0);
assert.ok(geometricSuggestionsResult.suggestions.some(item => item.kind === "geometric" && item.label.includes("ORIGIN")),
  "statement context must offer canonical geometric symbols");
assert.equal(completeQXSource("DATA.CREATE(total, 4)\nUI.TEXT(", "DATA.CREATE(total, 4)\nUI.TEXT(".length).status, "ok");

const sameTypeSuggestions = completeQXSource("DATA.CREATE(total, 4)\nDATA.SET(total, ", "DATA.CREATE(total, 4)\nDATA.SET(total, ".length);
assert.ok(sameTypeSuggestions.suggestions.some(item => item.kind === "value" && item.detail === "NUM" && item.insertText === "0"),
  "sameTypeAsTarget parameters must offer values matching the target variable type");
const namedGeometricSuggestions = completeQXSource("COLL", 4);
assert.ok(namedGeometricSuggestions.suggestions.some(item => item.kind === "geometric" && item.label.includes("COLLECTION")),
  "the complete geometric vocabulary must be searchable by symbol name");

const immutableTarget = completeQXSource("⊙(fixedValue, 1)\nDATA.SET(", "⊙(fixedValue, 1)\nDATA.SET(".length);
assert.equal(immutableTarget.suggestions.some(item => item.label === "fixedValue"), false,
  "immutable VALUE bindings must not be suggested as mutable DATA.SET targets");
const functionGlobalTarget = "DATA.CREATE(globalTotal, 1)\nFUNCTION calculate()\nPROCESS.ADD(";
const functionGlobalSuggestions = completeQXSource(functionGlobalTarget, functionGlobalTarget.length);
assert.equal(functionGlobalSuggestions.suggestions.some(item => item.label === "globalTotal"), false,
  "function-local mutation suggestions must not include module bindings");
const globalOnlyTarget = "DATA.CREATE(globalTotal, 1)\nFUNCTION calculate()\nDATA.SET_GLOBAL(";
const globalOnlySuggestions = completeQXSource(globalOnlyTarget, globalOnlyTarget.length);
assert.ok(globalOnlySuggestions.suggestions.some(item => item.label === "globalTotal"),
  "DATA.SET_GLOBAL must suggest visible module bindings inside functions");
