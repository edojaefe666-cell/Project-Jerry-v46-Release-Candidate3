-- Owner-attested reconciliation evidence. This records review outcomes only;
-- it never changes the execution ledger or authorizes a retry/provider call.
CREATE TABLE IF NOT EXISTS jerry_task_execution_reconciliations (
  reconciliation_id uuid PRIMARY KEY,
  execution_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 256),
  decision text NOT NULL CHECK (decision IN (
    'confirmed_effect','confirmed_no_effect','unresolved'
  )),
  evidence_source text NOT NULL CHECK (evidence_source IN (
    'provider_dashboard','bank_statement','blockchain_explorer',
    'recipient_confirmation','service_record','other'
  )),
  evidence_reference text NOT NULL CHECK (length(evidence_reference) BETWEEN 1 AND 1024),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  observed_at timestamptz NOT NULL,
  owner_statement text NOT NULL CHECK (length(owner_statement) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (execution_id, tenant_id)
    REFERENCES jerry_task_executions(execution_id, tenant_id) ON DELETE RESTRICT,
  UNIQUE (execution_id, evidence_sha256, decision)
);
CREATE INDEX IF NOT EXISTS jerry_task_execution_reconciliations_owner_idx
  ON jerry_task_execution_reconciliations(owner_uid, created_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_task_execution_reconciliation_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry task execution reconciliation evidence is append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_reconciliations_immutable ON jerry_task_execution_reconciliations;
CREATE TRIGGER jerry_task_execution_reconciliations_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_reconciliations
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_reconciliation_mutation();

-- Defense in depth: bind every evidence row to the immutable execution owner.
CREATE OR REPLACE FUNCTION jerry_validate_task_execution_reconciliation_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM jerry_task_executions execution
    WHERE execution.execution_id = NEW.execution_id
      AND execution.tenant_id = NEW.tenant_id
      AND execution.owner_uid = NEW.owner_uid
      AND execution.status = 'reconciliation_required'
  ) THEN
    RAISE EXCEPTION 'Jerry reconciliation evidence must belong to the execution owner while it is quarantined.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_reconciliation_owner_valid ON jerry_task_execution_reconciliations;
CREATE TRIGGER jerry_task_execution_reconciliation_owner_valid
  BEFORE INSERT ON jerry_task_execution_reconciliations
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_reconciliation_owner();
