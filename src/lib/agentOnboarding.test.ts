import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createOwnerRegisteredAgent } from './agentOnboarding.ts';
import type { ActorRef, ISODateTime, UUID } from './orchestration/model.ts';

const tenantId = randomUUID() as UUID;
const owner: ActorRef = { kind: 'owner', id: randomUUID() as UUID };
const engineId = randomUUID() as UUID;
const now = '2026-11-30T00:00:00.000Z' as ISODateTime;

test('owner registration creates paused advisory-only agent with unverified claims', () => {
  const agent = createOwnerRegisteredAgent({
    agentKey: 'research-helper', name: 'Research Helper', engineId,
    capabilityTags: ['research_intelligence'],
  }, tenantId, owner, now);
  assert.equal(agent.tenantId, tenantId);
  assert.equal(agent.createdBy, owner);
  assert.equal(agent.status, 'paused');
  assert.equal(agent.executionMode, 'advisory');
  assert.deepEqual(agent.capabilityTags, ['research_intelligence']);
  assert.equal(agent.version, 1);
});

test('agent onboarding rejects untrusted owner, malformed claims and unsafe limits', () => {
  const valid = { agentKey: 'research-helper', name: 'Research Helper', engineId, capabilityTags: [] };
  assert.throws(() => createOwnerRegisteredAgent(valid, tenantId, { kind: 'agent', id: owner.id }, now), /trusted owner/);
  assert.throws(() => createOwnerRegisteredAgent({ ...valid, agentKey: '../admin' }, tenantId, owner, now), /invalid/);
  assert.throws(() => createOwnerRegisteredAgent({ ...valid, capabilityTags: ['ok', 'ok'] }, tenantId, owner, now), /invalid/);
  assert.throws(() => createOwnerRegisteredAgent({ ...valid, maxConcurrentTasks: 101 }, tenantId, owner, now), /concurrency/);
});
