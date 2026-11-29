import test from "node:test";
import assert from "node:assert/strict";
import {
  analyze,
  buildWebProject,
  createDefaultUILock,
  lowerToQIR,
  parse,
  runQIR,
  validateQIR
} from "../src/index.js";

const source = `DATA.CREATE(windowTitle, "Account details")
△() {
  ◫(details, windowTitle) {
    ▱(profile) {
      ▰(name, "Ali")
    }
  }
  ▤(mainRow, "ROW") {
    ▱(content) {
      ▰(status, "Active")
    }
  }
  ▤(sideColumn, "COLUMN") {
    ▰(note, "Vertical content")
  }
}`;

function compile(input) {
  const ast = parse(input);
  const semantic = analyze(ast);
  assert.equal(semantic.valid, true, JSON.stringify(semantic.diagnostics));
  const qir = lowerToQIR(ast, semantic);
  assert.deepEqual(validateQIR(qir), []);
  return qir;
}

test("WINDOW and LAYOUT preserve their geometric symbols and parse as UI declarations", () => {
  const ast = parse(source);
  const screen = ast.body.find(node => node.symbol === "SCREEN");
  assert.equal(screen.symbol, "SCREEN");
  assert.deepEqual(screen.body.map(node => node.symbol), ["WINDOW", "LAYOUT", "LAYOUT"]);
  assert.equal(screen.body[0].glyph, "◫");
  assert.equal(screen.body[1].glyph, "▤");
  assert.equal(screen.body[2].glyph, "▤");
});

test("WINDOW and LAYOUT compile to pinned static UI component tree data", () => {
  const qir = compile(source);
  const uiLock = createDefaultUILock();
  const result = runQIR(qir, { uiLock });
  assert.equal(result.outputs.length, 1);
  assert.equal(result.outputs[0].component, "TREE");
  const [windowNode, layoutNode, columnNode] = result.outputs[0].tree.children;
  assert.equal(windowNode.type, "UI.WINDOW");
  assert.equal(windowNode.props.title, "Account details");
  assert.equal(windowNode.children[0].type, "UI.CONTAINER");
  assert.equal(windowNode.children[0].children[0].type, "UI.TEXT_BLOCK");
  assert.equal(layoutNode.type, "UI.LAYOUT");
  assert.deepEqual(layoutNode.props, { direction: "ROW" });
  assert.equal(layoutNode.children[0].type, "UI.CONTAINER");
  assert.equal(columnNode.type, "UI.LAYOUT");
  assert.deepEqual(columnNode.props, { direction: "COLUMN" });
});

test("browser build includes host-controlled Window and Layout renderers", () => {
  const project = buildWebProject(source, {
    title: "Group 3 UI",
    uiLock: createDefaultUILock()
  });
  const app = project.files["app.js"];
  assert.match(app, /qx-ui-window/);
  assert.match(app, /qx-ui-layout/);
  assert.match(app, /title\.textContent=node\.props\.title/);
  assert.match(app, /flexDirection=node\.props\.direction/);
});

test("rejects invalid WINDOW and LAYOUT signatures, parents, and duplicate IDs", () => {
  const invalidSources = [
    `△() {
  ◫(windowOnly) {
    ▰(body, "x")
  }
}`,
    `△() {
  ◫(windowOnly, 42) {
    ▰(body, "x")
  }
}`,
    `△() {
  ▤(layout, "GRID") {
    ▰(body, "x")
  }
}`,
    `△() {
  ▱(panel) {
    ◫(nested, "Not allowed") {
      ▰(body, "x")
    }
  }
}`,
    `△() {
  ◫(same, "First") {
    ▰(first, "x")
  }
  ▤(same, "COLUMN") {
    ▰(second, "y")
  }
}`,
    `△() {
  ◫(empty, "Empty") {
  }
}`
  ];
  for (const input of invalidSources) {
    const semantic = analyze(parse(input));
    assert.equal(semantic.valid, false, input);
  }
});

test("rejects WINDOW and LAYOUT outside the direct SCREEN scope", () => {
  for (const input of [
    `◫(window, "Title") {
  ▰(body, "x")
}`,
    `△() {
  ▱(panel) {
    ▤(layout, "ROW") {
      ▰(body, "x")
    }
  }
}`
  ]) {
    const semantic = analyze(parse(input));
    assert.equal(semantic.valid, false, JSON.stringify(semantic.diagnostics));
  }
});
