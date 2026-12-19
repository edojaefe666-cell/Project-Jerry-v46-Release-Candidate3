import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthRequest } from '../middleware/authCore.ts';
import type { Response } from 'express';
import { createOwnerMemoryRecoveryRouteHandlers } from './ownerMemoryRecoveryRoutes.ts';

const envelope = {
  version: 1 as const,
  algorithm: 'HKDF-SHA256-AES-256-GCM' as const,
  context: { ownerUid: 'owner-123', keyVersion: 1 },
  salt: 'A'.repeat(43), iv: 'B'.repeat(16), ciphertext: 'C'.repeat(64),
};
function harness(overrides: Partial<Parameters<typeof createOwnerMemoryRecoveryRouteHandlers>[0]> = {}) {
  const calls: Record<string, unknown> = { lease: 0, created: 0, retrieved: 0 };
  const deps = {
    hasRecentAuthentication: (authTime: number | undefined) => authTime === 1,
    withExecutionLease: async <T>(work: () => Promise<T>) => { calls.lease = Number(calls.lease) + 1; return work(); },
    validateEnvelope: (value: unknown, uid: string) =>
      (value as typeof envelope)?.context?.ownerUid === uid ? null : 'owner context invalid',
    isConflict: (error: unknown) => error instanceof Error && error.message === 'conflict',
    createEnvelope: async (uid: string, email: string, value: typeof envelope) => {
      calls.created = Number(calls.created) + 1; calls.createArgs = { uid, email, value }; return { ...value, id: 'stored' };
    },
    getEnvelope: async (uid: string, email: string, version: number) => {
      calls.retrieved = Number(calls.retrieved) + 1; calls.getArgs = { uid, email, version }; return null;
    },
    ...overrides,
  };
  const responseState: { status?: number; body?: unknown; headers: Record<string,string> } = { headers: {} };
  const res = {
    setHeader(name: string, value: string) { responseState.headers[name] = value; return this; },
    status(code: number) { responseState.status = code; return this; },
    json(body: unknown) { responseState.body = body; return this; },
  } as unknown as Response;
  const req = (value: Record<string, unknown> = {}) => ({
    user: { uid: 'owner-123', email: 'owner@example.invalid', auth_time: 1 },
    body: { envelope }, params: { keyVersion: '1' }, ...value,
  } as unknown as AuthRequest);
  return { handlers: createOwnerMemoryRecoveryRouteHandlers(deps), calls, responseState, res, req, deps };
}
function assertNoStore(headers: Record<string, string>) {
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(headers.Pragma, 'no-cache');
}

test('store rejects stale authentication before storage or execution lease and never caches response', async () => {
  const h = harness();
  await h.handlers.store(h.req({ user: { uid: 'owner-123', email: 'x', auth_time: 0 } }), h.res);
  assert.equal(h.responseState.status, 401);
  assert.equal(h.calls.lease, 0);
  assert.equal(h.calls.created, 0);
  assertNoStore(h.responseState.headers);
});

test('store rejects secret-bearing or extra-property payloads before persistence', async () => {
  for (const body of [{ envelope, recoveryKey: 'offline-secret' }, { envelope, plaintextKey: 'cleartext' }, null]) {
    const h = harness();
    await h.handlers.store(h.req({ body }), h.res);
    assert.equal(h.responseState.status, 400);
    assert.equal(h.calls.created, 0);
    assertNoStore(h.responseState.headers);
  }
});

test('store validates owner binding, uses execution lease and returns no-store headers', async () => {
  const h = harness();
  await h.handlers.store(h.req(), h.res);
  assert.equal(h.responseState.status, 201);
  assert.equal(h.calls.lease, 1);
  assert.equal(h.calls.created, 1);
  assertNoStore(h.responseState.headers);
  assert.deepEqual(h.calls.createArgs, { uid: 'owner-123', email: 'owner@example.invalid', value: envelope });
});

test('store maps immutable duplicate conflict to 409 and storage outage to 503 without caching', async () => {
  const conflict = harness({ createEnvelope: async () => { throw new Error('conflict'); } });
  await conflict.handlers.store(conflict.req(), conflict.res);
  assert.equal(conflict.responseState.status, 409);
  assertNoStore(conflict.responseState.headers);
  const outage = harness({ createEnvelope: async () => { throw new Error('database unavailable'); } });
  await outage.handlers.store(outage.req(), outage.res);
  assert.equal(outage.responseState.status, 503);
  assertNoStore(outage.responseState.headers);
});

test('retrieve rejects stale authentication and noncanonical versions without caching', async () => {
  const stale = harness();
  await stale.handlers.retrieve(stale.req({ user: { uid: 'owner-123', auth_time: 0 } }), stale.res);
  assert.equal(stale.responseState.status, 401);
  assertNoStore(stale.responseState.headers);
  const invalid = harness();
  await invalid.handlers.retrieve(invalid.req({ params: { keyVersion: '01' } }), invalid.res);
  assert.equal(invalid.responseState.status, 400);
  assert.equal(invalid.calls.retrieved, 0);
  assertNoStore(invalid.responseState.headers);
});

test('retrieve returns no-store 404 for absent envelope and 503 for storage outage', async () => {
  const absent = harness();
  await absent.handlers.retrieve(absent.req(), absent.res);
  assert.equal(absent.responseState.status, 404);
  assertNoStore(absent.responseState.headers);
  const outage = harness({ getEnvelope: async () => { throw new Error('database unavailable'); } });
  await outage.handlers.retrieve(outage.req(), outage.res);
  assert.equal(outage.responseState.status, 503);
  assertNoStore(outage.responseState.headers);
});

test('retrieve returns ciphertext envelope with no-store headers when present', async () => {
  const h = harness({ getEnvelope: async () => envelope });
  await h.handlers.retrieve(h.req(), h.res);
  assert.equal(h.responseState.status, undefined);
  assert.deepEqual(h.responseState.body, { envelope });
  assertNoStore(h.responseState.headers);
  assert.deepEqual(h.calls.getArgs, { uid: 'owner-123', email: 'owner@example.invalid', version: 1 });
});
