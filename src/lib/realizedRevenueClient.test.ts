import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatestRevenueRequestGuard, loadVerifiedRealizedRevenue } from './realizedRevenueClient.ts';

const payload = {
  source: 'verified-ledger-and-journal',
  allTimeUsd: 100,
  todayUsd: 10,
  weekUsd: 40,
  monthUsd: 75,
  transactionCount: 4,
  excludedCount: 1,
};

test('sends authenticated no-store GET and returns validated totals', async () => {
  let requestArgs: unknown[] = [];
  const result = await loadVerifiedRealizedRevenue(async (url, init) => {
    requestArgs = [url, init];
    return { ok: true, json: async () => payload };
  }, 'fresh-id-token');
  assert.equal(result.allTimeUsd, 100);
  assert.equal(requestArgs[0], '/api/wallet/realized-revenue');
  assert.deepEqual(requestArgs[1], {
    method: 'GET',
    cache: 'no-store',
    headers: { Authorization: 'Bearer fresh-id-token', Accept: 'application/json' },
  });
});

test('does not issue a request when the identity token is missing', async () => {
  let calls = 0;
  await assert.rejects(() => loadVerifiedRealizedRevenue(async () => {
    calls += 1;
    return { ok: true, json: async () => payload };
  }, '  '));
  assert.equal(calls, 0);
});

test('keeps an unavailable response as an error rather than converting it to zero', async () => {
  await assert.rejects(() => loadVerifiedRealizedRevenue(async () => ({
    ok: false,
    json: async () => ({ source: 'verified-ledger-and-journal', ...payload }),
  }), 'fresh-id-token'));
});

test('recovers from a failed request when a later fresh request succeeds', async () => {
  let attempt = 0;
  const request = async () => {
    attempt += 1;
    if (attempt === 1) return { ok: false, json: async () => null };
    return { ok: true, json: async () => payload };
  };
  await assert.rejects(() => loadVerifiedRealizedRevenue(request, 'fresh-id-token'));
  const recovered = await loadVerifiedRealizedRevenue(request, 'fresh-id-token');
  assert.equal(attempt, 2);
  assert.equal(recovered.allTimeUsd, 100);
  assert.equal(recovered.todayUsd, 10);
});

test('a newer request invalidates an older in-flight response', () => {
  const guard = createLatestRevenueRequestGuard();
  const firstRequestIsCurrent = guard.begin();
  const secondRequestIsCurrent = guard.begin();
  assert.equal(firstRequestIsCurrent(), false);
  assert.equal(secondRequestIsCurrent(), true);
});

test('effect cleanup invalidates its in-flight response', () => {
  const guard = createLatestRevenueRequestGuard();
  const requestIsCurrent = guard.begin();
  guard.invalidate();
  assert.equal(requestIsCurrent(), false);
});
