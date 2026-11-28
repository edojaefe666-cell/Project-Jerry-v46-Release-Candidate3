-- Owner-scoped append-only accounting facts for Jerry's business development fund.
-- Only trusted server-side provider/bank reconciliation code may insert verified events.
CREATE TABLE IF NOT EXISTS jerry_business_financial_events (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'receipt','refund','chargeback','provider_fee','bank_fee',
    'operating_expense','tax_obligation','protected_reserve','commitment'
  )),
  status text NOT NULL CHECK (status IN ('pending','verified','reversed')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  usd_amount_minor bigint CHECK (usd_amount_minor IS NULL OR usd_amount_minor > 0),
  fx_rate numeric(24,12),
  occurred_at timestamptz NOT NULL,
  verified_at timestamptz,
  source text NOT NULL CHECK (source IN ('paystack','flutterwave','stripe','paypal','bank_statement','manual_owner_verified')),
  provider_reference text NOT NULL,
  evidence_reference text NOT NULL,
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  idempotency_key text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_business_financial_verified_evidence CHECK (
    status <> 'verified' OR (verified_at IS NOT NULL AND usd_amount_minor IS NOT NULL
      AND evidence_reference <> '' AND provider_reference <> '')
  ),
  CONSTRAINT jerry_business_financial_owner_idempotency_unique UNIQUE (user_id,idempotency_key),
  CONSTRAINT jerry_business_financial_owner_provider_ref_unique UNIQUE (user_id,source,provider_reference)
);
CREATE INDEX IF NOT EXISTS jerry_business_financial_owner_status_date
  ON jerry_business_financial_events(user_id,status,occurred_at DESC);
CREATE INDEX IF NOT EXISTS jerry_business_financial_owner_type_date
  ON jerry_business_financial_events(user_id,event_type,occurred_at DESC);

-- Corrections are new events; verified accounting evidence is never overwritten.
CREATE OR REPLACE FUNCTION jerry_reject_business_financial_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry business financial events are append-only; record a correcting event instead.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_business_financial_events_immutable ON jerry_business_financial_events;
CREATE TRIGGER jerry_business_financial_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_business_financial_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_business_financial_event_mutation();


-- Immutable, owner-scoped FX evidence linking a pending NGN receipt to a
-- conservatively valued USD ledger fact. This does not change the original
-- provider receipt or create financial execution authority.
CREATE TABLE IF NOT EXISTS jerry_fx_valuation_evidence (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_financial_event_id text NOT NULL REFERENCES jerry_business_financial_events(id) ON DELETE RESTRICT,
  provider_transaction_id bigint NOT NULL CHECK (provider_transaction_id > 0),
  quote_id text NOT NULL CHECK (length(trim(quote_id)) BETWEEN 1 AND 120),
  quote_digest text NOT NULL CHECK (quote_digest ~ '^[a-f0-9]{64}$'),
  source text NOT NULL CHECK (source IN ('official_bank_rate','licensed_fx_provider','owner_verified_bank_statement')),
  ngn_per_usd numeric(24,12) NOT NULL CHECK (ngn_per_usd > 0),
  quote_observed_at timestamptz NOT NULL,
  quote_valid_until timestamptz NOT NULL,
  quote_verified_at timestamptz NOT NULL,
  source_evidence_reference text NOT NULL,
  source_evidence_sha256 text NOT NULL CHECK (source_evidence_sha256 ~ '^[a-f0-9]{64}$'),
  source_amount_minor bigint NOT NULL CHECK (source_amount_minor > 0),
  usd_amount_minor bigint NOT NULL CHECK (usd_amount_minor > 0),
  rounding text NOT NULL CHECK (rounding = 'down_to_nearest_usd_cent'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_fx_valuation_quote_window CHECK (
    quote_observed_at <= quote_valid_until AND quote_verified_at >= quote_observed_at
  ),
  CONSTRAINT jerry_fx_valuation_source_unique UNIQUE (source_financial_event_id),
  CONSTRAINT jerry_fx_valuation_owner_quote_unique UNIQUE (user_id,source_financial_event_id,quote_id)
);
CREATE INDEX IF NOT EXISTS jerry_fx_valuation_owner_created
  ON jerry_fx_valuation_evidence(user_id,created_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_fx_valuation_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry FX valuation evidence is append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_fx_valuation_evidence_immutable ON jerry_fx_valuation_evidence;
CREATE TRIGGER jerry_fx_valuation_evidence_immutable
  BEFORE UPDATE OR DELETE ON jerry_fx_valuation_evidence
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_fx_valuation_mutation();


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
