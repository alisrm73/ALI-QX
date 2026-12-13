# ALI-QX Private Deployment Portal

This is an optional Cloudflare hosting adapter. It does not participate in QX Core execution or generated application runtime.

## Purpose

Serve deployment assets behind an account-based login. Anyone with the portal link may create an account using a syntactically valid email address and a password of exactly 8 non-whitespace Unicode characters. Letters, numbers, dots, and symbols are accepted. Email verification is not required. Duplicate email addresses are rejected.

## Account storage and security

User records are stored in the Cloudflare D1 database bound as `USERS_DB`. Passwords are never stored in plain text: each account gets a random 16-byte salt and a PBKDF2-HMAC-SHA-256 derived hash (20,000 iterations, selected to stay within the Workers Free CPU budget). Sessions are signed with `SESSION_SIGNING_KEY`, stored in Secure/HttpOnly/SameSite=Strict cookies, and expire after 12 hours. Changing a user's stored password hash invalidates existing sessions.

Set `SESSION_SIGNING_KEY` as a Worker secret (at least 32 characters). Never commit it to Git or paste it into chat. The D1 database is `ali-qx-users`, jurisdiction EU. Do not delete it while accounts must remain available.

The requested 8-character password policy is weak compared with modern password recommendations. It is enforced as eight Unicode code points with no whitespace; this is a product constraint, not a recommendation for general-purpose account security. The portal applies a best-effort per-Worker-isolate login throttle, but that is not a distributed rate limiter. Anyone who can reach the link can attempt to register; share the link only with intended users.

## Static assets

Place the generated Web package at the root of `public/`. Place a separately verified Android APK at `public/downloads/ali-qx.apk` only when that artifact is explicitly approved for this deployment. The Worker serves only GET/HEAD assets after login and forces APK downloads. The current repository `public/` directory contains only its README and `.assetsignore`; no application package is currently staged.

Do not include source secrets, signing keys, or private project workspaces in `public/`.

## Local tests

Run `node --test worker.test.mjs` from this directory. Tests use a mocked D1 binding and mocked static assets; they do not contact Cloudflare.

## Deployment

The Worker uses Cloudflare Workers Static Assets and workers.dev; no custom domain, Cloudflare Access, npm dependency, or GitHub Actions workflow is required. The Workers Free plan has usage limits; review current Cloudflare limits before relying on uninterrupted access. With `run_worker_first = true`, protected asset requests pass through the Worker and count as Worker invocations. Static asset files on the Free plan are limited to 25 MiB each.

This portal is optional. QX Core and generated local artifacts must remain usable if the portal or Cloudflare is unavailable.
