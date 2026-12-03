CREATE TABLE IF NOT EXISTS seo_publishing_vault_rotation_events (
  id text PRIMARY KEY,
  rotation_id text NOT NULL REFERENCES seo_publishing_vault_rotations(rotation_id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN (
    'rotation_started',
    'batch_completed',
    'rotation_completed',
    'retry_eligibility_checked',
    'retry_authorized',
    'rotation_resumed',
    'reconciliation_blocked'
  )),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS seo_publishing_vault_rotation_events_owner_created_idx
  ON seo_publishing_vault_rotation_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS seo_publishing_vault_rotation_events_rotation_created_idx
  ON seo_publishing_vault_rotation_events (rotation_id, created_at DESC);

-- Append-only at the database boundary. Application roles may read/insert,
-- but cannot mutate or remove historical evidence.
CREATE OR REPLACE FUNCTION prevent_seo_vault_rotation_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'vault rotation audit events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS seo_publishing_vault_rotation_events_immutable
  ON seo_publishing_vault_rotation_events;
CREATE TRIGGER seo_publishing_vault_rotation_events_immutable
  BEFORE UPDATE OR DELETE ON seo_publishing_vault_rotation_events
  FOR EACH ROW EXECUTE FUNCTION prevent_seo_vault_rotation_event_mutation();
