import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSponsorshipRevenueRecognition } from './sponsorshipRevenueRecognition.ts';

const now = new Date('2026-12-21T12:00:00.000Z');
const base = {
  agreementReference: 'executed-agreement-7', agreementSha256: 'a'.repeat(64), agreementVerified: true,
  currency: 'USD', deferredBalanceCurrency: 'USD', deferredBalanceMinorUnits: '100000', now,
  obligations: [{
    obligationId: 'milestone-1', contractClauseReference: 'clause-2.1', allocatedAmountMinorUnits: '25000',
    status: 'satisfied' as const, recognitionBasis: 'sponsor_acceptance' as const,
    evidenceReference: 'acceptance-record-1', evidenceSha256: 'b'.repeat(64),
    evidencedAt: '2026-12-20T12:00:00.000Z', independentlyVerified: true, verifierReference: 'sponsor-portal-record-1',
  }],
};

test('makes only independently evidenced satisfied obligations eligible for owner review', () => {
  assert.deepEqual(evaluateSponsorshipRevenueRecognition(base), {
    status: 'eligible_for_owner_review', currency: 'USD', amountMinorUnits: '25000',
    recognizedObligationIds: ['milestone-1'], blockers: [], journalPostingAuthorized: false,
    evidenceSnapshotSha256: evaluateSponsorshipRevenueRecognition(base).evidenceSnapshotSha256,
  });
});

test('blocks incomplete, disputed or unverified fulfilment', () => {
  const result = evaluateSponsorshipRevenueRecognition({ ...base, obligations: [{
    ...base.obligations[0], status: 'incomplete', independentlyVerified: false, verifierReference: '',
  }] });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.includes('performance_obligation_not_satisfied'));
  assert.ok(result.blockers.includes('independent_fulfilment_verification_missing'));
  assert.equal(result.journalPostingAuthorized, false);
});

test('blocks allocations exceeding deferred balance and BIGINT capacity', () => {
  const overdraw = evaluateSponsorshipRevenueRecognition({ ...base, deferredBalanceMinorUnits: '100' });
  assert.ok(overdraw.blockers.includes('recognition_exceeds_deferred_sponsorship_balance'));
  const overflow = evaluateSponsorshipRevenueRecognition({ ...base, obligations: [{
    ...base.obligations[0], allocatedAmountMinorUnits: '9223372036854775808',
  }] });
  assert.ok(overflow.blockers.includes('recognition_amount_exceeds_journal_capacity'));
});

test('blocks duplicate obligations, invalid agreement evidence and future fulfilment timestamps', () => {
  const result = evaluateSponsorshipRevenueRecognition({
    ...base, agreementSha256: 'bad', agreementVerified: false,
    obligations: [base.obligations[0], { ...base.obligations[0], evidencedAt: '2026-12-22T12:00:00.000Z' }],
  });
  assert.ok(result.blockers.includes('executed_agreement_digest_invalid'));
  assert.ok(result.blockers.includes('executed_agreement_not_independently_verified'));
  assert.ok(result.blockers.includes('duplicate_obligation_id'));
  assert.ok(result.blockers.includes('fulfilment_evidence_timestamp_invalid'));
});

test('never treats a successful eligibility decision as an authorized journal posting', () => {
  const result = evaluateSponsorshipRevenueRecognition(base);
  assert.equal(result.status, 'eligible_for_owner_review');
  assert.equal(result.journalPostingAuthorized, false);
});

test('blocks recognition against a deferred balance held in another currency', () => {
  const result = evaluateSponsorshipRevenueRecognition({ ...base, deferredBalanceCurrency: 'NGN' });
  assert.equal(result.status, 'blocked');
  assert.ok(result.blockers.includes('recognition_currency_does_not_match_deferred_balance'));
  assert.equal(result.amountMinorUnits, null);
});

test('fingerprints the exact evidence snapshot independent of obligation input ordering', () => {
  const second = { ...base.obligations[0], obligationId: 'milestone-2', evidenceReference: 'acceptance-record-2' };
  const left = evaluateSponsorshipRevenueRecognition({ ...base, obligations: [base.obligations[0], second] });
  const right = evaluateSponsorshipRevenueRecognition({ ...base, obligations: [second, base.obligations[0]] });
  assert.equal(left.evidenceSnapshotSha256, right.evidenceSnapshotSha256);
  const changed = evaluateSponsorshipRevenueRecognition({ ...base, obligations: [{ ...base.obligations[0], evidenceSha256: 'c'.repeat(64) }, second] });
  assert.notEqual(left.evidenceSnapshotSha256, changed.evidenceSnapshotSha256);
  assert.match(left.evidenceSnapshotSha256, /^[a-f0-9]{64}$/);
});
