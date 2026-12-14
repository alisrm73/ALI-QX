-- ALI-QX Web Persistence schema v1
-- PostgreSQL migration. Apply only through an explicitly configured migration process.
-- Application authorization must always scope reads and writes by authenticated owner_id.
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
COMMIT;
