import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const enabled = process.env.JERRY_TASK_EXECUTION_TEST_DATABASE === '1';
const databaseName = process.env.SQL_DB_NAME ?? '';

test('durable task execution audit enforces owner binding, payload hashes and append-only history', {
  skip: !enabled ? 'Set JERRY_TASK_EXECUTION_TEST_DATABASE=1 for disposable PostgreSQL only.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(databaseName),
    'A disposable PostgreSQL database is required.');

  const { pool } = await import('./index.ts');
  const client = await pool.connect();
  const suffix = randomUUID();
  const ownerUid = `task-audit-owner-${suffix}`;
  const otherOwnerUid = `task-audit-other-${suffix}`;
  const requestHash = 'a'.repeat(64);

  const expectRejected = async (sql: string, values: unknown[], pattern: RegExp) => {
    await client.query('SAVEPOINT expected_task_audit_rejection');
    try {
      await assert.rejects(client.query(sql, values), pattern);
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT expected_task_audit_rejection');
      await client.query('RELEASE SAVEPOINT expected_task_audit_rejection');
    }
  };

  try {
    await client.query('BEGIN');
    const owner = await client.query(
      'INSERT INTO users (uid,email) VALUES ($1,$2) RETURNING id',
      [ownerUid, `${suffix}@task-audit.invalid`],
    );
    const otherOwner = await client.query(
      'INSERT INTO users (uid,email) VALUES ($1,$2) RETURNING id',
      [otherOwnerUid, `other-${suffix}@task-audit.invalid`],
    );
    const userId = owner.rows[0].id as number;
    const otherUserId = otherOwner.rows[0].id as number;
    const executionId = `exec-${suffix}`;
    const taskId = `task-${suffix}`;
    const idempotencyKey = `key-${suffix}`;

    await client.query(
      `INSERT INTO task_executions
        (user_id,execution_id,task_id,idempotency_key,request_hash,status,checkpoint,started_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,'running','started',now(),now())`,
      [userId, executionId, taskId, idempotencyKey, requestHash],
    );
    await client.query(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status,details_json)
       VALUES ($1,$2,$3,$4,'started',NULL,'running','{"source":"integration-test"}'::jsonb)`,
      [userId, executionId, taskId, ownerUid],
    );

    await expectRejected(
      `INSERT INTO task_execution_events
        (user_id,execution_id,task_id,actor_uid,event_type,from_status,to_status)
       VALUES ($1,$2,$3,$4,'started',NULL,'running')`,
      [otherUserId, executionId, taskId, otherOwnerUid],
      /foreign key constraint/i,
    );
    await expectRejected(
      'UPDATE task_execution_events SET to_status=$1 WHERE user_id=$2 AND execution_id=$3',
      ['completed', userId, executionId],
      /append-only/i,
    );
    await expectRejected(
      'DELETE FROM task_execution_events WHERE user_id=$1 AND execution_id=$2',
      [userId, executionId],
      /append-only/i,
    );
    await expectRejected(
      `INSERT INTO task_executions
        (user_id,execution_id,task_id,idempotency_key,request_hash,status,checkpoint,started_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,'running','started',now(),now())`,
      [userId, `exec-conflict-${suffix}`, taskId, idempotencyKey, requestHash],
      /unique constraint/i,
    );
    await expectRejected(
      `INSERT INTO task_executions
        (user_id,execution_id,task_id,idempotency_key,request_hash,status,checkpoint,started_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,'running','started',now(),now())`,
      [userId, `exec-invalid-hash-${suffix}`, `task-invalid-${suffix}`, `key-invalid-${suffix}`, 'not-a-sha256'],
      /check constraint/i,
    );

    const history = await client.query(
      'SELECT event_type,from_status,to_status,actor_uid FROM task_execution_events WHERE user_id=$1 AND execution_id=$2 ORDER BY id',
      [userId, executionId],
    );
    assert.deepEqual(history.rows, [{
      event_type: 'started',
      from_status: null,
      to_status: 'running',
      actor_uid: ownerUid,
    }]);
  } finally {
    try { await client.query('ROLLBACK'); } finally { client.release(); }
  }
});
