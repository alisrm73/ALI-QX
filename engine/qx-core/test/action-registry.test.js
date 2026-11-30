import test from "node:test";
import assert from "node:assert/strict";
import { ACTION_REGISTRY, resolveAction, isActionEnabled, isPermissionGranted } from "../src/action-registry.js";

test("registers only the bounded synchronous UI display action", () => {
  assert.deepEqual(ACTION_REGISTRY.map(action => action.id), ["UI.DISPLAY"]);
  const action = resolveAction("UI.DISPLAY");
  assert.equal(action.handler, "UI.SHOW");
  assert.deepEqual(action.requiredPermissions, ["ui.display"]);
  assert.deepEqual(action.sideEffects, ["UI_OUTPUT"]);
  assert.equal(action.rollback, "UNSUPPORTED");
  assert.equal(action.execution, "SYNC");
  assert.equal(action.enabled, true);
  assert.equal(resolveAction("DATA.DELETE"), null);
  assert.equal(isActionEnabled("DATA.DELETE"), false);
});

test("requires every registered permission and fails closed for missing grants", () => {
  const action = resolveAction("UI.DISPLAY");
  assert.equal(isPermissionGranted(action, []), false);
  assert.equal(isPermissionGranted(action, ["ui.display"]), true);
  assert.equal(isPermissionGranted(action, new Set(["ui.display"])), true);
  assert.equal(isPermissionGranted(null, ["ui.display"]), false);
});
