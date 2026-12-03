import type { Pool } from 'pg';
import { createPool } from './index.ts';
import type { ActorRef, Agent, ISODateTime, UUID } from '../lib/orchestration/model.ts';

function decodeAgent(value: unknown, tenantId: UUID): Agent {
  const agent = typeof value === 'string' ? JSON.parse(value) : value;
  if (!agent || typeof agent !== 'object' ||
      (agent as Agent).entityType !== 'agent' ||
      (agent as Agent).tenantId !== tenantId ||
      typeof (agent as Agent).id !== 'string') {
    throw new Error('Persisted Jerry agent record is invalid or belongs to another tenant.');
  }
  return agent as Agent;
}

/** PostgreSQL agent registry. Every operation is explicitly tenant-scoped. */
export class PostgresAgentRepository {
  constructor(private readonly pool: Pool = createPool()) {}

  async register(agent: Agent): Promise<Agent> {
    if (agent.entityType !== 'agent' || agent.version !== 1 ||
        agent.status !== 'paused' || agent.executionMode !== 'advisory' ||
        !agent.agentKey.trim() || agent.agentKey.length > 128 ||
        !agent.name.trim() || agent.name.length > 200 ||
        !Array.isArray(agent.capabilityTags) || agent.capabilityTags.length > 100 ||
        agent.capabilityTags.some(tag => typeof tag !== 'string' || !tag.trim() || tag.length > 128) ||
        !Number.isInteger(agent.maxConcurrentTasks) || agent.maxConcurrentTasks < 1 || agent.maxConcurrentTasks > 100) {
      throw new Error('Jerry agent registration payload is invalid.');
    }
    const result = await this.pool.query(
      `INSERT INTO jerry_agents
       (agent_id,tenant_id,agent_key,status,agent_json,created_at,updated_at)
       VALUES($1,$2,$3,$4,$5::jsonb,$6,$7)
       RETURNING agent_json`,
      [agent.id, agent.tenantId, agent.agentKey, agent.status, JSON.stringify(agent), agent.createdAt, agent.updatedAt],
    );
    return decodeAgent(result.rows[0].agent_json, agent.tenantId);
  }

  async get(agentId: UUID, tenantId: UUID): Promise<Agent | null> {
    const result = await this.pool.query(
      'SELECT agent_json FROM jerry_agents WHERE agent_id=$1 AND tenant_id=$2',
      [agentId, tenantId],
    );
    return result.rows[0] ? decodeAgent(result.rows[0].agent_json, tenantId) : null;
  }

  async list(tenantId: UUID, limit = 100): Promise<Agent[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('Jerry agent list limit must be an integer between 1 and 100.');
    }
    const result = await this.pool.query(
      'SELECT agent_json FROM jerry_agents WHERE tenant_id=$1 ORDER BY updated_at DESC, created_at DESC LIMIT $2',
      [tenantId, limit],
    );
    return result.rows.map(row => decodeAgent(row.agent_json, tenantId));
  }

  async listAvailable(tenantId: UUID, limit = 100): Promise<Agent[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('Jerry available-agent list limit must be an integer between 1 and 100.');
    }
    const result = await this.pool.query(
      `SELECT agent_json FROM jerry_agents
       WHERE tenant_id=$1 AND status='available'
       ORDER BY updated_at DESC, created_at DESC LIMIT $2`,
      [tenantId, limit],
    );
    return result.rows.map(row => decodeAgent(row.agent_json, tenantId));
  }

  /** Owner-triggered transition from paused to advisory availability; never enables execution modes. */
  async activateAdvisory(
    agentId: UUID,
    tenantId: UUID,
    ownerActor: ActorRef,
    now: ISODateTime = new Date().toISOString() as ISODateTime,
  ): Promise<Agent | null> {
    if (!agentId || !tenantId || ownerActor.kind !== 'owner' || !ownerActor.id ||
        !Number.isFinite(Date.parse(now))) {
      throw new Error('A valid owner, tenant, agent and activation time are required.');
    }
    const result = await this.pool.query(
      `UPDATE jerry_agents
       SET status='available',
           agent_json=jsonb_set(
             jsonb_set(
               jsonb_set(
                 jsonb_set(agent_json, '{status}', '"available"'::jsonb),
                 '{updatedAt}', to_jsonb($4::text)
               ),
               '{updatedBy}', $5::jsonb
             ),
             '{version}', to_jsonb(COALESCE((agent_json->>'version')::integer, 0) + 1)
           ),
           updated_at=$4::timestamptz
       WHERE agent_id=$1 AND tenant_id=$2 AND status='paused'
         AND agent_json->>'executionMode'='advisory'
       RETURNING agent_json`,
      [agentId, tenantId, ownerActor.id, now, JSON.stringify(ownerActor)],
    );
    return result.rows[0] ? decodeAgent(result.rows[0].agent_json, tenantId) : null;
  }
}
