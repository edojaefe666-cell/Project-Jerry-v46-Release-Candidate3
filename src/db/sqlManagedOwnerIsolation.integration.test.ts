import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { reserveProviderTokens, settleProviderTokens, getProviderUsageAudit } from './providerUsageStore.ts';
import { reserveProviderCost, settleProviderCost, getProviderCostAudit } from './providerCostStore.ts';
import { reserveProviderOperation } from './providerOperationStore.ts';
import { consumeSharedOwnerRateLimit } from './rateLimitStore.ts';

test('SQL-managed owner UID stores isolate provider budgets and shared rate limits across two owners', {
  skip: process.env.JERRY_OWNER_ISOLATION_TEST_DATABASE !== '1'
    ? 'Set JERRY_OWNER_ISOLATION_TEST_DATABASE=1 for a disposable PostgreSQL database.'
    : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production',
    'Owner-isolation integration tests must never run against production.');
  // createPool() prefers DATABASE_URL over SQL_HOST. Reject it explicitly so
  // an inherited secret can never redirect this destructive fixture at a
  // remote or production database despite the disposable SQL_DB_NAME.
  assert.equal(process.env.DATABASE_URL, undefined,
    'DATABASE_URL must be unset for owner-isolation integration tests.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.SQL_HOST ?? ''),
    'Owner-isolation integration tests must use a loopback PostgreSQL host.');
  assert.ok(process.env.SQL_USER && /test|tenant/i.test(process.env.SQL_DB_NAME ?? ''),
    'Owner-isolation integration requires a disposable PostgreSQL database name containing test/tenant.');

  const pool = createPool();
  const suffix = randomUUID();
  const ownerA = `owner-isolation-a-${suffix}`;
  const ownerB = `owner-isolation-b-${suffix}`;
  const bucket = `owner-isolation-${suffix.slice(0, 24)}`;

  try {
    // Provider token budgets are keyed by (owner_uid, UTC day), not globally.
    const [tokenA, tokenB] = await Promise.all([
      reserveProviderTokens({ ownerUid: ownerA, reserveTokens: 10, dailyLimitTokens: 20 }),
      reserveProviderTokens({ ownerUid: ownerB, reserveTokens: 10, dailyLimitTokens: 20 }),
    ]);
    const [tokenAuditA, tokenAuditB] = await Promise.all([
      getProviderUsageAudit(ownerA),
      getProviderUsageAudit(ownerB),
    ]);
    assert.equal(tokenAuditA.reservations.length, 1);
    assert.equal(tokenAuditA.reservations[0].reservationId, tokenA.reservationId);
    assert.equal(tokenAuditB.reservations.length, 1);
    assert.equal(tokenAuditB.reservations[0].reservationId, tokenB.reservationId);
    // A forged reservation owner must not let A settle or release B's budget.
    await assert.rejects(
      settleProviderTokens({ ...tokenA, ownerUid: ownerB }, 5),
      /already applied|could not be verified/i,
    );
    const [forgedTokenAuditA, forgedTokenAuditB] = await Promise.all([
      getProviderUsageAudit(ownerA),
      getProviderUsageAudit(ownerB),
    ]);
    assert.equal(forgedTokenAuditA.daily[0].reservedTokens, 10);
    assert.equal(forgedTokenAuditB.daily[0].reservedTokens, 10);
    await settleProviderTokens(tokenA, 5);
    const [settledTokenA, untouchedTokenB] = await Promise.all([
      getProviderUsageAudit(ownerA),
      getProviderUsageAudit(ownerB),
    ]);
    assert.equal(settledTokenA.daily[0].actualTokens, 5);
    assert.equal(settledTokenA.daily[0].reservedTokens, 0);
    assert.equal(untouchedTokenB.daily[0].actualTokens, 0);
    assert.equal(untouchedTokenB.daily[0].reservedTokens, 10);

    // Provider cost budgets are also independently partitioned by owner UID.
    const [costA, costB] = await Promise.all([
      reserveProviderCost({ ownerUid: ownerA, reserveMicroUsd: 10, dailyLimitMicroUsd: 20 }),
      reserveProviderCost({ ownerUid: ownerB, reserveMicroUsd: 10, dailyLimitMicroUsd: 20 }),
    ]);
    const [costAuditA, costAuditB] = await Promise.all([
      getProviderCostAudit(ownerA),
      getProviderCostAudit(ownerB),
    ]);
    assert.equal(costAuditA.reservations.length, 1);
    assert.equal(costAuditA.reservations[0].reservationId, costA.reservationId);
    assert.equal(costAuditB.reservations.length, 1);
    assert.equal(costAuditB.reservations[0].reservationId, costB.reservationId);
    // The cost ledger must enforce the same owner binding on settlement.
    await assert.rejects(
      settleProviderCost({ ...costA, ownerUid: ownerB }, 5),
      /already applied|could not be verified/i,
    );
    const [forgedCostAuditA, forgedCostAuditB] = await Promise.all([
      getProviderCostAudit(ownerA),
      getProviderCostAudit(ownerB),
    ]);
    assert.equal(forgedCostAuditA.daily[0].reservedMicroUsd, 10);
    assert.equal(forgedCostAuditB.daily[0].reservedMicroUsd, 10);
    await settleProviderCost(costA, 5);
    const [settledCostA, untouchedCostB] = await Promise.all([
      getProviderCostAudit(ownerA),
      getProviderCostAudit(ownerB),
    ]);
    assert.equal(settledCostA.daily[0].actualMicroUsd, 5);
    assert.equal(settledCostA.daily[0].reservedMicroUsd, 0);
    assert.equal(untouchedCostB.daily[0].actualMicroUsd, 0);
    assert.equal(untouchedCostB.daily[0].reservedMicroUsd, 10);

    // An owner's operation ceiling cannot consume the other owner's slot.
    await Promise.all([
      reserveProviderOperation({ ownerUid: ownerA, dailyLimitOperations: 1 }),
      reserveProviderOperation({ ownerUid: ownerB, dailyLimitOperations: 1 }),
    ]);
    await assert.rejects(
      reserveProviderOperation({ ownerUid: ownerA, dailyLimitOperations: 1 }),
      /daily provider operation ceiling reached/i,
    );
    const operationRows = await pool.query(
      'SELECT owner_uid, used_operations FROM jerry_provider_daily_operations WHERE owner_uid = ANY($1::text[]) AND usage_day = (now() AT TIME ZONE \'UTC\')::date ORDER BY owner_uid',
      [[ownerA, ownerB]],
    );
    assert.equal(operationRows.rowCount, 2);
    assert.deepEqual(operationRows.rows.map(row => Number(row.used_operations)), [1, 1]);

    // Rate-limit counters are owner/bucket scoped: exhausting A does not consume B.
    assert.equal((await consumeSharedOwnerRateLimit(
      { ownerUid: ownerA, bucketKey: bucket, limit: 2, windowMs: 60_000 }, pool,
    )).allowed, true);
    assert.equal((await consumeSharedOwnerRateLimit(
      { ownerUid: ownerA, bucketKey: bucket, limit: 2, windowMs: 60_000 }, pool,
    )).allowed, true);
    assert.equal((await consumeSharedOwnerRateLimit(
      { ownerUid: ownerA, bucketKey: bucket, limit: 2, windowMs: 60_000 }, pool,
    )).allowed, false);
    assert.equal((await consumeSharedOwnerRateLimit(
      { ownerUid: ownerB, bucketKey: bucket, limit: 2, windowMs: 60_000 }, pool,
    )).allowed, true);
    const rateRows = await pool.query(
      'SELECT owner_uid, request_count FROM jerry_owner_rate_limits WHERE owner_uid = ANY($1::text[]) AND bucket_key=$2 ORDER BY owner_uid',
      [[ownerA, ownerB], bucket],
    );
    assert.equal(rateRows.rowCount, 2);
    assert.deepEqual(rateRows.rows.map(row => Number(row.request_count)), [3, 1]);
  } finally {
    await pool.query('DELETE FROM jerry_provider_token_reservations WHERE owner_uid = ANY($1::text[])', [[ownerA, ownerB]]);
    await pool.query('DELETE FROM jerry_provider_daily_usage WHERE owner_uid = ANY($1::text[])', [[ownerA, ownerB]]);
    await pool.query('DELETE FROM jerry_provider_cost_reservations WHERE owner_uid = ANY($1::text[])', [[ownerA, ownerB]]);
    await pool.query('DELETE FROM jerry_provider_daily_cost WHERE owner_uid = ANY($1::text[])', [[ownerA, ownerB]]);
    await pool.query('DELETE FROM jerry_provider_daily_operations WHERE owner_uid = ANY($1::text[])', [[ownerA, ownerB]]);
    await pool.query('DELETE FROM jerry_owner_rate_limits WHERE owner_uid = ANY($1::text[])', [[ownerA, ownerB]]);
  }
});
