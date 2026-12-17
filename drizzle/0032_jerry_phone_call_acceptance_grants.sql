-- Short-lived, owner/device/call-bound permits for explicit native call acceptance.
-- No call can be accepted from a stale invite, an unapproved device, or a replayed permit.
CREATE TABLE IF NOT EXISTS jerry_phone_call_acceptance_grants (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  phone_config_id text NOT NULL REFERENCES jerry_phone_service_configs(id) ON DELETE RESTRICT,
  phone_call_id text NOT NULL REFERENCES jerry_phone_calls(id) ON DELETE RESTRICT,
  provider_call_sid text NOT NULL UNIQUE,
  device_registration_id text NOT NULL REFERENCES device_registrations(id) ON DELETE RESTRICT,
  permit_sha256 text NOT NULL UNIQUE CHECK (permit_sha256 ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (consumed_at IS NULL OR consumed_at >= created_at)
);
CREATE INDEX IF NOT EXISTS jerry_phone_call_acceptance_expiry
  ON jerry_phone_call_acceptance_grants(expires_at)
  WHERE consumed_at IS NULL;

CREATE OR REPLACE FUNCTION jerry_reject_phone_call_acceptance_grant_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.phone_config_id IS DISTINCT FROM OLD.phone_config_id
     OR NEW.phone_call_id IS DISTINCT FROM OLD.phone_call_id
     OR NEW.provider_call_sid IS DISTINCT FROM OLD.provider_call_sid
     OR NEW.device_registration_id IS DISTINCT FROM OLD.device_registration_id
     OR NEW.permit_sha256 IS DISTINCT FROM OLD.permit_sha256
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR OLD.consumed_at IS NOT NULL
     OR NEW.consumed_at IS NULL
  THEN
    RAISE EXCEPTION 'Jerry call acceptance permits are immutable except for one-time consumption.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_phone_call_acceptance_grants_guard ON jerry_phone_call_acceptance_grants;
CREATE TRIGGER jerry_phone_call_acceptance_grants_guard
  BEFORE UPDATE ON jerry_phone_call_acceptance_grants
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_phone_call_acceptance_grant_mutation();
