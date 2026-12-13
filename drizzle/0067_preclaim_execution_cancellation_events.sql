-- A pre-claim authorization invalidation is a real cancellation event, but it
-- has no worker attempt or fencing token yet. Preserve that fact as (0,0);
-- all claimed/executing lifecycle events must retain positive values.
ALTER TABLE jerry_task_execution_events
  DROP CONSTRAINT IF EXISTS jerry_task_execution_events_attempt_number_check;
ALTER TABLE jerry_task_execution_events
  DROP CONSTRAINT IF EXISTS jerry_task_execution_events_fencing_token_check;

ALTER TABLE jerry_task_execution_events
  ADD CONSTRAINT jerry_task_execution_events_attempt_number_check
    CHECK (attempt_number >= 0),
  ADD CONSTRAINT jerry_task_execution_events_fencing_token_check
    CHECK (fencing_token >= 0),
  ADD CONSTRAINT jerry_task_execution_events_attempt_fence_pair_check
    CHECK (
      (attempt_number = 0 AND fencing_token = 0 AND event_type = 'execution_cancelled')
      OR (attempt_number >= 1 AND fencing_token >= 1)
    );
