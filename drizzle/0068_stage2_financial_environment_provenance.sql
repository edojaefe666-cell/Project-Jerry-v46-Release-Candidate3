-- Preserve the environment in which each immutable financial intent was created.
-- Historical rows are deliberately unknown; no environment is inferred from current configuration.
ALTER TABLE payment_orders
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'unknown'
  CHECK (environment IN ('test','live','unknown'));

ALTER TABLE payout_requests
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'unknown'
  CHECK (environment IN ('test','live','unknown'));

ALTER TABLE payout_transfer_attempts
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'unknown'
  CHECK (environment IN ('test','live','unknown'));

CREATE OR REPLACE FUNCTION protect_financial_environment_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.environment <> OLD.environment THEN
    RAISE EXCEPTION 'Financial record environment is immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payment_orders_environment_immutable ON payment_orders;
CREATE TRIGGER payment_orders_environment_immutable
  BEFORE UPDATE ON payment_orders
  FOR EACH ROW EXECUTE FUNCTION protect_financial_environment_identity();

DROP TRIGGER IF EXISTS payout_requests_environment_immutable ON payout_requests;
CREATE TRIGGER payout_requests_environment_immutable
  BEFORE UPDATE ON payout_requests
  FOR EACH ROW EXECUTE FUNCTION protect_financial_environment_identity();

DROP TRIGGER IF EXISTS payout_transfer_attempts_environment_immutable ON payout_transfer_attempts;
CREATE TRIGGER payout_transfer_attempts_environment_immutable
  BEFORE UPDATE ON payout_transfer_attempts
  FOR EACH ROW EXECUTE FUNCTION protect_financial_environment_identity();
