-- Durable, tenant-scoped task state with optimistic transitions and append-only audit history.
CREATE TABLE IF NOT EXISTS jerry_tasks (
  task_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  business_id uuid,
  status text NOT NULL CHECK (status IN (
    'discovered','evaluated','planned','waiting_for_approval','authorized','queued',
    'executing','verifying','verified','completed','blocked','failed','interrupted',
    'recovery_required','cancelled','rejected'
  )),
  version integer NOT NULL CHECK (version >= 1),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 256),
  request_sha256 text NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  task_json jsonb NOT NULL CHECK (
    task_json->>'entityType' = 'task'
    AND task_json->>'id' = task_id::text
    AND task_json->>'tenantId' = tenant_id::text
    AND (task_json->>'version')::integer = version
    AND task_json->>'status' = status
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS jerry_tasks_tenant_status_updated_idx
  ON jerry_tasks (tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS jerry_tasks_tenant_goal_idx
  ON jerry_tasks (tenant_id, (task_json->>'goalId'))
  WHERE task_json->>'goalId' IS NOT NULL;

CREATE TABLE IF NOT EXISTS jerry_task_transition_audit (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL,
  task_id uuid NOT NULL,
  task_version integer NOT NULL CHECK (task_version >= 1),
  actor_id text NOT NULL,
  action text NOT NULL,
  from_status text NOT NULL,
  to_status text NOT NULL,
  occurred_at timestamptz NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, task_id, task_version),
  FOREIGN KEY (task_id) REFERENCES jerry_tasks(task_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_task_transition_audit_history_idx
  ON jerry_task_transition_audit (tenant_id, task_id, task_version DESC);

CREATE OR REPLACE FUNCTION jerry_reject_task_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry task transition audit is append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_transition_audit_immutable ON jerry_task_transition_audit;
CREATE TRIGGER jerry_task_transition_audit_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_transition_audit
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_audit_mutation();
