CREATE TABLE IF NOT EXISTS seo_publishing_vault_rotations (
  rotation_id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  from_key_version integer NOT NULL CHECK (from_key_version > 0),
  to_key_version integer NOT NULL CHECK (to_key_version > 0 AND to_key_version <> from_key_version),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  cursor_reference text,
  processed_count integer NOT NULL DEFAULT 0 CHECK (processed_count >= 0),
  verified_count integer NOT NULL DEFAULT 0 CHECK (verified_count >= 0 AND verified_count <= processed_count),
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS seo_publishing_vault_rotations_owner_status_idx
  ON seo_publishing_vault_rotations (user_id, status, updated_at);
