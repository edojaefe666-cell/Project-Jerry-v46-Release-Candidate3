import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSponsorshipSettlementReconciliation } from './sponsorshipReconciliation.ts';

const settlement = {
  settlementReference: 'provider-settlement-1', amountMinorUnits: '12500', currency: 'USD',
  settledAt: '2026-12-21T12:00:00.000Z', providerEvidenceReference: 'provider-proof-1', evidenceSha256: 'a'.repeat(64),
};
const bank = {
  bankAccountRef: 'bank-account-1', transactionReference: 'bank-tx-1', amountMinorUnits: '12500',
  currency: 'USD', bookedAt: '2026-12-21T12:03:00.000Z', statementEvidenceReference: 'bank-proof-1',
  evidenceSha256: 'b'.repeat(64), verificationMethod: 'authenticated_bank_feed' as const,
};

test('matches exact amount and currency against an independent authenticated bank feed', () => {
  assert.deepEqual(evaluateSponsorshipSettlementReconciliation(settlement, bank, {
    expectedBankAccountRef: 'bank-account-1',
  }), {
    status: 'matched_pending_persistence', blockers: [], matchedAmountMinorUnits: '12500', currency: 'USD',
  });
});

test('rejects amount, currency and bank-account mismatches', () => {
  const result = evaluateSponsorshipSettlementReconciliation(settlement, {
    ...bank, amountMinorUnits: '12499', currency: 'NGN', bankAccountRef: 'other',
  }, { expectedBankAccountRef: 'bank-account-1' });
  assert.equal(result.status, 'mismatch');
  assert.ok(result.blockers.includes('bank_account_mismatch'));
  assert.ok(result.blockers.includes('amount_mismatch'));
  assert.ok(result.blockers.includes('currency_mismatch'));
});

test('rejects owner-supplied evidence without authenticated bank-feed provenance', () => {
  const result = evaluateSponsorshipSettlementReconciliation(settlement, {
    ...bank, verificationMethod: 'owner_upload' as never,
  }, { expectedBankAccountRef: 'bank-account-1' });
  assert.ok(result.blockers.includes('independent_bank_feed_required'));
});

test('rejects reused evidence references and excessive booking delay', () => {
  const sameSource = evaluateSponsorshipSettlementReconciliation(settlement, {
    ...bank, statementEvidenceReference: settlement.providerEvidenceReference,
  }, { expectedBankAccountRef: 'bank-account-1' });
  assert.ok(sameSource.blockers.includes('evidence_sources_not_independent'));
  const late = evaluateSponsorshipSettlementReconciliation(settlement, {
    ...bank, bookedAt: '2026-12-30T12:00:00.000Z',
  }, { expectedBankAccountRef: 'bank-account-1' });
  assert.ok(late.blockers.includes('settlement_booking_time_outside_tolerance'));
});

test('fails closed for malformed evidence digests, amounts and timestamps', () => {
  const result = evaluateSponsorshipSettlementReconciliation(
    { ...settlement, amountMinorUnits: '1.2', evidenceSha256: 'bad', settledAt: 'invalid' },
    { ...bank, amountMinorUnits: '-2', evidenceSha256: 'bad', bookedAt: 'invalid' },
    { expectedBankAccountRef: 'bank-account-1' },
  );
  assert.ok(result.blockers.includes('provider_amount_invalid'));
  assert.ok(result.blockers.includes('provider_evidence_digest_invalid'));
  assert.ok(result.blockers.includes('provider_settlement_timestamp_invalid'));
  assert.ok(result.blockers.includes('bank_amount_invalid'));
  assert.ok(result.blockers.includes('bank_statement_digest_invalid'));
  assert.ok(result.blockers.includes('bank_booking_timestamp_invalid'));
});
