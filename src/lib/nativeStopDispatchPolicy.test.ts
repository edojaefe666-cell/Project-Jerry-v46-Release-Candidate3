import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeStopDispatchKey, shouldDispatchPendingNativeStop } from './nativeStopDispatchPolicy.ts';

test('does not redispatch the same pending stop for the same owner after token refresh', () => {
  const key = nativeStopDispatchKey('owner-a', 'request-123');
  assert.equal(shouldDispatchPendingNativeStop(key, 'owner-a', 'request-123'), false);
});

test('dispatches a pending stop when a different owner becomes authenticated', () => {
  const key = nativeStopDispatchKey('owner-a', 'request-123');
  assert.equal(shouldDispatchPendingNativeStop(key, 'owner-b', 'request-123'), true);
});

test('dispatches a new pending stop request for the same owner', () => {
  const key = nativeStopDispatchKey('owner-a', 'request-123');
  assert.equal(shouldDispatchPendingNativeStop(key, 'owner-a', 'request-456'), true);
});

test('dispatches when no prior auth-triggered attempt exists', () => {
  assert.equal(shouldDispatchPendingNativeStop(null, 'owner-a', 'request-123'), true);
});
