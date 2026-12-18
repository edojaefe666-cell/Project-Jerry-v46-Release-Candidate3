-- Short-lived, one-time OAuth state. Raw state and nonce are never persisted.
-- PKCE verifier is encrypted using the same owner/provider/integration AAD as credentials.
CREATE TABLE IF NOT EXISTS jerry_integration_oauth_states (
  state_sha256 char(64) PRIMARY KEY,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 160),
  integration_id text NOT NULL CHECK (integration_id ~ '^[A-Za-z0-9_-]{8,128}$'),
  provider text NOT NULL CHECK (provider IN ('google_search_console', 'google_analytics')),
  redirect_uri text NOT NULL,
  requested_scopes text[] NOT NULL CHECK (cardinality(requested_scopes) BETWEEN 1 AND 10),
  nonce_sha256 char(64) NOT NULL,
  verifier_schema_version integer NOT NULL CHECK (verifier_schema_version = 1),
  verifier_algorithm text NOT NULL CHECK (verifier_algorithm = 'A256GCM'),
  verifier_key_version integer NOT NULL CHECK (verifier_key_version > 0),
  verifier_iv text NOT NULL,
  verifier_ciphertext text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (expires_at <= created_at + interval '15 minutes')
);
REVOKE ALL ON TABLE jerry_integration_oauth_states FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE jerry_integration_oauth_states TO jerry_runtime;

CREATE INDEX IF NOT EXISTS jerry_integration_oauth_states_owner_expiry_idx
  ON jerry_integration_oauth_states(owner_uid, expires_at)
  WHERE consumed_at IS NULL;
