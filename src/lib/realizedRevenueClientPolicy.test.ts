import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVerifiedRealizedRevenuePayload, type VerifiedRealizedRevenue } from './realizedRevenueClientPolicy.ts';

const valid: VerifiedRealizedRevenue = {
  allTimeUsd: 1000.25,
  todayUsd: 25.25,
  weekUsd: 250.25,
  monthUsd: 600.25,
  transactionCount: 8,
  excludedCount: 3,
};

test('accepts a correctly sourced finite non-negative server payload', () => {
  assert.deepEqual(parseVerifiedRealizedRevenuePayload({
    source: 'verified-ledger-and-journal',
    ...valid,
  }), valid);
});

test('rejects missing, null, array and incorrectly sourced payloads', () => {
  for (const payload of [undefined, null, [], {}, { source: 'client-estimate', ...valid }]) {
    assert.throws(() => parseVerifiedRealizedRevenuePayload(payload));
  }
});

test('rejects negative, non-finite and non-number money fields', () => {
  for (const overrides of [
    { allTimeUsd: -1 },
    { todayUsd: Number.NaN },
    { weekUsd: Number.POSITIVE_INFINITY },
    { monthUsd: '600.25' },
  ]) {
    assert.throws(() => parseVerifiedRealizedRevenuePayload({
      source: 'verified-ledger-and-journal',
      ...valid,
      ...overrides,
    }));
  }
});

test('rejects negative, fractional, unsafe and non-number counts', () => {
  for (const overrides of [
    { transactionCount: -1 },
    { transactionCount: 1.5 },
    { transactionCount: Number.MAX_SAFE_INTEGER + 1 },
    { excludedCount: '3' },
  ]) {
    assert.throws(() => parseVerifiedRealizedRevenuePayload({
      source: 'verified-ledger-and-journal',
      ...valid,
      ...overrides,
    }));
  }
});
