import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimNextTaskExecution,
  recoverExpiredTaskExecutions,
  renewTaskExecutionLease,
} from './taskExecutionWorker.ts';
import type { Pool } from 'pg';

function databaseMustNotBeTouched(): Pool {
  return {
    connect() {
      throw new Error('Invalid worker input must be rejected before database access.');
    },
    query() {
      throw new Error('Invalid worker input must be rejected before database access.');
    },
  } as unknown as Pool;
}

test('expired execution recovery validates its batch limit before database access', async () => {
  const pool = databaseMustNotBeTouched();
  for (const limit of [0, -1, 1.5, 501, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    await assert.rejects(
      recoverExpiredTaskExecutions(pool, { limit }),
      /recovery limit/i,
      `limit ${String(limit)} must be rejected before connecting`,
    );
  }
});

test('task claim validates worker identity, lease and action allowlist before recovery', async () => {
  const pool = databaseMustNotBeTouched();
  for (const workerId of ['', '   ', 'w'.repeat(257)]) {
    await assert.rejects(
      claimNextTaskExecution(pool, { workerId }),
      /worker identity/i,
    );
  }
  for (const leaseDurationMs of [999, 300001, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      claimNextTaskExecution(pool, { workerId: 'worker-safe', leaseDurationMs }),
      /lease/i,
    );
  }
  for (const allowedActions of [
    ['purchase', 'purchase'],
    ['purchase', '   '],
    ['x'.repeat(129)],
  ]) {
    await assert.rejects(
      claimNextTaskExecution(pool, { workerId: 'worker-safe', allowedActions }),
      /allowlist/i,
    );
  }
  await assert.rejects(
    claimNextTaskExecution(pool, { workerId: 'worker-safe', now: new Date(Number.NaN) }),
    /claim timestamp/i,
  );
  assert.equal(
    await claimNextTaskExecution(pool, { workerId: 'worker-safe', allowedActions: [] }),
    null,
    'An empty allowlist must remain inert without attempting recovery or a claim.',
  );
});

test('lease renewal rejects malformed credentials and lease bounds before database access', async () => {
  const pool = databaseMustNotBeTouched();
  const base = {
    executionId: 'execution-1',
    workerId: 'worker-safe',
    leaseToken: 'lease-token',
    fencingToken: '1',
    stopEpoch: 1,
  };
  for (const leaseDurationMs of [999, 300001, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      renewTaskExecutionLease(pool, { ...base, leaseDurationMs }),
      /lease/i,
    );
  }
  await assert.rejects(
    renewTaskExecutionLease(pool, { ...base, fencingToken: 'not-a-fence' }),
    /lease identity/i,
  );
  await assert.rejects(
    renewTaskExecutionLease(pool, { ...base, stopEpoch: 0 }),
    /lease identity/i,
  );
});
