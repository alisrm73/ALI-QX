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

const [{ tokenize }, { parse }, { analyze }, { lowerToQIR, validateQIR }, { runQIR }, uiRuntime] =
  await Promise.all([
    importModule("lexer.js"),
    importModule("parser.js"),
    importModule("semantic-analyzer.js"),
    importModule("qir.js"),
    importModule("vm.js"),
    importModule("ui-component-runtime.js")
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
assert.equal(manifest.modules.length, 17);
assert.equal(manifest.runtime, "Android WebView local assets");
console.log("PASS: browser SHA-256 adapter, lexer, parser, semantic analysis, QIR validation, VM execution and UI registry bootstrap");

// Exercise the exact API surface consumed by the native Android Activity.
globalThis.window = {};
await import(pathToFileURL(resolve(engineDir, "../runtime.js")).href);
assert.equal(window.QXEngineReady, true, "native runtime bridge must finish initialization");
assert.equal(typeof window.QXEngine?.analyze, "function", "native bridge must expose analyze()");
assert.equal(typeof window.QXEngine?.run, "function", "native bridge must expose run()");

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

