-- Admit only the bounded zero-spend sales follow-up draft owner-review executor.
-- Draft creation persists an owner-review artifact; outbound contact remains disabled.
ALTER TABLE jerry_task_execution_queue
  DROP CONSTRAINT IF EXISTS jerry_task_queue_execution_kind_check;

ALTER TABLE jerry_task_execution_queue
  ADD CONSTRAINT jerry_task_queue_execution_kind_check
  CHECK (execution_kind IN ('workspace_audit', 'income_opportunity_review', 'brain_analysis', 'sales_follow_up_draft'));
