import test from 'node:test';
import assert from 'node:assert/strict';
import { awaitProviderResultOrAbort, createProviderExecutionDeadline, createSingleFlightHeartbeat, validateProviderResultMetadata } from './taskExecutionProvider.ts';
import { classifyInterruptedProviderCall } from './executionCancellation.ts';

test('provider result metadata accepts bounded JSON-safe public fields', () => {
  assert.deepEqual(validateProviderResultMetadata({
    receiptType: 'transfer',
    settled: true,
    amountMinor: 1250,
    tags: ['confirmed', 'external'],
    details: { providerCode: 'OK' },
  }), {
    receiptType: 'transfer',
    settled: true,
    amountMinor: 1250,
    tags: ['confirmed', 'external'],
    details: { providerCode: 'OK' },
  });
});

test('provider result metadata rejects credential-like keys at every depth', () => {
  for (const value of [
    { accessToken: 'secret-value' },
    { details: { api_key: 'secret-value' } },
    { payment: { privateKey: 'secret-value' } },
    { auth: { authorization: 'Bearer secret-value' } },
  ]) {
    assert.throws(() => validateProviderResultMetadata(value), /sensitive field/);
  }
});

test('provider result metadata rejects non-object and non-JSON values', () => {
  assert.throws(() => validateProviderResultMetadata('receipt'), /plain JSON object/);
  assert.throws(() => validateProviderResultMetadata(['receipt']), /plain JSON object/);
  assert.throws(() => validateProviderResultMetadata({ amount: Number.NaN }), /non-finite/);
  assert.throws(() => validateProviderResultMetadata({ optional: undefined }), /JSON-safe/);
  assert.throws(() => validateProviderResultMetadata({ date: new Date() }), /JSON-safe/);
});

test('provider result metadata enforces nesting, array, string, and byte limits', () => {
  assert.throws(() => validateProviderResultMetadata({
    a: { b: { c: { d: { e: { f: { g: 'too deep' } } } } } },
  }), /nesting depth/);
  assert.throws(() => validateProviderResultMetadata({ items: Array(101).fill('x') }), /oversized array/);
  assert.throws(() => validateProviderResultMetadata({ note: 'x'.repeat(2_001) }), /oversized string/);
  assert.throws(() => validateProviderResultMetadata({ notes: Array(9).fill('x'.repeat(1_900)) }), /size limit/);
});

test('undefined provider metadata remains omitted', () => {
  assert.equal(validateProviderResultMetadata(undefined), undefined);
});

test('single-flight heartbeat never overlaps asynchronous renewals', async () => {
  let active = 0;
  let maximumActive = 0;
  let calls = 0;
  let releaseFirst: (() => void) | undefined;
  const first = new Promise<void>(resolve => { releaseFirst = resolve; });
  const heartbeat = createSingleFlightHeartbeat(async () => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    calls += 1;
    if (calls === 1) await first;
    active -= 1;
  });
  heartbeat.tick();
  await new Promise(resolve => setImmediate(resolve));
  heartbeat.tick();
  heartbeat.tick();
  assert.equal(calls, 1, 'ticks during a renewal must be coalesced');
  releaseFirst?.();
  await new Promise(resolve => setImmediate(resolve));
  heartbeat.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(maximumActive, 1);
  await heartbeat.stop();
  heartbeat.tick();
  assert.equal(calls, 2, 'stopped heartbeat must ignore future ticks');
});

test('heartbeat stop waits for an in-flight renewal', async () => {
  let release: (() => void) | undefined;
  let completed = false;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const heartbeat = createSingleFlightHeartbeat(async () => {
    await pending;
    completed = true;
  });
  heartbeat.tick();
  await new Promise(resolve => setImmediate(resolve));
  let stopped = false;
  const stopping = heartbeat.stop().then(() => { stopped = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, false);
  release?.();
  await stopping;
  assert.equal(completed, true);
  assert.equal(stopped, true);
});

test('interrupted dispatch is retryable only after explicit provider non-acceptance', () => {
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

test('provider wait stops on abort when adapter ignores cancellation and observes late rejection', async () => {
  const controller = new AbortController();
  let rejectProvider: ((error: Error) => void) | undefined;
  const providerOperation = new Promise<never>((_resolve, reject) => {
    rejectProvider = reject;
  });
  const waiting = awaitProviderResultOrAbort(providerOperation, controller.signal);
  controller.abort(new Error('owner emergency stop'));
  await assert.rejects(waiting, /owner emergency stop/);

  // The adapter may still finish after Jerry has quarantined the execution.
  // Its late rejection must be consumed rather than becoming unhandled.
  rejectProvider?.(new Error('late provider failure'));
  await new Promise(resolve => setImmediate(resolve));
});

test('provider wait rejects immediately when its signal is already aborted', async () => {
  const controller = new AbortController();
  controller.abort(new Error('stop already active'));
  await assert.rejects(
    awaitProviderResultOrAbort(Promise.resolve('late receipt'), controller.signal),
    /stop already active/,
  );
});


test('provider execution deadline aborts a non-cooperative adapter wait', async () => {
  const parent = new AbortController();
  const deadline = createProviderExecutionDeadline(parent.signal, 1_000);
  let rejectLate: ((error: Error) => void) | undefined;
  const operation = new Promise<never>((_resolve, reject) => { rejectLate = reject; });
  const waiting = awaitProviderResultOrAbort(operation, deadline.signal);
  await new Promise(resolve => setTimeout(resolve, 1_050));
  await assert.rejects(waiting, /deadline exceeded/);
  deadline.close();
  rejectLate?.(new Error('late provider rejection'));
  await new Promise(resolve => setImmediate(resolve));
});

test('provider execution deadline follows owner cancellation and validates its bound', async () => {
  const parent = new AbortController();
  assert.throws(() => createProviderExecutionDeadline(parent.signal, 999), /timeout/i);
  const deadline = createProviderExecutionDeadline(parent.signal, 1_000);
  parent.abort(new Error('owner emergency stop'));
  await assert.rejects(
    awaitProviderResultOrAbort(Promise.resolve('late receipt'),deadline.signal),
    /owner emergency stop/,
  );
  deadline.close();
});
