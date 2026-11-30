import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskExecutionProviderRegistry } from './taskExecutionProviderRegistry.ts';
import type { TaskExecutionProvider } from './taskExecutionProvider.ts';

const fakeProvider: TaskExecutionProvider = {
  async execute() {
    return { externalReference: 'test-receipt' };
  },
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
  contractTestSha256: 'a'.repeat(64),
  verifiedAt: '2026-11-30T12:00:00.000Z',
  verifiedBy: 'test-reviewer',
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
    idempotency,
    verification,
  });
  assert.equal(registry.resolve('test-only-provider', 'test_action'), fakeProvider);
  assert.equal(registry.resolve('test-only-provider', 'outgoing_payment'), null);
  assert.equal(registry.resolve('another-provider', 'test_action'), null);
  assert.deepEqual(registry.list(), [{
    name: 'test-only-provider',
    actions: ['test_action'],
    idempotency,
    verificationStatus: 'verified',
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
  assert.throws(() => registry.register({ name: ' ', actions: ['x'], provider: fakeProvider, idempotency }), /normalized/);
  assert.throws(() => registry.register({ name: 'bad', actions: [], provider: fakeProvider, idempotency }), /allowlist/);
  assert.throws(() => registry.register({ name: 'bad', actions: ['x', 'x'], provider: fakeProvider, idempotency }), /allowlist/);
  assert.throws(() => registry.register({
    name: 'bad', actions: ['x'], provider: {} as TaskExecutionProvider, idempotency,
  }), /executable adapter/);
  assert.throws(() => registry.register({
    name: 'short-retention', actions: ['x'], provider: fakeProvider,
    idempotency: {...idempotency, retentionSeconds: 86_400},
  }), /seven days/);
  assert.throws(() => registry.register({
    name: 'weak-contract', actions: ['x'], provider: fakeProvider,
    idempotency: {...idempotency, sameKeyDifferentPayloadRejected: false as unknown as true},
  }), /seven days/);
  assert.throws(() => registry.register({
    name: 'bad-evidence', actions: ['x'], provider: fakeProvider, idempotency,
    verification: {...verification, contractTestSha256: 'not-a-hash'},
  }), /attestation/);
  registry.register({ name: 'only-once', actions: ['x'], provider: fakeProvider, idempotency });
  assert.equal(registry.resolve('only-once', 'x'), null, 'Unverified providers must not resolve for dispatch.');
  assert.deepEqual(registry.list(), [{
    name: 'only-once',
    actions: ['x'],
    idempotency,
    verificationStatus: 'unverified',
  }]);
  assert.deepEqual(registry.listUnambiguousActions(), [], 'Unverified actions must not be claimable.');
  assert.throws(() => registry.register({
    name: 'only-once', actions: ['x'], provider: fakeProvider, idempotency,
  }), /already registered/);
  registry.register({ name: 'second-provider', actions: ['x'], provider: fakeProvider, idempotency, verification });
  assert.equal(registry.resolveAction('x'), null, 'Ambiguous actions must never resolve to a provider.');
  assert.deepEqual(registry.listUnambiguousActions(), []);
});
