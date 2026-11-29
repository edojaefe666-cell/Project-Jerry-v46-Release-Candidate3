-- Persist byte-level integrity checks for owner-submitted evidence content.
-- A matching digest proves content consistency only, never source authenticity or outcome.
CREATE TABLE IF NOT EXISTS jerry_task_execution_evidence_integrity_checks (
  integrity_check_id uuid PRIMARY KEY,
  reconciliation_id uuid NOT NULL REFERENCES jerry_task_execution_reconciliations(reconciliation_id) ON DELETE RESTRICT,
  execution_id uuid NOT NULL,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 256),
  claimed_sha256 text NOT NULL CHECK (claimed_sha256 ~ '^[a-f0-9]{64}$'),
  computed_sha256 text NOT NULL CHECK (computed_sha256 ~ '^[a-f0-9]{64}$'),
  content_bytes integer NOT NULL CHECK (content_bytes BETWEEN 1 AND 65536),
  integrity_matches boolean NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  CHECK (integrity_matches = (claimed_sha256 = computed_sha256)),
);
CREATE INDEX IF NOT EXISTS jerry_task_execution_evidence_integrity_owner_idx
  ON jerry_task_execution_evidence_integrity_checks(owner_uid, checked_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_task_execution_evidence_integrity_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry evidence integrity checks are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_evidence_integrity_immutable ON jerry_task_execution_evidence_integrity_checks;
CREATE TRIGGER jerry_task_execution_evidence_integrity_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_evidence_integrity_checks
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_evidence_integrity_mutation();

CREATE OR REPLACE FUNCTION jerry_validate_task_execution_evidence_integrity_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM jerry_task_execution_reconciliations reconciliation
    WHERE reconciliation.reconciliation_id = NEW.reconciliation_id
      AND reconciliation.execution_id = NEW.execution_id
      AND reconciliation.owner_uid = NEW.owner_uid
      AND reconciliation.evidence_sha256 = NEW.claimed_sha256
  ) THEN
    RAISE EXCEPTION 'Jerry evidence integrity check must match the owner reconciliation and claimed digest.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_evidence_integrity_owner_valid ON jerry_task_execution_evidence_integrity_checks;
CREATE TRIGGER jerry_task_execution_evidence_integrity_owner_valid
  BEFORE INSERT ON jerry_task_execution_evidence_integrity_checks
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_evidence_integrity_owner();
