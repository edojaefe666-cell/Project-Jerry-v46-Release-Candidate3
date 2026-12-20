-- Stage 2: durable, owner-scoped task execution request integrity and append-only transition history.
-- Admission is separately protected by the shared emergency-stop execution lease.

ALTER TABLE task_executions
  ADD COLUMN IF NOT EXISTS request_hash text;

ALTER TABLE task_executions
  ADD CONSTRAINT task_executions_request_hash_format
  CHECK (request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$');

CREATE UNIQUE INDEX IF NOT EXISTS task_executions_user_execution_unique
  ON task_executions(user_id, execution_id);

CREATE TABLE IF NOT EXISTS task_execution_events (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  execution_id text NOT NULL,
  task_id text NOT NULL,
  actor_uid text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('started', 'completed', 'interrupted')),
  from_status text,
  to_status text NOT NULL,
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT task_execution_events_owner_execution_fk
    FOREIGN KEY (user_id, execution_id)
    REFERENCES task_executions(user_id, execution_id) ON DELETE RESTRICT,
  CONSTRAINT task_execution_events_actor_nonempty CHECK (length(btrim(actor_uid)) > 0),
  CONSTRAINT task_execution_events_task_nonempty CHECK (length(btrim(task_id)) > 0)
);

CREATE INDEX IF NOT EXISTS task_execution_events_owner_execution_idx
  ON task_execution_events(user_id, execution_id, id);

-- Reassert the composite owner/execution FK even when this table was
-- provisioned by an earlier partial schema snapshot. CREATE TABLE IF NOT EXISTS
-- does not reconcile constraints on an already-existing table.
ALTER TABLE task_execution_events
  DROP CONSTRAINT IF EXISTS task_execution_events_owner_execution_fk;
ALTER TABLE task_execution_events
  ADD CONSTRAINT task_execution_events_owner_execution_fk
  FOREIGN KEY (user_id, execution_id)
  REFERENCES task_executions(user_id, execution_id) ON DELETE RESTRICT;


CREATE OR REPLACE FUNCTION reject_task_execution_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'task execution events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS task_execution_events_append_only ON task_execution_events;
CREATE TRIGGER task_execution_events_append_only
  BEFORE UPDATE OR DELETE ON task_execution_events
  FOR EACH ROW EXECUTE FUNCTION reject_task_execution_event_mutation();
