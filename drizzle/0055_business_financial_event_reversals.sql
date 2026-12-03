-- Links independently verified refund/chargeback facts to the receipt they reverse.
-- Reversal facts remain in jerry_business_financial_events; this table records
-- the immutable relationship and prevents one reversal being applied twice.
CREATE TABLE IF NOT EXISTS jerry_business_financial_event_reversals (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  receipt_event_id text NOT NULL REFERENCES jerry_business_financial_events(id) ON DELETE RESTRICT,
  reversal_event_id text NOT NULL UNIQUE REFERENCES jerry_business_financial_events(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('paystack','flutterwave','stripe','paypal')),
  currency text NOT NULL CHECK (currency = 'USD'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_business_financial_event_reversal_unique UNIQUE (user_id,reversal_event_id),
  CONSTRAINT jerry_business_financial_event_no_self_reversal CHECK (receipt_event_id <> reversal_event_id)
);
CREATE INDEX IF NOT EXISTS jerry_business_financial_event_reversal_receipt
  ON jerry_business_financial_event_reversals(user_id,receipt_event_id);

CREATE OR REPLACE FUNCTION jerry_reject_business_financial_reversal_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry business financial reversal links are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_business_financial_event_reversals_immutable
  ON jerry_business_financial_event_reversals;
CREATE TRIGGER jerry_business_financial_event_reversals_immutable
  BEFORE UPDATE OR DELETE ON jerry_business_financial_event_reversals
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_business_financial_reversal_mutation();
