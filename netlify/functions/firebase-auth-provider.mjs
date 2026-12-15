const API = "https://identitytoolkit.googleapis.com/v1";
const COOKIE = "ali_qx_firebase";
const key = () => process.env.ALI_QX_FIREBASE_API_KEY || "";
export function getIdentityConfig() { return Boolean(key()); }
export async function getUser(request = globalThis.__netlifyRequest) {
  if (!key() || !request) return null;
  const raw = request.headers.get("cookie") || "";
  const pair = raw.split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  if (!pair) return null;
  const idToken = decodeURIComponent(pair.slice(COOKIE.length + 1));
  const response = await fetch(API + "/accounts:lookup?key=" + encodeURIComponent(key()), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken })
  });
  if (!response.ok) return null;
  const data = await response.json();
  const user = data.users?.[0];
  const allowlist = (process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!user?.emailVerified || !allowlist.includes(String(user.email || "").toLowerCase())) return null;
  return { id: user.localId, email: user.email, roles: ["member"] };
}
export function verifyRequestOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) throw new Error("Untrusted origin");
}
