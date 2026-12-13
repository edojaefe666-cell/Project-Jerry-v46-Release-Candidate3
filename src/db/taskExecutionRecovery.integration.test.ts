import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { recoverAllStaleTaskExecutions } from './users.ts';

test('stale task recovery rejects an empty configured owner UID', async () => {
  await assert.rejects(
    () => recoverAllStaleTaskExecutions(''),
    /configured owner UID is required/i,
  );
});

test('stale task recovery only interrupts executions belonging to the configured owner', {
  skip: process.env.JERRY_TASK_RECOVERY_TEST_DATABASE !== '1'
    ? 'Set JERRY_TASK_RECOVERY_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Task recovery integration requires a disposable PostgreSQL database name containing test/tenant.');

  const { createPool } = await import('./index.ts');
  const { getOrCreateUser } = await import('./users.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerUid = `task-recovery-owner-${suffix}`;
  const otherUid = `task-recovery-other-${suffix}`;
  const ownerTaskId = `stale-owner-task-${suffix}`;
  const otherTaskId = `stale-other-task-${suffix}`;
  let ownerId: number | undefined;
  let otherId: number | undefined;

  try {
    const owner = await getOrCreateUser(ownerUid, `owner-${suffix}@example.invalid`);
    ownerId = owner.id;
    const other = await getOrCreateUser(otherUid, `other-${suffix}@example.invalid`);
    otherId = other.id;

    await pool.query(
      'INSERT INTO workspaces (user_id, state_json, updated_at) VALUES ($1, $2::jsonb, now())',
      [owner.id, JSON.stringify({ tasks: [{ id: ownerTaskId, status: 'running' }] })],
    );
    await pool.query(
      'INSERT INTO workspaces (user_id, state_json, updated_at) VALUES ($1, $2::jsonb, now())',
      [other.id, JSON.stringify({ tasks: [{ id: otherTaskId, status: 'running' }] })],
    );

    const staleAt = new Date(Date.now() - 60 * 60 * 1000);
    for (const [userId, taskId] of [[owner.id, ownerTaskId], [other.id, otherTaskId]] as const) {
      await pool.query(
        `INSERT INTO task_executions
          (user_id, execution_id, task_id, idempotency_key, status, checkpoint, started_at, updated_at)
         VALUES ($1, $2, $3, $4, 'running', 'integration fixture', $5, $5)`,
        [userId, `exec-${taskId}`, taskId, `key-${taskId}`, staleAt],
      );
    }

    const result = await recoverAllStaleTaskExecutions(ownerUid, 10 * 60 * 1000, 20);
    assert.deepEqual(result, { recoveredCount: 1, ownersChecked: 1 });

    const statuses = await pool.query(
      'SELECT u.uid, e.status FROM task_executions e JOIN users u ON u.id = e.user_id WHERE u.uid = ANY($1::text[])',
      [[ownerUid, otherUid]],
    );
    const byOwner = new Map(statuses.rows.map((row: { uid: string; status: string }) => [row.uid, row.status]));
    assert.equal(byOwner.get(ownerUid), 'interrupted');
    assert.equal(byOwner.get(otherUid), 'running',
      'recovery for the configured owner must leave every other owner untouched');

    const otherWorkspace = await pool.query(
      'SELECT state_json FROM workspaces WHERE user_id = $1',
      [other.id],
    );
    assert.equal(otherWorkspace.rows[0].state_json.tasks[0].status, 'running');
  } finally {
    if (ownerId !== undefined) {
      await pool.query('DELETE FROM task_executions WHERE user_id = $1', [ownerId]);
      await pool.query('DELETE FROM workspaces WHERE user_id = $1', [ownerId]);
      await pool.query('DELETE FROM users WHERE id = $1 AND uid = $2', [ownerId, ownerUid]);
    }
    if (otherId !== undefined) {
      await pool.query('DELETE FROM task_executions WHERE user_id = $1', [otherId]);
      await pool.query('DELETE FROM workspaces WHERE user_id = $1', [otherId]);
      await pool.query('DELETE FROM users WHERE id = $1 AND uid = $2', [otherId, otherUid]);
    }
    await pool.end();
  }
});
