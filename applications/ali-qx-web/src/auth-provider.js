const SUPABASE_URL = typeof __ALI_QX_SUPABASE_URL__ !== "undefined" ? __ALI_QX_SUPABASE_URL__ : "";
const SUPABASE_KEY = typeof __ALI_QX_SUPABASE_PUBLISHABLE_KEY__ !== "undefined" ? __ALI_QX_SUPABASE_PUBLISHABLE_KEY__ : "";
const SESSION_KEY = "ali-qx.supabase.session.v1";
const listeners = new Set();

export function getIdentityConfig() {
  return SUPABASE_URL && SUPABASE_KEY ? { url: SUPABASE_URL.replace(/\/+$/, ""), key: SUPABASE_KEY } : null;
}

function readSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return value && typeof value.access_token === "string" && typeof value.refresh_token === "string" ? value : null;
  } catch { return null; }
}

function saveSession(value) {
  if (!value?.access_token || !value?.refresh_token) return null;
  const session = {
    ...value,
    expires_at: Number(value.expires_at) || Math.floor(Date.now() / 1000) + (Number(value.expires_in) || 3600)
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch {}
}

function notify(event, user = null) {
  for (const listener of listeners) {
    try { listener(event, user); } catch {}
  }
}

async function request(path, { method = "GET", body, token } = {}) {
  const config = getIdentityConfig();
  if (!config) throw new Error("Supabase authentication is not configured.");
  const headers = { apikey: config.key, accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = "Bearer " + token;
  const response = await fetch(config.url + "/auth/v1" + path, {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.msg || result.message || result.error_description || result.error || "Authentication request failed.");
    error.status = response.status;
    error.code = result.code || result.error_code || "AUTH_REQUEST_FAILED";
    throw error;
  }
  return result;
}

async function refreshSession(session) {
  if (!session?.refresh_token) return null;
  const result = await request("/token?grant_type=refresh_token", {
    method: "POST", body: { refresh_token: session.refresh_token }
  });
  return saveSession(result);
}

async function fetchAppSession(token) {
  const response = await fetch("/api/auth/session", {
    method: "GET",
    headers: { authorization: "Bearer " + token, accept: "application/json" }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "App session validation failed.");
    error.status = response.status;
    throw error;
  }
  return result.user || null;
}

async function currentSession() {
  let session = readSession();
  if (!session) return null;
  if (Number(session.expires_at) <= Math.floor(Date.now() / 1000) + 45) {
    try {
      session = await refreshSession(session);
      if (!session) clearSession();
    } catch { clearSession(); return null; }
  }
  return session;
}

export async function getUser() {
  const session = await currentSession();
  if (!session) return null;
  try {
    return await fetchAppSession(session.access_token);
  } catch (error) {
    if (error.status === 403) { clearSession(); return null; }
    if (error.status !== 401) throw error;
    const refreshed = await refreshSession(session);
    if (!refreshed) { clearSession(); return null; }
    return await fetchAppSession(refreshed.access_token);
  }
}

export async function signup(email, password) {
  const config = getIdentityConfig();
  if (!config) throw new Error("Supabase authentication is not configured.");
  const response = await fetch("/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ email, password })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "Signup request failed.");
    error.status = response.status;
    throw error;
  }
  if (result.access_token && result.refresh_token) {
    saveSession(result);
    notify("login", result.user || null);
  }
  return result;
}

export async function login(email, password) {
  const result = await request("/token?grant_type=password", {
    method: "POST", body: { email, password }
  });
  saveSession(result);
  const user = await getUser();
  if (!user) throw new Error("This account is not approved for ALI-QX.");
  notify("login", user);
  return user;
}

export async function logout() {
  const session = readSession();
  try {
    if (session?.access_token) await request("/logout", { method: "POST", token: session.access_token });
  } catch {
    // Local sign-out and cookie revocation must still complete if Supabase is unavailable.
  } finally {
    clearSession();
    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    notify("logout", null);
  }
}

export async function requestPasswordRecovery(email) {
  return request("/recover?redirect_to=" + encodeURIComponent(window.location.origin + "/login.html"), {
    method: "POST", body: { email }
  });
}

export async function updateUser(input) {
  const session = await currentSession();
  if (!session) throw new Error("Authentication required.");

  if (input?.email) {
    const response = await fetch("/api/auth/change-email", {
      method: "POST",
      headers: {
        authorization: "Bearer " + session.access_token,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({ email: input.email })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error || "Email update failed.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  const result = await request("/user", { method: "PATCH", body: input, token: session.access_token });
  if (result.access_token && result.refresh_token) saveSession(result);
  return result;
}

export function onAuthChange(callback) {
  if (typeof callback !== "function") return () => {};
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export async function handleAuthCallback() {
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const hashAccess = hash.get("access_token");
  const hashRefresh = hash.get("refresh_token");
  let type = hash.get("type") || url.searchParams.get("type") || "";
  let changed = false;

  if (hashAccess && hashRefresh) {
    saveSession({
      access_token: hashAccess,
      refresh_token: hashRefresh,
      token_type: hash.get("token_type") || "bearer",
      expires_in: Number(hash.get("expires_in")) || 3600
    });
    changed = true;
  } else {
    const tokenHash = url.searchParams.get("token_hash");
    if (tokenHash && type) {
      const result = await request("/verify", {
        method: "POST", body: { token_hash: tokenHash, type }
      });
      if (result.access_token && result.refresh_token) saveSession(result);
      changed = true;
    }
  }

  if (!changed) return null;
  const resultType = type === "recovery" ? "recovery" :
    type === "email_change" ? "email_change" : "confirmation";
  window.history.replaceState({}, document.title, url.pathname);
  const user = await getUser();
  if (user) notify("login", user);
  return { type: resultType, user };
}
