import assert from 'node:assert/strict';
import test from 'node:test';
import type { BusinessVenture, Goal, WalletTransaction } from './types.ts';
import { assertVerifiedBusinessRevenueTransaction, resolveRevenueAttributionTargets } from './ledgerRevenueAttribution.ts';

const goal = { id: 'goal-a', title: 'Build product' } as Goal;
const linkedVenture = { id: 'venture-a', linkedGoalId: 'goal-a' } as BusinessVenture;
const otherVenture = { id: 'venture-b', linkedGoalId: 'goal-b' } as BusinessVenture;
const tx = (overrides: Partial<WalletTransaction> = {}): WalletTransaction => ({
  id: 'btc-receipt-1', timestamp: '2026-12-03T00:00:00.000Z',
  type: 'business_revenue', asset: 'BTC', network: 'Bitcoin Mainnet',
  amount: 0.001, usdValue: 75, fee: 0, counterparty: 'customer',
  status: 'confirmed', note: 'Settled customer payment', isVerifiedOnChain: true,
  confirmationDepth: 6, verifiedBlockHeight: 100, verifiedBlockHash: 'a'.repeat(64),
  ...overrides,
});

test('resolves venture attribution to its linked goal without caller-supplied goal ID', () => {
  assert.deepEqual(resolveRevenueAttributionTargets({
    ventureId: linkedVenture.id, goals: [goal], ventures: [linkedVenture],
  }), { goalId: 'goal-a', ventureId: 'venture-a' });
});

test('rejects cross-goal venture attribution and targets outside the owner workspace', () => {
  assert.throws(() => resolveRevenueAttributionTargets({
    goalId: 'goal-a', ventureId: 'venture-b',
    goals: [goal], ventures: [otherVenture],
  }), /different goal/);
  assert.throws(() => resolveRevenueAttributionTargets({
    goalId: 'someone-elses-goal', goals: [goal], ventures: [],
  }), /does not belong/);
  assert.throws(() => resolveRevenueAttributionTargets({
    goalId: 'goal-a', ventureId: 'unlinked-venture',
    goals: [goal], ventures: [{ id: 'unlinked-venture' } as BusinessVenture],
  }), /Link the selected venture/);
  assert.throws(() => resolveRevenueAttributionTargets({
    ventureId: 'venture-b', goals: [goal], ventures: [otherVenture],
  }), /outside this owner workspace/);
  assert.throws(() => resolveRevenueAttributionTargets({
    goals: [], ventures: [],
  }), /Choose a goal or venture/);
});

test('only confirmed on-chain-verified Bitcoin business revenue with USD valuation is attributable', () => {
  assert.doesNotThrow(() => assertVerifiedBusinessRevenueTransaction(tx()));
  assert.throws(() => assertVerifiedBusinessRevenueTransaction(tx({ status: 'pending_approval' })), /Only confirmed/);
  assert.throws(() => assertVerifiedBusinessRevenueTransaction(tx({ isVerifiedOnChain: false })), /Only confirmed/);
  assert.throws(() => assertVerifiedBusinessRevenueTransaction(tx({ type: 'incoming' })), /Only confirmed/);
  assert.throws(() => assertVerifiedBusinessRevenueTransaction(tx({ network: 'Bitcoin Testnet' })), /Only confirmed/);
  assert.throws(() => assertVerifiedBusinessRevenueTransaction(tx({ usdValue: undefined })), /Only confirmed/);
  assert.throws(() => assertVerifiedBusinessRevenueTransaction(tx({ usdValue: Number.MAX_SAFE_INTEGER })), /Only confirmed/);
});
