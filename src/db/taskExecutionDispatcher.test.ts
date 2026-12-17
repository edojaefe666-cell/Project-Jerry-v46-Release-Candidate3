import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { dispatchNextRegisteredTaskExecution } from './taskExecutionDispatcher.ts';
import { createTaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';
import type { TaskExecutionProvider } from './taskExecutionProvider.ts';

const fakeProvider: TaskExecutionProvider = {
  async execute() { return { externalReference: 'test-only' }; },
};
const idempotency = {
  mode: 'native' as const,
  keyScope: 'provider_account_and_action' as const,
  retentionSeconds: 604_800,
  sameKeySamePayloadReturnsOriginalResult: true as const,
  sameKeyDifferentPayloadRejected: true as const,
};
const verification = {
  status: 'verified' as const,
  evidenceRef: 'test-evidence://provider-contract-suite',
  contractTestSha256: 'b'.repeat(64),
  verifiedAt: '2026-11-30T12:00:00.000Z',
  verifiedBy: 'test-reviewer',
};

test('dispatcher performs no claim when no provider action is registered', async () => {
  const registry = createTaskExecutionProviderRegistry();
  const pool = {
    query() { throw new Error('An empty registry must not touch the database.'); },
    connect() { throw new Error('An empty registry must not claim work.'); },
  } as unknown as Pool;
  assert.deepEqual(await dispatchNextRegisteredTaskExecution({
    pool, registry, workerId: 'unit-test-worker',
  }), { status: 'idle', reason: 'no_provider_actions_registered' });
});

test('dispatcher refuses ambiguous provider action ownership before claiming', async () => {
  const registry = createTaskExecutionProviderRegistry();
  registry.register({ name: 'provider-a', actions: ['test_action'], provider: fakeProvider, idempotency, verification });
  registry.register({ name: 'provider-b', actions: ['test_action'], provider: fakeProvider, idempotency, verification });
  const pool = {
    query() { throw new Error('Ambiguous actions must not touch the database.'); },
    connect() { throw new Error('Ambiguous actions must not claim work.'); },
  } as unknown as Pool;
  assert.deepEqual(await dispatchNextRegisteredTaskExecution({
    pool, registry, workerId: 'unit-test-worker',
  }), { status: 'idle', reason: 'no_provider_actions_registered' });
});


import {
  readTaskExecutionWorkerConfig,
  runTaskExecutionWorkerCycle,
} from './taskExecutionWorkerRuntime.ts';

test('worker runtime is disabled by default and does not touch the database', async () => {
  const config = readTaskExecutionWorkerConfig({});
  assert.equal(config.enabled, false);
  const pool = {
    query() { throw new Error('Disabled worker must not access the database.'); },
    connect() { throw new Error('Disabled worker must not access the database.'); },
  } as unknown as Pool;
  const result = await runTaskExecutionWorkerCycle({
    pool,
    registry: createTaskExecutionProviderRegistry(),
    config,
  });
  assert.deepEqual(result, {
    status: 'disabled',
    dispatchPerformed: false,
    externalActionsPerformed: false,
    externalActionsMayHaveOccurred: false,
  });
});

test('disabled worker ignores malformed unused settings and remains inert', () => {
  for (const env of [
    { JERRY_TASK_WORKER_ENABLED: 'false', JERRY_TASK_WORKER_ID: ' ', JERRY_TASK_WORKER_LEASE_MS: 'not-a-number' },
    { JERRY_TASK_WORKER_ENABLED: 'TRUE', JERRY_TASK_WORKER_ID: 'w'.repeat(257), JERRY_TASK_WORKER_LEASE_MS: '999999' },
    { JERRY_TASK_WORKER_ID: 'invalid identity', JERRY_TASK_WORKER_LEASE_MS: 'Infinity' },
  ]) {
    assert.deepEqual(readTaskExecutionWorkerConfig(env), {
      enabled: false,
      workerId: '',
      leaseDurationMs: 30000,
    });
  }
});

test('worker runtime requires an explicit bounded identity when enabled', () => {
  assert.throws(() => readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'true',
  }), /worker_id/i);
  assert.throws(() => readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'true',
    JERRY_TASK_WORKER_ID: 'worker',
    JERRY_TASK_WORKER_LEASE_MS: '999',
  }), /LEASE_MS/);
  assert.equal(readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'TRUE',
    JERRY_TASK_WORKER_ID: 'worker',
  }).enabled, false, 'Only the exact opt-in value enables the worker.');
  assert.deepEqual(readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'true',
    JERRY_TASK_WORKER_ID: 'worker-a',
    JERRY_TASK_WORKER_LEASE_MS: '45000',
  }), {
    enabled: true,
    workerId: 'worker-a',
    leaseDurationMs: 45000,
  });
});


test('dispatcher does not claim actions from an unverified provider', async () => {
  const registry = createTaskExecutionProviderRegistry();
  registry.register({
    name: 'unverified-provider',
    actions: ['test_action'],
    provider: fakeProvider,
    idempotency,
  });
  const pool = {
    query() { throw new Error('Unverified provider must not touch the database.'); },
    connect() { throw new Error('Unverified provider must not claim work.'); },
  } as unknown as Pool;
  assert.deepEqual(await dispatchNextRegisteredTaskExecution({
    pool, registry, workerId: 'unit-test-worker',
  }), { status: 'idle', reason: 'no_provider_actions_registered' });
});


test('worker configuration rejects malformed lease bounds and unsafe worker identities', () => {
  for (const lease of ['not-a-number', 'NaN', 'Infinity', '999', '300001', '-1', '1.5']) {
    assert.throws(() => readTaskExecutionWorkerConfig({
      JERRY_TASK_WORKER_ENABLED: 'true',
      JERRY_TASK_WORKER_ID: 'worker-a',
      JERRY_TASK_WORKER_LEASE_MS: lease,
    }), /LEASE_MS/, `lease value ${lease} must fail closed`);
  }

  assert.throws(() => readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'true',
    JERRY_TASK_WORKER_ID: '   ',
  }), /worker_id/i);

  assert.throws(() => readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'true',
    JERRY_TASK_WORKER_ID: 'w'.repeat(257),
  }), /worker_id/i);

  assert.deepEqual(readTaskExecutionWorkerConfig({
    JERRY_TASK_WORKER_ENABLED: 'true',
    JERRY_TASK_WORKER_ID: '  worker-safe  ',
    JERRY_TASK_WORKER_LEASE_MS: '300000',
  }), {
    enabled: true,
    workerId: 'worker-safe',
    leaseDurationMs: 300000,
  });
});


test('worker runtime rejects invalid direct configuration before database access', async () => {
  const pool = {
    query() { throw new Error('Invalid worker configuration must fail before database access.'); },
    connect() { throw new Error('Invalid worker configuration must fail before database access.'); },
  } as unknown as Pool;
  const registry = createTaskExecutionProviderRegistry();

  for (const leaseDurationMs of [999, 300001, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      runTaskExecutionWorkerCycle({
        pool,
        registry,
        config: { enabled: true, workerId: 'worker-a', leaseDurationMs },
      }),
      /lease/i,
    );
  }

  for (const workerId of ['', '   ', 'w'.repeat(257)]) {
    await assert.rejects(
      runTaskExecutionWorkerCycle({
        pool,
        registry,
        config: { enabled: true, workerId },
      }),
      /worker identity/i,
    );
  }
});
