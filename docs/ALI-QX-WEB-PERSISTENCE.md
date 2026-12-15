# ALI-QX Web Persistence

## Current access model

The ALI-QX web application opens directly for every visitor. It has no user registration, login, logout, email confirmation, password recovery, or per-user account flow.

All visitors use one shared workspace with the fixed identifier `ali-qx-public-workspace`. The API assigns this identifier on the server; clients cannot choose or override it. Every visitor can list, create, read, update, restore, export, and delete projects in this shared workspace. Do not store private data, credentials, or secrets in these projects.

The database schema retains the historical `owner_id` column and `app.owner_id` transaction setting for compatibility. In the current web application, their value is the shared workspace identifier, not a signed-in user's identity. Existing rows with earlier owner identifiers are not automatically moved or deleted.

## Runtime architecture

- The browser calls the same-origin `/api/projects` API.
- The API assigns the fixed public workspace identifier and validates request shape, size, paths, revisions, and HTTP origin.
- Origin validation is a cross-origin request safeguard; it is not user authentication and does not ask visitors to sign in.
- A server-only persistence provider implements the contract in `applications/ali-qx-web/src/persistence/provider.mjs`.
- Neon PostgreSQL is the current provider, using `@neondatabase/serverless`.
- The database connection string is read only from the server-side `DATABASE_URL` environment variable. It must never be committed or sent to the browser.

## Database roles and row-level security

Row-level security is enabled and forced on the projects, files, and revisions tables. The non-login `qx_app` role receives only the table operations required by the provider. Each provider operation runs in a transaction and sets the workspace identifier in the transaction-local `app.owner_id` setting before reading or writing.

The separate `qx_runtime` LOGIN role is a database service credential used by the Netlify Function to connect to PostgreSQL. It is not an ALI-QX visitor account and does not create an application login flow. It must remain non-superuser, must not bypass row-level security, and must not inherit elevated Neon roles. Keep `DATABASE_URL` server-side and restricted.

The RLS boundary scopes rows to the shared workspace; it does not make the projects private between visitors. Because the workspace is public and shared, every visitor can change or delete its projects.

## Data model and limits

- `qx_projects`: project metadata and current optimistic-concurrency revision.
- `qx_project_files`: UTF-8 text files, unique by project and path.
- `qx_project_revisions`: immutable JSON snapshots of project metadata and files.
- Each save accepts a complete file snapshot, up to 100 files and a 1 MiB request ceiling.
- The database limits each text file to 1 MiB.
- Binary files and generated build artifacts are outside this storage contract.

## Atomicity and revisions

A file save replaces the complete file set, increments the project revision, and records the resulting snapshot in one database transaction. An empty file list clears the project's files. A mismatched `expectedRevision` returns a conflict rather than overwriting newer work.

Metadata updates also increment the revision and record a snapshot. Restore reapplies a previous snapshot and creates a new revision; historical revisions are not rewritten. Project deletion removes its related files and revisions through the database foreign keys.

## API contract

The provider exposes:

`createProject`, `listProjects`, `getProject`, `updateProject`, `saveFiles`, `getFiles`, `getRevisions`, `restoreRevision`, `deleteProject`, and `exportProject`.

No endpoint reports a successful save until the database transaction commits. The export endpoint returns current project metadata and files plus revision metadata; it does not include the contents of every historical snapshot.

## Configuration and operational status

- Apply the schema only through an explicitly configured database migration process.
- Configure `DATABASE_URL` as a server-side Netlify Function secret when persistent storage is intended.
- Without `DATABASE_URL`, the application still opens and its build functionality remains available, but persistent project storage returns `PERSISTENCE_NOT_CONFIGURED`.
- Do not put database credentials in `netlify.toml`, browser assets, repository files, or build-time variables.
- Existing records owned by previous per-user identifiers are not automatically migrated into the public workspace. No database rows are deleted by this code change.
- Database-wide project quotas and revision-retention limits remain separate operational decisions; revision snapshots can accumulate until a retention policy is introduced.

## Verification

Run the repository's web checks with Node.js 22 or newer:

```sh
npm run test:web
```

The test suite covers the API contract, request validation, shared workspace behavior, Neon provider transactions, optimistic concurrency, static build output, and direct application access.
