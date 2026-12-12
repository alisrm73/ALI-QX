import { createRemoteJWKSet, jwtVerify } from "jose";

const ALLOWED_ALGORITHMS = Object.freeze(["RS256", "ES256"]);
const MAX_TOKEN_LENGTH = 16 * 1024;
const MAX_AUTH_AGE_SECONDS = 12 * 60 * 60;
const STEP_UP_METHODS = new Set(["mfa", "otp", "hwk", "fido", "webauthn"]);

const TOOL_POLICIES = Object.freeze({
  qx_android_toolchain_probe: { scopes: ["qx:read"] },
  qx_android_build_debug_latest: { scopes: ["qx:read"] },
  qx_android_build_debug_status: { scopes: ["qx:read"] },
  qx_android_build_debug_start: { scopes: ["qx:build"] },
  qx_environment_list: { scopes: ["qx:read"] },
  qx_project_list: { scopes: ["qx:read"] },
  qx_project_select: { scopes: ["qx:read"] },
  qx_project_manifest_validate: { scopes: ["qx:read"] },
  qx_project_diagnose: { scopes: ["qx:read"] },
  qx_language_execute: { scopes: ["qx:design"] },
  qx_project_draft_create: { scopes: ["qx:design"] },
  qx_project_review_submit: { scopes: ["qx:design"] },
  qx_repair_propose: { scopes: ["qx:design"] },
  qx_repair_preview: { scopes: ["qx:design"] },
  qx_smart_test: { scopes: ["qx:test"] },
  qx_project_approve: { scopes: ["qx:approve"], stepUp: true },
  qx_repair_execute: { scopes: ["qx:repair"], stepUp: true }
});

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function secureUrl(value, field) {
  let url;
  try { url = new URL(value); } catch {
    fail("QX_MCP_OIDC_CONFIG_INVALID", field + " must be an absolute HTTPS URL");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", field + " must be an HTTPS URL without credentials, query, or fragment");
  }
  return url;
}

function readScopes(payload) {
  if (typeof payload.scope === "string") {
    return new Set(payload.scope.split(/\s+/).filter(Boolean));
  }
  if (Array.isArray(payload.scp) && payload.scp.every(value => typeof value === "string")) {
    return new Set(payload.scp);
  }
  return new Set();
}

export function createOidcAccessTokenVerifier({
  issuer,
  audience,
  jwksUri,
  humanActorClaim = "actor_type",
  humanActorValue = "human",
  maxAuthenticationAgeSeconds = MAX_AUTH_AGE_SECONDS,
  clockToleranceSeconds = 5,
  keySet
} = {}) {
  const issuerUrl = secureUrl(issuer, "issuer");
  const issuerValue = issuer;
  const jwksUrl = keySet ? null : secureUrl(jwksUri, "jwksUri");
  if (typeof audience !== "string" || audience.trim() !== audience || audience.length < 1 || audience.length > 512) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "audience must be a non-empty exact resource identifier");
  }
  if (typeof humanActorClaim !== "string" || !/^[A-Za-z0-9_]{1,64}$/.test(humanActorClaim) ||
      typeof humanActorValue !== "string" || humanActorValue.length < 1 || humanActorValue.length > 64) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "Human actor claim mapping is invalid");
  }
  if (!Number.isSafeInteger(maxAuthenticationAgeSeconds) ||
      maxAuthenticationAgeSeconds < 60 || maxAuthenticationAgeSeconds > 24 * 60 * 60) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "maxAuthenticationAgeSeconds must be between 60 and 86400");
  }
  if (!Number.isSafeInteger(clockToleranceSeconds) || clockToleranceSeconds < 0 || clockToleranceSeconds > 30) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "clockToleranceSeconds must be between 0 and 30");
  }

  const jwks = keySet ?? createRemoteJWKSet(jwksUrl, {
    timeoutDuration: 5000,
    cooldownDuration: 30_000,
    cacheMaxAge: 10 * 60_000
  });

  async function verifyToken(token) {
    if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
      fail("QX_MCP_BEARER_INVALID", "Bearer access token is malformed or exceeds the size limit");
    }

    let verified;
    try {
      verified = await jwtVerify(token, jwks, {
        issuer: issuerValue,
        audience,
        algorithms: [...ALLOWED_ALGORITHMS],
        requiredClaims: ["sub", "iat", "exp", "auth_time"],
        clockTolerance: clockToleranceSeconds,
        maxTokenAge: "15m"
      });
    } catch {
      fail("QX_MCP_BEARER_INVALID", "Bearer access token failed signature or claims validation");
    }

    const payload = verified.payload;
    if (typeof payload.sub !== "string" || payload.sub.length < 1 || payload.sub.length > 256 ||
        !Number.isSafeInteger(payload.auth_time)) {
      fail("QX_MCP_BEARER_INVALID", "Bearer access token is missing a valid subject or authentication time");
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.auth_time > now + clockToleranceSeconds ||
        now - payload.auth_time > maxAuthenticationAgeSeconds) {
      fail("QX_MCP_AUTHENTICATION_STALE", "Human authentication is stale or has an invalid timestamp");
    }

    if (payload[humanActorClaim] !== humanActorValue) {
      fail("QX_MCP_HUMAN_IDENTITY_REQUIRED", "The trusted identity provider did not assert the configured human actor claim");
    }

    const scopes = readScopes(payload);
    const clientId = typeof payload.client_id === "string" ? payload.client_id :
      typeof payload.azp === "string" ? payload.azp : null;
    const authenticationMethods = Array.isArray(payload.amr) &&
      payload.amr.every(value => typeof value === "string")
      ? Object.freeze([...payload.amr])
      : Object.freeze([]);

    return Object.freeze({
      issuer: issuerValue,
      subject: payload.sub,
      actor: issuerValue + "#" + payload.sub,
      identityStatus: "verified_human",
      clientId,
      scopes: Object.freeze([...scopes].sort()),
      authenticationMethods,
      authTime: payload.auth_time,
      expiresAt: payload.exp
    });
  }

  async function verifyAuthorizationHeader(header) {
    if (typeof header !== "string" || header.length > MAX_TOKEN_LENGTH + 16) {
      fail("QX_MCP_BEARER_REQUIRED", "A Bearer access token is required");
    }
    const match = /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header);
    if (!match) fail("QX_MCP_BEARER_REQUIRED", "A Bearer access token is required");
    return verifyToken(match[1]);
  }

  return Object.freeze({ verifyToken, verifyAuthorizationHeader });
}

export function authorizeMcpTool(principal, toolName) {
  const policy = TOOL_POLICIES[toolName];
  if (!policy) fail("QX_MCP_TOOL_NOT_AUTHORIZED", "The requested MCP tool is not in the authorization policy");
  if (!principal || principal.identityStatus !== "verified_human" ||
      typeof principal.actor !== "string" || typeof principal.subject !== "string") {
    fail("QX_MCP_HUMAN_IDENTITY_REQUIRED", "A verified human principal is required");
  }

  const scopes = new Set(Array.isArray(principal.scopes) ? principal.scopes : []);
  if (!policy.scopes.every(scope => scopes.has(scope))) {
    fail("QX_MCP_SCOPE_INSUFFICIENT", "The authenticated principal lacks the scope required for this MCP tool");
  }

  if (policy.stepUp) {
    const methods = new Set(Array.isArray(principal.authenticationMethods)
      ? principal.authenticationMethods : []);
    if (![...STEP_UP_METHODS].some(method => methods.has(method))) {
      fail("QX_MCP_STEP_UP_REQUIRED", "This MCP tool requires a recent multi-factor or phishing-resistant authentication method");
    }
  }

  return Object.freeze({
    actor: principal.actor,
    identityStatus: "verified_human",
    toolName,
    requiredScopes: policy.scopes,
    stepUp: policy.stepUp === true
  });
}

export function createProtectedResourceMetadata({
  resource,
  authorizationServer,
  scopesSupported = ["qx:read", "qx:design", "qx:test", "qx:approve", "qx:repair", "qx:build"]
} = {}) {
  const resourceUrl = secureUrl(resource, "resource");
  const authorizationServerUrl = secureUrl(authorizationServer, "authorizationServer");
  if (!Array.isArray(scopesSupported) || scopesSupported.length === 0 ||
      scopesSupported.length > 32 ||
      scopesSupported.some(scope => typeof scope !== "string" || !/^[a-z][a-z0-9:_-]{0,63}$/.test(scope)) ||
      new Set(scopesSupported).size !== scopesSupported.length) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "scopesSupported must contain unique valid scope names");
  }
  return Object.freeze({
    resource: resourceUrl.href.replace(/\/$/, ""),
    authorization_servers: Object.freeze([authorizationServerUrl.href.replace(/\/$/, "")]),
    bearer_methods_supported: Object.freeze(["header"]),
    scopes_supported: Object.freeze([...scopesSupported])
  });
}

export function createBearerChallenge({ resourceMetadataUrl, scopes = ["qx:read"] } = {}) {
  let metadataUrl;
  try { metadataUrl = new URL(resourceMetadataUrl); } catch {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "resourceMetadataUrl must be an absolute HTTPS or loopback HTTP URL");
  }
  const loopbackHttp = metadataUrl.protocol === "http:" &&
    ["127.0.0.1", "::1", "[::1]", "localhost"].includes(metadataUrl.hostname);
  if ((!loopbackHttp && metadataUrl.protocol !== "https:") ||
      metadataUrl.username || metadataUrl.password || metadataUrl.search || metadataUrl.hash) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "resourceMetadataUrl must use HTTPS or a loopback-only HTTP URL");
  }
  if (!Array.isArray(scopes) || scopes.length === 0 ||
      scopes.some(scope => typeof scope !== "string" || !/^[a-z][a-z0-9:_-]{0,63}$/.test(scope))) {
    fail("QX_MCP_OIDC_CONFIG_INVALID", "Bearer challenge scopes are invalid");
  }
  return 'Bearer resource_metadata="' + metadataUrl.href.replaceAll('"', "") +
    '", scope="' + [...new Set(scopes)].join(" ") + '"';
}

export const MCP_TOOL_AUTHORIZATION_POLICIES = TOOL_POLICIES;
