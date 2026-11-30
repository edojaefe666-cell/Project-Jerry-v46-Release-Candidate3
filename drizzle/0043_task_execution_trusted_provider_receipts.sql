-- Signed provider receipts are durable evidence only; they never transition or retry an execution.
CREATE TABLE IF NOT EXISTS jerry_task_execution_trusted_receipts (
  trusted_receipt_id uuid PRIMARY KEY,
  execution_id uuid NOT NULL REFERENCES jerry_task_executions(execution_id) ON DELETE RESTRICT,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 256),
  provider_name text NOT NULL CHECK (length(provider_name) BETWEEN 1 AND 128),
  key_id text NOT NULL CHECK (length(key_id) BETWEEN 1 AND 200),
  receipt_id text NOT NULL CHECK (length(receipt_id) BETWEEN 1 AND 200),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 256),
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 128),
  outcome text NOT NULL CHECK (outcome IN ('accepted','rejected','settled','not_found')),
  external_reference text CHECK (external_reference IS NULL OR length(external_reference) <= 1024),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  signed_receipt_sha256 text NOT NULL CHECK (signed_receipt_sha256 ~ '^[a-f0-9]{64}$'),
  signature_sha256 text NOT NULL CHECK (signature_sha256 ~ '^[a-f0-9]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider_name,key_id,receipt_id),
  UNIQUE(execution_id,provider_name,key_id,receipt_id),
  CHECK (expires_at > issued_at)
);
CREATE INDEX IF NOT EXISTS jerry_task_execution_trusted_receipts_owner_idx
  ON jerry_task_execution_trusted_receipts(owner_uid,recorded_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_task_execution_trusted_receipt_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry trusted provider receipt records are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_trusted_receipts_immutable ON jerry_task_execution_trusted_receipts;
CREATE TRIGGER jerry_task_execution_trusted_receipts_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_trusted_receipts
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_trusted_receipt_mutation();
CREATE OR REPLACE FUNCTION jerry_validate_task_execution_trusted_receipt_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM jerry_task_executions execution
    WHERE execution.execution_id=NEW.execution_id
      AND execution.owner_uid=NEW.owner_uid
      AND execution.action=NEW.action
      AND execution.idempotency_key=NEW.idempotency_key
      AND execution.status='reconciliation_required'
  ) THEN
    RAISE EXCEPTION 'Jerry trusted receipts must match the owner, action and idempotency key of a quarantined execution.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_trusted_receipt_owner_valid ON jerry_task_execution_trusted_receipts;
CREATE TRIGGER jerry_task_execution_trusted_receipt_owner_valid
  BEFORE INSERT ON jerry_task_execution_trusted_receipts
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_trusted_receipt_owner();
