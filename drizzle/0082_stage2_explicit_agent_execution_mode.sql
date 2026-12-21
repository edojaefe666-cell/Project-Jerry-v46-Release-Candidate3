-- Stage 2: allow an explicitly owner-authorized agent execution mode.
-- This only relaxes the schema enum. It does not activate, enable, or dispatch any agent.
-- Existing records remain advisory; a separate owner-approval lifecycle must control activation.
ALTER TABLE jerry_agents
  DROP CONSTRAINT IF EXISTS jerry_agents_execution_mode_check;

ALTER TABLE jerry_agents
  ADD CONSTRAINT jerry_agents_execution_mode_check
  CHECK (execution_mode IN ('advisory', 'execution'));

-- Keep the safe default for all future registrations.
ALTER TABLE jerry_agents
  ALTER COLUMN execution_mode SET DEFAULT 'advisory';

-- No UPDATE is performed: all existing agents remain paused/advisory.
