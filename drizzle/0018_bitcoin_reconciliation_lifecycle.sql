-- Phase 2.40B reconciliation lifecycle, adapted to the current journal/outbox schema.
-- Existing financial rows are preserved; historical rows without exact proof remain NULL
-- and must be treated as verification-unavailable rather than reconstructed from floats.

ALTER TABLE ledger_transactions
  ADD COLUMN IF NOT EXISTS verified_amount_sats bigint,
  ADD COLUMN IF NOT EXISTS verified_receiving_address text,
  ADD COLUMN IF NOT EXISTS reconciliation_evidence jsonb,
  ADD COLUMN IF NOT EXISTS reconciliation_evidence_fingerprint text,
  ADD COLUMN IF NOT EXISTS reconciliation_observed_evidence_fingerprint text,
  ADD COLUMN IF NOT EXISTS reconciliation_state text,
  ADD COLUMN IF NOT EXISTS reconciliation_pending_since text;

-- Bitcoin satoshi values can exceed a 32-bit integer; keep the exact value in int8.
ALTER TABLE ledger_transactions
  ALTER COLUMN verified_amount_sats TYPE bigint
  USING verified_amount_sats::bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ledger_transactions_reconciliation_state_check'
  ) THEN
    ALTER TABLE ledger_transactions
      ADD CONSTRAINT ledger_transactions_reconciliation_state_check
      CHECK (
        reconciliation_state IS NULL OR
        reconciliation_state IN ('finalized', 'reorg_pending', 'reorged')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS ledger_transactions_reconciliation_state_idx
  ON ledger_transactions (user_id, reconciliation_state);

CREATE TABLE IF NOT EXISTS reconciliation_leases (
  lease_key text PRIMARY KEY,
  owner text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS reconciliation_leases_expires_at_idx
  ON reconciliation_leases (expires_at);
