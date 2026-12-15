const COOKIE = "ali_qx_firebase";
const API = "https://identitytoolkit.googleapis.com/v1";
export default async (request) => {
  const key = Netlify.env.get("ALI_QX_FIREBASE_API_KEY") || "";
  const allowed = (Netlify.env.get("ALI_QX_ALLOWED_SIGNUP_EMAILS") || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  const cookie = (request.headers.get("cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  if (key && cookie) {
    try {
      const token = decodeURIComponent(cookie.slice(COOKIE.length + 1));
      const response = await fetch(API + "/accounts:lookup?key=" + encodeURIComponent(key), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token })
      });
      if (response.ok) {
        const data = await response.json();
        const user = data.users?.[0];
        if (user?.emailVerified && !user.disabled && allowed.includes(String(user.email || "").toLowerCase())) return;
      }
    } catch {}
  }
  return Response.redirect(new URL("/login.html", request.url), 302);
};
export const config = { path: ["/", "/index.html"] };
