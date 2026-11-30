// Independent, fail-closed ACTION catalog for QX V1.
const definitions = [
  {
    id: "UI.DISPLAY",
    handler: "UI.SHOW",
    signature: Object.freeze({
      parameters: Object.freeze([
        Object.freeze({ name: "value", types: Object.freeze(["NUM", "TXT", "BOOL", "LIST", "NULL"]) })
      ])
    }),
    requiredPermissions: Object.freeze(["ui.display"]),
    sideEffects: Object.freeze(["UI_OUTPUT"]),
    rollback: "UNSUPPORTED",
    execution: "SYNC",
    approval: "NOT_REQUIRED",
    enabled: true
  }
];

export const ACTION_REGISTRY = Object.freeze(definitions.map(action =>
  Object.freeze({ ...action })
));

export function resolveAction(id) {
  if (typeof id !== "string") return null;
  return ACTION_REGISTRY.find(action => action.id === id) ?? null;
}

export function isActionEnabled(id) {
  return resolveAction(id)?.enabled === true;
}

export function isPermissionGranted(action, grantedPermissions) {
  if (!action || !Array.isArray(action.requiredPermissions)) return false;
  const granted = grantedPermissions instanceof Set
    ? grantedPermissions
    : new Set(Array.isArray(grantedPermissions) ? grantedPermissions : []);
  return action.requiredPermissions.every(permission => granted.has(permission));
}
