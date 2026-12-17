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
