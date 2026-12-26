-- Admit only the deterministic, zero-spend income opportunity owner-review executor.
-- The worker remains fail-closed for every other execution kind.
ALTER TABLE jerry_task_execution_queue
  DROP CONSTRAINT IF EXISTS jerry_task_queue_execution_kind_check;

ALTER TABLE jerry_task_execution_queue
  ADD CONSTRAINT jerry_task_queue_execution_kind_check
  CHECK (execution_kind IN ('workspace_audit', 'income_opportunity_review'));
