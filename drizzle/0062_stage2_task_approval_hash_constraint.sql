-- Stage 2: enforce the task approval event hash format even when the table
-- predates the original 0061 inline constraint (for example, a reused test DB).
-- Existing malformed rows intentionally fail validation rather than being hidden.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'task_approval_events'::regclass
      AND conname = 'task_approval_events_event_hash_format'
  ) THEN
    ALTER TABLE task_approval_events
      ADD CONSTRAINT task_approval_events_event_hash_format
      CHECK (event_hash ~ '^[a-f0-9]{64}$') NOT VALID;
  END IF;
END;
$$;

ALTER TABLE task_approval_events
  VALIDATE CONSTRAINT task_approval_events_event_hash_format;
