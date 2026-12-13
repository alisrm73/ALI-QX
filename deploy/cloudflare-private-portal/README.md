# ALI-QX Private Deployment Portal

This is an optional, provider-specific hosting adapter. It does not participate in QX Core execution or generated application runtime.

## Purpose

Serve a generated Web application and an Android APK from one personal-only portal. All asset paths require an authenticated owner session. There is no public registration.

## Secrets and variables

Set these in the Cloudflare Worker settings; never commit them to Git:

- OWNER_EMAIL — owner login email (ordinary variable; change it to change the login email).
- OWNER_PASSWORD — owner password secret, exactly 8 printable ASCII characters; letters, digits, punctuation, and symbols are accepted (change it to rotate the password).
- LOGIN_PEPPER — random secret, at least 32 characters.
- SESSION_SIGNING_KEY — independent random secret, at least 32 characters.

Generate the two random secrets locally with: openssl rand -base64 32. Do not paste secrets into chat or commit them.

If any required setting is missing or invalid, the portal fails closed and does not serve assets. To change the login email, update OWNER_EMAIL in Worker Variables. To change the password, replace OWNER_PASSWORD in Worker Secrets. Either change invalidates existing sessions. Rotating SESSION_SIGNING_KEY also revokes all sessions. Sessions expire after 12 hours; visit /logout to end one manually. The included login-attempt throttle is per Worker isolate and is best-effort, not a distributed rate limiter; an 8-character password has limited resistance to guessing; use a unique password, do not reuse it, and understand that the in-isolate throttle is best-effort rather than a distributed rate limiter.

## Static assets

Place the generated Web package at the root of public/. Place the verified Android APK at public/downloads/ali-qx.apk. The Worker serves only GET/HEAD assets after login and forces APK downloads.

Do not include source secrets, signing keys, or private project workspaces in public/.

## Local tests

Run node --test worker.test.mjs from this directory. Tests use mocked static assets and do not contact Cloudflare.

## Deployment

The Worker uses Cloudflare Workers Static Assets and workers.dev; no custom domain, Cloudflare Access, npm dependency, or GitHub Actions workflow is required. Before any real deployment, verify the account remains on Workers Free and review its current limits. The Free plan currently limits Worker-script invocations to 100,000/day and 10 ms CPU per invocation. Because run_worker_first = true sends every asset request through the authentication Worker, each page, script, style, and APK request consumes a Worker invocation; the static-asset unlimited-request allowance does not apply to these authenticated requests. The portal is intended for personal use only. Individual static asset files are limited to 25 MiB on the Free plan.

This portal is optional. QX Core and generated local artifacts must remain usable if the portal or Cloudflare is unavailable.