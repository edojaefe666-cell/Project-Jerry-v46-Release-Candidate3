import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response, NextFunction } from 'express';
import { createRequireAuth } from '../middleware/authCore.ts';
import { createRealizedRevenueHandler, type RealizedRevenuePayload } from './realizedRevenueHandler.ts';

const payload: RealizedRevenuePayload = {
  allTimeUsd: 40,
  todayUsd: 10,
  weekUsd: 30,
  monthUsd: 40,
  transactionCount: 2,
  excludedCount: 1,
};

function responseHarness() {
  const state: { status?: number; body?: unknown; headers: Record<string, string> } = { headers: {} };
  const response = {
    status(code: number) { state.status = code; return this; },
    json(body: unknown) { state.body = body; return this; },
    setHeader(name: string, value: string) { state.headers[name] = value; return this; },
  } as unknown as Response;
  return { response, state };
}

async function requestThroughAuth(
  authorization: string | undefined,
  verifiedUid: string,
  configuredOwner: string,
  readForOwner: (uid: string) => Promise<RealizedRevenuePayload>,
) {
  const request = {
    headers: authorization === undefined ? {} : { authorization },
  } as unknown as Request & { user?: { uid: string } };
  const { response, state } = responseHarness();
  let readerCalls = 0;
  const auth = createRequireAuth(
    async (_token, checkRevoked) => {
      assert.equal(checkRevoked, true);
      return { uid: verifiedUid } as never;
    },
    { ownerUid: configuredOwner, requireOwner: true },
  );
  const handler = createRealizedRevenueHandler(async (uid) => {
    readerCalls += 1;
    return readForOwner(uid);
  });
  await auth(request as never, response, (() => {
    void handler(request, response, (() => undefined) as NextFunction);
  }) as NextFunction);
  // The auth middleware awaits token verification but Express next() does not
  // await downstream handlers; allow the delegated handler's promise to settle.
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  return { state, readerCalls };
}

test('composed auth boundary blocks missing bearer token before revenue read', async () => {
  const result = await requestThroughAuth(undefined, 'owner-1', 'owner-1', async () => payload);
  assert.equal(result.state.status, 401);
  assert.equal(result.readerCalls, 0);
});

test('composed auth boundary passes only verified owner UID to revenue reader', async () => {
  let queriedUid = '';
  const result = await requestThroughAuth('Bearer valid-token', 'owner-1', 'owner-1', async (uid) => {
    queriedUid = uid;
    return payload;
  });
  assert.equal(result.state.status, 200);
  assert.equal(queriedUid, 'owner-1');
  assert.equal(result.readerCalls, 1);
  assert.equal(result.state.headers['Cache-Control'], 'no-store');
});

test('composed auth boundary rejects a valid token belonging to another account', async () => {
  const result = await requestThroughAuth('Bearer other-token', 'other-user', 'owner-1', async () => payload);
  assert.equal(result.state.status, 403);
  assert.equal(result.readerCalls, 0);
});
