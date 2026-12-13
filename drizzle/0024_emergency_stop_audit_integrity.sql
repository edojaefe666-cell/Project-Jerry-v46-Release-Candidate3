-- Stage 2AZ.3: database-enforced emergency STOP transition auditing.
-- Every meaningful control-row transition advances exactly one epoch and
-- creates its audit record in the same transaction. The application must not
-- insert a second audit row.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM jerry_execution_control_audit
     GROUP BY epoch
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce unique emergency-control audit epochs: duplicate epochs already exist.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS jerry_execution_control_audit_epoch_unique
  ON jerry_execution_control_audit(epoch);

-- Do not expose audit-table mutation privileges through PUBLIC grants.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE jerry_execution_control_audit FROM PUBLIC;

CREATE OR REPLACE FUNCTION enforce_jerry_execution_control_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.stopped IS DISTINCT FROM OLD.stopped
     OR NEW.epoch IS DISTINCT FROM OLD.epoch
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.updated_by IS DISTINCT FROM OLD.updated_by
     OR NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
    IF NEW.epoch IS DISTINCT FROM OLD.epoch + 1 THEN
      RAISE EXCEPTION 'Emergency execution-control transitions must advance epoch by exactly one.';
    END IF;
    IF length(btrim(NEW.updated_by)) = 0 OR length(btrim(NEW.reason)) < 5 THEN
      RAISE EXCEPTION 'Emergency execution-control transitions require an actor and meaningful reason.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_execution_control_transition_guard ON jerry_execution_control;
CREATE TRIGGER jerry_execution_control_transition_guard
  BEFORE UPDATE ON jerry_execution_control
  FOR EACH ROW
  EXECUTE FUNCTION enforce_jerry_execution_control_transition();

-- SECURITY DEFINER is needed so a restricted runtime writer can update the
-- control row while this trigger records the audit under the function owner.
-- The fixed search_path and schema-qualified target prevent object shadowing.
CREATE OR REPLACE FUNCTION audit_jerry_execution_control_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.jerry_execution_control_audit(epoch, stopped, actor_uid, reason)
  VALUES (NEW.epoch, NEW.stopped, NEW.updated_by, NEW.reason);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION audit_jerry_execution_control_transition() FROM PUBLIC;

DROP TRIGGER IF EXISTS jerry_execution_control_transition_audit ON jerry_execution_control;
CREATE TRIGGER jerry_execution_control_transition_audit
  AFTER UPDATE ON jerry_execution_control
  FOR EACH ROW
  WHEN (
    OLD.stopped IS DISTINCT FROM NEW.stopped
    OR OLD.epoch IS DISTINCT FROM NEW.epoch
    OR OLD.reason IS DISTINCT FROM NEW.reason
    OR OLD.updated_by IS DISTINCT FROM NEW.updated_by
    OR OLD.updated_at IS DISTINCT FROM NEW.updated_at
  )
  EXECUTE FUNCTION audit_jerry_execution_control_transition();

CREATE OR REPLACE FUNCTION reject_jerry_execution_control_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Emergency execution-control audit is append-only.';
END;
$$;

DROP TRIGGER IF EXISTS jerry_execution_control_audit_immutable ON jerry_execution_control_audit;
CREATE TRIGGER jerry_execution_control_audit_immutable
  BEFORE UPDATE OR DELETE ON jerry_execution_control_audit
  FOR EACH ROW
  EXECUTE FUNCTION reject_jerry_execution_control_audit_mutation();

DROP TRIGGER IF EXISTS jerry_execution_control_audit_no_truncate ON jerry_execution_control_audit;
CREATE TRIGGER jerry_execution_control_audit_no_truncate
  BEFORE TRUNCATE ON jerry_execution_control_audit
  FOR EACH STATEMENT
  EXECUTE FUNCTION reject_jerry_execution_control_audit_mutation();
