import test from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { withDurableTaskTransaction } from './durableTaskWorkerLifecycle.ts';
import {
  appendDurableTaskQueueEvent,
  blockStaleDurableTaskQueueItems,
  claimDurableTaskQueueItem,
  completeDurableTaskQueueItem,
  failDurableTaskQueueItem,
  failExpiredDurableTaskQueueItem,
  lockExpiredDurableTaskQueueItems,
  lockDurableTaskQueueFailureState,
  processExpiredDurableTaskQueueItems,
  processStaleDurableTaskQueueItems,
  lockDurableTaskQueueLease,
  renewDurableTaskQueueLease,
  scheduleDurableTaskQueueRetry,
  type DurableTaskQueueIdentity,
} from './durableTaskWorkerLifecycle.ts';


test('shared transaction commits successful work and always releases its client', async () => {
  const calls: string[] = [];
  const client = {
    async query(sql: string) { calls.push(sql); return { rows: [], rowCount: 0 }; },
    release() { calls.push('RELEASE'); },
  };
  const result = await withDurableTaskTransaction(
    { async connect() { return client as unknown as PoolClient; } } as unknown as import('pg').Pool,
    async () => { calls.push('WORK'); return 'committed'; },
  );
  assert.equal(result, 'committed');
  assert.deepEqual(calls, ['BEGIN', 'WORK', 'COMMIT', 'RELEASE']);
});

test('shared transaction rolls back failed work, preserves the original error and releases its client', async () => {
  const calls: string[] = [];
  const failure = new Error('work failed');
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql === 'ROLLBACK') throw new Error('rollback failed');
      return { rows: [], rowCount: 0 };
    },
    release() { calls.push('RELEASE'); },
  };
  await assert.rejects(
    withDurableTaskTransaction(
      { async connect() { return client as unknown as PoolClient; } } as unknown as import('pg').Pool,
      async () => { calls.push('WORK'); throw failure; },
    ),
    error => error === failure,
  );
  assert.deepEqual(calls, ['BEGIN', 'WORK', 'ROLLBACK', 'RELEASE']);
});

const identity: DurableTaskQueueIdentity = {
  ownerId: 17,
  queueId: 'queue-1',
  executionId: 'execution-1',
  leaseOwner: 'worker-a',
  stopEpoch: 4,
};

function fakeClient(
  respond: (sql: string, values?: unknown[]) => { rows?: Record<string, unknown>[]; rowCount?: number },
) {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return respond(sql, values);
    },
  } as unknown as PoolClient;
  return { client, calls };
}

test('shared claim is kind-scoped, epoch-fenced, skip-locked and emits a claim event', async () => {
  const { client, calls } = fakeClient(sql => {
    if (sql.includes('SELECT q.*,u.uid AS owner_uid')) {
      return { rows: [{
        owner_id: 17, queue_id: 'queue-1', execution_id: 'execution-1',
        task_id: 'task-1', request_hash: 'hash', owner_uid: 'owner-uid', status: 'queued',
      }] };
    }
    if (sql.includes('UPDATE jerry_task_execution_queue')) {
      return { rows: [{ attempt_count: 1, max_attempts: 4 }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });
  const claimed = await claimDurableTaskQueueItem(client, {
    executionKind: 'workspace_audit', workerId: 'worker-a', stopEpoch: 4,
  });
  assert.equal(claimed?.attemptCount, 1);
  assert.equal(claimed?.maxAttempts, 4);
  assert.equal(claimed?.reclaimed, false);
  assert.match(calls[0].sql, /FOR UPDATE OF q SKIP LOCKED/);
  assert.deepEqual(calls[0].values, ['workspace_audit', 4]);
  assert.deepEqual(calls[1].values, ['worker-a', 30_000, 17, 'queue-1', 'workspace_audit', 4, 'execution-1']);
  assert.equal(calls[2].values?.[4], 'claimed');
});

test('shared claim rejects unknown or malformed kinds before touching the database', async () => {
  const { client, calls } = fakeClient(() => ({ rows: [], rowCount: 0 }));
  await assert.rejects(
    claimDurableTaskQueueItem(client, { executionKind: 'Workspace Audit', workerId: 'w', stopEpoch: 1 }),
    /DURABLE_TASK_CLAIM_INPUT_INVALID/,
  );
  assert.equal(calls.length, 0);
});

test('shared lease renewal is conditional and appends heartbeat only after a successful update', async () => {
  let changed = false;
  const { client, calls } = fakeClient(sql => {
    if (sql.includes('UPDATE jerry_task_execution_queue')) {
      return changed ? { rows: [{ queue_id: identity.queueId }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    return { rows: [], rowCount: 1 };
  });
  assert.equal(await renewDurableTaskQueueLease(client, identity), false);
  assert.equal(calls.length, 1);
  changed = true;
  assert.equal(await renewDurableTaskQueueLease(client, identity), true);
  assert.equal(calls.length, 3);
  assert.match(calls[1].sql, /lease_expires_at>now\(\).*execution_id=\$6/s);
  assert.equal(calls[1].values?.[5], identity.executionId);
  assert.equal(calls[2].values?.[4], 'heartbeat');
});

test('shared commit lease lock rejects a stale or expired lease', async () => {
  const { client, calls } = fakeClient(() => ({
    rows: [{ status: 'claimed', lease_owner: 'worker-a', stop_epoch: 4, execution_id: 'execution-1', lease_valid: false }],
    rowCount: 1,
  }));
  await assert.rejects(lockDurableTaskQueueLease(client, identity, 4), /WORKER_LEASE_LOST/);
  assert.match(calls[0].sql, /lease_expires_at > now\(\)/);
});

test('shared commit lease validity is evaluated by PostgreSQL rather than the application clock', async () => {
  const { client } = fakeClient(() => ({
    rows: [{ status: 'claimed', lease_owner: 'worker-a', stop_epoch: 4, execution_id: 'execution-1', lease_valid: true }],
    rowCount: 1,
  }));
  await assert.doesNotReject(lockDurableTaskQueueLease(client, identity, 4));
});

test('shared retry transition computes bounded backoff and does not retry at the cap', async () => {
  const { client, calls } = fakeClient(() => ({ rows: [], rowCount: 1 }));
  assert.equal(await scheduleDurableTaskQueueRetry(client, identity, 'temporary', 3, 5), true);
  assert.equal(calls[0].values?.[0], 20);
  assert.match(calls[0].sql, /execution_id=\$7 AND lease_expires_at>now\(\)/);
  assert.deepEqual(calls[0].values?.slice(2), [identity.ownerId, identity.queueId, identity.leaseOwner, identity.stopEpoch, identity.executionId]);
  assert.equal(calls[1].values?.[4], 'retry_scheduled');
  assert.equal(await scheduleDurableTaskQueueRetry(client, identity, 'permanent', 5, 5), false);
  assert.equal(calls.length, 2);
});

test('shared completion and failure transitions are owner/lease fenced and append lifecycle events', async () => {
  const completed = fakeClient(() => ({ rows: [], rowCount: 1 }));
  await completeDurableTaskQueueItem(completed.client, identity,
    { taskId: 'task-1' }, { verifierId: 'verifier-v1', evidenceDigest: 'digest' });
  assert.equal(completed.calls.length, 3);
  assert.match(completed.calls[0].sql, /status='claimed'.*lease_owner=\$5.*execution_id=\$7/s);
  assert.equal(completed.calls[0].values?.[6], identity.executionId);
  assert.equal(completed.calls[1].values?.[4], 'verified');
  assert.equal(completed.calls[2].values?.[4], 'completed');

  const failed = fakeClient(() => ({ rows: [], rowCount: 1 }));
  await failDurableTaskQueueItem(failed.client, identity, 'exhausted');
  assert.equal(failed.calls.length, 2);
  assert.equal(failed.calls[1].values?.[4], 'failed');
});

test('shared completion fails closed if the queue row is no longer claimed by this worker', async () => {
  const { client } = fakeClient(() => ({ rows: [], rowCount: 0 }));
  await assert.rejects(
    completeDurableTaskQueueItem(client, identity, { taskId: 'task-1' }, { verifierId: 'v1' }),
    /WORKER_LEASE_LOST/,
  );
});


test('shared STOP fencing blocks stale queue rows and returns domain projection identities', async () => {
  const { client, calls } = fakeClient(() => ({
    rows: [{ owner_id: 17, queue_id: 'queue-1', execution_id: 'execution-1', task_id: 'task-1', stop_epoch: 3 }],
    rowCount: 1,
  }));
  const rows = await blockStaleDurableTaskQueueItems(client, 4, 'workspace_audit');
  assert.equal(rows.length, 1);
  assert.match(calls[0].sql, /stop_epoch<>\$1/);
  assert.match(calls[0].sql, /execution_kind=\$2/);
  assert.deepEqual(calls[0].values, [4, 'workspace_audit']);
});

test('shared expired-lease scan locks only exhausted claims without skipping competing workers', async () => {
  const { client, calls } = fakeClient(() => ({
    rows: [{
      owner_id: 17, queue_id: 'queue-1', execution_id: 'execution-1', task_id: 'task-1',
      owner_uid: 'owner-uid', lease_owner: 'worker-a', stop_epoch: 4,
    }],
    rowCount: 1,
  }));
  const rows = await lockExpiredDurableTaskQueueItems(client, 'workspace_audit');
  assert.equal(rows[0]?.lease_owner, 'worker-a');
  assert.match(calls[0].sql, /attempt_count>=q\.max_attempts/);
  assert.match(calls[0].sql, /q\.execution_kind=\$1/);
  assert.deepEqual(calls[0].values, ['workspace_audit']);
  assert.match(calls[0].sql, /FOR UPDATE OF q SKIP LOCKED/);
});

test('shared expired-lease failure is fenced and emits one append-only terminal event', async () => {
  const { client, calls } = fakeClient(() => ({ rows: [], rowCount: 1 }));
  await failExpiredDurableTaskQueueItem(client, identity, 'worker-sweeper', 'worker_lease_expired_after_retry_limit');
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /lease_expires_at<=now\(\)/);
  assert.match(calls[0].sql, /execution_id=\$6/);
  assert.match(calls[0].sql, /lease_expires_at<=now\(\)/);
  assert.equal(calls[0].values?.[5], identity.executionId);
  assert.equal(calls[0].values?.[4], identity.stopEpoch);
  assert.equal(calls[1].values?.[3], 'worker-sweeper');
  assert.equal(calls[1].values?.[4], 'failed');
});


test('shared failure-state lock reads the attempt budget under a row lock', async () => {
  const { client, calls } = fakeClient(() => ({
    rows: [{ status: 'claimed', lease_owner: 'worker-a', lease_valid: true, attempt_count: 2, max_attempts: 5 }],
    rowCount: 1,
  }));
  const row = await lockDurableTaskQueueFailureState(client, identity.ownerId, identity.queueId);
  assert.deepEqual(row, { status: 'claimed', lease_owner: 'worker-a', lease_valid: true, attempt_count: 2, max_attempts: 5 });
  assert.match(calls[0].sql, /lease_expires_at > now\(\).*WHERE owner_id=\$1 AND queue_id=\$2 FOR UPDATE/s);
  assert.deepEqual(calls[0].values, [identity.ownerId, identity.queueId]);
});


test('shared STOP recovery orders kind projection after fencing and before append-only queue event', async () => {
  const order: string[] = [];
  const { client, calls } = fakeClient(sql => {
    if (sql.includes('UPDATE jerry_task_execution_queue')) {
      return { rows: [{ owner_id: 17, queue_id: 'queue-1', execution_id: 'execution-1', task_id: 'task-1', stop_epoch: 3 }], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });
  const count = await processStaleDurableTaskQueueItems(client, 4, 'worker-sweeper', async row => {
    order.push(`project:${row.task_id}`);
  });
  order.push('done');
  assert.equal(count, 1);
  assert.deepEqual(order, ['project:task-1', 'done']);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].values?.[4], 'blocked');
});

test('shared expired-lease recovery projects domain interruption before fenced queue failure', async () => {
  const order: string[] = [];
  const { client, calls } = fakeClient(sql => {
    if (sql.includes('SELECT q.owner_id')) {
      return { rows: [{
        owner_id: 17, queue_id: 'queue-1', execution_id: 'execution-1', task_id: 'task-1',
        owner_uid: 'owner-uid', lease_owner: 'worker-a', stop_epoch: 4,
      }], rowCount: 1 };
    }
    if (sql.includes('UPDATE jerry_task_execution_queue')) {
      order.push('queue-failed');
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });
  const count = await processExpiredDurableTaskQueueItems(client, 'worker-sweeper',
    'worker_lease_expired_after_retry_limit', async row => {
      order.push(`project:${row.task_id}`);
    });
  assert.equal(count, 1);
  assert.deepEqual(order, ['project:task-1', 'queue-failed']);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].values?.[4], 'failed');
});
