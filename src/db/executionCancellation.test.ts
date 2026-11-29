import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyInterruptedProviderCall,
  createExecutionCancellationGuard,
} from './executionCancellation.ts';

test('cancellation guard admits only the current running epoch', async () => {
  const guard = await createExecutionCancellationGuard({
    admittedEpoch: 4,
    readControl: async () => ({ stopped: false, epoch: 4 }),
    pollIntervalMs: 100,
  });
  try {
    await guard.assertCurrent();
    assert.equal(guard.signal.aborted, false);
  } finally {
    guard.close();
  }
});

test('owner stop notification aborts the provider signal without a database lease', async () => {
  let notify: (() => void) | undefined;
  let snapshot = { stopped: false, epoch: 9 };
  const guard = await createExecutionCancellationGuard({
    admittedEpoch: 9,
    readControl: async () => snapshot,
    subscribe: (listener) => {
      notify = listener;
      return () => { notify = undefined; };
    },
  });
  snapshot = { stopped: true, epoch: 10 };
  notify?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(guard.signal.aborted, true);
  await assert.rejects(guard.assertCurrent(), /emergency stop is engaged/);
  guard.close();
  assert.equal(notify, undefined);
});

test('stop followed by resume still invalidates an older admitted epoch', async () => {
  const guard = await createExecutionCancellationGuard({
    admittedEpoch: 3,
    readControl: async () => ({ stopped: false, epoch: 5 }),
  });
  try {
    assert.equal(guard.signal.aborted, true);
    await assert.rejects(guard.assertCurrent(), /epoch changed/);
  } finally {
    guard.close();
  }
});

test('control database failure aborts closed before provider dispatch', async () => {
  await assert.rejects(
    createExecutionCancellationGuard({
      admittedEpoch: 1,
      readControl: async () => { throw new Error('database unavailable'); },
    }),
    /fail|cancelled/i,
  );
});

test('parent cancellation is inherited by the provider signal', async () => {
  const parent = new AbortController();
  const guard = await createExecutionCancellationGuard({
    admittedEpoch: 2,
    readControl: async () => ({ stopped: false, epoch: 2 }),
    parentSignal: parent.signal,
  });
  parent.abort(new Error('owner cancelled task'));
  assert.equal(guard.signal.aborted, true);
  assert.match(String(guard.signal.reason), /owner cancelled task/);
  guard.close();
});

test('interrupted provider calls are never blindly retried', () => {
  assert.equal(classifyInterruptedProviderCall({
    dispatchStarted: false, providerConfirmedNotAccepted: false,
  }), 'cancelled_before_dispatch');
  assert.equal(classifyInterruptedProviderCall({
    dispatchStarted: true, providerConfirmedNotAccepted: true,
  }), 'safe_to_retry');
  assert.equal(classifyInterruptedProviderCall({
    dispatchStarted: true, providerConfirmedNotAccepted: false,
  }), 'reconciliation_required');
});
