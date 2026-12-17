# ALI-QX Web local-only cleanup — 2026-12-17

## Decision

The repository no longer needs hosted deployment or database integration. The personal ALI-QX Web application uses its local Node.js server and local project provider only.

## Preserved

- `applications/ali-qx-web/server.mjs`
- `applications/ali-qx-web/src/persistence/local-provider.mjs`
- `applications/ali-qx-web/src/persistence/provider.mjs`
- QX Core, MCP, OIDC, durable audit, and local project data contracts

The reusable HTTP persistence handler is moved to `applications/ali-qx-web/src/server/persistence-handler.mjs`; the local server and API tests use that path.

## Removed from the repository

- Hosted deployment configuration and function adapters
- Hosted PostgreSQL provider and SQL migration
- Hosted database package dependency and lockfile entry
- Hosting-specific provider/function tests
- Hosting-only persistence and deployment-preview documentation

## External-resource boundary

This repository change does **not** delete a hosted account/site, database project, backups, or any hosted records. No external resource or hosted data was accessed or deleted as part of this repository cleanup.

## Verification

Status: pending CI and local runtime verification on the cleanup branch. No test pass is claimed by this record.

## Safety

No user-device files or local project data were modified. No paid service, new dependency, APK build, APK installation, or deployment was performed.
