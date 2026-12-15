const HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
  "Set-Cookie": "ali_qx_access=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
});

export default async function handler(request) {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "METHOD_NOT_ALLOWED" }), { status: 405, headers: HEADERS });
  }
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).origin !== new URL(request.url).origin) throw new Error("Untrusted origin");
  } catch {
    return new Response(JSON.stringify({ error: "CROSS_ORIGIN_REQUEST_DENIED" }), { status: 403, headers: HEADERS });
  }
  return new Response(JSON.stringify({ signedOut: true }), { status: 200, headers: HEADERS });
}

export const config = { path: "/api/auth/logout" };
