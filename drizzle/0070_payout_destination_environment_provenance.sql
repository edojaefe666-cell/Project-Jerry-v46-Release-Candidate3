-- A verified beneficiary is specific to the provider environment in which it was fetched.
-- Historical destinations remain unknown and must be re-verified before use.
ALTER TABLE payout_destination_tokens
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'unknown'
  CHECK (environment IN ('test','live','unknown'));

CREATE OR REPLACE FUNCTION protect_payout_destination_environment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.environment <> OLD.environment THEN
    RAISE EXCEPTION 'Payout destination environment is immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payout_destination_environment_immutable ON payout_destination_tokens;
CREATE TRIGGER payout_destination_environment_immutable
  BEFORE UPDATE ON payout_destination_tokens
  FOR EACH ROW EXECUTE FUNCTION protect_payout_destination_environment();
