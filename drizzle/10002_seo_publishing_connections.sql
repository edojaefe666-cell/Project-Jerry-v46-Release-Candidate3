CREATE TABLE IF NOT EXISTS seo_publishing_oauth_states (
  state_hash text PRIMARY KEY CHECK (state_hash ~ '^[a-f0-9]{64}$'),
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_uid text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('wordpress','shopify','webflow')),
  redirect_uri text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (expires_at <= created_at + interval '10 minutes')
);
CREATE INDEX IF NOT EXISTS seo_publishing_oauth_states_owner_expiry_idx
  ON seo_publishing_oauth_states (user_id, expires_at);

CREATE TABLE IF NOT EXISTS seo_publishing_connections (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('wordpress','shopify','webflow')),
  site_identifier text NOT NULL,
  granted_scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('connected','revoked')),
  token_vault_ref text,
  token_expires_at timestamptz,
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, platform, site_identifier),
  CHECK (status <> 'connected' OR token_vault_ref IS NOT NULL),
  CHECK (status <> 'revoked' OR revoked_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS seo_publishing_connections_owner_status_idx
  ON seo_publishing_connections (user_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS seo_publishing_connection_events (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection_id text REFERENCES seo_publishing_connections(id) ON DELETE SET NULL,
  platform text NOT NULL CHECK (platform IN ('wordpress','shopify','webflow')),
  event_type text NOT NULL CHECK (event_type IN ('oauth_state_issued','oauth_state_consumed','connection_recorded','connection_revoked')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seo_publishing_connection_events_owner_created_idx
  ON seo_publishing_connection_events (user_id, created_at DESC);
