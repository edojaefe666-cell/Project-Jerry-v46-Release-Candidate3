import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { readSharedExecutionControl } from './executionControl.ts';
import { registerOwnerScopedAgent, recordOwnerCapabilityVerification, listVerifiedOwnerCapabilityKeys, verifyOwnerCapabilityVerification } from './workforceRegistryStore.ts';
import { prepareWorkforceDispatchAttempt } from './workforceDispatchAttemptStore.ts';
import { revokeOwnerWorkforceAgent } from './workforceActivationStore.ts';

const enabled = process.env.JERRY_WORKFORCE_DISPATCH_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';
const SECRET = 'stage2-dispatch-preparation-test-secret-32-bytes';

test('dispatch preparation requires exact active grant and revalidates it on idempotent replay', {
  skip: !enabled ? 'Set JERRY_WORKFORCE_DISPATCH_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV,'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `dispatch-prepare-owner-${suffix}`;
  const agentId = `dispatch-prepare-agent-${suffix}`;
  const taskId = `dispatch-prepare-task-${suffix}`;
  const executionId = `dispatch-prepare-execution-${suffix}`;
  const verificationId = `dispatch-prepare-verification-${suffix}`;
  const authorizationId = `dispatch-prepare-authorization-${suffix}`;
  const control = await readSharedExecutionControl();
  assert.equal(control.stopped,false,'Shared STOP must be released for this integration test.');

  try {
    const owner = await pool.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id',
      [ownerUid,`${suffix}@dispatch-prepare.invalid`]);
    const ownerId = Number(owner.rows[0].id);
    await registerOwnerScopedAgent(pool,ownerUid,{
      agentId,agentKey:`dispatch-key-${suffix}`,displayName:'Inert dispatch preparation fixture',
      capabilityTags:['test.dispatch'],
    });
    await recordOwnerCapabilityVerification(pool,ownerUid,{
      verificationId,agentId,capabilityId:'test.dispatch',verifierVersion:'test-v1',
      evidenceDigest:'a'.repeat(64),outcome:'passed',
      issuedAt:new Date(Date.now()-60_000),expiresAt:new Date(Date.now()+60*60_000),
    },SECRET);
    await pool.query(`UPDATE jerry_agents SET status='available',execution_mode='execution'
      WHERE owner_id=$1 AND agent_id=$2`,[ownerId,agentId]);
    await pool.query(`INSERT INTO task_executions
      (user_id,execution_id,task_id,idempotency_key,request_hash,status,checkpoint,started_at,updated_at)
      VALUES($1,$2,$3,$4,$5,'running','started',now(),now())`,
      [ownerId,executionId,taskId,`task-key-${suffix}`,'b'.repeat(64)]);
    await pool.query(`INSERT INTO task_execution_events
      (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json)
      VALUES($1,$2,$3,$4,'started',NULL,'running','{"source":"dispatch-preparation-test"}'::jsonb)`,
      [ownerId,executionId,taskId,ownerUid]);
    await pool.query('INSERT INTO workspaces(user_id,state_json) VALUES($1,$2::jsonb)',
      [ownerId,JSON.stringify({tasks:[{id:taskId,status:'running',requiresApproval:false,expectedRevenueUsd:0}]})]);

    assert.equal(await verifyOwnerCapabilityVerification(pool,ownerUid,verificationId,SECRET),true,
      'Persisted PostgreSQL capability evidence must pass its server HMAC verification.');
    const verifiedKeys=await listVerifiedOwnerCapabilityKeys(pool,ownerUid,SECRET);
    assert.ok(verifiedKeys.has(`${agentId}:test.dispatch`),
      'The exact available agent capability must be returned by the trusted registry.');
    const input={taskId,executionId,agentId,capabilityId:'test.dispatch',idempotencyKey:`dispatch-key-${suffix}`};
    await assert.rejects(
      prepareWorkforceDispatchAttempt(ownerUid,input,SECRET),
      /DISPATCH_ACTIVATION_REQUIRED/,
      'Capability evidence alone must not authorize dispatch.',
    );

    await pool.query(`INSERT INTO jerry_workforce_activation_authorizations
      (authorization_id,owner_id,agent_id,approval_id,capability_verification_ids,
       stop_epoch,authorization_epoch,activated_by,activated_at)
      VALUES($1,$2,$3,$4,$5::jsonb,$6,1,$7,now())`,
      [authorizationId,ownerId,agentId,`test-approval-${suffix}`,
       JSON.stringify([verificationId]),control.epoch,ownerUid]);

    const prepared=await prepareWorkforceDispatchAttempt(ownerUid,input,SECRET);
    assert.equal(prepared.status,'prepared');
    assert.equal(prepared.replayed,false);
    const replay=await prepareWorkforceDispatchAttempt(ownerUid,input,SECRET);
    assert.equal(replay.replayed,true);
    assert.equal(replay.attemptId,prepared.attemptId);

    const revoked=await revokeOwnerWorkforceAgent(ownerUid,{
      agentId,reason:'Dispatch preparation integration test revokes grant',
    });
    assert.equal(revoked?.status,'revoked');
    await assert.rejects(
      prepareWorkforceDispatchAttempt(ownerUid,input,SECRET),
      /DISPATCH_AGENT_UNAVAILABLE/,
      'An idempotent replay must not revive a revoked agent or stale prepared attempt.',
    );
  } finally {
    // Append-only audit and dispatch evidence remain in this disposable CI database.
    await pool.end();
  }
});
