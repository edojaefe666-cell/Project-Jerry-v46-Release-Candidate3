import test from 'node:test';
import assert from 'node:assert/strict';
import { getIdentityBoundIdToken } from './authIdentity.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('returns a token when the initiating Firebase identity remains current', async () => {
  const user = { uid: 'owner-a', getIdToken: async () => 'token-a' };
  assert.equal(await getIdentityBoundIdToken(user, () => 'owner-a'), 'token-a');
});

test('rejects a delayed token when Firebase identity changes before resolution', async () => {
  const pending = deferred<string>();
  let currentUid: string | null = 'owner-a';
  const user = { uid: 'owner-a', getIdToken: () => pending.promise };
  const request = getIdentityBoundIdToken(user, () => currentUid);
  currentUid = 'owner-b';
  pending.resolve('stale-token-a');
  await assert.rejects(request, /signed-in owner changed/);
});

test('supports an explicit forced refresh while preserving identity binding', async () => {
  let forceRefresh = false;
  const user = { uid: 'owner-a', getIdToken: async (force?: boolean) => {
    forceRefresh = force === true;
    return 'fresh-token';
  } };
  assert.equal(await getIdentityBoundIdToken(user, () => 'owner-a', true), 'fresh-token');
  assert.equal(forceRefresh, true);
});
