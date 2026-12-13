# QX Web Build and Export

## Purpose

Build a deployable static Web asset directory from a QX source file using the existing validated browser backend. This is a build/export step only; it does not publish the files or change hosting settings.

## Requirements

- Node.js 22 or newer.
- No additional npm dependency.
- QX source must be valid UTF-8 and no larger than 1 MiB.
- Programs using `UI.TREE` must provide their exact project UI lock with `--ui-lock`.
- Host-only operations such as `RECEIVE` and `INTEGRATION.REQUEST` remain unsupported in static browser output and fail closed.

## Build

From `engine/qx-core`:

```sh
npm run build:web -- --source ./path/to/main.qx --out ./dist/web --title "My QX Web App"
```

For a project that uses the static UI component tree:

```sh
npm run build:web -- --source ./path/to/main.qx --out ./dist/web --ui-lock ./path/to/qx.ui-lock.json
```

The destination directory must not already exist. The command never overwrites an existing destination. It emits exactly:

- `index.html`
- `styles.css`
- `app.js`

The command prints the output path, byte sizes, SHA-256 digests, and the browser backend's network-access flag. The generated application uses the existing restrictive Content Security Policy and local browser runtime.

## Validation

- `npm test` covers the export command, create-only destination behavior, invalid-source rejection, and the core Web backend.
- `node scripts/phase5-browser-smoke.mjs` validates browser execution, safe rendering, repeat execution, and error reporting.
- `node scripts/phase7-project-browser-smoke.mjs` validates the approved-project workflow and its five integrated browser acceptance cases.

The existing manual GitHub Actions workflow `phase7-project-validation.yml` runs `npm test` and the Phase 7 browser acceptance script. It uses a standard GitHub-hosted Linux runner and installs Playwright temporarily without changing project manifests.

## Deployment boundary

A successful build is not a deployment. No Pages setting, repository visibility, public URL, credential, secret, or hosting configuration is changed by this command. Do not publish the generated files until the access-control decision is resolved.
