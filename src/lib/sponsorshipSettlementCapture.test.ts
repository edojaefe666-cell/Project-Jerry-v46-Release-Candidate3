import test from 'node:test';
import assert from 'node:assert/strict';
import { captureVerifiedSponsorshipSettlement } from './sponsorshipSettlementCapture.ts';
import type { SponsorshipSettlementExpectation, TrustedSponsorshipSettlement } from './receiptEvidenceVerification.ts';

const expected: SponsorshipSettlementExpectation = {
  ownerUid: 'owner-1', providerAccountRef: 'merchant-account-1',
  settlementReference: 'settlement-123', amountMinorUnits: '12500', currency: 'USD',
};
const settled: TrustedSponsorshipSettlement = {
  providerAccountRef: 'merchant-account-1', settlementReference: 'settlement-123',
  status: 'settled', amountMinorUnits: '12500', currency: 'USD',
  settledAt: '2026-12-21T12:00:00.000Z', providerEvidenceReference: 'provider-proof-123',
};

test('captures authenticated exact-match settlement without claiming journal posting', async () => {
  let calls = 0;
  const result = await captureVerifiedSponsorshipSettlement(expected, {
    fetchSettlement: async reference => { calls += 1; assert.equal(reference, expected.settlementReference); return settled; },
  }, new Date('2026-12-21T13:00:00.000Z'));
  assert.equal(calls, 1);
  assert.equal(result.settlementStatus, 'settled');
  assert.equal(result.amountMinorUnits, '12500');
  assert.equal(result.currency, 'USD');
  assert.equal(result.providerEvidenceReference, 'provider-proof-123');
  assert.match(result.evidenceSha256, /^[a-f0-9]{64}$/);
  assert.equal(result.ledgerStatus, 'not_posted');
  assert.equal(result.journalStatus, 'not_posted');
  assert.equal(result.reconciliationStatus, 'not_reconciled');
});

test('rejects account, amount, currency, reference and pending-settlement mismatches', async () => {
  for (const changed of [
    { ...settled, providerAccountRef: 'other-account' },
    { ...settled, amountMinorUnits: '12501' },
    { ...settled, currency: 'NGN' },
    { ...settled, settlementReference: 'other-reference' },
    { ...settled, status: 'pending' as const },
  ]) {
    await assert.rejects(() => captureVerifiedSponsorshipSettlement(expected, {
      fetchSettlement: async () => changed,
    }), /different provider account|reference mismatch|amount or currency|not confirmed/);
  }
});

test('rejects missing, malformed or future settlement timestamps', async () => {
  await assert.rejects(() => captureVerifiedSponsorshipSettlement(expected, {
    fetchSettlement: async () => ({ ...settled, settledAt: null }),
  }), /timestamp/);
  await assert.rejects(() => captureVerifiedSponsorshipSettlement(expected, {
    fetchSettlement: async () => ({ ...settled, settledAt: 'not-a-date' }),
  }), /timestamp/);
  await assert.rejects(() => captureVerifiedSponsorshipSettlement(expected, {
    fetchSettlement: async () => ({ ...settled, settledAt: '2026-12-22T00:00:00.000Z' }),
  }, new Date('2026-12-21T13:00:00.000Z')), /timestamp/);
});

test('does not accept a missing provider evidence reference', async () => {
  await assert.rejects(() => captureVerifiedSponsorshipSettlement(expected, {
    fetchSettlement: async () => ({ ...settled, providerEvidenceReference: ' ' }),
  }), /evidence reference/);
});
