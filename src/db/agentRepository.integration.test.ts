import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { PostgresAgentRepository } from './agentRepository.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import type { Agent, ISODateTime, UUID } from '../lib/orchestration/model.ts';

const enabled = process.env.JERRY_AGENT_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

function makeAgent(tenantId: UUID, agentKey: string): Agent {
  const id = randomUUID() as UUID;
  const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
  const now = new Date().toISOString() as ISODateTime;
  return {
    id, entityType: 'agent', schemaVersion: 1,
    createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor,
    version: 1, tenantId, businessId: null, correlationId: randomUUID() as UUID,
    causationId: null, archivedAt: null, metadata: {},
    engineId: randomUUID() as UUID,
    agentKey, name: 'Research specialist', status: 'paused',
    capabilityTags: ['research_intelligence'], executionMode: 'advisory',
    maxConcurrentTasks: 1,
  };
}

test('PostgreSQL agent repository persists owner agents and prevents cross-tenant discovery', {
  skip: !enabled
    ? 'Set JERRY_AGENT_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : !disposable ? 'Agent repository integration requires a disposable database name containing test/tenant.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
  const pool = createPool();
  const repository = new PostgresAgentRepository(pool);
  const ownerUid = 'agent-tenant-integration-' + randomUUID();
  const tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid');
  const otherTenantId = await getTaskTenantForOwner('other-' + randomUUID(), randomUUID() + '@example.invalid');
  const agent = makeAgent(tenantId, 'research-' + randomUUID());
  const actor = agent.createdBy;
  const now = agent.updatedAt;
  try {
    const registered = await repository.register(agent);
    assert.deepEqual(registered, agent);
    assert.deepEqual(await repository.get(agent.id, tenantId), agent);
    assert.equal(await repository.get(agent.id, otherTenantId), null);
    assert.deepEqual(await repository.listAvailable(tenantId), []);
    assert.deepEqual(await repository.listAvailable(otherTenantId), []);
    const activated = await repository.activateAdvisory(agent.id, tenantId, actor, now);
    assert.ok(activated);
    assert.equal(activated!.status, 'available');
    assert.equal(activated!.executionMode, 'advisory');
    assert.equal(activated!.version, agent.version + 1);
    assert.deepEqual(await repository.listAvailable(tenantId), [activated]);
    assert.deepEqual(await repository.listAvailable(otherTenantId), []);
    assert.equal(await repository.activateAdvisory(agent.id, otherTenantId, actor, now), null);
    assert.equal(await repository.activateAdvisory(agent.id, tenantId, actor, now), null);
    await assert.rejects(repository.activateAdvisory(agent.id, tenantId, { ...actor, kind: 'system' } as never, now), /valid owner/);
    await assert.rejects(repository.register({ ...agent, status: 'available' }), /registration payload is invalid/);
    await assert.rejects(repository.register({ ...agent, executionMode: 'preauthorized' }), /registration payload is invalid/);
    await assert.rejects(repository.register(agent), /duplicate key|unique constraint/i);
    await assert.rejects(repository.listAvailable(tenantId, 0), /limit must be/i);
  } finally {
    await pool.query('DELETE FROM jerry_agents WHERE tenant_id=$1 AND agent_id=$2', [tenantId, agent.id]);
    await pool.end();
  }
});
