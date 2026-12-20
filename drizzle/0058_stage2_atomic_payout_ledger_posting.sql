-- Stage 2: atomically reconcile a verified provider payout with the double-entry ledger.
ALTER TABLE payout_transfer_attempts
  ADD COLUMN IF NOT EXISTS journal_entry_id bigint
  REFERENCES journal_entries(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS payout_transfer_attempts_journal_entry_unique
  ON payout_transfer_attempts(journal_entry_id)
  WHERE journal_entry_id IS NOT NULL;

-- A payout is paid only when its provider evidence and its matching ledger debit
-- are linked to the same immutable transfer attempt.
