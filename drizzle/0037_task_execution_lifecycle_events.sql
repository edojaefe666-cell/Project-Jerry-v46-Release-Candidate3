-- Append-only lifecycle events separate from the immutable attempt identity rows.
-- A worker can record claim/start/outcome transitions without rewriting history.
CREATE TABLE IF NOT EXISTS jerry_task_execution_events (
  event_id uuid PRIMARY KEY,
  execution_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number >= 1),
  fencing_token bigint NOT NULL CHECK (fencing_token >= 1),
  event_type text NOT NULL CHECK (event_type IN (
    'execution_started','provider_dispatch_started','provider_confirmed',
    'execution_succeeded','execution_failed','execution_cancelled',
    'execution_interrupted','reconciliation_required'
  )),
  worker_id text NOT NULL CHECK (length(worker_id) BETWEEN 1 AND 256),
  stop_epoch bigint NOT NULL CHECK (stop_epoch >= 1),
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (execution_id, tenant_id)
    REFERENCES jerry_task_executions(execution_id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_task_execution_events_history_idx
  ON jerry_task_execution_events(tenant_id, execution_id, created_at, event_id);

CREATE OR REPLACE FUNCTION jerry_reject_task_execution_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry task execution events are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_events_immutable ON jerry_task_execution_events;
CREATE TRIGGER jerry_task_execution_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_event_mutation();
