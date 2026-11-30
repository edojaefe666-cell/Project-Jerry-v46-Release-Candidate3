-- Durable, owner-scoped engineering control-plane records.
-- Workspace bytes live in the existing private Neon Object Storage bucket;
-- this schema stores only object keys and integrity metadata.
CREATE TABLE IF NOT EXISTS engineering_projects (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  kind text NOT NULL CHECK (kind IN ('new', 'existing')),
  description text NOT NULL CHECK (char_length(description) BETWEEN 8 AND 2000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  workspace_prefix text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT engineering_projects_owner_id_unique UNIQUE (user_id, id),
  CONSTRAINT engineering_projects_workspace_prefix_unique UNIQUE (workspace_prefix)
);
CREATE INDEX IF NOT EXISTS engineering_projects_owner_updated_idx
  ON engineering_projects (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS engineering_work_items (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
  description text NOT NULL CHECK (char_length(description) BETWEEN 5 AND 1500),
  agent_role text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','awaiting_approval','paused','interrupted','verifying','completed','failed','blocked')),
  approval_required boolean NOT NULL DEFAULT false,
  approval_id text,
  verification text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT engineering_work_items_owner_project_fk
    FOREIGN KEY (user_id, project_id) REFERENCES engineering_projects(user_id, id) ON DELETE CASCADE,
  CONSTRAINT engineering_work_items_project_id_unique UNIQUE (project_id, id)
);
CREATE INDEX IF NOT EXISTS engineering_work_items_owner_project_created_idx
  ON engineering_work_items (user_id, project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS engineering_work_items_owner_status_idx
  ON engineering_work_items (user_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS engineering_work_dependencies (
  user_id integer NOT NULL,
  project_id text NOT NULL,
  work_item_id text NOT NULL,
  depends_on_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (work_item_id, depends_on_id),
  CHECK (work_item_id <> depends_on_id),
  FOREIGN KEY (user_id, project_id) REFERENCES engineering_projects(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, work_item_id) REFERENCES engineering_work_items(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, depends_on_id) REFERENCES engineering_work_items(project_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS engineering_work_dependencies_dependency_idx
  ON engineering_work_dependencies (project_id, depends_on_id);

CREATE TABLE IF NOT EXISTS engineering_checkpoints (
  id text PRIMARY KEY,
  user_id integer NOT NULL,
  project_id text NOT NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 3 AND 120),
  git_head text,
  manifest_json jsonb NOT NULL,
  manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[a-f0-9]{64}$'),
  total_bytes bigint NOT NULL CHECK (total_bytes >= 0 AND total_bytes <= 52428800),
  object_prefix text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, project_id) REFERENCES engineering_projects(user_id, id) ON DELETE CASCADE,
  UNIQUE (project_id, id)
);
CREATE INDEX IF NOT EXISTS engineering_checkpoints_owner_project_created_idx
  ON engineering_checkpoints (user_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS engineering_workspace_objects (
  id text PRIMARY KEY,
  user_id integer NOT NULL,
  project_id text NOT NULL,
  relative_path text NOT NULL CHECK (char_length(relative_path) BETWEEN 1 AND 1024),
  object_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size >= 0 AND byte_size <= 524288),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, project_id) REFERENCES engineering_projects(user_id, id) ON DELETE CASCADE,
  UNIQUE (project_id, relative_path)
);
CREATE INDEX IF NOT EXISTS engineering_workspace_objects_owner_project_idx
  ON engineering_workspace_objects (user_id, project_id);

CREATE TABLE IF NOT EXISTS engineering_audit (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id text,
  actor text NOT NULL,
  event text NOT NULL,
  details_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, project_id) REFERENCES engineering_projects(user_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS engineering_audit_owner_project_created_idx
  ON engineering_audit (user_id, project_id, created_at DESC);
