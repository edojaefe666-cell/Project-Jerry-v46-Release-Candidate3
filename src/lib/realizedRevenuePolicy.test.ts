import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateVerifiedRealizedRevenue, isVerifiedRealizedRevenueCandidate, type RealizedRevenueCandidate } from './realizedRevenuePolicy.ts';

const now = '2026-12-06T12:00:00.000Z';
const candidate = (overrides: Partial<RealizedRevenueCandidate> = {}): RealizedRevenueCandidate => ({
  id: 'tx-1',
  timestamp: '2026-12-06T11:59:00.000Z',
  type: 'business_revenue',
  asset: 'BTC',
  network: 'Bitcoin Mainnet',
  amount: 0.01,
  status: 'confirmed',
  txHash: 'a'.repeat(64),
  isVerifiedOnChain: true,
  confirmationDepth: 6,
  verifiedBlockHeight: 900000,
  verifiedBlockHash: 'b'.repeat(64),
  settlementMode: 'on_chain',
  approvalId: 'approval-1',
  approvalDecision: 'approved',
  usdValue: 950,
  usdValuationAt: '2026-12-06T11:59:10.000Z',
  usdValuationSource: 'Coinbase BTC-USD spot API',
  journalEvidenceValid: true,
  ...overrides,
});

test('accepts only fully approved, valued and journal-backed BTC business settlement', () => {
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate(), now), true);
});

test('rejects non-business, non-BTC, pending, unverified or insufficiently confirmed transactions', () => {
  for (const overrides of [
    { type: 'incoming' }, { asset: 'ETH' }, { network: 'Ethereum' },
    { status: 'pending_approval' }, { isVerifiedOnChain: false },
    { confirmationDepth: 5 }, { verifiedBlockHash: 'bad' }, { txHash: null },
  ]) assert.equal(isVerifiedRealizedRevenueCandidate(candidate(overrides), now), false);
});

test('requires owner approval and explicit on-chain settlement mode', () => {
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ approvalDecision: 'pending' }), now), false);
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ approvalId: null }), now), false);
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ settlementMode: null }), now), false);
});

test('requires a valid current Coinbase valuation close to the settlement record time', () => {
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ usdValue: null }), now), false);
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ usdValue: 0 }), now), false);
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ usdValuationSource: 'manual' }), now), false);
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ usdValuationAt: '2026-12-06T10:00:00Z' }), now), false);
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ usdValuationAt: '2026-12-06T12:05:00Z' }), now), false);
});

test('requires a matching unreversed posted journal entry', () => {
  assert.equal(isVerifiedRealizedRevenueCandidate(candidate({ journalEvidenceValid: false }), now), false);
});

test('deduplicates transaction hashes and reports period totals from verified rows only', () => {
  const first = candidate();
  const duplicate = candidate({ id: 'tx-duplicate', usdValue: 500 });
  const previous = candidate({
    id: 'tx-previous',
    txHash: 'c'.repeat(64),
    timestamp: '2026-12-02T11:00:00.000Z',
    usdValuationAt: '2026-12-02T11:00:10.000Z',
    usdValue: 100,
  });
  const invalid = candidate({ id: 'tx-unapproved', txHash: 'd'.repeat(64), approvalDecision: 'pending' });
  const result = calculateVerifiedRealizedRevenue([first, duplicate, previous, invalid], now);
  assert.deepEqual(result, {
    allTimeUsd: 1050,
    todayUsd: 950,
    weekUsd: 1050,
    monthUsd: 1050,
    transactionCount: 2,
    excludedCount: 2,
  });
});
