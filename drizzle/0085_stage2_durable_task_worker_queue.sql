-- Durable queue/outbox for the first bounded, read-only autonomous worker.
-- Queue intent is committed with the canonical task execution; workers never trust client state as completion evidence.
CREATE TABLE IF NOT EXISTS jerry_task_execution_queue (
  queue_id text PRIMARY KEY,
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  execution_id text NOT NULL REFERENCES task_executions(execution_id) ON DELETE RESTRICT,
  task_id text NOT NULL,
  execution_kind text NOT NULL CONSTRAINT jerry_task_queue_execution_kind_check CHECK (execution_kind IN ('workspace_audit')),
  idempotency_key text NOT NULL,
  request_hash text NOT NULL CONSTRAINT jerry_task_queue_request_hash_check CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'queued' CONSTRAINT jerry_task_queue_status_check
    CHECK (status IN ('queued','claimed','retry_wait','completed','failed','blocked','cancelled')),
  priority integer NOT NULL DEFAULT 0 CONSTRAINT jerry_task_queue_priority_check CHECK (priority BETWEEN -100 AND 100),
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  stop_epoch bigint NOT NULL CONSTRAINT jerry_task_queue_stop_epoch_check CHECK (stop_epoch > 0),
  result_json jsonb CONSTRAINT jerry_task_queue_result_json_check CHECK (result_json IS NULL OR jsonb_typeof(result_json) = 'object'),
  verification_json jsonb CONSTRAINT jerry_task_queue_verification_json_check CHECK (verification_json IS NULL OR jsonb_typeof(verification_json) = 'object'),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT jerry_task_queue_attempts_check CHECK (attempt_count >= 0 AND max_attempts BETWEEN 1 AND 10),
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

CREATE INDEX IF NOT EXISTS jerry_task_execution_queue_claim_idx
  ON jerry_task_execution_queue(priority DESC, available_at, created_at)
  WHERE status IN ('queued','retry_wait');

CREATE INDEX IF NOT EXISTS jerry_task_execution_queue_expired_lease_idx
  ON jerry_task_execution_queue(lease_expires_at)
  WHERE status = 'claimed';

CREATE TABLE IF NOT EXISTS jerry_task_execution_queue_events (
  event_id bigserial PRIMARY KEY,
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  queue_id text NOT NULL REFERENCES jerry_task_execution_queue(queue_id) ON DELETE RESTRICT,
  execution_id text NOT NULL REFERENCES task_executions(execution_id) ON DELETE RESTRICT,
  actor_id text NOT NULL,
  event_type text NOT NULL CONSTRAINT jerry_task_queue_event_type_check CHECK (event_type IN (
    'enqueued','claimed','heartbeat','lease_reclaimed','retry_scheduled',
    'blocked','failed','verified','completed','cancelled'
  )),
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb CONSTRAINT jerry_task_queue_event_details_json_check CHECK (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_task_queue_event_actor_nonempty CHECK (length(btrim(actor_id)) > 0)
);

CREATE INDEX IF NOT EXISTS jerry_task_execution_queue_events_owner_idx
  ON jerry_task_execution_queue_events(owner_id, queue_id, event_id);

-- Simple globally unique foreign keys keep Drizzle schema push order-independent.
-- These triggers enforce the composite owner binding at the database boundary.
CREATE OR REPLACE FUNCTION jerry_validate_task_execution_queue_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actual_owner integer;
BEGIN
  SELECT user_id INTO actual_owner FROM task_executions WHERE execution_id=NEW.execution_id;
  IF actual_owner IS NULL OR actual_owner <> NEW.owner_id THEN
    RAISE EXCEPTION 'Task execution queue owner does not match canonical execution owner';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_task_execution_queue_owner_guard ON jerry_task_execution_queue;
CREATE TRIGGER jerry_task_execution_queue_owner_guard
  BEFORE INSERT OR UPDATE OF owner_id,execution_id ON jerry_task_execution_queue
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_queue_owner();

CREATE OR REPLACE FUNCTION jerry_validate_task_execution_queue_event_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE queue_owner integer; queue_execution text; execution_owner integer;
BEGIN
  SELECT owner_id,execution_id INTO queue_owner,queue_execution
    FROM jerry_task_execution_queue WHERE queue_id=NEW.queue_id;
  SELECT user_id INTO execution_owner
    FROM task_executions WHERE execution_id=NEW.execution_id;
  IF queue_owner IS NULL OR queue_owner <> NEW.owner_id OR queue_execution <> NEW.execution_id
     OR execution_owner IS NULL OR execution_owner <> NEW.owner_id THEN
    RAISE EXCEPTION 'Task queue event owner does not match canonical queue and execution owners';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_task_execution_queue_event_owner_guard ON jerry_task_execution_queue_events;
CREATE TRIGGER jerry_task_execution_queue_event_owner_guard
  BEFORE INSERT OR UPDATE OF owner_id,queue_id,execution_id ON jerry_task_execution_queue_events
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_queue_event_owner();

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
