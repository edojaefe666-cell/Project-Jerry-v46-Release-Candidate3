-- Encrypted, owner-scoped provider credentials and append-only lifecycle audit.
-- Plaintext OAuth tokens must never be written to these tables.
CREATE TABLE IF NOT EXISTS jerry_integration_credentials (
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 160),
  integration_id text NOT NULL CHECK (integration_id ~ '^[A-Za-z0-9_-]{8,128}$'),
  provider text NOT NULL CHECK (provider IN (
    'google_search_console', 'bing_webmaster', 'google_analytics', 'cloudflare'
  )),
  schema_version integer NOT NULL CHECK (schema_version = 1),
  algorithm text NOT NULL CHECK (algorithm = 'A256GCM'),
  key_version integer NOT NULL CHECK (key_version > 0),
  iv text NOT NULL,
  ciphertext text NOT NULL,
  granted_scopes text[] NOT NULL DEFAULT '{}',
  status text NOT NULL CHECK (status IN ('pending', 'connected', 'revoked', 'error')),
  expires_at timestamptz,
  connected_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, integration_id),
  CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS jerry_integration_credentials_owner_status_idx
  ON jerry_integration_credentials(owner_uid, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS jerry_integration_credential_audit (
  audit_id uuid PRIMARY KEY,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 160),
  integration_id text NOT NULL CHECK (integration_id ~ '^[A-Za-z0-9_-]{8,128}$'),
  provider text NOT NULL CHECK (provider IN (
    'google_search_console', 'bing_webmaster', 'google_analytics', 'cloudflare'
  )),
  event_type text NOT NULL CHECK (event_type IN (
    'credential_connected', 'credential_revoked', 'credential_read'
  )),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS jerry_integration_credential_audit_owner_time_idx
  ON jerry_integration_credential_audit(owner_uid, occurred_at DESC);
