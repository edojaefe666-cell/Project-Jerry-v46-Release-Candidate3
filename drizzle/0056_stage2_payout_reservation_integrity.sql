-- Stage 2: owner-bound payout destinations, durable reservations and immutable audit.
CREATE TABLE IF NOT EXISTS payout_destination_tokens (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  destination_token_ref text NOT NULL CHECK (length(trim(destination_token_ref)) BETWEEN 1 AND 200),
  provider text NOT NULL CHECK (provider = 'flutterwave'),
  provider_account_ref text NOT NULL,
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','revoked')),
  verification_evidence_sha256 text CHECK (verification_evidence_sha256 IS NULL OR verification_evidence_sha256 ~ '^[a-f0-9]{64}$'),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,destination_token_ref),
  CHECK ((status = 'verified' AND verification_evidence_sha256 IS NOT NULL AND verified_at IS NOT NULL)
      OR status <> 'verified')
);
ALTER TABLE payout_requests ADD COLUMN IF NOT EXISTS request_hash text;
CREATE TABLE IF NOT EXISTS payout_request_events (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  payout_request_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('requested','owner_approved','submitted','paid','failed','cancelled','review')),
  actor_uid text NOT NULL,
  audit_reference text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id,payout_request_id) REFERENCES payout_requests(user_id,id)
);
CREATE INDEX IF NOT EXISTS payout_request_events_history_idx
  ON payout_request_events(user_id,payout_request_id,created_at DESC,id);
CREATE OR REPLACE FUNCTION protect_payout_request_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Payout request audit events are append-only'; END;
$$;
DROP TRIGGER IF EXISTS payout_request_events_immutable ON payout_request_events;
CREATE TRIGGER payout_request_events_immutable
  BEFORE UPDATE OR DELETE ON payout_request_events
  FOR EACH ROW EXECUTE FUNCTION protect_payout_request_event();
CREATE OR REPLACE FUNCTION validate_payout_reservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE payout_currency text; payout_state text; payout_amount bigint;
BEGIN
  SELECT currency,status,amount_minor_units INTO payout_currency,payout_state,payout_amount
    FROM payout_requests WHERE user_id=NEW.user_id AND id=NEW.payout_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payout request not found for reservation owner'; END IF;
  IF NEW.currency <> payout_currency OR NEW.amount_minor_units <> payout_amount THEN
    RAISE EXCEPTION 'Payout reservation must exactly match request amount and currency';
  END IF;
  IF NEW.status='reserved' AND payout_state NOT IN ('requested','owner_approved','submitted','review') THEN
    RAISE EXCEPTION 'Only an active payout request may hold a reservation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS payout_reservations_validate ON payout_reservations;
CREATE TRIGGER payout_reservations_validate
  BEFORE INSERT OR UPDATE ON payout_reservations
  FOR EACH ROW EXECUTE FUNCTION validate_payout_reservation();
CREATE OR REPLACE FUNCTION validate_payout_destination_currency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE destination_currency text; destination_status text; destination_provider text; destination_account_ref text;
BEGIN
  SELECT currency,status,provider,provider_account_ref
    INTO destination_currency,destination_status,destination_provider,destination_account_ref
    FROM payout_destination_tokens
   WHERE user_id=NEW.user_id AND destination_token_ref=NEW.destination_token_ref;
  IF NOT FOUND OR destination_status <> 'verified' OR destination_currency <> NEW.currency
     OR destination_provider <> NEW.provider OR destination_account_ref <> NEW.provider_account_ref THEN
    RAISE EXCEPTION 'Payout destination must be independently verified for the exact currency';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS payout_requests_destination_validate ON payout_requests;
CREATE TRIGGER payout_requests_destination_validate
  BEFORE INSERT OR UPDATE OF destination_token_ref,currency,user_id,provider,provider_account_ref ON payout_requests
  FOR EACH ROW EXECUTE FUNCTION validate_payout_destination_currency();
