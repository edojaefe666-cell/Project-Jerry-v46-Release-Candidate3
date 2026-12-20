-- Stage 2: durable transfer intent and independently reconciled provider outcomes.
ALTER TABLE payout_destination_tokens
  ADD COLUMN IF NOT EXISTS destination_details_sha256 text
  CHECK (destination_details_sha256 IS NULL OR destination_details_sha256 ~ '^[a-f0-9]{64}$');

CREATE TABLE IF NOT EXISTS payout_transfer_attempts (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  payout_request_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider='flutterwave'),
  provider_account_ref text NOT NULL,
  provider_transfer_ref text NOT NULL,
  provider_transfer_id text,
  amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  status text NOT NULL CHECK (status IN ('prepared','submission_started','ambiguous','submitted','successful','failed','review')),
  provider_evidence_sha256 text CHECK (provider_evidence_sha256 IS NULL OR provider_evidence_sha256 ~ '^[a-f0-9]{64}$'),
  provider_message text,
  submitted_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id,payout_request_id) REFERENCES payout_requests(user_id,id),
  UNIQUE (user_id,payout_request_id),
  UNIQUE (provider,provider_account_ref,provider_transfer_ref),
  UNIQUE (provider,provider_account_ref,provider_transfer_id)
);
CREATE INDEX IF NOT EXISTS payout_transfer_attempts_owner_status_idx
  ON payout_transfer_attempts(user_id,status,created_at DESC);

CREATE OR REPLACE FUNCTION protect_payout_transfer_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id OR NEW.payout_request_id <> OLD.payout_request_id
     OR NEW.provider <> OLD.provider OR NEW.provider_account_ref <> OLD.provider_account_ref
     OR NEW.provider_transfer_ref <> OLD.provider_transfer_ref
     OR NEW.amount_minor_units <> OLD.amount_minor_units OR NEW.currency <> OLD.currency THEN
    RAISE EXCEPTION 'Payout transfer identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS payout_transfer_identity_immutable ON payout_transfer_attempts;
CREATE TRIGGER payout_transfer_identity_immutable
  BEFORE UPDATE ON payout_transfer_attempts
  FOR EACH ROW EXECUTE FUNCTION protect_payout_transfer_identity();
