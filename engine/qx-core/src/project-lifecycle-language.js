const SYMBOL_PHASES = Object.freeze({
  COMPILE: "compile",
  BUILD: "build",
  RUN: "run",
  PACKAGE: "package",
  VERSION: "version",
  DEPLOY: "deploy"
});

const PHASE_ORDER = Object.freeze([
  "compile", "build", "run", "package", "version", "deploy"
]);

const DEPENDENCIES = Object.freeze({
  compile: [],
  build: ["compile"],
  run: ["build"],
  package: ["build", "run"],
  version: ["package"],
  deploy: ["package", "version"]
});

const locationOf = node => node?.location ?? {
  line: 1, column: 1, offset: 0
};

/**
 * Collects Group 12 top-level statements into one ordered project lifecycle plan.
 * The plan contains only phase names; project identity, target, approval, and
 * build-plan data remain trusted-host inputs and never come from QX source.
 */
export function analyzeProjectLifecycle(program) {
  if (!program || program.type !== "Program" || !Array.isArray(program.body)) {
    throw new TypeError("analyzeProjectLifecycle expects a QX Program AST");
  }

  const diagnostics = [];
  const consumed = new Set();
  const phases = [];
  const seen = new Set();
  const report = (code, message, node) => {
    diagnostics.push({
      code,
      severity: "ERROR",
      message,
      location: locationOf(node)
    });
  };

  for (const node of program.body) {
    if (node?.type !== "GeometricStatement" || node.group !== "BUILD_RUNTIME") {
      continue;
    }

    consumed.add(node);
    const phase = SYMBOL_PHASES[node.symbol];
    if (!phase) {
      report("QX3220", "Unknown BUILD_RUNTIME symbol", node);
      continue;
    }

    if (Array.isArray(node.args) && node.args.length !== 0) {
      report("QX3221", node.symbol + " does not accept arguments in V1", node);
    }
    if (node.body !== null && node.body !== undefined) {
      report("QX3222", node.symbol + " does not allow a body in V1", node);
    }
    if (node.alternate !== null && node.alternate !== undefined) {
      report("QX3223", node.symbol + " does not allow an alternate branch in V1", node);
    }
    if (seen.has(phase)) {
      report("QX3224", "Lifecycle phase may appear only once: " + phase, node);
      continue;
    }
    seen.add(phase);
    phases.push({ phase, location: locationOf(node) });
  }

  const indexes = phases.map(item => PHASE_ORDER.indexOf(item.phase));
  if (indexes.some((index, position) =>
    position > 0 && index <= indexes[position - 1])) {
    report(
      "QX3225",
      "Group 12 lifecycle statements must follow compile → build → run → package → version → deploy order",
      program.body.find(node => consumed.has(node)) ?? program
    );
  }

  const included = new Set(phases.map(item => item.phase));
  for (const item of phases) {
    for (const dependency of DEPENDENCIES[item.phase]) {
      if (!included.has(dependency)) {
        report(
          "QX3226",
          "Lifecycle phase " + item.phase + " requires " + dependency,
          program.body.find(node =>
            consumed.has(node) &&
            SYMBOL_PHASES[node.symbol] === item.phase
          )
        );
      }
    }
  }

  return Object.freeze({
    phases: Object.freeze(phases.map(item => item.phase)),
    locations: Object.freeze(phases.map(item => Object.freeze({ ...item.location }))),
    diagnostics: Object.freeze(diagnostics),
    consumed
  });
}
