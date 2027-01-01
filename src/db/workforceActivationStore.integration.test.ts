import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { createSharedApproval, decideSharedApproval } from './approvalStore.ts';
import { readSharedExecutionControl } from './executionControl.ts';
import { recordOwnerCapabilityVerification, registerOwnerScopedAgent } from './workforceRegistryStore.ts';
import { activateOwnerWorkforceAgent, revokeOwnerWorkforceAgent } from './workforceActivationStore.ts';

const enabled = process.env.JERRY_WORKFORCE_DISPATCH_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const SECRET = 'stage2-workforce-activation-integration-secret-32-bytes';

test('owner workforce activation is one-time, exact-scope, concurrent-safe and immediately revocable', {
  skip: !enabled ? 'Set JERRY_WORKFORCE_DISPATCH_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `activation-owner-${suffix}`;
  const otherUid = `activation-other-${suffix}`;
  const agentId = `activation-agent-${suffix}`;
  const verificationId = `activation-verification-${suffix}`;
  const expiredVerificationId = `activation-expired-${suffix}`;
  const control = await readSharedExecutionControl();
  assert.equal(control.stopped, false, 'Shared STOP must be released for this integration test.');

  try {
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)', [ownerUid,`${suffix}@activation.invalid`]);
    await pool.query('INSERT INTO users(uid,email) VALUES($1,$2)', [otherUid,`other-${suffix}@activation.invalid`]);
    await registerOwnerScopedAgent(pool, ownerUid, {
      agentId, agentKey: `activation-key-${suffix}`,
      displayName: 'Inert activation integration fixture',
      capabilityTags: ['test.capability'],
    });
    const now = new Date();
    await recordOwnerCapabilityVerification(pool, ownerUid, {
      verificationId, agentId, capabilityId: 'test.capability',
      verifierVersion: 'integration-v1', evidenceDigest: 'a'.repeat(64),
      outcome: 'passed', issuedAt: new Date(now.getTime()-60_000),
      expiresAt: new Date(now.getTime()+60*60_000),
    }, SECRET);
    await recordOwnerCapabilityVerification(pool, ownerUid, {
      verificationId: expiredVerificationId, agentId, capabilityId: 'test.expired',
      verifierVersion: 'integration-v1', evidenceDigest: 'b'.repeat(64),
      outcome: 'passed', issuedAt: new Date(now.getTime()-120_000),
      expiresAt: new Date(now.getTime()-60_000),
    }, SECRET);

    const exactScope = {
      operation: 'agent_activation', agentId,
      capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
    };
    const wrongScope = await createSharedApproval({
      action: 'high_impact_change', summary: 'Wrong agent activation scope',
      ownerUid, scope: { ...exactScope, agentId: `other-${agentId}` },
    });
    assert.equal((await decideSharedApproval(wrongScope.id,'approved',ownerUid))?.status,'approved');

    await assert.rejects(
      activateOwnerWorkforceAgent(otherUid, {
        agentId, approvalId: wrongScope.id,
        capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
      }, SECRET),
      /non-disabled advisory agent/i,
    );
    await assert.rejects(
      activateOwnerWorkforceAgent(ownerUid, {
        agentId, approvalId: wrongScope.id,
        capabilityVerificationIds: ['missing-verification'], stopEpoch: control.epoch,
      }, SECRET),
      /exact owner and agent/i,
    );
    await assert.rejects(
      activateOwnerWorkforceAgent(ownerUid, {
        agentId, approvalId: wrongScope.id,
        capabilityVerificationIds: [expiredVerificationId], stopEpoch: control.epoch,
      }, SECRET),
      /current, passed, unrevoked HMAC-verified/i,
    );
    await assert.rejects(
      activateOwnerWorkforceAgent(ownerUid, {
        agentId, approvalId: wrongScope.id,
        capabilityVerificationIds: [verificationId], stopEpoch: control.epoch+1,
      }, SECRET),
      /stale STOP epoch/i,
    );
    await assert.rejects(
      activateOwnerWorkforceAgent(ownerUid, {
        agentId, approvalId: wrongScope.id,
        capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
      }, SECRET),
      /fresh, unused owner approval/i,
    );

    const approval = await createSharedApproval({
      action: 'high_impact_change', summary: 'Authorize exact inert integration agent',
      ownerUid, scope: exactScope,
    });
    assert.equal((await decideSharedApproval(approval.id,'approved',ownerUid))?.status,'approved');

    const attempts = await Promise.allSettled([1,2].map(() =>
      activateOwnerWorkforceAgent(ownerUid, {
        agentId, approvalId: approval.id,
        capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
      }, SECRET),
    ));
    const activated = attempts.filter(x=>x.status==='fulfilled');
    const rejected = attempts.filter(x=>x.status==='rejected');
    assert.equal(activated.length,1,'Concurrent activation must have exactly one winner.');
    assert.equal(rejected.length,1,'Concurrent replay must be rejected.');
    const grant = (activated[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof activateOwnerWorkforceAgent>>>).value;
    assert.equal(grant.status,'active');
    assert.equal(grant.stopEpoch,control.epoch);

    const agent = await pool.query(
      'SELECT status,execution_mode FROM jerry_agents WHERE agent_id=$1',
      [agentId],
    );
    assert.deepEqual([agent.rows[0]?.status,agent.rows[0]?.execution_mode],['available','execution']);
    const consumed = await pool.query(
      'SELECT consumed_at FROM jerry_security_approvals WHERE id=$1 AND owner_uid=$2',
      [approval.id,ownerUid],
    );
    assert.ok(consumed.rows[0]?.consumed_at,'The exact approval must be consumed in the activation transaction.');

    const revocations = await Promise.all([
      revokeOwnerWorkforceAgent(ownerUid,{agentId,reason:'Concurrent integration-test revocation'}),
      revokeOwnerWorkforceAgent(ownerUid,{agentId,reason:'Concurrent integration-test replay'}),
    ]);
    assert.equal(revocations.filter(x=>x?.status==='revoked').length,1,
      'Concurrent revocation must have one durable winner.');
    const after = await pool.query(
      `SELECT a.status,a.execution_mode,g.revoked_at,g.authorization_epoch
         FROM jerry_agents a
         JOIN jerry_workforce_activation_authorizations g
           ON g.owner_id=a.owner_id AND g.agent_id=a.agent_id
        WHERE a.agent_id=$1`,
      [agentId],
    );
    assert.deepEqual([after.rows[0]?.status,after.rows[0]?.execution_mode],['paused','advisory']);
    assert.ok(after.rows[0]?.revoked_at);
    const events = await pool.query(
      'SELECT event_type FROM jerry_workforce_activation_events WHERE agent_id=$1 ORDER BY event_id',
      [agentId],
    );
    assert.deepEqual(events.rows.map(x=>x.event_type),['activated','revoked']);

    await assert.rejects(
      activateOwnerWorkforceAgent(ownerUid, {
        agentId, approvalId: approval.id,
        capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
      }, SECRET),
      /fresh, unused owner approval/i,
      'A consumed approval must not revive a revoked agent.',
    );
  } finally {
    // Audit and activation events are append-only; fixtures are uniquely namespaced
    // and intentionally retained only in this disposable CI database.
    await pool.end();
  }
});
