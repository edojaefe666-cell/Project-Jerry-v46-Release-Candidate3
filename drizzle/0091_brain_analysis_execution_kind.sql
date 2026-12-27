ALTER TABLE public.jerry_task_execution_queue
  DROP CONSTRAINT IF EXISTS jerry_task_queue_execution_kind_check;

ALTER TABLE public.jerry_task_execution_queue
  ADD CONSTRAINT jerry_task_queue_execution_kind_check
  CHECK (execution_kind IN ('workspace_audit', 'income_opportunity_review', 'brain_analysis'));
