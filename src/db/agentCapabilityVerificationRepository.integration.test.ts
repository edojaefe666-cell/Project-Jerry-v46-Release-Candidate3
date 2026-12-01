import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { PostgresAgentRepository } from './agentRepository.ts';
import { PostgresAgentCapabilityVerificationRepository } from './agentCapabilityVerificationRepository.ts';
import { getTaskTenantForOwner } from './taskTenant.ts';
import { signCapabilityVerificationEvidence } from '../lib/agentCapabilityVerification.ts';
import type { Agent, ISODateTime, UUID } from '../lib/orchestration/model.ts';

const enabled = process.env.JERRY_AGENT_TEST_DATABASE === '1';
const disposable = /test|tenant/i.test(process.env.SQL_DB_NAME ?? '');

test('capability evidence is persisted, tenant-isolated and revocable', {
  skip: !enabled ? 'Set JERRY_AGENT_TEST_DATABASE=1 for disposable PostgreSQL.' :
    !disposable ? 'Requires disposable test/tenant database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const previousSecret = process.env.JERRY_CAPABILITY_VERIFIER_SECRET;
  const testSecret = 'integration-only-capability-verifier-secret-32-bytes';
  let pool: ReturnType<typeof createPool> | undefined;
  let tenantId: UUID | undefined;
  let agentId: UUID | undefined;
  try {
    process.env.JERRY_CAPABILITY_VERIFIER_SECRET = testSecret;
    pool = createPool();
    const agents = new PostgresAgentRepository(pool);
    const verifications = new PostgresAgentCapabilityVerificationRepository(pool);
    const ownerUid = 'agent-verification-' + randomUUID();
    tenantId = await getTaskTenantForOwner(ownerUid, ownerUid + '@example.invalid');
    const otherTenant = await getTaskTenantForOwner('other-' + randomUUID(), randomUUID() + '@example.invalid');
    agentId = randomUUID() as UUID;
    const actor = { kind: 'owner' as const, id: randomUUID() as UUID };
    const now = new Date().toISOString() as ISODateTime;
    const agent: Agent = {
      id: agentId, entityType: 'agent', schemaVersion: 1, createdAt: now, createdBy: actor,
      updatedAt: now, updatedBy: actor, version: 1, tenantId, businessId: null,
      correlationId: randomUUID() as UUID, causationId: null, archivedAt: null, metadata: {},
      engineId: randomUUID() as UUID, agentKey: 'verify-' + randomUUID(),
      name: 'Verification test agent', status: 'paused', capabilityTags: ['research_intelligence'],
      executionMode: 'advisory', maxConcurrentTasks: 1,
    };
    const verificationId = randomUUID() as UUID;
    const evidence = {
      tenantId, agentId, capabilityId: 'research_intelligence.01',
      verifierId: 'jerry-ci:integration-harness', verifierVersion: '1.0.0',
      testRunId: 'integration-' + randomUUID(), testSuiteDigest: 'a'.repeat(64),
      testOutputDigest: 'b'.repeat(64), outcome: 'passed' as const,
      verifiedAt: now, expiresAt: new Date(Date.now() + 60_000).toISOString() as ISODateTime,
    };
    await agents.register(agent);
    const signature = signCapabilityVerificationEvidence(evidence, testSecret);
    const saved = await verifications.record(evidence, verificationId, signature);
    assert.equal(saved.status, 'verified');
    const loaded = await verifications.latest(tenantId, agentId, evidence.capabilityId);
    assert.ok(loaded);
    assert.equal(verifications.isCurrent(loaded!, now, tenantId, agentId, evidence.capabilityId), true);
    const eligibleBeforeRevocation = await verifications.listCurrentForTenant(tenantId, now);
    assert.ok(eligibleBeforeRevocation.some(item => item.agentId === agentId && item.capabilityId === evidence.capabilityId));

    // A newer failed run must supersede the older pass. The repository must
    // never fall back to stale success when the latest evidence is a failure.
    const failedAt = new Date(Date.parse(now) + 1_000).toISOString() as ISODateTime;
    const failedEvidence = {
      ...evidence,
      testRunId: 'integration-failed-' + randomUUID(),
      outcome: 'failed' as const,
      verifiedAt: failedAt,
      expiresAt: new Date(Date.parse(failedAt) + 60_000).toISOString() as ISODateTime,
    };
    const failedId = randomUUID() as UUID;
    await verifications.record(
      failedEvidence, failedId,
      signCapabilityVerificationEvidence(failedEvidence, testSecret),
    );
    const latestFailure = await verifications.latest(tenantId, agentId, evidence.capabilityId);
    assert.ok(latestFailure);
    assert.equal(latestFailure!.id, failedId);
    assert.equal(latestFailure!.status, 'failed');
    assert.deepEqual(
      await verifications.listCurrentForTenant(tenantId, failedAt),
      [],
      'a newer failed run must suppress the older successful verification',
    );

    assert.equal(await verifications.latest(otherTenant, agentId, evidence.capabilityId), null);
    assert.deepEqual(await verifications.listCurrentForTenant(otherTenant, now), []);
    assert.equal(await verifications.revoke(otherTenant, failedId, 'wrong tenant', failedAt), false);
    assert.equal(await verifications.revoke(tenantId, failedId, 'test revocation', failedAt), true);
    const revoked = await verifications.latest(tenantId, agentId, evidence.capabilityId);
    assert.ok(revoked);
    assert.equal(verifications.isCurrent(revoked!, failedAt, tenantId, agentId, evidence.capabilityId), false);
    assert.deepEqual(await verifications.listCurrentForTenant(tenantId, now), []);
  } finally {
    if (pool && tenantId && agentId) {
      await pool.query('DELETE FROM jerry_agent_capability_verifications WHERE tenant_id=$1 AND agent_id=$2', [tenantId,agentId]);
      await pool.query('DELETE FROM jerry_agents WHERE tenant_id=$1 AND agent_id=$2', [tenantId,agentId]);
    }
    if (pool) await pool.end();
    if (previousSecret === undefined) delete process.env.JERRY_CAPABILITY_VERIFIER_SECRET;
    else process.env.JERRY_CAPABILITY_VERIFIER_SECRET = previousSecret;
  }
});
