import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DURABLE_TASK_WORKER_LEASE_MS,
  DURABLE_TASK_WORKER_MAX_BACKOFF_SECONDS,
  durableTaskRetryDelaySeconds,
} from './durableTaskWorkerPolicy.ts';

test('durable worker policy keeps the shared lease and bounded exponential retry schedule', () => {
  assert.equal(DURABLE_TASK_WORKER_LEASE_MS, 30_000);
  assert.equal(DURABLE_TASK_WORKER_MAX_BACKOFF_SECONDS, 300);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(durableTaskRetryDelaySeconds),
    [5, 10, 20, 40, 80, 160, 300, 300, 300, 300],
  );
});

test('durable worker retry policy rejects invalid attempt numbers', () => {
  for (const attempt of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => durableTaskRetryDelaySeconds(attempt), /DURABLE_TASK_RETRY_ATTEMPT_INVALID/);
  }
});
