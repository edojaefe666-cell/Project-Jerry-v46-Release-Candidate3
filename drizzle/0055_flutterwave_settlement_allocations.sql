-- Stage 2: transaction-level allocations from independently retrieved Flutterwave v3 settlements.
-- A settlement may batch many charges; never apply its aggregate net to one payment order.
ALTER TABLE payment_orders
  ADD CONSTRAINT payment_orders_user_id_id_currency_unique UNIQUE (user_id, id, currency);

CREATE TABLE IF NOT EXISTS payment_settlement_allocations (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  payment_order_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider = 'flutterwave'),
  provider_account_ref text NOT NULL,
  provider_account_id text NOT NULL,
  provider_settlement_ref text NOT NULL,
  provider_transaction_ref text NOT NULL,
  provider_transaction_id text NOT NULL,
  provider_settlement_status text NOT NULL CHECK (provider_settlement_status = 'completed'),
  gross_minor_units bigint NOT NULL CHECK (gross_minor_units > 0),
  app_fee_minor_units bigint NOT NULL DEFAULT 0 CHECK (app_fee_minor_units >= 0),
  merchant_fee_minor_units bigint NOT NULL DEFAULT 0 CHECK (merchant_fee_minor_units >= 0),
  stamp_duty_minor_units bigint NOT NULL DEFAULT 0 CHECK (stamp_duty_minor_units >= 0),
  chargeback_minor_units bigint NOT NULL DEFAULT 0 CHECK (chargeback_minor_units >= 0),
  refund_minor_units bigint NOT NULL DEFAULT 0 CHECK (refund_minor_units >= 0),
  fee_minor_units bigint NOT NULL CHECK (fee_minor_units >= 0),
  net_minor_units bigint NOT NULL CHECK (net_minor_units > 0),
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  independently_verified_at timestamptz NOT NULL,
  journal_entry_id bigint,
  status text NOT NULL DEFAULT 'verified' CHECK (status IN ('verified','ledger_posted','review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id,payment_order_id,currency)
    REFERENCES payment_orders(user_id,id,currency),
  FOREIGN KEY (user_id,journal_entry_id)
    REFERENCES journal_entries(user_id,id),
  CHECK (fee_minor_units = app_fee_minor_units + merchant_fee_minor_units + stamp_duty_minor_units),
  CHECK (gross_minor_units = fee_minor_units + chargeback_minor_units + refund_minor_units + net_minor_units),
  UNIQUE (provider,provider_account_ref,provider_settlement_ref,provider_transaction_ref),
  UNIQUE (user_id,payment_order_id),
  UNIQUE (user_id,journal_entry_id)
);
CREATE INDEX IF NOT EXISTS payment_settlement_allocations_owner_status_idx
  ON payment_settlement_allocations(user_id,currency,status,created_at DESC);

-- Evidence identity and monetary facts cannot be rewritten after ingestion.
CREATE OR REPLACE FUNCTION protect_payment_settlement_allocation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Settlement evidence cannot be deleted.';
  END IF;
  IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR
     NEW.payment_order_id <> OLD.payment_order_id OR NEW.provider <> OLD.provider OR
     NEW.provider_account_ref <> OLD.provider_account_ref OR
     NEW.provider_account_id <> OLD.provider_account_id OR
     NEW.provider_settlement_ref <> OLD.provider_settlement_ref OR
     NEW.provider_transaction_ref <> OLD.provider_transaction_ref OR
     NEW.provider_transaction_id <> OLD.provider_transaction_id OR
     NEW.provider_settlement_status <> OLD.provider_settlement_status OR
     NEW.gross_minor_units <> OLD.gross_minor_units OR
     NEW.app_fee_minor_units <> OLD.app_fee_minor_units OR
     NEW.merchant_fee_minor_units <> OLD.merchant_fee_minor_units OR
     NEW.stamp_duty_minor_units <> OLD.stamp_duty_minor_units OR
     NEW.chargeback_minor_units <> OLD.chargeback_minor_units OR
     NEW.refund_minor_units <> OLD.refund_minor_units OR
     NEW.fee_minor_units <> OLD.fee_minor_units OR
     NEW.net_minor_units <> OLD.net_minor_units OR
     NEW.currency <> OLD.currency OR NEW.evidence_sha256 <> OLD.evidence_sha256 OR
     NEW.independently_verified_at <> OLD.independently_verified_at OR
     NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Settlement evidence facts are immutable.';
  END IF;
  IF NOT (OLD.status = 'verified' AND NEW.status IN ('verified','ledger_posted','review')
       OR OLD.status = 'ledger_posted' AND NEW.status = 'ledger_posted'
       OR OLD.status = 'review' AND NEW.status = 'review') THEN
    RAISE EXCEPTION 'Invalid settlement allocation state transition.';
  END IF;
  IF OLD.journal_entry_id IS NOT NULL AND NEW.journal_entry_id IS DISTINCT FROM OLD.journal_entry_id THEN
    RAISE EXCEPTION 'Settlement journal reference is immutable once assigned.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS payment_settlement_allocations_immutable ON payment_settlement_allocations;
CREATE TRIGGER payment_settlement_allocations_immutable
  BEFORE UPDATE OR DELETE ON payment_settlement_allocations
  FOR EACH ROW EXECUTE FUNCTION protect_payment_settlement_allocation();
