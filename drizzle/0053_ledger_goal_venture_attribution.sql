-- Owner-scoped attribution for independently verified Bitcoin business-revenue settlements.
-- Goal and venture IDs refer to the authenticated owner's workspace JSON and are
-- validated by the application under the same owner lock before assignment.
ALTER TABLE ledger_transactions
  ADD COLUMN IF NOT EXISTS goal_id text,
  ADD COLUMN IF NOT EXISTS venture_id text;

ALTER TABLE ledger_transactions
  ADD CONSTRAINT ledger_transactions_business_revenue_attribution_check
  CHECK (
    (goal_id IS NULL AND venture_id IS NULL)
    OR (
      (goal_id IS NOT NULL OR venture_id IS NOT NULL)
      AND tx_type = 'business_revenue'
      AND asset = 'BTC'
      AND network = 'Bitcoin Mainnet'
      AND status = 'confirmed'
      AND is_verified_on_chain = true
      AND usd_value IS NOT NULL
      AND usd_value > 0
      AND usd_value < 'Infinity'::double precision
    )
  );

CREATE INDEX IF NOT EXISTS ledger_transactions_owner_goal_revenue_idx
  ON ledger_transactions (user_id, goal_id, timestamp DESC)
  WHERE goal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ledger_transactions_owner_venture_revenue_idx
  ON ledger_transactions (user_id, venture_id, timestamp DESC)
  WHERE venture_id IS NOT NULL;

-- Append-only owner audit trail for manual attribution and reassignment.
CREATE TABLE IF NOT EXISTS ledger_transaction_attribution_audit (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  tx_ref text NOT NULL,
  previous_goal_id text,
  previous_venture_id text,
  goal_id text,
  venture_id text,
  journal_entry_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('attributed','reassigned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (goal_id IS NOT NULL OR venture_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ledger_transaction_attribution_audit_owner_tx_idx
  ON ledger_transaction_attribution_audit (user_id, tx_ref, created_at DESC, id DESC);
