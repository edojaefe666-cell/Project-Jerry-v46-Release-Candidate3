-- Persist the exact approved action payload so a restarted worker never reconstructs
-- an external side effect from mutable task text or caller-supplied data.
ALTER TABLE jerry_task_executions
  ADD COLUMN IF NOT EXISTS payload_json jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'jerry_task_executions_payload_object'
      AND conrelid = 'jerry_task_executions'::regclass
  ) THEN
    ALTER TABLE jerry_task_executions
      ADD CONSTRAINT jerry_task_executions_payload_object
      CHECK (payload_json IS NULL OR jsonb_typeof(payload_json) = 'object');
  END IF;
END;
$$;

-- Older nonterminal rows created before payload persistence cannot be replayed
-- safely. Quarantine them for explicit reconciliation; never reconstruct payloads.
UPDATE jerry_task_executions
SET status = 'reconciliation_required',
    failure_code = COALESCE(failure_code, 'missing_immutable_payload'),
    lease_token_sha256 = NULL,
    lease_expires_at = NULL,
    updated_at = now()
WHERE payload_json IS NULL
  AND status IN ('admitted','claimed','executing','interrupted','reconciliation_required');

CREATE OR REPLACE FUNCTION jerry_guard_task_execution_payload()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.payload_json IS NULL OR jsonb_typeof(NEW.payload_json) <> 'object' THEN
      RAISE EXCEPTION 'Jerry task execution requires a persisted exact JSON object payload.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.payload_json IS DISTINCT FROM OLD.payload_json THEN
    RAISE EXCEPTION 'Jerry task execution payload is immutable.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_task_execution_payload_guard ON jerry_task_executions;
CREATE TRIGGER jerry_task_execution_payload_guard
  BEFORE INSERT OR UPDATE ON jerry_task_executions
  FOR EACH ROW EXECUTE FUNCTION jerry_guard_task_execution_payload();
