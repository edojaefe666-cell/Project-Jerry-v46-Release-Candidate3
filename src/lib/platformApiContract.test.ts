import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlatformApiClient, validatePlatformApiOrigin } from './platformApiContract.ts';

test('accepts only a clean HTTPS API origin', () => {
  assert.equal(validatePlatformApiOrigin('https://api.jerry.example/'), 'https://api.jerry.example');
  for (const value of [
    'http://api.jerry.example',
    'https://user:pass@api.jerry.example',
    'https://api.jerry.example/path',
    'https://api.jerry.example?debug=1',
    'https://localhost',
    'https://backend.invalid',
  ]) assert.throws(() => validatePlatformApiOrigin(value));
});

test('sends requests only to canonical API paths with an identity-bound token', async () => {
  let currentUid: string | null = 'owner-a';
  const captured: Array<{ url: string; init?: RequestInit }> = [];
  const request = createPlatformApiClient({
    apiOrigin: 'https://api.jerry.example',
    getCurrentSession: () => ({
      uid: 'owner-a',
      getIdToken: async () => 'owner-a-token',
    }),
    getCurrentUid: () => currentUid,
    createIdempotencyKey: () => 'stable-test-key',
    fetchImpl: async (input, init) => {
      captured.push({ url: String(input), init });
      return new Response('{}', { status: 200 });
    },
  });
  await request('/api/gsc/commerce/orders', {
    method: 'POST',
    body: JSON.stringify({ offerId: 'offer-1' }),
  });
  const sent = captured[0];
  assert.ok(sent);
  assert.equal(sent.url, 'https://api.jerry.example/api/gsc/commerce/orders');
  const headers = new Headers(sent.init?.headers);
  assert.equal(headers.get('authorization'), 'Bearer owner-a-token');
  assert.equal(headers.get('idempotency-key'), 'stable-test-key');
  assert.equal(headers.get('content-type'), 'application/json');
  assert.equal(sent.init?.redirect, 'error');
});

test('rejects a token resolved after the active owner changes', async () => {
  let currentUid: string | null = 'owner-a';
  let resolveToken!: (token: string) => void;
  const request = createPlatformApiClient({
    apiOrigin: 'https://api.jerry.example',
    getCurrentSession: () => ({
      uid: 'owner-a',
      getIdToken: () => new Promise<string>((resolve) => { resolveToken = resolve; }),
    }),
    getCurrentUid: () => currentUid,
    fetchImpl: fetch,
  });
  const pending = request('/api/me');
  currentUid = 'owner-b';
  resolveToken('stale-token');
  await assert.rejects(pending, /owner changed/);
});

test('rejects non-API paths and missing sessions before network access', async () => {
  const request = createPlatformApiClient({
    apiOrigin: 'https://api.jerry.example',
    getCurrentSession: () => null,
    getCurrentUid: () => null,
    fetchImpl: fetch,
  });
  await assert.rejects(request('/health'), /canonical \/api routes/);
  await assert.rejects(request('/api/me'), /Sign in to Jerry/);
});

test('requires idempotency keys for writes when no generator is supplied', async () => {
  const request = createPlatformApiClient({
    apiOrigin: 'https://api.jerry.example',
    getCurrentSession: () => ({ uid: 'owner-a', getIdToken: async () => 'token' }),
    getCurrentUid: () => 'owner-a',
    fetchImpl: fetch,
  });
  await assert.rejects(request('/api/records', { method: 'POST', body: '{}' }), /idempotency-key generator/);
});
