-- Persistent owner-scoped Paystack payment orders and settlement evidence.
-- Apply only through the authorised migration process; never at runtime.
CREATE TABLE IF NOT EXISTS jerry_payment_orders (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'paystack'),
  provider_reference text NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  purpose text NOT NULL CHECK (length(trim(purpose)) BETWEEN 5 AND 1000),
  status text NOT NULL CHECK (status IN ('created','pending','settled','expired','cancelled','failed')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  CONSTRAINT jerry_payment_order_settled_time CHECK (
    (status = 'settled' AND settled_at IS NOT NULL) OR
    (status <> 'settled' AND settled_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS jerry_payment_orders_owner_created
  ON jerry_payment_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS jerry_payment_orders_expiry
  ON jerry_payment_orders(status, expires_at);

CREATE TABLE IF NOT EXISTS jerry_payment_settlements (
  id text PRIMARY KEY,
  order_id text NOT NULL UNIQUE REFERENCES jerry_payment_orders(id) ON DELETE RESTRICT,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider = 'paystack'),
  provider_reference text NOT NULL UNIQUE,
  provider_transaction_id bigint NOT NULL UNIQUE CHECK (provider_transaction_id > 0),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  paid_at timestamptz NOT NULL,
  verified_at timestamptz NOT NULL,
  evidence_reference text NOT NULL,
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);
CREATE INDEX IF NOT EXISTS jerry_payment_settlements_owner_verified
  ON jerry_payment_settlements(user_id, verified_at DESC);

-- Immutable provider callback inbox prevents replayed callbacks from being
-- mistaken for new receipts. Payload bodies/secrets are deliberately not stored.
CREATE TABLE IF NOT EXISTS jerry_payment_webhook_inbox (
  id text PRIMARY KEY,
  provider text NOT NULL CHECK (provider = 'paystack'),
  provider_event_key text NOT NULL,
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_status text NOT NULL CHECK (processing_status IN ('received','processed','rejected')),
  rejection_code text,
  UNIQUE (provider, provider_event_key)
);
CREATE INDEX IF NOT EXISTS jerry_payment_webhook_inbox_status
  ON jerry_payment_webhook_inbox(processing_status, received_at);

CREATE OR REPLACE FUNCTION jerry_reject_payment_settlement_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry payment settlement evidence is append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_payment_settlements_immutable ON jerry_payment_settlements;
CREATE TRIGGER jerry_payment_settlements_immutable
  BEFORE UPDATE OR DELETE ON jerry_payment_settlements
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_payment_settlement_mutation();
