import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pool } from './index.ts';
import { createSharedApproval, decideSharedApproval } from './approvalStore.ts';
import { readSharedExecutionControl } from './executionControl.ts';
import {
  activateOwnerWorkforceAgent,
  revokeOwnerWorkforceAgent,
} from './workforceActivationStore.ts';
import {
  recordOwnerCapabilityVerification,
  registerOwnerScopedAgent,
} from './workforceRegistryStore.ts';

const enabled = process.env.JERRY_WORKFORCE_ACTIVATION_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const SECRET = 'stage2-workforce-activation-test-secret-32-bytes-minimum';

test('workforce activation consumes an exact approval and revocation immediately returns agent to advisory', {
  skip: !enabled ? 'Set JERRY_WORKFORCE_ACTIVATION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const suffix = randomUUID();
  const ownerUid = `activation-owner-${suffix}`;
  const agentId = `activation-agent-${suffix}`;
  const verificationId = `activation-verification-${suffix}`;
  const email = `${suffix}@activation.invalid`;
  const owner = await pool.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id', [ownerUid,email]);
  const ownerId = Number(owner.rows[0].id);
  const control = await readSharedExecutionControl();
  assert.equal(control.stopped, false, 'Shared STOP must be released for this integration test.');

  await registerOwnerScopedAgent(pool, ownerUid, {
    agentId, agentKey: `key-${suffix}`, displayName: 'Inert activation integration fixture',
    capabilityTags: ['test.capability'],
  });
  await recordOwnerCapabilityVerification(pool, ownerUid, {
    verificationId, agentId, capabilityId: 'test.capability', verifierVersion: 'test-v1',
    evidenceDigest: 'a'.repeat(64), outcome: 'passed',
    issuedAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 60 * 60_000),
  }, SECRET);

  const scope = {
    operation: 'agent_activation', agentId,
    capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
  };
  const approval = await createSharedApproval({
    action: 'high_impact_change', summary: 'Authorize one inert integration-test agent',
    scope, ownerUid,
  });
  const decided = await decideSharedApproval(approval.id, 'approved', ownerUid);
  assert.equal(decided?.status, 'approved');

  const activated = await activateOwnerWorkforceAgent(ownerUid, {
    agentId, approvalId: approval.id,
    capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
  }, SECRET);
  assert.equal(activated.status, 'active');
  assert.equal(activated.stopEpoch, control.epoch);

  const state = await pool.query(
    'SELECT status,execution_mode FROM jerry_agents WHERE owner_id=$1 AND agent_id=$2',
    [ownerId,agentId],
  );
  assert.deepEqual([state.rows[0]?.status,state.rows[0]?.execution_mode], ['available','execution']);

  await assert.rejects(
    activateOwnerWorkforceAgent(ownerUid, {
      agentId, approvalId: approval.id,
      capabilityVerificationIds: [verificationId], stopEpoch: control.epoch,
    }, SECRET),
    /fresh, unused owner approval/i,
  );

  const revoked = await revokeOwnerWorkforceAgent(ownerUid, {
    agentId, reason: 'Integration test revokes the inert grant',
  });
  assert.equal(revoked?.status, 'revoked');
  const finalState = await pool.query(
    `SELECT a.status,a.execution_mode,g.revoked_at
       FROM jerry_agents a
       JOIN jerry_workforce_activation_authorizations g
         ON g.owner_id=a.owner_id AND g.agent_id=a.agent_id
      WHERE a.owner_id=$1 AND a.agent_id=$2`,
    [ownerId,agentId],
  );
  assert.deepEqual([finalState.rows[0]?.status,finalState.rows[0]?.execution_mode], ['paused','advisory']);
  assert.ok(finalState.rows[0]?.revoked_at);
  const events = await pool.query(
    `SELECT event_type FROM jerry_workforce_activation_events
      WHERE owner_id=$1 AND agent_id=$2 ORDER BY event_id`,
    [ownerId,agentId],
  );
  assert.deepEqual(events.rows.map(row => row.event_type), ['activated','revoked']);
});
