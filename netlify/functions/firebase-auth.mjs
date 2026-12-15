const API = "https://identitytoolkit.googleapis.com/v1";
const COOKIE = "ali_qx_firebase";
const MAX_AGE = 3600;

function json(status, body, cookie) {
  const headers = { "Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", "Referrer-Policy":"strict-origin-when-cross-origin" };
  if (cookie) headers["Set-Cookie"] = cookie;
  return new Response(JSON.stringify(body), { status, headers });
}
const readCookie = request => {
  const item = (request.headers.get("cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  return item ? decodeURIComponent(item.slice(COOKIE.length + 1)) : "";
};
const setCookie = token => COOKIE + "=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + MAX_AGE;
const clearCookie = () => COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const key = () => process.env.ALI_QX_FIREBASE_API_KEY || "";
const validPassword = value => typeof value === "string" && Array.from(value).filter(c => !/\s/u.test(c)).length >= 8;
const approved = email => (process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean).includes(String(email || "").toLowerCase());

async function firebase(method, payload) {
  if (!key()) throw Object.assign(new Error("FIREBASE_AUTH_NOT_CONFIGURED"), { code:"FIREBASE_AUTH_NOT_CONFIGURED" });
  const response = await fetch(API + "/accounts:" + method + "?key=" + encodeURIComponent(key()), {
    method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message || "FIREBASE_AUTH_FAILED"), { code:data.error?.message || "FIREBASE_AUTH_FAILED" });
  return data;
}
async function verifiedUser(token) {
  if (!token) return null;
  const data = await firebase("lookup", { idToken:token });
  const user = data.users?.[0];
  if (!user?.emailVerified || user.disabled || !approved(user.email)) return null;
  return { id:user.localId, email:user.email, roles:["member"] };
}
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && new URL(origin).origin === new URL(request.url).origin);
}
const continueUrl = request => new URL("/login.html", request.url).toString();

export default async request => {
  if (request.method !== "POST") return json(405, { error:"METHOD_NOT_ALLOWED" });
  if (!sameOrigin(request)) return json(403, { error:"ORIGIN_DENIED" });
  const action = new URL(request.url).pathname.split("/").pop();
  let body;
  try { body = await request.json(); } catch { return json(400, { error:"INVALID_JSON" }); }
  try {
    if (action === "signup") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!approved(email)) return json(403, { error:"EMAIL_NOT_APPROVED" });
      if (!validPassword(body.password)) return json(400, { error:"WEAK_PASSWORD" });
      const created = await firebase("signUp", { email, password:body.password, returnSecureToken:true });
      await firebase("sendOobCode", { requestType:"VERIFY_EMAIL", idToken:created.idToken, continueUrl:continueUrl(request) });
      return json(200, { status:"verification_sent" });
    }
    if (action === "login") {
      const signed = await firebase("signInWithPassword", { email:body.email, password:body.password, returnSecureToken:true });
      const user = await verifiedUser(signed.idToken);
      if (!user) return json(403, { error:"EMAIL_NOT_VERIFIED_OR_NOT_APPROVED" });
      return json(200, { user }, setCookie(signed.idToken));
    }
    if (action === "session") {
      const user = await verifiedUser(readCookie(request));
      return json(200, { user });
    }
    if (action === "logout") return json(200, { ok:true }, clearCookie());
    if (action === "recovery") {
      await firebase("sendOobCode", { requestType:"PASSWORD_RESET", email:String(body.email || "").trim(), continueUrl:continueUrl(request) });
      return json(200, { ok:true });
    }
    if (action === "verify-email") {
      await firebase("update", { oobCode:body.oobCode });
      return json(200, { ok:true });
    }
    if (action === "reset-password") {
      if (!validPassword(body.password)) return json(400, { error:"WEAK_PASSWORD" });
      await firebase("resetPassword", { oobCode:body.oobCode, newPassword:body.password });
      return json(200, { ok:true });
    }
    if (action === "update") {
      const token = readCookie(request);
      const user = await verifiedUser(token);
      if (!user) return json(401, { error:"AUTHENTICATION_REQUIRED" });
      if (body.password) {
        if (!validPassword(body.password)) return json(400, { error:"WEAK_PASSWORD" });
        const updated = await firebase("update", { idToken:token, password:body.password, returnSecureToken:true });
        return json(200, { user }, setCookie(updated.idToken));
      }
      if (body.email) {
        if (!approved(body.email)) return json(403, { error:"EMAIL_NOT_APPROVED" });
        await firebase("sendOobCode", { requestType:"VERIFY_AND_CHANGE_EMAIL", idToken:token, newEmail:body.email, continueUrl:continueUrl(request) });
        return json(200, { user });
      }
      return json(400, { error:"NO_CHANGES" });
    }
    return json(404, { error:"NOT_FOUND" });
  } catch (error) {
    const code = error.code === "FIREBASE_AUTH_NOT_CONFIGURED" ? error.code : "AUTHENTICATION_FAILED";
    return json(code === "FIREBASE_AUTH_NOT_CONFIGURED" ? 503 : 400, { error:code });
  }
};
export const config = { path:"/api/auth/*" };
