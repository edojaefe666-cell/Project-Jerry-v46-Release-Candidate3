-- Owner first-device recovery. This migration is intentionally not applied by this change.
-- Emergency STOP is read-only from this feature; no execution-control columns are touched.

CREATE TABLE IF NOT EXISTS jerry_owner_recovery_credentials (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  algorithm text NOT NULL CHECK (algorithm = 'sha256-v1'),
  salt_base64url text NOT NULL CHECK (salt_base64url ~ '^[A-Za-z0-9_-]{43}$'),
  verifier_base64url text NOT NULL CHECK (verifier_base64url ~ '^[A-Za-z0-9_-]{43}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  revoked_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (NOT (consumed_at IS NOT NULL AND revoked_at IS NOT NULL))
);

-- Only one usable credential may exist for an owner at a time.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_owner_recovery_one_usable_credential
  ON jerry_owner_recovery_credentials(user_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS jerry_owner_recovery_challenges (
  id uuid PRIMARY KEY,
  credential_id uuid NOT NULL REFERENCES jerry_owner_recovery_credentials(id),
  user_id integer NOT NULL REFERENCES users(id),
  request_id uuid NOT NULL,
  device_id text NOT NULL CHECK (device_id ~ '^[A-Za-z0-9_-]{16,128}$'),
  device_name text NOT NULL CHECK (length(btrim(device_name)) BETWEEN 1 AND 80),
  platform text NOT NULL CHECK (platform IN ('android','web','ios','other')),
  exchange_public_key jsonb NOT NULL,
  signing_public_key jsonb NOT NULL,
  signing_key_thumbprint text NOT NULL CHECK (signing_key_thumbprint ~ '^[A-Za-z0-9_-]{43}$'),
  nonce text NOT NULL CHECK (nonce ~ '^[A-Za-z0-9_-]{43}$'),
  purpose text NOT NULL CHECK (purpose = 'owner-first-device-bootstrap-v1'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);

CREATE INDEX IF NOT EXISTS jerry_owner_recovery_challenges_expiry
  ON jerry_owner_recovery_challenges(expires_at);

CREATE TABLE IF NOT EXISTS jerry_owner_recovery_audit (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  event_type text NOT NULL CHECK (event_type IN (
    'credential_provisioned',
    'challenge_issued',
    'bootstrap_succeeded',
    'bootstrap_rejected',
    'credential_revoked'
  )),
  credential_id uuid,
  challenge_id uuid,
  request_id uuid,
  device_registration_id text,
  signing_key_thumbprint text,
  outcome text NOT NULL CHECK (outcome IN ('success','rejected')),
  failure_category text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jerry_owner_recovery_audit_owner_created
  ON jerry_owner_recovery_audit(user_id, created_at DESC);

-- Recovery audit is append-only for ordinary application roles.
CREATE OR REPLACE FUNCTION jerry_recovery_audit_reject_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'owner recovery audit is append-only';
END;
$$;

DROP TRIGGER IF EXISTS jerry_owner_recovery_audit_immutable
  ON jerry_owner_recovery_audit;
CREATE TRIGGER jerry_owner_recovery_audit_immutable
  BEFORE UPDATE OR DELETE ON jerry_owner_recovery_audit
  FOR EACH ROW EXECUTE FUNCTION jerry_recovery_audit_reject_mutation();

-- Challenge contents are immutable; the only permitted transition is one-time
-- consumed_at: NULL -> timestamp. This keeps the signed payload stable.
CREATE OR REPLACE FUNCTION jerry_recovery_challenge_guard_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'owner recovery challenges cannot be deleted';
  END IF;
  IF (to_jsonb(NEW) - 'consumed_at') IS DISTINCT FROM (to_jsonb(OLD) - 'consumed_at')
     OR OLD.consumed_at IS NOT NULL
     OR NEW.consumed_at IS NULL THEN
    RAISE EXCEPTION 'owner recovery challenge is immutable except for one-time consumption';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_owner_recovery_challenge_immutable
  ON jerry_owner_recovery_challenges;
CREATE TRIGGER jerry_owner_recovery_challenge_immutable
  BEFORE UPDATE OR DELETE ON jerry_owner_recovery_challenges
  FOR EACH ROW EXECUTE FUNCTION jerry_recovery_challenge_guard_mutation();
