import assert from 'node:assert/strict';
import test from 'node:test';
import { ExecutionRegistry } from './executionRegistry.ts';

test('owner stop aborts all registered in-flight work', () => {
  const registry = new ExecutionRegistry(false);
  const first = registry.register();
  const second = registry.register();
  assert.equal(registry.activeCount, 2);
  registry.setStopped(true, 'Owner emergency stop');
  assert.equal(first.signal.aborted, true);
  assert.equal(second.signal.aborted, true);
  assert.equal(registry.isStopped, true);
  first.release();
  second.release();
  assert.equal(registry.activeCount, 0);
});

test('work registered during emergency stop is aborted immediately', () => {
  const registry = new ExecutionRegistry(true);
  const execution = registry.register();
  assert.equal(execution.signal.aborted, true);
  execution.release();
  assert.equal(registry.activeCount, 0);
});

test('explicit recovery allows new work without reviving aborted work', () => {
  const registry = new ExecutionRegistry(false);
  const beforeStop = registry.register();
  registry.setStopped(true);
  registry.setStopped(false);
  const afterResume = registry.register();
  assert.equal(beforeStop.signal.aborted, true);
  assert.equal(afterResume.signal.aborted, false);
  assert.equal(registry.isStopped, false);
  beforeStop.release();
  afterResume.release();
  assert.equal(registry.activeCount, 0);
});

test('release is idempotent and does not leak registrations', () => {
  const registry = new ExecutionRegistry(false);
  const execution = registry.register();
  execution.release();
  execution.release();
  assert.equal(registry.activeCount, 0);
});

test('individual cancellation aborts only its own execution', () => {
  const registry = new ExecutionRegistry(false);
  const disconnected = registry.register();
  const unrelated = registry.register();
  disconnected.cancel('Client disconnected');
  assert.equal(disconnected.signal.aborted, true);
  assert.equal(unrelated.signal.aborted, false);
  assert.equal(registry.isStopped, false);
  disconnected.release();
  unrelated.release();
});

test('older shared stop snapshot cannot overwrite a newer owner recovery', () => {
  const registry = new ExecutionRegistry(true);
  assert.equal(registry.synchronizeSharedState(false, 8, 'owner recovery'), true);
  assert.equal(registry.isStopped, false);
  assert.equal(registry.synchronizeSharedState(true, 7, 'delayed stop poll'), false);
  assert.equal(registry.isStopped, false);
  assert.equal(registry.lastSharedEpoch, 8);
});

test('older shared recovery snapshot cannot clear a newer emergency stop', () => {
  const registry = new ExecutionRegistry(false);
  const active = registry.register();
  assert.equal(registry.synchronizeSharedState(true, 9, 'owner emergency stop'), true);
  assert.equal(active.signal.aborted, true);
  assert.equal(registry.synchronizeSharedState(false, 8, 'delayed recovery poll'), false);
  assert.equal(registry.isStopped, true);
  assert.equal(registry.lastSharedEpoch, 9);
  active.release();
});

test('same shared epoch cannot represent conflicting stop states', () => {
  const registry = new ExecutionRegistry(false);
  registry.synchronizeSharedState(true, 3, 'owner emergency stop');
  assert.throws(
    () => registry.synchronizeSharedState(false, 3, 'conflicting stale recovery'),
    /Conflicting shared emergency-stop state/,
  );
  assert.equal(registry.isStopped, true);
});

test('local hard-stop override remains active for the same shared recovery epoch', () => {
  const registry = new ExecutionRegistry(true);
  registry.synchronizeSharedState(false, 4, 'shared owner recovery');
  registry.setStopped(true, 'local out-of-band hard stop');
  registry.synchronizeSharedState(false, 4, 'same shared owner recovery');
  assert.equal(registry.isStopped, true);
});
