import test from 'node:test';
import assert from 'node:assert/strict';
import { isFirebaseAuthenticationRecent, createRequireRecentAuth } from './recentAuth.ts';
import type { AuthRequest } from './authCore.ts';
import type { Response } from 'express';

test('recent Firebase authentication accepts the exact five-minute boundary', () => {
  assert.equal(isFirebaseAuthenticationRecent(1_000, 1_300), true);
});

test('recent Firebase authentication rejects authentication older than five minutes', () => {
  assert.equal(isFirebaseAuthenticationRecent(999, 1_300), false);
});

test('recent Firebase authentication rejects missing, malformed and unsafe auth_time', () => {
  for (const value of [undefined, null, '1000', 1000.5, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
    assert.equal(isFirebaseAuthenticationRecent(value, 1_100), false);
  }
});

test('recent Firebase authentication rejects future auth_time and invalid server time', () => {
  assert.equal(isFirebaseAuthenticationRecent(1_101, 1_100), false);
  assert.equal(isFirebaseAuthenticationRecent(1_000, Number.NaN), false);
});

test('recent Firebase authentication rejects invalid policy windows', () => {
  assert.equal(isFirebaseAuthenticationRecent(1_000, 1_100, 0), false);
  assert.equal(isFirebaseAuthenticationRecent(1_000, 1_100, 1.5), false);
});

test('recent-auth middleware blocks missing or stale authentication and admits fresh verified claims', () => {
  const middleware = createRequireRecentAuth(() => 1_300);
  const invoke = (authTime: unknown) => {
    let statusCode = 0;
    let responseBody: unknown;
    let nextCalled = false;
    const req = { user: { uid: 'owner-test-uid', auth_time: authTime } } as unknown as AuthRequest;
    const res = {
      status(code: number) { statusCode = code; return this; },
      json(body: unknown) { responseBody = body; return this; },
    } as unknown as Response;
    middleware(req, res, () => { nextCalled = true; });
    return { statusCode, responseBody, nextCalled };
  };

  assert.equal(invoke(undefined).statusCode, 401);
  assert.equal(invoke(999).statusCode, 401);
  assert.equal(invoke(1_000).nextCalled, true);
  assert.equal(invoke(1_000).statusCode, 0);
});
