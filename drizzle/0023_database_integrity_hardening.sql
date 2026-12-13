-- Stage 2AZ.2: database-enforced journal account identity and wallet review ownership.
-- Journal accounts are identity records, not mutable balance containers. Their
-- identity must remain stable because posted journal lines and reversals refer
-- to them for historical interpretation.
CREATE OR REPLACE FUNCTION reject_journal_account_identity_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.account_code IS DISTINCT FROM OLD.account_code
     OR NEW.asset IS DISTINCT FROM OLD.asset THEN
    RAISE EXCEPTION 'Journal account identity is immutable; create a new account instead.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS journal_accounts_identity_immutable ON journal_accounts;
CREATE TRIGGER journal_accounts_identity_immutable
  BEFORE UPDATE OF user_id, account_code, asset ON journal_accounts
  FOR EACH ROW EXECUTE FUNCTION reject_journal_account_identity_mutation();

-- A composite reference binds reviewer UID to the same users row as user_id.
-- The existing standalone reviewed_by_uid FK is retained as an additional
-- explicit reference; this constraint closes the cross-owner identity gap.
CREATE UNIQUE INDEX IF NOT EXISTS users_id_uid_unique
  ON users(id, uid);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'wallet_journal_outbox_reviews_reviewer_owner_fk'
       AND conrelid = 'wallet_journal_outbox_reviews'::regclass
  ) THEN
    ALTER TABLE wallet_journal_outbox_reviews
      ADD CONSTRAINT wallet_journal_outbox_reviews_reviewer_owner_fk
      FOREIGN KEY (user_id, reviewed_by_uid)
      REFERENCES users(id, uid)
      NOT VALID;
  END IF;
END;
$$;

-- Validate existing acknowledgements before the migration is recorded as
-- applied. Any historical mismatch aborts the migration transaction safely.
ALTER TABLE wallet_journal_outbox_reviews
  VALIDATE CONSTRAINT wallet_journal_outbox_reviews_reviewer_owner_fk;
