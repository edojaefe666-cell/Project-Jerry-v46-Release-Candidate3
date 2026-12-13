-- Tenant-scoped prerequisite edges for the durable task registry.
-- The composite unique index is already created by migration 0035 and is sufficient
-- for the tenant-scoped foreign keys below. Do not recreate it as a constraint.

CREATE TABLE IF NOT EXISTS jerry_task_dependencies (
  tenant_id uuid NOT NULL,
  task_id uuid NOT NULL,
  depends_on_task_id uuid NOT NULL,
  dependency_type text NOT NULL DEFAULT 'finish_to_start'
    CHECK (dependency_type IN ('finish_to_start','start_to_start','finish_to_finish','approval_required','evidence_required')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, task_id, depends_on_task_id),
  CHECK (task_id <> depends_on_task_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES jerry_tasks(tenant_id, task_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, depends_on_task_id) REFERENCES jerry_tasks(tenant_id, task_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_task_dependencies_prerequisite_idx
  ON jerry_task_dependencies (tenant_id, depends_on_task_id);
