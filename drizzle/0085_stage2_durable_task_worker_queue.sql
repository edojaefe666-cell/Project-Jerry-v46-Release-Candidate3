-- Durable queue/outbox for the first bounded, read-only autonomous worker.
-- Queue intent is committed with the canonical task execution; workers never trust client state as completion evidence.

-- Reassert the composite key even in partial schema-provisioned test and recovery databases.
CREATE UNIQUE INDEX IF NOT EXISTS task_executions_user_execution_unique
  ON task_executions(user_id, execution_id);
CREATE TABLE IF NOT EXISTS jerry_task_execution_queue (
  queue_id text PRIMARY KEY,
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  execution_id text NOT NULL,
  task_id text NOT NULL,
  execution_kind text NOT NULL CHECK (execution_kind IN ('workspace_audit')),
  idempotency_key text NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','claimed','retry_wait','completed','failed','blocked','cancelled')),
  priority integer NOT NULL DEFAULT 0 CHECK (priority BETWEEN -100 AND 100),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  stop_epoch bigint NOT NULL CHECK (stop_epoch > 0),
  result_json jsonb CHECK (result_json IS NULL OR jsonb_typeof(result_json) = 'object'),
  verification_json jsonb CHECK (verification_json IS NULL OR jsonb_typeof(verification_json) = 'object'),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT jerry_task_queue_owner_execution_fk
    FOREIGN KEY (owner_id, execution_id)
    REFERENCES task_executions(user_id, execution_id) ON DELETE RESTRICT,
  CONSTRAINT jerry_task_queue_owner_queue_unique UNIQUE (owner_id, queue_id),
  CONSTRAINT jerry_task_queue_execution_unique UNIQUE (owner_id, execution_id),
  CONSTRAINT jerry_task_queue_idempotency_unique UNIQUE (owner_id, task_id, idempotency_key),
  CONSTRAINT jerry_task_queue_lease_consistency CHECK (
    (status = 'claimed' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL AND heartbeat_at IS NOT NULL) OR
    (status <> 'claimed' AND lease_owner IS NULL AND lease_expires_at IS NULL AND heartbeat_at IS NULL)
  ),
  CONSTRAINT jerry_task_queue_completion_consistency CHECK (
    (status = 'completed' AND completed_at IS NOT NULL AND result_json IS NOT NULL AND verification_json IS NOT NULL) OR
    (status <> 'completed' AND completed_at IS NULL)
  )
);

DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='jerry_task_queue_owner_execution_fk') THEN
    ALTER TABLE jerry_task_execution_queue
      ADD CONSTRAINT jerry_task_queue_owner_execution_fk
      FOREIGN KEY (owner_id,execution_id)
      REFERENCES task_executions(user_id,execution_id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS jerry_task_execution_queue_claim_idx
  ON jerry_task_execution_queue(priority DESC, available_at, created_at)
  WHERE status IN ('queued','retry_wait');

CREATE INDEX IF NOT EXISTS jerry_task_execution_queue_expired_lease_idx
  ON jerry_task_execution_queue(lease_expires_at)
  WHERE status = 'claimed';

CREATE TABLE IF NOT EXISTS jerry_task_execution_queue_events (
  event_id bigserial PRIMARY KEY,
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  queue_id text NOT NULL,
  execution_id text NOT NULL,
  actor_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'enqueued','claimed','heartbeat','lease_reclaimed','retry_scheduled',
    'blocked','failed','verified','completed','cancelled'
  )),
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_id, queue_id)
    REFERENCES jerry_task_execution_queue(owner_id, queue_id) ON DELETE RESTRICT,
  FOREIGN KEY (owner_id, execution_id)
    REFERENCES task_executions(user_id, execution_id) ON DELETE RESTRICT,
  CONSTRAINT jerry_task_queue_event_actor_nonempty CHECK (length(btrim(actor_id)) > 0)
);

DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='jerry_task_queue_events_queue_fk') THEN
    ALTER TABLE jerry_task_execution_queue_events
      ADD CONSTRAINT jerry_task_queue_events_queue_fk
      FOREIGN KEY (owner_id,queue_id)
      REFERENCES jerry_task_execution_queue(owner_id,queue_id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='jerry_task_queue_events_execution_fk') THEN
    ALTER TABLE jerry_task_execution_queue_events
      ADD CONSTRAINT jerry_task_queue_events_execution_fk
      FOREIGN KEY (owner_id,execution_id)
      REFERENCES task_executions(user_id,execution_id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS jerry_task_execution_queue_events_owner_idx
  ON jerry_task_execution_queue_events(owner_id, queue_id, event_id);

CREATE OR REPLACE FUNCTION jerry_reject_task_execution_queue_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Task execution queue events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS jerry_task_execution_queue_events_append_only
  ON jerry_task_execution_queue_events;
CREATE TRIGGER jerry_task_execution_queue_events_append_only
  BEFORE UPDATE OR DELETE ON jerry_task_execution_queue_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_queue_event_mutation();
