import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';
import type { TaskExecutionProvider } from './taskExecutionProvider.ts';

const fakeProvider: TaskExecutionProvider = {
  async execute() {
    return { externalReference: 'test-receipt' };
  },
};

test('provider registry is empty by default and unknown providers fail closed', () => {
  const registry = createTaskExecutionProviderRegistry();
  assert.deepEqual(registry.list(), []);
  assert.equal(registry.resolve('unknown', 'high_impact_change'), null);
});

test('provider registry resolves only explicitly registered actions', () => {
  const registry = createTaskExecutionProviderRegistry();
  registry.register({
    name: 'test-only-provider',
    actions: ['test_action'],
    provider: fakeProvider,
  });
  assert.equal(registry.resolve('test-only-provider', 'test_action'), fakeProvider);
  assert.equal(registry.resolve('test-only-provider', 'outgoing_payment'), null);
  assert.equal(registry.resolve('another-provider', 'test_action'), null);
  assert.deepEqual(registry.list(), [{
    name: 'test-only-provider',
    actions: ['test_action'],
  }]);
  assert.deepEqual(registry.listUnambiguousActions(), ['test_action']);
  assert.deepEqual(registry.resolveAction('test_action'), {
    name: 'test-only-provider',
    provider: fakeProvider,
  });
  assert.equal(registry.resolveAction('outgoing_payment'), null);
});

test('provider registry rejects duplicate, malformed, and empty registrations', () => {
  const registry = createTaskExecutionProviderRegistry();
  assert.throws(() => registry.register({ name: ' ', actions: ['x'], provider: fakeProvider }), /normalized/);
  assert.throws(() => registry.register({ name: 'bad', actions: [], provider: fakeProvider }), /allowlist/);
  assert.throws(() => registry.register({ name: 'bad', actions: ['x', 'x'], provider: fakeProvider }), /allowlist/);
  assert.throws(() => registry.register({
    name: 'bad', actions: ['x'], provider: {} as TaskExecutionProvider,
  }), /executable adapter/);
  registry.register({ name: 'only-once', actions: ['x'], provider: fakeProvider });
  assert.throws(() => registry.register({
    name: 'only-once', actions: ['x'], provider: fakeProvider,
  }), /already registered/);
  registry.register({ name: 'second-provider', actions: ['x'], provider: fakeProvider });
  assert.equal(registry.resolveAction('x'), null, 'Ambiguous actions must never resolve to a provider.');
  assert.deepEqual(registry.listUnambiguousActions(), []);
});
