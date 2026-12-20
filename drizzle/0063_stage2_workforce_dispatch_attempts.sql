-- Stage 2: durable owner-scoped workforce dispatch attempts and immutable lifecycle events.
-- This schema records admission intent/outcomes only. It does not enable agent execution.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_agent_capability_verifications_owner_agent_id_unique
  ON jerry_agent_capability_verifications(owner_id, agent_id, verification_id);
CREATE TABLE IF NOT EXISTS jerry_workforce_dispatch_attempts (
  id serial PRIMARY KEY,
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  attempt_id text NOT NULL,
  task_id text NOT NULL,
  execution_id text NOT NULL,
  agent_id text NOT NULL,
  capability_verification_id text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  execution_epoch bigint NOT NULL CHECK (execution_epoch > 0),
  status text NOT NULL DEFAULT 'prepared'
    CHECK (status IN ('prepared', 'dispatched', 'succeeded', 'failed', 'ambiguous', 'cancelled')),
  adapter_identity text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_workforce_dispatch_attempt_owner_id_unique UNIQUE (owner_id, attempt_id),
  CONSTRAINT jerry_workforce_dispatch_attempt_idempotency_unique UNIQUE (owner_id, task_id, idempotency_key),
  CONSTRAINT jerry_workforce_dispatch_attempt_execution_fk FOREIGN KEY (owner_id, execution_id)
    REFERENCES task_executions(user_id, execution_id) ON DELETE RESTRICT,
  CONSTRAINT jerry_workforce_dispatch_attempt_agent_fk FOREIGN KEY (owner_id, agent_id)
    REFERENCES jerry_agents(owner_id, agent_id) ON DELETE RESTRICT,
  CONSTRAINT jerry_workforce_dispatch_attempt_capability_fk
    FOREIGN KEY (owner_id, agent_id, capability_verification_id)
    REFERENCES jerry_agent_capability_verifications(owner_id, agent_id, verification_id) ON DELETE RESTRICT,
  CONSTRAINT jerry_workforce_dispatch_attempt_task_nonempty CHECK (length(btrim(task_id)) > 0),
  CONSTRAINT jerry_workforce_dispatch_attempt_key_nonempty CHECK (length(btrim(idempotency_key)) > 0)
);
CREATE INDEX IF NOT EXISTS jerry_workforce_dispatch_attempt_owner_status_idx
  ON jerry_workforce_dispatch_attempts(owner_id, status, updated_at DESC);
CREATE TABLE IF NOT EXISTS jerry_workforce_dispatch_events (
  id serial PRIMARY KEY,
  owner_id integer NOT NULL,
  attempt_id text NOT NULL,
  actor_uid text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'prepared', 'dispatch_started', 'dispatch_succeeded', 'dispatch_failed',
    'dispatch_ambiguous', 'dispatch_cancelled', 'ambiguous_reconciled'
  )),
  from_status text,
  to_status text NOT NULL CHECK (to_status IN (
    'prepared', 'dispatched', 'succeeded', 'failed', 'ambiguous', 'cancelled'
  )),
  execution_epoch bigint NOT NULL CHECK (execution_epoch > 0),
  evidence_reference text,
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_workforce_dispatch_events_attempt_fk FOREIGN KEY (owner_id, attempt_id)
    REFERENCES jerry_workforce_dispatch_attempts(owner_id, attempt_id) ON DELETE RESTRICT,
  CONSTRAINT jerry_workforce_dispatch_events_owner_actor_fk FOREIGN KEY (owner_id, actor_uid)
    REFERENCES users(id, uid) ON DELETE RESTRICT,
  CONSTRAINT jerry_workforce_dispatch_events_evidence_nonempty
    CHECK (evidence_reference IS NULL OR length(btrim(evidence_reference)) > 0)
);
CREATE INDEX IF NOT EXISTS jerry_workforce_dispatch_events_attempt_idx
  ON jerry_workforce_dispatch_events(owner_id, attempt_id, id);
CREATE OR REPLACE FUNCTION reject_workforce_dispatch_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'workforce dispatch events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_workforce_dispatch_events_append_only ON jerry_workforce_dispatch_events;
CREATE TRIGGER jerry_workforce_dispatch_events_append_only
  BEFORE UPDATE OR DELETE ON jerry_workforce_dispatch_events
  FOR EACH ROW EXECUTE FUNCTION reject_workforce_dispatch_event_mutation();
