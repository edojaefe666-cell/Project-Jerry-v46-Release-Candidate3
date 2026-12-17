ALTER TABLE seo_publishing_oauth_states
  ADD COLUMN IF NOT EXISTS connection_recorded_at timestamptz;

DO $jerry$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'seo_publishing_connections_granted_scopes_array_check'
      AND conrelid = 'seo_publishing_connections'::regclass
  ) THEN
    ALTER TABLE seo_publishing_connections
      ADD CONSTRAINT seo_publishing_connections_granted_scopes_array_check
      CHECK (jsonb_typeof(granted_scopes) = 'array');
  END IF;
END;
$jerry$;
