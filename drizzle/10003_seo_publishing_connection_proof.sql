ALTER TABLE seo_publishing_oauth_states
  ADD COLUMN IF NOT EXISTS connection_recorded_at timestamptz;

ALTER TABLE seo_publishing_connections
  ADD CONSTRAINT seo_publishing_connections_granted_scopes_array_check
  CHECK (jsonb_typeof(granted_scopes) = 'array');
