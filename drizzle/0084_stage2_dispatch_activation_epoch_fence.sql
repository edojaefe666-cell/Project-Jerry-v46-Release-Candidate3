-- Bind every prepared dispatch to the exact activation grant that admitted it.
-- Historical attempts have NULL and are intentionally non-dispatchable.
ALTER TABLE jerry_workforce_dispatch_attempts
  ADD COLUMN IF NOT EXISTS activation_authorization_epoch bigint;

ALTER TABLE jerry_workforce_dispatch_attempts
  DROP CONSTRAINT IF EXISTS jerry_workforce_dispatch_activation_epoch_positive;
ALTER TABLE jerry_workforce_dispatch_attempts
  ADD CONSTRAINT jerry_workforce_dispatch_activation_epoch_positive
  CHECK (activation_authorization_epoch IS NULL OR activation_authorization_epoch > 0);

CREATE INDEX IF NOT EXISTS jerry_workforce_dispatch_activation_epoch_idx
  ON jerry_workforce_dispatch_attempts(owner_id,agent_id,activation_authorization_epoch)
  WHERE activation_authorization_epoch IS NOT NULL;
