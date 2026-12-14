# ALI-QX Web Persistence

Status: implementation in progress. This document describes the first storage contract and PostgreSQL schema; it does not claim that a live database is configured.

## Architecture

- The application calls a same-origin Persistence API.
- API handlers authenticate the request through the first Netlify Identity adapter and derive the owner identifier from that trusted identity. The identity adapter is injected separately from the storage provider so another client or identity system can be integrated without changing the data model.
- A server-only storage provider implements the persistence contract.
- Neon PostgreSQL is the first provider adapter, implemented with the official @neondatabase/serverless driver. The API and data model do not depend on Neon-specific types.
- Credentials are supplied only through server-side environment configuration; they must never be committed or sent to the browser.

## Ownership and authorization

ownerId is trusted server context, never a client-supplied ownership field. Every project, file, revision lookup and mutation must be scoped by both project identifier and authenticated owner identifier. Unknown, malformed, or unauthorized identifiers must fail closed. Database foreign keys additionally bind child rows to the same owner as their parent project.

PostgreSQL row-level security is enabled and forced on all three tables. Policies are granted only to the non-login `qx_app` role and compare `owner_id` with the transaction-local `app.owner_id` setting. The provider starts a transaction and sets that value from the authenticated server-side owner identifier before every read or write. Missing context therefore returns no visible rows and rejects writes. The application connection must use a separate LOGIN role that is not a table owner, superuser, or `BYPASSRLS` role and is granted membership in `qx_app`. Never use the migration/table-owner credentials for normal application traffic.

This is defense in depth against missing owner predicates and pooled-connection context leakage; it does not protect against an attacker who has stolen the application database credentials and can execute arbitrary SQL as that role, because that role can set its own custom session variable. Protect `DATABASE_URL` as a server-only secret.

## Data model

- qx_projects: project metadata and current optimistic-concurrency revision.
- qx_project_files: UTF-8 text files, unique by project and path.
- qx_project_revisions: immutable JSON snapshots of project metadata and files, indexed by project revision.

The initial schema limits each text file to 1 MiB. The API limits each save request to 1 MiB and 100 files, so the complete file snapshot is bounded by the request ceiling. There is not yet a database-wide or per-user project-count quota. Binary files and build artifacts are deliberately excluded from this first schema.

## Concurrency and atomicity

A file-save operation treats the supplied file list as the complete project file snapshot: it replaces the previous file set, increments the project revision, and records the resulting snapshot in one database transaction. An empty list clears all project files. A mismatch against expectedRevision returns a conflict and must not overwrite newer data. Metadata updates also increment the revision and record a snapshot. Each revision stores both project metadata and the complete file set. Restore reapplies both and creates a new revision; it never rewrites historical rows.

## Required API behavior

The provider contract is defined in applications/ali-qx-web/src/persistence/provider.mjs. Its methods are:
createProject, listProjects, getProject, updateProject, saveFiles, getFiles, getRevisions, restoreRevision, deleteProject, and exportProject.

No endpoint may report a successful save until the database transaction commits.

## Migration

The initial PostgreSQL schema and RLS policies are in netlify/migrations/0001_persistence.sql. It is not automatically applied. The migration creates the non-login `qx_app` policy role, explicitly removes any inherited `neon_superuser` membership from it (important if the role existed before as a Console/API-created role), and grants it only the table operations required by the provider. During deliberate database provisioning, create a separate login role, verify it is not a superuser/table owner and has no `BYPASSRLS`, then grant it membership in `qx_app`; configure `DATABASE_URL` to use that login. Applying the migration requires a sufficiently privileged administrative connection (including role-management privileges). A migration must only be run after a database is deliberately provisioned, its connection is stored as a server-side secret, and the migration plan is reviewed. No database or secret is created by this change.

## Operational safeguards still required

- The concrete Neon provider wraps every operation, including reads and exports, in a transaction-local owner context; the fake-provider suite rejects direct pool queries and missing owner context. Live PostgreSQL/Neon RLS verification remains pending.
- Authenticated Netlify API handlers, owner-scoped provider queries, request validation, request-size limits, file-count limits, and relative-path validation are implemented.
- The authenticated project export endpoint and browser download action are implemented. They export current metadata and files plus revision metadata; historical snapshot contents are not included in that download.
- Database-wide quotas, a revision-retention policy, and end-to-end export/recovery verification remain outstanding. Revision snapshots currently accumulate until a retention policy is chosen; do not treat the free tier as unlimited.
- Run the provider contract, API, client, and provider tests in the repository's supported Node 22 environment.
- Verify export/backup and recovery procedures.
- Verify provider free-tier quotas and configure fail-closed behavior before live use.


## Runtime connection lifecycle

The Netlify function reads DATABASE_URL only from its server-side environment. It initializes the Neon Pool lazily after authentication and closes the pool before returning. The official Neon driver supports WebSocket-backed interactive transactions in Node; the project pins Node 22. When DATABASE_URL is absent, the API returns PERSISTENCE_NOT_CONFIGURED and does not fall back to local or browser storage.

The project file API accepts a complete snapshot of up to 100 text files per request, with a 1 MiB request ceiling and a 1 MiB per-file database ceiling. The UI supports project creation, listing, opening, saving, revision restore, deletion, and current-state export. Binary files and generated build artifacts are out of scope.
