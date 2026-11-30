import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  TaskExecutionProvider,
  TaskExecutionProviderRequest,
  TaskExecutionProviderReceipt,
} from './taskExecutionProvider.ts';

/**
 * A deterministic provider-side idempotency simulator. It models the
 * authenticated provider account + action namespace and stores the first
 * payload/result for each native idempotency key.
 *
 * This is deliberately not a production provider and cannot make network
 * requests or perform external transactions.
 */
class FakeNativeIdempotencyStore {
  private readonly records = new Map<string, {
    payload: string;
    receipt: TaskExecutionProviderReceipt;
  }>();
  sideEffects = 0;
  readonly receivedKeys: string[] = [];

  execute(
    account: string,
    action: string,
    key: string,
    payload: Record<string, unknown>,
  ): TaskExecutionProviderReceipt {
    this.receivedKeys.push(key);
    const namespace = JSON.stringify([account, action, key]);
    const canonicalPayload = JSON.stringify(payload);
    const existing = this.records.get(namespace);
    if (existing) {
      if (existing.payload !== canonicalPayload) {
        throw new Error('Native idempotency key was reused with a different payload.');
      }
      return existing.receipt;
    }

    this.sideEffects += 1;
    const receipt = Object.freeze({
      externalReference: `fake-receipt-${this.sideEffects}`,
      result: { accepted: true, simulated: true },
    });
    this.records.set(namespace, { payload: canonicalPayload, receipt });
    return receipt;
  }
}

function createFakeProvider(
  account: string,
  native: FakeNativeIdempotencyStore,
): TaskExecutionProvider {
  return {
    async execute(request: TaskExecutionProviderRequest) {
      assert.equal(request.signal.aborted, false);
      // The adapter forwards the exact Jerry key to the provider-native layer.
      return native.execute(account, request.action, request.idempotencyKey, request.payload);
    },
  };
}

function request(overrides: Partial<TaskExecutionProviderRequest> = {}): TaskExecutionProviderRequest {
  return {
    executionId: 'execution-1',
    idempotencyKey: 'jerry-test-key-0001',
    action: 'sandbox_operation',
    payload: { amount: 7, destination: 'sandbox-only' },
    signal: new AbortController().signal,
    ...overrides,
  };
}

test('adapter forwards the exact key and duplicate identical requests return the original receipt', async () => {
  const native = new FakeNativeIdempotencyStore();
  const provider = createFakeProvider('sandbox-account-a', native);
  const first = await provider.execute(request());
  const second = await provider.execute(request({ executionId: 'execution-2' }));

  assert.deepEqual(second, first);
  assert.equal(native.sideEffects, 1, 'Native layer must apply the side effect once.');
  assert.deepEqual(native.receivedKeys, ['jerry-test-key-0001', 'jerry-test-key-0001']);
});

test('native layer rejects reuse of a key with a changed payload', async () => {
  const native = new FakeNativeIdempotencyStore();
  const provider = createFakeProvider('sandbox-account-a', native);
  await provider.execute(request());

  await assert.rejects(
    provider.execute(request({ payload: { amount: 8, destination: 'sandbox-only' } })),
    /different payload/,
  );
  assert.equal(native.sideEffects, 1, 'Changed-payload replay must not create a second side effect.');
});

test('idempotency namespace is isolated by authenticated account and action', async () => {
  const native = new FakeNativeIdempotencyStore();
  const accountA = createFakeProvider('sandbox-account-a', native);
  const accountB = createFakeProvider('sandbox-account-b', native);

  const first = await accountA.execute(request());
  const otherAccount = await accountB.execute(request());
  const otherAction = await accountA.execute(request({ action: 'different_sandbox_operation' }));

  assert.notEqual(otherAccount.externalReference, first.externalReference);
  assert.notEqual(otherAction.externalReference, first.externalReference);
  assert.equal(native.sideEffects, 3);
});

test('same account, action, and key with identical payload remains single-flight across calls', async () => {
  const native = new FakeNativeIdempotencyStore();
  const provider = createFakeProvider('sandbox-account-a', native);
  const results = await Promise.all([
    provider.execute(request()),
    provider.execute(request({ executionId: 'execution-concurrent-2' })),
    provider.execute(request({ executionId: 'execution-concurrent-3' })),
  ]);

  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
  assert.equal(native.sideEffects, 1);
});
