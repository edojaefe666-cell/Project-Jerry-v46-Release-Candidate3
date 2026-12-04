-- Owner-bound Flutterwave V3 payment intents and immutable verified settlement evidence.
-- No provider calls, charges, webhook activation, or financial commitments are performed by this migration.
-- Runtime code must create intents from the authenticated owner UID and verify provider transactions before inserting settlements.

CREATE TABLE IF NOT EXISTS jerry_flutterwave_payment_intents (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'flutterwave'),
  tx_ref text NOT NULL UNIQUE CHECK (tx_ref ~ '^jerry_[A-Za-z0-9_-]{16,120}$'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  purpose text NOT NULL CHECK (length(trim(purpose)) BETWEEN 5 AND 1000),
  status text NOT NULL CHECK (status IN ('created','pending','settled','expired','cancelled','failed')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  CONSTRAINT jerry_flutterwave_intent_settled_time CHECK (
    (status = 'settled' AND settled_at IS NOT NULL) OR
    (status <> 'settled' AND settled_at IS NULL)
  ),
  CONSTRAINT jerry_flutterwave_intent_owner_id_unique UNIQUE (user_id,id),
  CONSTRAINT jerry_flutterwave_intent_owner_tx_ref_unique UNIQUE (user_id,tx_ref)
);

CREATE INDEX IF NOT EXISTS jerry_flutterwave_intents_owner_created
  ON jerry_flutterwave_payment_intents(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS jerry_flutterwave_intents_expiry
  ON jerry_flutterwave_payment_intents(status,expires_at);

-- A settlement can only point to an intent belonging to the same owner.
-- The unique provider transaction ID and tx_ref make replay/cross-intent
-- assignment fail closed at the database boundary.
CREATE TABLE IF NOT EXISTS jerry_flutterwave_payment_settlements (
  id text PRIMARY KEY,
  intent_id text NOT NULL,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'flutterwave'),
  tx_ref text NOT NULL UNIQUE,
  provider_transaction_id bigint NOT NULL UNIQUE CHECK (provider_transaction_id > 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  paid_at timestamptz NOT NULL,
  verified_at timestamptz NOT NULL,
  evidence_reference text NOT NULL CHECK (length(trim(evidence_reference)) BETWEEN 1 AND 500),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_flutterwave_settlement_intent_unique UNIQUE (intent_id),
  CONSTRAINT jerry_flutterwave_settlement_owner_intent_fk
    FOREIGN KEY (user_id,intent_id)
    REFERENCES jerry_flutterwave_payment_intents(user_id,id)
    ON DELETE RESTRICT,
  CONSTRAINT jerry_flutterwave_settlement_matches_intent
    FOREIGN KEY (user_id,tx_ref)
    REFERENCES jerry_flutterwave_payment_intents(user_id,tx_ref)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS jerry_flutterwave_settlements_owner_verified
  ON jerry_flutterwave_payment_settlements(user_id,verified_at DESC);

-- Store only a digest and event key, never webhook bodies, credentials, or PII.
CREATE TABLE IF NOT EXISTS jerry_flutterwave_webhook_inbox (
  id text PRIMARY KEY,
  provider text NOT NULL CHECK (provider = 'flutterwave'),
  provider_event_key text NOT NULL CHECK (length(trim(provider_event_key)) BETWEEN 1 AND 200),
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_status text NOT NULL CHECK (processing_status IN ('received','processed','rejected')),
  rejection_code text CHECK (rejection_code IS NULL OR rejection_code ~ '^[a-z0-9_]{1,80}$'),
  CONSTRAINT jerry_flutterwave_webhook_event_unique UNIQUE (provider,provider_event_key)
);
CREATE INDEX IF NOT EXISTS jerry_flutterwave_webhook_inbox_status
  ON jerry_flutterwave_webhook_inbox(processing_status,received_at);

CREATE OR REPLACE FUNCTION jerry_reject_flutterwave_settlement_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry Flutterwave settlement evidence is append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_flutterwave_settlements_immutable
  ON jerry_flutterwave_payment_settlements;
CREATE TRIGGER jerry_flutterwave_settlements_immutable
  BEFORE UPDATE OR DELETE ON jerry_flutterwave_payment_settlements
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_flutterwave_settlement_mutation();
