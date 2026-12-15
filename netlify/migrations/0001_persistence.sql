-- ALI-QX Web Persistence schema v1
-- PostgreSQL migration. Apply only through an explicitly configured migration process.
-- Application handlers must set server-controlled workspace owner_id context; never accept it from clients.
BEGIN;
CREATE TABLE IF NOT EXISTS qx_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  language text NOT NULL DEFAULT 'qx',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, owner_id)
);
CREATE INDEX IF NOT EXISTS qx_projects_owner_updated_idx
  ON qx_projects (owner_id, updated_at DESC, id);
CREATE TABLE IF NOT EXISTS qx_project_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  owner_id text NOT NULL,
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 1024),
  content text NOT NULL,
  content_bytes integer GENERATED ALWAYS AS (octet_length(content)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qx_project_files_project_owner_fk
    FOREIGN KEY (project_id, owner_id) REFERENCES qx_projects (id, owner_id) ON DELETE CASCADE,
  CONSTRAINT qx_project_files_path_unique UNIQUE (project_id, path),
  CONSTRAINT qx_project_files_content_limit CHECK (octet_length(content) <= 1048576)
);
CREATE INDEX IF NOT EXISTS qx_project_files_owner_project_idx
  ON qx_project_files (owner_id, project_id);
CREATE TABLE IF NOT EXISTS qx_project_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  owner_id text NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qx_project_revisions_project_owner_fk
    FOREIGN KEY (project_id, owner_id) REFERENCES qx_projects (id, owner_id) ON DELETE CASCADE,
  CONSTRAINT qx_project_revisions_number_unique UNIQUE (project_id, revision)
);
CREATE INDEX IF NOT EXISTS qx_project_revisions_owner_project_idx
  ON qx_project_revisions (owner_id, project_id, revision DESC);

-- Create the non-login policy role when absent. If it already exists, verify it is safe.
-- Do not try to ALTER SUPERUSER/BYPASSRLS attributes: Neon restricts those changes.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qx_app') THEN
    CREATE ROLE qx_app NOLOGIN NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'qx_app'
      AND (rolsuper OR rolbypassrls OR rolcanlogin)
  ) THEN
    RAISE EXCEPTION 'qx_app must be NOLOGIN, NOSUPERUSER, and NOBYPASSRLS';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_auth_members m
    JOIN pg_roles granted_role ON granted_role.oid = m.roleid
    JOIN pg_roles member_role ON member_role.oid = m.member
    WHERE granted_role.rolname = 'neon_superuser'
      AND member_role.rolname = 'qx_app'
  ) THEN
    RAISE EXCEPTION 'qx_app must not inherit neon_superuser membership';
  END IF;
END
$$;
GRANT USAGE ON SCHEMA public TO qx_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON qx_projects, qx_project_files, qx_project_revisions TO qx_app;

-- The runtime LOGIN role must inherit the policy role, but never elevated Neon privileges.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qx_runtime' AND rolcanlogin) THEN
    RAISE EXCEPTION 'qx_runtime must exist as a LOGIN role before applying persistence migration';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'qx_runtime'
      AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'qx_runtime must be NOSUPERUSER and NOBYPASSRLS';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_auth_members m
    JOIN pg_roles granted_role ON granted_role.oid = m.roleid
    JOIN pg_roles member_role ON member_role.oid = m.member
    WHERE granted_role.rolname = 'neon_superuser'
      AND member_role.rolname = 'qx_runtime'
  ) THEN
    RAISE EXCEPTION 'qx_runtime must not inherit neon_superuser membership';
  END IF;
  EXECUTE 'GRANT qx_app TO qx_runtime';
END
$$;

ALTER TABLE qx_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE qx_projects FORCE ROW LEVEL SECURITY;
ALTER TABLE qx_project_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE qx_project_files FORCE ROW LEVEL SECURITY;
ALTER TABLE qx_project_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE qx_project_revisions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS qx_projects_owner_policy ON qx_projects;
CREATE POLICY qx_projects_owner_policy ON qx_projects
  TO qx_app
  USING (owner_id = NULLIF(current_setting('app.owner_id', true), ''))
  WITH CHECK (owner_id = NULLIF(current_setting('app.owner_id', true), ''));

DROP POLICY IF EXISTS qx_project_files_owner_policy ON qx_project_files;
CREATE POLICY qx_project_files_owner_policy ON qx_project_files
  TO qx_app
  USING (owner_id = NULLIF(current_setting('app.owner_id', true), ''))
  WITH CHECK (owner_id = NULLIF(current_setting('app.owner_id', true), ''));

DROP POLICY IF EXISTS qx_project_revisions_owner_policy ON qx_project_revisions;
CREATE POLICY qx_project_revisions_owner_policy ON qx_project_revisions
  TO qx_app
  USING (owner_id = NULLIF(current_setting('app.owner_id', true), ''))
  WITH CHECK (owner_id = NULLIF(current_setting('app.owner_id', true), ''));

COMMIT;
