-- Stage 2: durable, owner-attributed and append-only autonomous task approval decisions.
-- The application writes each event in the same transaction as the workspace
-- decision and idempotency response. Per-owner advisory locks serialize the hash chain.

CREATE UNIQUE INDEX IF NOT EXISTS users_id_uid_unique ON users(id, uid);

CREATE TABLE IF NOT EXISTS task_approval_events (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approval_id text NOT NULL,
  subject_id text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  actor_uid text NOT NULL CHECK (length(btrim(actor_uid)) > 0),
  command_key text NOT NULL CHECK (length(btrim(command_key)) > 0),
  occurred_at timestamptz NOT NULL,
  previous_event_hash text,
  event_hash text NOT NULL CHECK (event_hash ~ '^[a-f0-9]{64}$'),
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(details_json) = 'object'),
  CONSTRAINT task_approval_events_owner_approval_unique
    UNIQUE (user_id, approval_id),
  CONSTRAINT task_approval_events_owner_command_unique
    UNIQUE (user_id, command_key),
  CONSTRAINT task_approval_events_owner_actor_fk
    FOREIGN KEY (user_id, actor_uid) REFERENCES users(id, uid) ON DELETE RESTRICT,
  CONSTRAINT task_approval_events_previous_hash_format
    CHECK (previous_event_hash IS NULL OR previous_event_hash ~ '^[a-f0-9]{64}$')
);

CREATE INDEX IF NOT EXISTS task_approval_events_owner_order_idx
  ON task_approval_events(user_id, id);

CREATE OR REPLACE FUNCTION reject_task_approval_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'task approval events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS task_approval_events_append_only ON task_approval_events;
CREATE TRIGGER task_approval_events_append_only
  BEFORE UPDATE OR DELETE ON task_approval_events
  FOR EACH ROW EXECUTE FUNCTION reject_task_approval_event_mutation();

CREATE OR REPLACE FUNCTION enforce_task_approval_event_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users
    WHERE id = NEW.user_id AND uid = NEW.actor_uid
  ) THEN
    RAISE EXCEPTION 'task approval actor must match the owning user'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS task_approval_events_owner_guard ON task_approval_events;
CREATE TRIGGER task_approval_events_owner_guard
  BEFORE INSERT ON task_approval_events
  FOR EACH ROW EXECUTE FUNCTION enforce_task_approval_event_owner();
