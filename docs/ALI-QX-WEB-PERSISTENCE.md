# ALI-QX Web Persistence

Status: persistence schema and live PostgreSQL row-level security are provisioned and verified on the Neon free project. The web application is not yet connected to this database: DATABASE_URL has not been configured as a Netlify secret, and no deployment has been performed.

## Architecture

- The application calls a same-origin Persistence API.
- The current web API does not implement human accounts or sign-in. It assigns web projects to the fixed server-side shared-workspace identifier `ali-qx-public-workspace`; this identifier is never accepted from client input. The same-origin request-origin check is a request-integrity safeguard, not user authentication.
- A server-only storage provider implements the persistence contract.
- Neon PostgreSQL is the first provider adapter, implemented with the official @neondatabase/serverless driver. The API and data model do not depend on Neon-specific types.
- Credentials are supplied only through server-side environment configuration; they must never be committed or sent to the browser.

## Ownership and authorization

ownerId is server-controlled context, never a client-supplied ownership field. The current web handler supplies the fixed shared-workspace identifier `ali-qx-public-workspace` for project, file, revision, and export operations. Database queries and foreign keys still scope rows by that identifier and project identifier. This is workspace-level data scoping, not per-user ownership or account isolation. If private multi-user workspaces are introduced later, a separately reviewed identity and authorization layer is required before changing this model.

PostgreSQL row-level security is enabled and forced on all three tables. Policies are granted only to the non-login qx_app role and compare owner_id with the transaction-local app.owner_id setting. The provider starts a transaction and sets that value from the server-controlled workspace identifier before every read or write. Missing context therefore returns no visible rows and rejects writes. The application connection must use a separate LOGIN role that is not a table owner, superuser, or BYPASSRLS role and is granted membership in qx_app. Never use the migration/table-owner credentials for normal application traffic.

This is defense in depth against missing owner predicates and pooled-connection context leakage; it does not protect against an attacker who has stolen the application database credentials and can execute arbitrary SQL as that role, because that role can set its own custom session variable. Protect DATABASE_URL as a server-only secret.

## Data model

- qx_projects: project metadata and current optimistic-concurrency revision.
- qx_project_files: UTF-8 text files, unique by project and path.
- qx_project_revisions: immutable JSON snapshots of project metadata and files, indexed by project revision.

The initial schema limits each text file to 1 MiB. The API limits each save request to 1 MiB and 100 files, so the complete file snapshot is bounded by the request ceiling. There is not yet a database-wide or per-workspace project-count quota. Binary files and build artifacts are deliberately excluded from this first schema.

## Concurrency and atomicity

A file-save operation treats the supplied file list as the complete project file snapshot: it replaces the previous file set, increments the project revision, and records the resulting snapshot in one database transaction. An empty list clears all project files. A mismatch against expectedRevision returns a conflict and must not overwrite newer data. Metadata updates also increment the revision and record a snapshot. Each revision stores both project metadata and the complete file set. Restore reapplies both and creates a new revision; it never rewrites historical rows.

## Required API behavior

The provider contract is defined in applications/ali-qx-web/src/persistence/provider.mjs. Its methods are:
createProject, listProjects, getProject, updateProject, saveFiles, getFiles, getRevisions, restoreRevision, deleteProject, and exportProject.

No endpoint may report a successful save until the database transaction commits.

## Migration and database roles

The initial PostgreSQL schema and RLS policies are in netlify/migrations/0001_persistence.sql. The migration creates qx_app as a non-login, non-superuser, non-BYPASSRLS policy role when absent. If the role already exists, it validates those safety attributes and rejects an unsafe role or inherited neon_superuser membership instead of trying to ALTER privileged role attributes that Neon restricts. The migration grants qx_app only the table operations required by the provider.

A separate LOGIN role must be provisioned for application connections, scoped to this database and schema, then granted membership in qx_app. Configure DATABASE_URL to use that login only after the application secret setup is explicitly approved. Never use qx_owner for application traffic: it is the database owner and has BYPASSRLS.

## Live Neon provisioning and RLS verification

- Project: ALI-QX (Neon free plan), PostgreSQL 17, Frankfurt region.
- Database: qx.
- Policy role: qx_app (NOLOGIN, NOSUPERUSER, NOBYPASSRLS).
- Runtime login: qx_runtime (LOGIN, NOSUPERUSER, NOBYPASSRLS, not a member of neon_superuser; member of qx_app).
- The three tables and all three FORCE ROW LEVEL SECURITY policies were applied transactionally to the live database.
- Live checks confirmed that owner A can create and read its project; owner B cannot read owner A's project, files, or revisions; a cross-owner insert is rejected by WITH CHECK; and missing owner context exposes no rows.
- Test project, file, and revision records were deleted after verification. No real user project data was inserted.
- DATABASE_URL has not been configured in Netlify, no secret has been written to GitHub, and no deploy or merge has been performed.

## Operational safeguards still required

- Complete the end-to-end live API integration after the runtime connection secret is configured; do not claim the web application is connected before that test passes.
- The concrete Neon provider wraps every operation, including reads and exports, in a transaction-local owner context; the fake-provider suite rejects direct pool queries and missing owner context.
- Same-origin Netlify API handlers with request-origin checks, server-assigned workspace context, workspace-scoped provider queries, request validation, request-size limits, file-count limits, and relative-path validation are implemented.
- The project export endpoint and browser download action are implemented. They export current metadata and files plus revision metadata; historical snapshot contents are not included in that download.
- Database-wide quotas, a revision-retention policy, and end-to-end export/recovery verification remain outstanding. Revision snapshots currently accumulate until a retention policy is chosen; do not treat the free tier as unlimited.
- Run the provider contract, API, client, and provider tests in the repository's supported Node 22 environment after the latest migration/test changes.
- Verify export/backup and recovery procedures.
- Verify provider free-tier quotas and configure fail-closed behavior before live use.

## Runtime connection lifecycle

The Netlify function reads DATABASE_URL only from its server-side environment. It initializes the Neon Pool lazily when the first persistence operation is invoked and closes the pool before returning. The official Neon driver supports WebSocket-backed interactive transactions in Node; the project pins Node 22. When DATABASE_URL is absent, the API returns PERSISTENCE_NOT_CONFIGURED and does not fall back to local or browser storage.

The project file API accepts a complete snapshot of up to 100 text files per request, with a 1 MiB request ceiling and a 1 MiB per-file database ceiling. The UI supports project creation, listing, opening, saving, revision restore, deletion, and current-state export. Binary files and generated build artifacts are out of scope.


## Netlify deploy-time secret strategy

The free-plan UI does not expose per-scope environment-variable configuration for this site. Do not weaken secret handling, put DATABASE_URL in netlify.toml, commit it, or add it to the static build environment.

For a controlled integration check, use the Netlify CLI deploy-time `--secret-env` option. Netlify documents this option as a secret available to deployed Functions, Edge Functions, and Server, but not to builds; its value is masked in the Netlify UI and API. The option applies to that deploy only and must be supplied again for any later deploy.

The first integration deploy must be a draft (the CLI default; do not pass `--prod`) and must reuse already-built output without running a build. After a successful, separately reviewed local build and test run, the intended command shape is:

```sh
netlify deploy \
  --no-build \
  --dir applications/ali-qx-web/dist \
  --functions netlify/functions \
  --site ali-qx-test \
  --secret-env "DATABASE_URL=$DATABASE_URL"
```

Set DATABASE_URL in the trusted deployment shell from the Neon `qx_runtime` connection string without printing it, placing it in shell history, a file in the repository, build logs, or command output. Do not pass the raw connection string as a literal in the command. Do not use `--remote`, `--prod`, or a build command with this secret. Do not run this command until the user explicitly approves the draft deployment and the exact source SHA has passed all required tests.

Acceptance checks for the draft integration deploy:
- Confirm the deployed Functions receive DATABASE_URL while build steps do not.
- Confirm the persistence health/configuration endpoint reports configured without exposing credentials.
- Exercise project create, list, read, save, revision restore, export, and delete against Neon, while verifying workspace scoping and request-origin checks.
- Verify owner isolation and optimistic concurrency through the actual API, not only provider unit tests.
- Inspect deploy/build logs and generated static assets for credential leakage; never print the environment variable.
- If any check fails, leave production unpublished, revoke/rotate the runtime credential if exposure is suspected, and fix before another deploy.

This strategy does not configure a persistent site environment variable. It is a deploy-scoped secret and is intentionally reserved for the final controlled draft/live deployment workflow.
