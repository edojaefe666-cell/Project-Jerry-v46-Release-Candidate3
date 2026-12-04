import test from 'node:test';
import assert from 'node:assert/strict';
import { assertVerifiedProviderRevenueEvent, resolveProviderRevenueAttributionTargets } from './businessEventRevenueAttribution.ts';

const base = {
  id: 'event-1', eventType: 'receipt', status: 'verified', currency: 'USD',
  amountMinor: 12500, usdAmountMinor: 12500, verifiedAt: '2026-12-03T10:00:00.000Z',
  source: 'stripe', providerReference: 'pi_verified_1',
  evidenceReference: 'provider:transaction:1', evidenceSha256: 'a'.repeat(64),
};

test('accepts an independently verified USD provider receipt', () => {
  assert.doesNotThrow(() => assertVerifiedProviderRevenueEvent(base));
});

test('rejects pending, reversed, unvalued, or malformed provider events', () => {
  for (const patch of [
    { status: 'pending' }, { status: 'reversed' }, { usdAmountMinor: null },
    { verifiedAt: null }, { evidenceSha256: 'bad' }, { source: 'manual_owner_verified' },
    { eventType: 'refund' }, { amountMinor: 0 },
  ]) {
    assert.throws(() => assertVerifiedProviderRevenueEvent({ ...base, ...patch }));
  }
});

test('requires an approved FX evidence path for non-USD provider receipts', () => {
  assert.doesNotThrow(() => assertVerifiedProviderRevenueEvent({ ...base, currency: 'NGN', source: 'paystack' }));
  assert.throws(() => assertVerifiedProviderRevenueEvent({ ...base, currency: 'NGN', source: 'stripe' }), /Paystack FX-evidence path/);
  assert.throws(() => assertVerifiedProviderRevenueEvent({ ...base, currency: 'GBP', source: 'paypal' }), /FX-evidence path/);
});

test('resolves a linked venture to its workspace goal', () => {
  const goals = [{ id: 'goal-1' }] as any;
  const ventures = [{ id: 'venture-1', linkedGoalId: 'goal-1' }] as any;
  assert.deepEqual(resolveProviderRevenueAttributionTargets({
    goalId: null, ventureId: 'venture-1', goals, ventures,
  }), { goalId: 'goal-1', ventureId: 'venture-1' });
});

test('rejects cross-goal and foreign workspace references', () => {
  const goals = [{ id: 'goal-1' }, { id: 'goal-2' }] as any;
  const ventures = [{ id: 'venture-1', linkedGoalId: 'goal-1' }] as any;
  assert.throws(() => resolveProviderRevenueAttributionTargets({
    goalId: 'goal-2', ventureId: 'venture-1', goals, ventures,
  }), /different goal/);
  assert.throws(() => resolveProviderRevenueAttributionTargets({
    goalId: 'foreign', goals, ventures,
  }), /does not belong/);
});
