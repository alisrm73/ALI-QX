const API = "/api/auth";
let recoveryCode = null;
const listeners = new Set();
const notify = (event, user) => listeners.forEach(listener => listener(event, user || null));
async function request(action, body = {}) {
  const response = await fetch(API + "/" + action, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "AUTHENTICATION_FAILED");
    error.code = result.error || "AUTHENTICATION_FAILED";
    throw error;
  }
  return result;
}
export function getIdentityConfig() { return true; }
export async function getUser() {
  const result = await request("session");
  notify(result.user ? "login" : "logout", result.user);
  return result.user || null;
}
export async function login(email, password) {
  const result = await request("login", { email, password });
  notify("login", result.user);
  return result.user;
}
export async function signup(email, password) {
  return request("signup", { email, password });
}
export async function logout() {
  await request("logout");
  notify("logout", null);
}
export function onAuthChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
export async function requestPasswordRecovery(email) {
  await request("recovery", { email });
}
export async function updateUser(input) {
  if (recoveryCode && input.password) {
    await request("reset-password", { oobCode: recoveryCode, password: input.password });
    recoveryCode = null;
    return null;
  }
  const result = await request("update", input);
  if (result.user) notify("login", result.user);
  return result.user;
}
export async function handleAuthCallback() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  const oobCode = params.get("oobCode");
  if (mode === "resetPassword" && oobCode) {
    recoveryCode = oobCode;
    return { type: "recovery" };
  }
  if (["verifyEmail", "verifyAndChangeEmail"].includes(mode) && oobCode) {
    await request("verify-email", { oobCode });
    window.history.replaceState({}, "", window.location.pathname);
    return { type: "confirmation", user: await getUser() };
  }
  return null;
}
