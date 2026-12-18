CREATE TABLE IF NOT EXISTS seo_publishing_token_vault_records (
  reference text PRIMARY KEY CHECK (reference ~ '^vault:[a-f0-9-]{36}$'),
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('wordpress','shopify','webflow')),
  connection_id text NOT NULL CHECK (connection_id ~ '^[-a-zA-Z0-9_]{8,128}$'),
  envelope jsonb NOT NULL CHECK (jsonb_typeof(envelope) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, platform, connection_id)
);
CREATE INDEX IF NOT EXISTS seo_publishing_token_vault_owner_lookup_idx
  ON seo_publishing_token_vault_records (user_id, reference);
