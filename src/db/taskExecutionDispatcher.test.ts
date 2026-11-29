import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { dispatchNextRegisteredTaskExecution } from './taskExecutionDispatcher.ts';
import { createTaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';
import type { TaskExecutionProvider } from './taskExecutionProvider.ts';

const fakeProvider: TaskExecutionProvider = {
  async execute() { return { externalReference: 'test-only' }; },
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
  registry.register({ name: 'provider-a', actions: ['test_action'], provider: fakeProvider });
  registry.register({ name: 'provider-b', actions: ['test_action'], provider: fakeProvider });
  const pool = {
    query() { throw new Error('Ambiguous actions must not touch the database.'); },
    connect() { throw new Error('Ambiguous actions must not claim work.'); },
  } as unknown as Pool;
  assert.deepEqual(await dispatchNextRegisteredTaskExecution({
    pool, registry, workerId: 'unit-test-worker',
  }), { status: 'idle', reason: 'no_provider_actions_registered' });
});
