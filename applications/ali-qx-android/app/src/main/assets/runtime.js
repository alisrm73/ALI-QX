import { tokenize } from "./qx-core/lexer.js";
import { completeQXSource } from "./qx-core/completion.js";
import { parse } from "./qx-core/parser.js";
import { analyze } from "./qx-core/semantic-analyzer.js";
import { lowerToQIR, validateQIR } from "./qx-core/qir.js";
import { runQIR } from "./qx-core/vm.js";
import { createProjectDraft, submitProjectForReview, approveProjectDraft, rejectProjectDraft, reviseProjectDraft, assertProjectApproved } from "./qx-core/project-model.js";

function errorResult(error) {
  return {
    status: "error",
    error: {
      name: error?.name || "Error",
      code: error?.code || "QX_RUNTIME_ERROR",
      message: error?.message || String(error),
      location: error?.location || null
    }
  };
}

function compile(source) {
  if (typeof source !== "string" || source.length > 100000) {
    return { status: "error", error: { code: "QX_SOURCE_LIMIT", message: "Source must be text and no longer than 100,000 characters" } };
  }
  const tokens = tokenize(source);
  const ast = parse(source);
  const semantic = analyze(ast);
  if (!semantic.valid) {
    return {
      status: "semantic-error",
      tokenCount: tokens.length,
      semanticDiagnostics: semantic.diagnostics || [],
      qir: null,
      qirDiagnostics: []
    };
  }
  const qir = lowerToQIR(ast, semantic);
  const qirDiagnostics = validateQIR(qir);
  return {
    status: qirDiagnostics.length === 0 ? "ok" : "qir-error",
    tokenCount: tokens.length,
    semanticDiagnostics: semantic.diagnostics || [],
    qirDiagnostics,
    qir,
    summary: {
      version: qir.version,
      functions: 1 + (qir.functions || []).length,
      globals: (qir.globals || []).length
    }
  };
}

window.QXEngine = Object.freeze({
  complete(source, cursor) {
    try { return completeQXSource(source, cursor); }
    catch (error) { return errorResult(error); }
  },
  tokenize(source) {
    try {
      if (typeof source !== "string" || source.length > 100000) {
        return { status: "error", error: { code: "QX_SOURCE_LIMIT", message: "Source must be text and no longer than 100,000 characters" } };
      }
      return { status: "ok", tokens: tokenize(source) };
    } catch (error) {
      return errorResult(error);
    }
  },
  analyze(source) {
    try { return compile(source); }
    catch (error) { return errorResult(error); }
  },
  run(source) {
    try {
      const compiled = compile(source);
      if (compiled.status !== "ok") return compiled;
      const execution = runQIR(compiled.qir);
      return {
        status: "execution-completed",
        analysis: {
          tokenCount: compiled.tokenCount,
          summary: compiled.summary,
          semanticDiagnostics: compiled.semanticDiagnostics,
          qirDiagnostics: compiled.qirDiagnostics
        },
        execution: {
          globals: execution.globals,
          outputs: execution.outputs,
          instructionsExecuted: execution.instructionsExecuted
        }
      };
    } catch (error) {
      return errorResult(error);
    }
  }
});
window.QXProjectModel = Object.freeze({
  createDraft(input) { return createProjectDraft(input); },
  submitForReview(project) { return submitProjectForReview(project); },
  approve(project, reviewedDigest) { return approveProjectDraft(project, { approvedDigest: reviewedDigest }); },
  reject(project, reviewedDigest, reason) { return rejectProjectDraft(project, { reviewedDigest, reason }); },
  revise(project, changes) { return reviseProjectDraft(project, changes); },
  assertApproved(project, expectedDigest) { return assertProjectApproved(project, { expectedDigest }); }
});
window.QXEngineReady = true;
