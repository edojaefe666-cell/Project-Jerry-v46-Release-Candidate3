import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareOwnerSubmittedSponsorshipDraft } from './sponsorshipReviewPolicy';

test('downgrades browser fit score and evidence to owner-supplied unverified metadata', () => {
  const draft = prepareOwnerSubmittedSponsorshipDraft({
    proposalText: 'Non-binding proposal draft',
    sourceCheckedAt: '2026-12-21T10:00:00.000Z',
    fitScore: 100,
    evidence: {
      fitAssessment: { score: 100, status: 'qualified_for_owner_review' },
      officialSourceVerified: true,
    },
  }, new Date('2026-12-21T10:05:00.000Z'));

  assert.equal(draft.fitScore, null);
  assert.equal(draft.sourceCheckedAt, '2026-12-21T10:05:00.000Z');
  assert.equal(draft.evidence.trustClassification, 'owner_supplied_unverified_assertions');
  assert.equal(draft.evidence.independentSourceVerification, false);
  assert.equal(draft.evidence.ownerSubmittedFitScore, 100);
  assert.deepEqual(draft.evidence.ownerSubmittedEvidence, {
    fitAssessment: { score: 100, status: 'qualified_for_owner_review' },
    officialSourceVerified: true,
  });
});

test('rejects invalid owner timestamps, oversized drafts and oversized evidence', () => {
  assert.throws(() => prepareOwnerSubmittedSponsorshipDraft({
    proposalText: 'Draft', sourceCheckedAt: 'not-a-date',
  }), /timestamp/);
  assert.throws(() => prepareOwnerSubmittedSponsorshipDraft({
    proposalText: 'x'.repeat(50_001), sourceCheckedAt: '2026-12-21T10:00:00Z',
  }), /1–50,000/);
  assert.throws(() => prepareOwnerSubmittedSponsorshipDraft({
    proposalText: 'Draft', sourceCheckedAt: '2026-12-21T10:00:00Z',
    evidence: { note: 'x'.repeat(20_001) },
  }), /20,000-character/);
});

test('uses server record time and never treats future owner attestation as verification', () => {
  const draft = prepareOwnerSubmittedSponsorshipDraft({
    proposalText: 'Draft',
    sourceCheckedAt: '2099-01-01T00:00:00.000Z',
    fitScore: 110,
  }, new Date('2026-12-21T11:00:00.000Z'));
  assert.equal(draft.sourceCheckedAt, '2026-12-21T11:00:00.000Z');
  assert.equal(draft.fitScore, null);
  assert.equal(draft.evidence.ownerSubmittedFitScore, null);
  assert.equal(draft.evidence.independentSourceVerification, false);
});
