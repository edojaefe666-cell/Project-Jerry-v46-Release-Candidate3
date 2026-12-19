import test from 'node:test';
import assert from 'node:assert/strict';
import { returnNullOnNotFound } from './ownerMemoryRecoveryResult.ts';

class HttpFailure extends Error {
  constructor(readonly status: number) { super(`HTTP ${status}`); }
}

test('returns null only when the request classifier identifies HTTP 404', async () => {
  assert.equal(await returnNullOnNotFound(async () => { throw new HttpFailure(404); },
    (error) => error instanceof HttpFailure && error.status === 404), null);
});

test('preserves successful envelope responses unchanged', async () => {
  const envelope = { id: 'stored', version: 1, ciphertext: 'opaque' };
  assert.equal(await returnNullOnNotFound(async () => envelope,
    (error) => error instanceof HttpFailure && error.status === 404), envelope);
});

test('propagates authentication, service, and network failures', async () => {
  for (const failure of [new HttpFailure(401), new HttpFailure(503), new Error('network unavailable')]) {
    await assert.rejects(
      returnNullOnNotFound(async () => { throw failure; },
        (error) => error instanceof HttpFailure && error.status === 404),
      (error) => error === failure,
    );
  }
});
