import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { createRealizedRevenueHandler, type RealizedRevenuePayload } from './realizedRevenueHandler.ts';

const valid: RealizedRevenuePayload = {
  allTimeUsd: 125.5,
  todayUsd: 25.5,
  weekUsd: 75.5,
  monthUsd: 125.5,
  transactionCount: 3,
  excludedCount: 2,
};

function harness(uid?: string) {
  const state: { status?: number; body?: unknown; headers: Record<string, string>; calls: string[] } = {
    headers: {},
    calls: [],
  };
  const req = { user: uid === undefined ? undefined : { uid } } as unknown as Request;
  const res = {
    status(code: number) { state.status = code; return this; },
    json(body: unknown) { state.body = body; return this; },
    setHeader(name: string, value: string) { state.headers[name] = value; return this; },
  } as unknown as Response;
  return { req, res, state };
}

async function invoke(uid: string | undefined, reader: (ownerUid: string) => Promise<unknown>) {
  const h = harness(uid);
  const handler = createRealizedRevenueHandler(reader as (ownerUid: string) => Promise<RealizedRevenuePayload>);
  await handler(h.req, h.res, () => undefined);
  return h.state;
}

test('returns 401 without an authenticated owner and does not query data', async () => {
  let calls = 0;
  const result = await invoke(undefined, async () => { calls += 1; return valid; });
  assert.equal(result.status, 401);
  assert.equal(calls, 0);
});

test('returns owner-scoped verified totals and disables caching', async () => {
  const owners: string[] = [];
  const result = await invoke('owner-123', async (uid) => { owners.push(uid); return valid; });
  assert.deepEqual(owners, ['owner-123']);
  assert.equal(result.status, 200);
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.deepEqual(result.body, { source: 'verified-ledger-and-journal', ...valid });
});

test('returns generic 500 when the database reader fails', async () => {
  const result = await invoke('owner-123', async () => { throw new Error('private database details'); });
  assert.equal(result.status, 500);
  assert.deepEqual(result.body, { error: 'Verified realized revenue is temporarily unavailable.' });
  assert.equal(JSON.stringify(result.body).includes('private database details'), false);
});

test('rejects malformed, negative, non-finite and fractional count payloads', async () => {
  const invalid: unknown[] = [
    null,
    [],
    {},
    { ...valid, allTimeUsd: Number.NaN },
    { ...valid, todayUsd: -1 },
    { ...valid, transactionCount: 1.5 },
    { ...valid, excludedCount: Number.POSITIVE_INFINITY },
    { ...valid, monthUsd: '125.50' },
  ];
  for (const payload of invalid) {
    const result = await invoke('owner-123', async () => payload);
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, { error: 'Verified realized revenue is temporarily unavailable.' });
    assert.equal(result.headers['Cache-Control'], undefined);
  }
});

test('rejects empty owner identity without invoking the reader', async () => {
  let calls = 0;
  const result = await invoke('   ', async () => { calls += 1; return valid; });
  assert.equal(result.status, 401);
  assert.equal(calls, 0);
});
