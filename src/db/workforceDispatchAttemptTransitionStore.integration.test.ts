import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { transitionWorkforceDispatchAttempt } from './workforceDispatchAttemptTransitionStore.ts';

const enabled = process.env.JERRY_WORKFORCE_DISPATCH_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('dispatch outcomes require independent evidence and append atomic owner-scoped events', {
  skip: !enabled ? 'Set JERRY_WORKFORCE_DISPATCH_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const { pool } = await import('./index.ts');
  const setup = await pool.connect();
  const suffix = randomUUID();
  const uid = `dispatch-transition-owner-${suffix}`;
  const otherUid = `dispatch-transition-other-${suffix}`;
  const email = `${suffix}@dispatch-transition.invalid`;
  const taskId = `task-${suffix}`;
  const executionId = `execution-${suffix}`;
  const agentId = `agent-${suffix}`;
  const verificationId = `verification-${suffix}`;
  const attemptId = `attempt-${suffix}`;
  let ownerId: number | undefined;

  try {
    await setup.query('BEGIN');
    const owner = await setup.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id', [uid, email]);
    ownerId = Number(owner.rows[0].id);
    await setup.query('INSERT INTO users(uid,email) VALUES($1,$2)', [otherUid, `other-${email}`]);

    const control = await setup.query('SELECT stopped, epoch FROM jerry_execution_control WHERE id=1');
    assert.equal(control.rows[0]?.stopped, false, 'Shared STOP must be released for this integration test.');
    const epoch = Number(control.rows[0]?.epoch);
    assert.ok(Number.isSafeInteger(epoch) && epoch > 0);

    await setup.query(`INSERT INTO task_executions
      (user_id,execution_id,task_id,idempotency_key,request_hash,status,checkpoint,started_at,updated_at)
      VALUES($1,$2,$3,$4,$5,'running','started',now(),now())`,
      [ownerId, executionId, taskId, `task-key-${suffix}`, 'a'.repeat(64)]);
    await setup.query(`INSERT INTO task_execution_events
      (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json)
      VALUES($1,$2,$3,$4,'started',NULL,'running','{}'::jsonb)`,
      [ownerId, executionId, taskId, uid]);
    await setup.query('INSERT INTO workspaces(user_id,state_json) VALUES($1,$2::jsonb)',
      [ownerId, JSON.stringify({ tasks: [{ id: taskId, status: 'running' }] })]);

    await setup.query(`INSERT INTO jerry_agents(owner_id,agent_id,agent_key,display_name,status,execution_mode)
      VALUES($1,$2,$3,'Integration agent','available','advisory')`,
      [ownerId, agentId, `agent-key-${suffix}`]);
    await setup.query(`INSERT INTO jerry_agent_capability_verifications
      (verification_id,owner_id,agent_id,capability_id,verifier_version,evidence_digest,signature,outcome,status,issued_at,expires_at)
      VALUES($1,$2,$3,'test.capability','test-v1',$4,$5,'passed','current',now(),now()+interval '1 day')`,
      [verificationId, ownerId, agentId, 'b'.repeat(64), 'c'.repeat(64)]);
    await setup.query(`INSERT INTO jerry_workforce_dispatch_attempts
      (owner_id,attempt_id,task_id,execution_id,agent_id,capability_verification_id,idempotency_key,request_hash,execution_epoch,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'dispatched')`,
      [ownerId, attemptId, taskId, executionId, agentId, verificationId,
       `dispatch-key-${suffix}`, 'd'.repeat(64), epoch]);
    await setup.query(`INSERT INTO jerry_workforce_dispatch_events
      (owner_id,attempt_id,actor_uid,event_type,from_status,to_status,execution_epoch,evidence_reference,details_json)
      VALUES($1,$2,$3,'dispatch_started','prepared','dispatched',$4,'adapter-started','{}'::jsonb)`,
      [ownerId, attemptId, uid, epoch]);
    await setup.query('COMMIT');

    await assert.rejects(
      transitionWorkforceDispatchAttempt(otherUid, {
        attemptId, outcome: 'ambiguous', evidenceReference: 'external-check', reason: 'response timed out',
      }, { verifyOutcome: async () => ({ verified: true }) }),
      /DISPATCH_ATTEMPT_NOT_FOUND/,
    );

    const ambiguous = await transitionWorkforceDispatchAttempt(uid, {
      attemptId, outcome: 'ambiguous', evidenceReference: 'provider-query-1', reason: 'provider response timed out',
    }, { verifyOutcome: async () => ({ verified: true }) });
    assert.equal(ambiguous.previousStatus, 'dispatched');
    assert.equal(ambiguous.status, 'ambiguous');
    assert.equal(ambiguous.executionEpoch, epoch);

    await assert.rejects(
      transitionWorkforceDispatchAttempt(uid, {
        attemptId, outcome: 'succeeded', evidenceReference: 'unverified-result',
      }, {}),
      /DISPATCH_RECONCILIATION_UNVERIFIED/,
    );

    const reconciled = await transitionWorkforceDispatchAttempt(uid, {
      attemptId, outcome: 'succeeded', evidenceReference: 'independent-settlement-proof',
    }, { verifyReconciliation: async () => ({ verified: true }) });
    assert.equal(reconciled.previousStatus, 'ambiguous');
    assert.equal(reconciled.status, 'succeeded');

    await assert.rejects(
      transitionWorkforceDispatchAttempt(uid, {
        attemptId, outcome: 'succeeded', evidenceReference: 'duplicate-result',
      }, { verifyOutcome: async () => ({ verified: true }) }),
      /DISPATCH_INVALID_TRANSITION/,
    );

    const final = await setup.query(
      'SELECT status FROM jerry_workforce_dispatch_attempts WHERE owner_id=$1 AND attempt_id=$2',
      [ownerId, attemptId],
    );
    const events = await setup.query(
      'SELECT event_type,from_status,to_status,actor_uid FROM jerry_workforce_dispatch_events WHERE owner_id=$1 AND attempt_id=$2 ORDER BY id',
      [ownerId, attemptId],
    );
    assert.equal(final.rows[0]?.status, 'succeeded');
    assert.deepEqual(events.rows.map((row) => [row.event_type, row.from_status, row.to_status, row.actor_uid]), [
      ['dispatch_started', 'prepared', 'dispatched', uid],
      ['dispatch_ambiguous', 'dispatched', 'ambiguous', uid],
      ['ambiguous_reconciled', 'ambiguous', 'succeeded', uid],
    ]);
  } finally {
    try { await setup.query('ROLLBACK'); } catch { /* setup transaction may already be committed */ }
    if (ownerId !== undefined) {
      await setup.query('BEGIN');
      try {
        await setup.query('DELETE FROM jerry_workforce_dispatch_events WHERE owner_id=$1', [ownerId]);
        await setup.query('DELETE FROM jerry_workforce_dispatch_attempts WHERE owner_id=$1', [ownerId]);
        await setup.query('DELETE FROM task_execution_events WHERE user_id=$1', [ownerId]);
        await setup.query('DELETE FROM task_executions WHERE user_id=$1', [ownerId]);
        await setup.query('DELETE FROM workspaces WHERE user_id=$1', [ownerId]);
        await setup.query('DELETE FROM jerry_agent_capability_verifications WHERE owner_id=$1', [ownerId]);
        await setup.query('DELETE FROM jerry_agents WHERE owner_id=$1', [ownerId]);
        await setup.query('DELETE FROM users WHERE id=$1', [ownerId]);
        await setup.query('DELETE FROM users WHERE uid=$1', [otherUid]);
        await setup.query('COMMIT');
      } catch (error) {
        await setup.query('ROLLBACK');
        throw error;
      }
    }
    setup.release();
  }
});
