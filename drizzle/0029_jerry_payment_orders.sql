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


-- Enforce the valuation/source relationship in PostgreSQL as well as in the
-- application layer. A privileged application bug cannot attach an unrelated
-- quote or amount to a verified Paystack receipt.
CREATE OR REPLACE FUNCTION jerry_validate_fx_valuation_evidence()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  source_event jerry_business_financial_events%ROWTYPE;
  settlement jerry_payment_settlements%ROWTYPE;
  expected_usd_minor numeric;
BEGIN
  SELECT * INTO source_event
    FROM jerry_business_financial_events
   WHERE id=NEW.source_financial_event_id
     AND user_id=NEW.user_id
   FOR SHARE;

  IF NOT FOUND OR source_event.event_type <> 'receipt'
     OR source_event.status <> 'pending'
     OR source_event.source <> 'paystack'
     OR source_event.currency <> 'NGN'
     OR source_event.amount_minor <> NEW.source_amount_minor
     OR source_event.occurred_at < NEW.quote_observed_at
     OR source_event.occurred_at > NEW.quote_valid_until
     OR source_event.occurred_at - NEW.quote_observed_at > interval '24 hours'
     OR NEW.quote_verified_at < NEW.quote_observed_at
     OR NEW.quote_verified_at > now()
     OR NEW.quote_observed_at > now()
     OR NEW.source_evidence_reference = ''
  THEN
    RAISE EXCEPTION 'FX valuation evidence does not match an eligible pending Paystack NGN receipt.';
  END IF;

  SELECT * INTO settlement
    FROM jerry_payment_settlements
   WHERE user_id=NEW.user_id
     AND provider='paystack'
     AND provider_transaction_id=NEW.provider_transaction_id
     AND provider_reference=source_event.provider_reference
     AND currency='NGN'
     AND amount_minor=source_event.amount_minor
     AND order_id IN (
       SELECT id FROM jerry_payment_orders
        WHERE user_id=NEW.user_id AND provider='paystack'
          AND provider_reference=source_event.provider_reference
     )
   LIMIT 1
   FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FX valuation evidence has no matching verified Paystack settlement.';
  END IF;

  expected_usd_minor := floor(NEW.source_amount_minor::numeric / NEW.ngn_per_usd);
  IF expected_usd_minor < 1 OR expected_usd_minor <> NEW.usd_amount_minor THEN
    RAISE EXCEPTION 'FX valuation amount does not match conservative integer-cent conversion.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_fx_valuation_validate_source ON jerry_fx_valuation_evidence;
CREATE TRIGGER jerry_fx_valuation_validate_source
  BEFORE INSERT ON jerry_fx_valuation_evidence
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_fx_valuation_evidence();
