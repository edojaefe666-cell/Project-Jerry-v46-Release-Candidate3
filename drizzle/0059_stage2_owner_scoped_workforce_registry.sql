-- Stage 2: owner-scoped, non-executable AI workforce registry and verification evidence.
-- Agents are always registered paused/advisory. This migration does not enable dispatch.

CREATE TABLE IF NOT EXISTS jerry_agents (
  agent_id text NOT NULL,
  owner_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_key text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'paused'
    CHECK (status IN ('paused', 'available', 'disabled')),
  execution_mode text NOT NULL DEFAULT 'advisory'
    CHECK (execution_mode = 'advisory'),
  capability_tags jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(capability_tags) = 'array'),
  agent_metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(agent_metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, agent_id),
  CONSTRAINT jerry_agents_owner_agent_key_unique UNIQUE (owner_id, agent_key),
  CONSTRAINT jerry_agents_id_owner_unique UNIQUE (agent_id, owner_id),
  CONSTRAINT jerry_agents_key_nonempty CHECK (length(btrim(agent_key)) > 0),
  CONSTRAINT jerry_agents_name_nonempty CHECK (length(btrim(display_name)) > 0)
);

CREATE INDEX IF NOT EXISTS jerry_agents_owner_status_idx
  ON jerry_agents(owner_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS jerry_agent_capability_verifications (
  verification_id text PRIMARY KEY,
  owner_id integer NOT NULL,
  agent_id text NOT NULL,
  capability_id text NOT NULL,
  verifier_version text NOT NULL,
  evidence_digest text NOT NULL
    CHECK (evidence_digest ~ '^[a-f0-9]{64}
  outcome text NOT NULL CHECK (outcome IN ('passed', 'failed', 'inconclusive')),
  status text NOT NULL DEFAULT 'current'
    CHECK (status IN ('current', 'revoked')),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_agent_capability_verifications_agent_owner_fk
    FOREIGN KEY (owner_id, agent_id)
    REFERENCES jerry_agents(owner_id, agent_id) ON DELETE CASCADE,
  CONSTRAINT jerry_agent_capability_verifications_expiry
    CHECK (expires_at > issued_at),
  CONSTRAINT jerry_agent_capability_verifications_revocation
    CHECK ((status = 'current' AND revoked_at IS NULL) OR
           (status = 'revoked' AND revoked_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS jerry_agent_capability_verifications_current_idx
  ON jerry_agent_capability_verifications(owner_id, agent_id, capability_id, expires_at DESC)
  WHERE status = 'current' AND outcome = 'passed';

-- Prevent duplicate evidence submissions for the same verification identity.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_agent_capability_verifications_digest_unique
  ON jerry_agent_capability_verifications(owner_id, agent_id, capability_id, evidence_digest);
),
  signature text NOT NULL CHECK (signature ~ '^[a-f0-9]{64}
  outcome text NOT NULL CHECK (outcome IN ('passed', 'failed', 'inconclusive')),
  status text NOT NULL DEFAULT 'current'
    CHECK (status IN ('current', 'revoked')),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_agent_capability_verifications_agent_owner_fk
    FOREIGN KEY (owner_id, agent_id)
    REFERENCES jerry_agents(owner_id, agent_id) ON DELETE CASCADE,
  CONSTRAINT jerry_agent_capability_verifications_expiry
    CHECK (expires_at > issued_at),
  CONSTRAINT jerry_agent_capability_verifications_revocation
    CHECK ((status = 'current' AND revoked_at IS NULL) OR
           (status = 'revoked' AND revoked_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS jerry_agent_capability_verifications_current_idx
  ON jerry_agent_capability_verifications(owner_id, agent_id, capability_id, expires_at DESC)
  WHERE status = 'current' AND outcome = 'passed';

-- Prevent duplicate evidence submissions for the same verification identity.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_agent_capability_verifications_digest_unique
  ON jerry_agent_capability_verifications(owner_id, agent_id, capability_id, evidence_digest);
),
  outcome text NOT NULL CHECK (outcome IN ('passed', 'failed', 'inconclusive')),
  status text NOT NULL DEFAULT 'current'
    CHECK (status IN ('current', 'revoked')),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_agent_capability_verifications_agent_owner_fk
    FOREIGN KEY (owner_id, agent_id)
    REFERENCES jerry_agents(owner_id, agent_id) ON DELETE CASCADE,
  CONSTRAINT jerry_agent_capability_verifications_expiry
    CHECK (expires_at > issued_at),
  CONSTRAINT jerry_agent_capability_verifications_revocation
    CHECK ((status = 'current' AND revoked_at IS NULL) OR
           (status = 'revoked' AND revoked_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS jerry_agent_capability_verifications_current_idx
  ON jerry_agent_capability_verifications(owner_id, agent_id, capability_id, expires_at DESC)
  WHERE status = 'current' AND outcome = 'passed';

-- Prevent duplicate evidence submissions for the same verification identity.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_agent_capability_verifications_digest_unique
  ON jerry_agent_capability_verifications(owner_id, agent_id, capability_id, evidence_digest);
