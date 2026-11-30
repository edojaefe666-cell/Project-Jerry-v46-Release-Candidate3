-- Tenant-isolated persistence for Jerry's registered specialist agents.
CREATE TABLE IF NOT EXISTS jerry_agents (
  agent_id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES jerry_owner_tenants(tenant_id) ON DELETE RESTRICT,
  agent_key text NOT NULL CHECK (length(agent_key) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('available','busy','paused','disabled')),
  agent_json jsonb NOT NULL CHECK (
    agent_json->>'entityType' = 'agent'
    AND agent_json->>'id' = agent_id::text
    AND agent_json->>'tenantId' = tenant_id::text
    AND agent_json->>'agentKey' = agent_key
    AND agent_json->>'status' = status
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, agent_id),
  UNIQUE (tenant_id, agent_key)
);
CREATE INDEX IF NOT EXISTS jerry_agents_tenant_status_updated_idx
  ON jerry_agents (tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS jerry_agents_tenant_available_idx
  ON jerry_agents (tenant_id, agent_id)
  WHERE status = 'available';
