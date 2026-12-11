import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBettingHistoryRequest, type BettingHistoryApiDependencies } from './bettingHistoryApi.ts';
import type { BettingHistoryStore } from './bettingHistoryStore.ts';

function setup(overrides: Partial<BettingHistoryApiDependencies> = {}) {
  const calls: { method: string; args: unknown[] }[] = [];
  const store = {
    async recordPrediction(record: unknown) { calls.push({ method: 'recordPrediction', args: [record] }); },
    async settlePrediction(record: unknown) { calls.push({ method: 'settlePrediction', args: [record] }); },
    async listHistory(ownerUid: string, limit: number) {
      calls.push({ method: 'listHistory', args: [ownerUid, limit] });
      return [];
    },
  } as unknown as BettingHistoryStore;
  const dependencies: BettingHistoryApiDependencies = {
    store,
    authenticate: async () => ({ ownerUid: 'verified-owner' }),
    isEmergencyStopped: async () => false,
    ...overrides,
  };
  return { dependencies, calls };
}

test('rejects unauthenticated reads and writes before touching storage', async () => {
  const { dependencies, calls } = setup({ authenticate: async () => null });
  const response = await handleBettingHistoryRequest({ method: 'GET' }, dependencies);
  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test('derives prediction owner from verified principal, not client body', async () => {
  const { dependencies, calls } = setup();
  const response = await handleBettingHistoryRequest({
    method: 'POST',
    body: {
      action: 'record-prediction', id: 'p1', ownerUid: 'attacker',
      eventName: 'Home vs Away', market: '1X2', selection: 'Home',
      confidenceBasis: 'model-estimate',
    },
  }, dependencies);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);

  const accepted = await handleBettingHistoryRequest({
    method: 'POST',
    body: {
      action: 'record-prediction', id: 'p2',
      eventName: 'Home vs Away', market: '1X2', selection: 'Home',
      confidenceBasis: 'model-estimate',
    },
  }, dependencies);
  assert.equal(accepted.status, 201);
  assert.equal((calls[0].args[0] as { ownerUid: string }).ownerUid, 'verified-owner');
});

test('settlement verifier and owner are both server-derived', async () => {
  const { dependencies, calls } = setup();
  const response = await handleBettingHistoryRequest({
    method: 'POST',
    body: {
      action: 'settle-prediction', id: 's1', predictionId: 'p1',
      ownerUid: 'other-owner', result: 'win', settledAt: '2026-12-05T10:00:00Z',
      evidenceUrls: ['https://official.example/result'],
    },
  }, dependencies);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);

  const accepted = await handleBettingHistoryRequest({
    method: 'POST',
    body: {
      action: 'settle-prediction', id: 's2', predictionId: 'p1',
      result: 'win', settledAt: '2026-12-05T10:00:00Z',
      evidenceUrls: ['https://official.example/result'], ownerConfirmed: true,
    },
  }, dependencies);
  assert.equal(accepted.status, 201);
  const saved = calls[0].args[0] as { ownerUid: string; verifiedBy: string };
  assert.equal(saved.ownerUid, 'verified-owner');
  assert.equal(saved.verifiedBy, 'verified-owner');
});

test('emergency stop blocks writes but allows owner-scoped history reads', async () => {
  const { dependencies, calls } = setup({ isEmergencyStopped: async () => true });
  const write = await handleBettingHistoryRequest({
    method: 'POST',
    body: { action: 'record-prediction', id: 'p1', eventName: 'A vs B', market: '1X2', selection: 'A', confidenceBasis: 'unverified' },
  }, dependencies);
  assert.equal(write.status, 423);
  assert.equal(calls.length, 0);

  const read = await handleBettingHistoryRequest({ method: 'GET', query: { limit: '25' } }, dependencies);
  assert.equal(read.status, 200);
  assert.deepEqual(calls[0].args, ['verified-owner', 25]);
});

test('rejects unsupported methods and invalid confidence basis', async () => {
  const { dependencies } = setup();
  assert.equal((await handleBettingHistoryRequest({ method: 'DELETE' }, dependencies)).status, 405);
  const response = await handleBettingHistoryRequest({
    method: 'POST',
    body: { action: 'record-prediction', id: 'p1', eventName: 'A vs B', market: '1X2', selection: 'A', confidenceBasis: 'guaranteed' },
  }, dependencies);
  assert.equal(response.status, 400);
});

test('ignores owner UID supplied in read query and uses authenticated owner only', async () => {
  const { dependencies, calls } = setup();
  const response = await handleBettingHistoryRequest({
    method: 'GET',
    query: { ownerUid: 'attacker-controlled-owner', limit: '10' },
  }, dependencies);
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0].args, ['verified-owner', 10]);
});

test('fails closed if emergency-stop state cannot be read', async () => {
  const { dependencies, calls } = setup({
    isEmergencyStopped: async () => { throw new Error('stop service unavailable'); },
  });
  const response = await handleBettingHistoryRequest({
    method: 'POST',
    body: {
      action: 'record-prediction', id: 'p-fail-closed',
      eventName: 'Home vs Away', market: '1X2', selection: 'Home',
      confidenceBasis: 'unverified',
    },
  }, dependencies);
  assert.equal(response.status, 503);
  assert.equal(calls.length, 0);
});

test('authentication errors fail closed for all operations', async () => {
  const { dependencies, calls } = setup({
    authenticate: async () => { throw new Error('session verifier unavailable'); },
  });
  const response = await handleBettingHistoryRequest({
    method: 'POST',
    body: { action: 'record-prediction' },
  }, dependencies);
  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test('rejects invalid history pagination without reading storage', async () => {
  const { dependencies, calls } = setup();
  const response = await handleBettingHistoryRequest({
    method: 'GET', query: { limit: '501' },
  }, dependencies);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('requires explicit owner confirmation before settlement', async () => {
  const { dependencies, calls } = setup();
  const response = await handleBettingHistoryRequest({
    method: 'POST',
    body: {
      action: 'settle-prediction', id: 's3', predictionId: 'p1',
      result: 'win', settledAt: '2026-12-05T10:00:00Z',
      evidenceUrls: ['https://official.example/result'], ownerConfirmed: false,
    },
  }, dependencies);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});
