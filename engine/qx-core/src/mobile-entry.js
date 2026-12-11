import { parse } from "./parser.js";
import { analyze } from "./semantic-analyzer.js";
import { lowerToQIR } from "./qir.js";
import { runQIR } from "./vm.js";
import { createDefaultUILock } from "./ui-component-runtime.js";
import { GEOMETRIC_SYMBOLS } from "./geometric-symbols.js";
import { UNICODE_VERSION } from "./unicode-data.js";

export function healthCheck() {
  return {
    ok: true,
    engine: "QX Core",
    unicodeVersion: UNICODE_VERSION,
    symbolCount: GEOMETRIC_SYMBOLS.length,
    groupCount: new Set(GEOMETRIC_SYMBOLS.map(symbol => symbol.group)).size
  };
}

export function executeQX(source) {
  if (typeof source !== "string" || source.trim().length === 0 || source.length > 100000) {
    return {
      ok: false,
      phase: "input",
      error: {
        code: "QX_LANGUAGE_INPUT_INVALID",
        message: "source must be a non-empty QX program of at most 100000 characters",
        location: null
      }
    };
  }

  try {
    const ast = parse(source);
    const semantic = analyze(ast);
    if (!semantic.valid) {
      return {
        ok: false,
        phase: "semantic",
        diagnostics: semantic.diagnostics,
        sourceLength: source.length
      };
    }

    const module = lowerToQIR(ast, semantic);
    const execution = runQIR(module, {
      uiLock: createDefaultUILock(),
      limits: {
        maxInstructions: 10000,
        maxCallDepth: 64,
        maxListLength: 1000,
        maxStringLength: 100000
      }
    });
    const instructionCount = [module.initializer, ...(module.functions ?? [])]
      .flatMap(fn => fn.blocks ?? [])
      .reduce((count, block) => count + (block.instructions?.length ?? 0), 0);

    return {
      ok: true,
      phase: "executed",
      qirVersion: module.version,
      instructionCount,
      execution,
      writesFiles: false,
      usesExternalProviders: false
    };
  } catch (error) {
    return {
      ok: false,
      phase: error?.name === "QXParseError" || error?.name === "QXLexError"
        ? "parser"
        : error?.name === "QIRValidationError"
          ? "qir"
          : "runtime",
      error: {
        code: typeof error?.code === "string" ? error.code : "QX_LANGUAGE_EXECUTION_FAILED",
        message: typeof error?.message === "string" ? error.message.slice(0, 1000) : "QX execution failed",
        location: error?.location ?? null
      }
    };
  }
}
