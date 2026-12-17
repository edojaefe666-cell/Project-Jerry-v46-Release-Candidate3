-- Owner-authored review notes for immutable task execution history.
-- Notes never alter execution status or authorize retries/provider dispatch.
CREATE TABLE IF NOT EXISTS jerry_task_execution_review_notes (
  note_id uuid PRIMARY KEY,
  execution_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 256),
  disposition text NOT NULL CHECK (disposition IN ('reviewed','needs_follow_up')),
  note text NOT NULL CHECK (length(note) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (execution_id, tenant_id)
    REFERENCES jerry_task_executions(execution_id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_task_execution_review_notes_owner_idx
  ON jerry_task_execution_review_notes(owner_uid, created_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_task_execution_review_note_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry task execution review notes are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_review_notes_immutable ON jerry_task_execution_review_notes;
CREATE TRIGGER jerry_task_execution_review_notes_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_review_notes
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_review_note_mutation();
