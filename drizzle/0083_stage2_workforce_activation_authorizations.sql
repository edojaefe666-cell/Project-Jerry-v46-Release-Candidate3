-- Owner-authorized workforce execution grants. All registrations remain paused/advisory.
-- A grant is valid only for its exact agent, capability evidence set and STOP epoch.
CREATE TABLE IF NOT EXISTS jerry_workforce_activation_authorizations (
  authorization_id text PRIMARY KEY,
  owner_id integer NOT NULL,
  agent_id text NOT NULL,
  approval_id text NOT NULL,
  capability_verification_ids jsonb NOT NULL
    CHECK (jsonb_typeof(capability_verification_ids) = 'array'
      AND jsonb_array_length(capability_verification_ids) > 0),
  stop_epoch bigint NOT NULL CHECK (stop_epoch > 0),
  authorization_epoch bigint NOT NULL CHECK (authorization_epoch > 0),
  activated_by text NOT NULL,
  activated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by text,
  revoke_reason text,
  CONSTRAINT jerry_workforce_activation_agent_fk
    FOREIGN KEY (owner_id, agent_id)
    REFERENCES jerry_agents(owner_id, agent_id) ON DELETE CASCADE,
  CONSTRAINT jerry_workforce_activation_revocation_consistency CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason IS NULL) OR
    (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason IS NOT NULL)
  ),
  CONSTRAINT jerry_workforce_activation_epoch_unique
    UNIQUE (owner_id, agent_id, authorization_epoch)
);

CREATE UNIQUE INDEX IF NOT EXISTS jerry_workforce_one_active_authorization_per_agent
  ON jerry_workforce_activation_authorizations(owner_id, agent_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS jerry_workforce_activation_owner_active
  ON jerry_workforce_activation_authorizations(owner_id, activated_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS jerry_workforce_activation_events (
  event_id bigserial PRIMARY KEY,
  owner_id integer NOT NULL,
  agent_id text NOT NULL,
  authorization_id text NOT NULL,
  actor_uid text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('activated', 'revoked')),
  stop_epoch bigint NOT NULL CHECK (stop_epoch > 0),
  authorization_epoch bigint NOT NULL CHECK (authorization_epoch > 0),
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_id, agent_id)
    REFERENCES jerry_agents(owner_id, agent_id) ON DELETE CASCADE,
  FOREIGN KEY (authorization_id)
    REFERENCES jerry_workforce_activation_authorizations(authorization_id)
);

CREATE OR REPLACE FUNCTION jerry_reject_workforce_activation_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Workforce activation events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS jerry_workforce_activation_events_append_only
  ON jerry_workforce_activation_events;
CREATE TRIGGER jerry_workforce_activation_events_append_only
  BEFORE UPDATE OR DELETE ON jerry_workforce_activation_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_workforce_activation_event_mutation();
