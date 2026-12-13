-- Owner-scoped domain verification challenges and verified property domains.
-- Challenge tokens are stored only as SHA-256 hashes by the application.
CREATE TABLE IF NOT EXISTS jerry_verified_domains (
  owner_uid text NOT NULL,
  property_id text NOT NULL,
  domain text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_uid, property_id)
);

CREATE TABLE IF NOT EXISTS jerry_domain_verification_challenges (
  challenge_id uuid PRIMARY KEY,
  owner_uid text NOT NULL,
  property_id text NOT NULL,
  domain text NOT NULL,
  record_name text NOT NULL,
  token_sha256 char(64) NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS jerry_domain_challenges_owner_expiry_idx
  ON jerry_domain_verification_challenges(owner_uid, expires_at)
  WHERE consumed_at IS NULL;
