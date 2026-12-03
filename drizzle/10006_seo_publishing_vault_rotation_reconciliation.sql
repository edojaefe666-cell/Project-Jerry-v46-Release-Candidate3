ALTER TABLE seo_publishing_vault_rotations
  ADD COLUMN IF NOT EXISTS expected_record_count integer NOT NULL DEFAULT 0
  CHECK (expected_record_count >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS seo_publishing_vault_rotations_one_running_owner_uidx
  ON seo_publishing_vault_rotations (user_id)
  WHERE status = 'running';
