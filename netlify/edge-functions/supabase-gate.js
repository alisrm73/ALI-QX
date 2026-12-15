const PROJECT_URL = "https://aqchhukgjsqllfqfmbca.supabase.co";
const COOKIE_NAME = "ali_qx_access";

function readCookie(request, name) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(index + 1).trim()); }
    catch { return null; }
  }
  return null;
}

function redirectToLogin(request) {
  return new Response(null, {
    status: 302,
    headers: {
      location: new URL("/login.html", request.url).href,
      "cache-control": "no-store"
    }
  });
}

function parseAllowlist(value) {
  return new Set(String(value || "").split(/[;,\n]/)
    .map((item) => item.trim().toLowerCase()).filter(Boolean));
}

export function createSupabaseGate({ getEnv, fetchImpl = fetch }) {
  return async function supabaseGate(request, context) {
    const url = new URL(request.url);
    if (url.pathname !== "/" && url.pathname !== "/index.html") return context.next();

    const accessToken = readCookie(request, COOKIE_NAME);
    if (!accessToken) return redirectToLogin(request);

    const projectUrl = String(getEnv("ALI_QX_SUPABASE_URL") || PROJECT_URL).replace(/\/+$/, "");
    const publishableKey = String(getEnv("ALI_QX_SUPABASE_PUBLISHABLE_KEY") || "");
    const allowedEmails = parseAllowlist(getEnv("ALI_QX_ALLOWED_SIGNUP_EMAILS"));
    if (!publishableKey || !allowedEmails.size) return redirectToLogin(request);

    let response;
    try {
      response = await fetchImpl(projectUrl + "/auth/v1/user", {
        method: "GET",
        headers: {
          apikey: publishableKey,
          authorization: "Bearer " + accessToken,
          accept: "application/json"
        },
        signal: AbortSignal.timeout(8000)
      });
    } catch { return redirectToLogin(request); }
    if (!response.ok) return redirectToLogin(request);

    const user = await response.json().catch(() => null);
    if (!user || typeof user.email !== "string" ||
        (!user.email_confirmed_at && !user.confirmed_at) ||
        !allowedEmails.has(user.email.trim().toLowerCase())) {
      return redirectToLogin(request);
    }
    const nextResponse = await context.next();
    const headers = new Headers(nextResponse.headers);
    headers.set("Cache-Control", "private, no-store");
    const vary = headers.get("Vary");
    headers.set("Vary", vary ? vary + ", Cookie" : "Cookie");
    return new Response(nextResponse.body, {
      status: nextResponse.status,
      statusText: nextResponse.statusText,
      headers
    });
  };
}

const getRuntimeEnv = (name) =>
  typeof Netlify !== "undefined" && Netlify.env ? Netlify.env.get(name) : undefined;

export default createSupabaseGate({ getEnv: getRuntimeEnv });

export const config = { path: ["/", "/index.html"] };
