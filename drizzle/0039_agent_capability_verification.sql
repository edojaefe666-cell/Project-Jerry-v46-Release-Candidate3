-- Append-only, tenant-scoped evidence for capability test results.
CREATE TABLE IF NOT EXISTS jerry_agent_capability_verifications (
  verification_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  capability_id text NOT NULL CHECK (length(capability_id) BETWEEN 3 AND 128),
  verifier_id text NOT NULL CHECK (length(verifier_id) BETWEEN 3 AND 160),
  verifier_version text NOT NULL CHECK (length(verifier_version) BETWEEN 1 AND 64),
  test_run_id text NOT NULL CHECK (length(test_run_id) BETWEEN 3 AND 160),
  test_suite_digest char(64) NOT NULL CHECK (test_suite_digest ~ '^[a-f0-9]{64}$'),
  test_output_digest char(64) NOT NULL CHECK (test_output_digest ~ '^[a-f0-9]{64}$'),
  evidence_digest char(64) NOT NULL CHECK (evidence_digest ~ '^[a-f0-9]{64}
  outcome text NOT NULL CHECK (outcome IN ('passed','failed')),
  status text NOT NULL CHECK (status IN ('verified','failed')),
  verified_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > verified_at),
  revoked_at timestamptz,
  revocation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, agent_id) REFERENCES jerry_agents(tenant_id, agent_id) ON DELETE RESTRICT,
  CHECK ((outcome = 'passed' AND status = 'verified') OR (outcome = 'failed' AND status = 'failed')),
  CHECK ((revoked_at IS NULL AND revocation_reason IS NULL) OR
         (revoked_at IS NOT NULL AND length(trim(revocation_reason)) > 0))
);
CREATE INDEX IF NOT EXISTS jerry_agent_verification_lookup_idx
  ON jerry_agent_capability_verifications (tenant_id, agent_id, capability_id, verified_at DESC);
),
  attestation_signature char(64) NOT NULL CHECK (attestation_signature ~ '^[a-f0-9]{64}
  outcome text NOT NULL CHECK (outcome IN ('passed','failed')),
  status text NOT NULL CHECK (status IN ('verified','failed')),
  verified_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > verified_at),
  revoked_at timestamptz,
  revocation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, agent_id) REFERENCES jerry_agents(tenant_id, agent_id) ON DELETE RESTRICT,
  CHECK ((outcome = 'passed' AND status = 'verified') OR (outcome = 'failed' AND status = 'failed')),
  CHECK ((revoked_at IS NULL AND revocation_reason IS NULL) OR
         (revoked_at IS NOT NULL AND length(trim(revocation_reason)) > 0))
);
CREATE INDEX IF NOT EXISTS jerry_agent_verification_lookup_idx
  ON jerry_agent_capability_verifications (tenant_id, agent_id, capability_id, verified_at DESC);
),
  outcome text NOT NULL CHECK (outcome IN ('passed','failed')),
  status text NOT NULL CHECK (status IN ('verified','failed')),
  verified_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > verified_at),
  revoked_at timestamptz,
  revocation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, agent_id) REFERENCES jerry_agents(tenant_id, agent_id) ON DELETE RESTRICT,
  CHECK ((outcome = 'passed' AND status = 'verified') OR (outcome = 'failed' AND status = 'failed')),
  CHECK ((revoked_at IS NULL AND revocation_reason IS NULL) OR
         (revoked_at IS NOT NULL AND length(trim(revocation_reason)) > 0))
);
CREATE INDEX IF NOT EXISTS jerry_agent_verification_lookup_idx
  ON jerry_agent_capability_verifications (tenant_id, agent_id, capability_id, verified_at DESC);
