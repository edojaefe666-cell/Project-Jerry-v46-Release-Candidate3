import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_WORKFORCE_DISPATCH_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('workforce dispatch attempts enforce owner binding, idempotency and append-only lifecycle evidence', {
  skip: !enabled ? 'Set JERRY_WORKFORCE_DISPATCH_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');
  const { pool } = await import('./index.ts');
  const client = await pool.connect();
  const suffix = randomUUID();
  const uid = `dispatch-owner-${suffix}`;
  const otherUid = `dispatch-other-${suffix}`;
  const ownerEvent = async (sql: string, values: unknown[], pattern: RegExp) => {
    await client.query('SAVEPOINT expected_dispatch_rejection');
    try { await assert.rejects(client.query(sql, values), pattern); }
    finally {
      await client.query('ROLLBACK TO SAVEPOINT expected_dispatch_rejection');
      await client.query('RELEASE SAVEPOINT expected_dispatch_rejection');
    }
  };
  try {
    await client.query('BEGIN');
    const owner = await client.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id', [uid, `${suffix}@dispatch.invalid`]);
    const other = await client.query('INSERT INTO users(uid,email) VALUES($1,$2) RETURNING id', [otherUid, `other-${suffix}@dispatch.invalid`]);
    const ownerId = owner.rows[0].id as number;
    const otherId = other.rows[0].id as number;
    const executionId = `exec-${suffix}`;
    const taskId = `task-${suffix}`;
    const agentId = `agent-${suffix}`;
    const verificationId = `verification-${suffix}`;
    await client.query(`INSERT INTO task_executions
      (user_id,execution_id,task_id,idempotency_key,request_hash,status,checkpoint,started_at,updated_at)
      VALUES($1,$2,$3,$4,$5,'running','started',now(),now())`,
      [ownerId, executionId, taskId, `task-key-${suffix}`, 'a'.repeat(64)]);
    await client.query(`INSERT INTO jerry_agents(owner_id,agent_id,agent_key,display_name,status,execution_mode)
      VALUES($1,$2,$3,'Test agent','available','advisory')`, [ownerId, agentId, `agent-key-${suffix}`]);
    await client.query(`INSERT INTO jerry_agent_capability_verifications
      (verification_id,owner_id,agent_id,capability_id,verifier_version,evidence_digest,signature,outcome,status,issued_at,expires_at)
      VALUES($1,$2,$3,'test.capability','test-v1',$4,$5,'passed','current',now(),now()+interval '1 day')`,
      [verificationId, ownerId, agentId, 'b'.repeat(64), 'c'.repeat(64)]);
    const attemptId = `attempt-${suffix}`;
    const attemptKey = `dispatch-key-${suffix}`;
    await client.query(`INSERT INTO jerry_workforce_dispatch_attempts
      (owner_id,attempt_id,task_id,execution_id,agent_id,capability_verification_id,idempotency_key,request_hash,execution_epoch,status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,1,'prepared')`,
      [ownerId, attemptId, taskId, executionId, agentId, verificationId, attemptKey, 'd'.repeat(64)]);
    await client.query(`INSERT INTO jerry_workforce_dispatch_events
      (owner_id,attempt_id,actor_uid,event_type,from_status,to_status,execution_epoch,details_json)
      VALUES($1,$2,$3,'prepared',NULL,'prepared',1,'{"source":"integration-test"}'::jsonb)`,
      [ownerId, attemptId, uid]);
    await ownerEvent(`INSERT INTO jerry_workforce_dispatch_attempts
      (owner_id,attempt_id,task_id,execution_id,agent_id,capability_verification_id,idempotency_key,request_hash,execution_epoch)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,1)`,
      [ownerId, `attempt-duplicate-${suffix}`, taskId, executionId, agentId, verificationId, attemptKey, 'e'.repeat(64)],
      /unique constraint/i);
    await ownerEvent(`INSERT INTO jerry_workforce_dispatch_events
      (owner_id,attempt_id,actor_uid,event_type,to_status,execution_epoch)
      VALUES($1,$2,$3,'prepared','prepared',1)`,
      [otherId, attemptId, otherUid], /foreign key constraint/i);
    await ownerEvent('UPDATE jerry_workforce_dispatch_events SET to_status=$1 WHERE owner_id=$2 AND attempt_id=$3',
      ['succeeded', ownerId, attemptId], /append-only/i);
    await ownerEvent('DELETE FROM jerry_workforce_dispatch_events WHERE owner_id=$1 AND attempt_id=$2',
      [ownerId, attemptId], /append-only/i);
    const events = await client.query('SELECT event_type,to_status,actor_uid FROM jerry_workforce_dispatch_events WHERE owner_id=$1 AND attempt_id=$2 ORDER BY id',
      [ownerId, attemptId]);
    assert.deepEqual(events.rows, [{ event_type: 'prepared', to_status: 'prepared', actor_uid: uid }]);
    assert.notEqual(ownerId, otherId);
  } finally {
    try { await client.query('ROLLBACK'); } finally { client.release(); }
  }
});
