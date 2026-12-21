import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { evaluateSponsorshipProposalEvidenceGate } from './sponsorshipProposalEvidenceGate.ts';

const ownerUid = 'jerry-owner-uid';
const sourceEventId = '11111111-2222-4333-8444-555555555555';
const sourceContentSha256 = 'a'.repeat(64);
const categories = ['eligibility', 'geography', 'deadline', 'funding', 'fees'];
const excerpts = categories.map(category => `Official ${category} terms are stated here.`);
const candidates = categories.map((category, index) => ({
  category, excerpt: excerpts[index], reviewStatus: 'human_verification_required',
  verificationStatus: 'not_verified',
}));
const sourceEvent = {
  event_id: sourceEventId, event_type: 'source_checked', actor_uid: ownerUid,
  details_json: { verification: { claimEvidence: {
    sourceUrl: 'https://sponsor.example/programme',
    fetchedAt: '2026-12-21T12:00:00.000Z',
    sourceContentSha256, candidates,
  } } },
};
function reviewEvent(index: number, decision = 'confirmed_by_owner') {
  const excerptSha256 = createHash('sha256').update(excerpts[index]).digest('hex');
  return {
    event_id: `33333333-3333-4333-8333-${String(index + 1).padStart(12, '0')}`,
    event_type: 'eligibility_reviewed', actor_uid: ownerUid, evidence_reference: excerptSha256,
    details_json: { claimReview: {
      sourceEventId, sourceContentSha256, candidateIndex: index,
      category: categories[index], excerptSha256, decision,
      automatedVerification: 'not_verified',
    } },
  };
}
const completeHistory = [sourceEvent, ...categories.map((_, index) => reviewEvent(index))];

test('allows proposal save only when every current source claim candidate has a matching owner confirmation', () => {
  const result = evaluateSponsorshipProposalEvidenceGate(completeHistory, ownerUid, new Date('2026-12-21T13:00:00.000Z'));
  assert.equal(result.ready, true);
  assert.deepEqual(result.blockers, []);
  assert.equal(result.snapshot?.sourceEventId, sourceEventId);
  assert.equal(result.snapshot?.sourceContentSha256, sourceContentSha256);
  assert.equal(result.snapshot?.reviewedCandidateCount, 5);
  assert.equal(result.snapshot?.automatedVerification, 'not_verified');
  assert.equal(result.snapshot?.decisionEventIds.length, 5);
});

test('blocks missing category reviews and any unresolved or rejected candidate', () => {
  const missing = evaluateSponsorshipProposalEvidenceGate([sourceEvent, ...categories.slice(0, 4).map((_, index) => reviewEvent(index))], ownerUid, new Date('2026-12-21T13:00:00.000Z'));
  assert.equal(missing.ready, false);
  assert.ok(missing.blockers.some(item => item.includes('fees')));
  const unresolved = evaluateSponsorshipProposalEvidenceGate([sourceEvent, ...categories.map((_, index) => reviewEvent(index)).slice(0, 4), reviewEvent(4, 'needs_more_evidence')], ownerUid, new Date('2026-12-21T13:00:00.000Z'));
  assert.equal(unresolved.ready, false);
  assert.ok(unresolved.blockers.some(item => item.includes('fees')));
});

test('rejects forged or mismatched review records and cross-owner decisions', () => {
  const bad = structuredClone(completeHistory);
  (bad[1] as { evidence_reference: string }).evidence_reference = 'f'.repeat(64);
  assert.equal(evaluateSponsorshipProposalEvidenceGate(bad, ownerUid, new Date('2026-12-21T13:00:00.000Z')).ready, false);
  const wrongOwner = structuredClone(completeHistory);
  (wrongOwner[1] as { actor_uid: string }).actor_uid = 'another-user';
  assert.equal(evaluateSponsorshipProposalEvidenceGate(wrongOwner, ownerUid, new Date('2026-12-21T13:00:00.000Z')).ready, false);
});

test('requires latest, fresh source capture and does not carry old decisions forward', () => {
  const newer = {
    ...sourceEvent,
    event_id: '22222222-2222-4333-8444-555555555555',
    details_json: { verification: { claimEvidence: {
      sourceUrl: 'https://sponsor.example/programme',
      fetchedAt: '2026-12-21T12:30:00.000Z',
      sourceContentSha256: 'b'.repeat(64),
      candidates,
    } } },
  };
  const staleReviews = evaluateSponsorshipProposalEvidenceGate([sourceEvent, ...categories.map((_, index) => reviewEvent(index)), newer], ownerUid, new Date('2026-12-21T13:00:00.000Z'));
  assert.equal(staleReviews.ready, false);
  const expired = evaluateSponsorshipProposalEvidenceGate([{
    ...sourceEvent,
    details_json: { verification: { claimEvidence: {
      sourceUrl: 'https://sponsor.example/programme', fetchedAt: '2026-10-01T12:00:00.000Z',
      sourceContentSha256, candidates,
    } } },
  }, ...categories.map((_, index) => reviewEvent(index))], ownerUid, new Date('2026-12-21T13:00:00.000Z'));
  assert.ok(expired.blockers.some(item => item.includes('older than 30 days')));
});

test('fails closed for missing owner identity and malformed evidence', () => {
  assert.equal(evaluateSponsorshipProposalEvidenceGate(completeHistory, '').ready, false);
  assert.equal(evaluateSponsorshipProposalEvidenceGate([], ownerUid).ready, false);
});

test('blocks ambiguous duplicate decisions even when one duplicate says confirmed', () => {
  const duplicateRejected = {
    ...reviewEvent(0, 'rejected_by_owner'),
    event_id: '44444444-4444-4444-8444-444444444444',
  };
  const duplicateConfirmed = {
    ...reviewEvent(0, 'confirmed_by_owner'),
    event_id: '55555555-5555-4555-8555-555555555555',
  };
  const history = [sourceEvent, duplicateConfirmed, duplicateRejected, ...categories.slice(1).map((_, index) => reviewEvent(index + 1))];
  const result = evaluateSponsorshipProposalEvidenceGate(history, ownerUid, new Date('2026-12-21T13:00:00.000Z'));
  assert.equal(result.ready, false);
  assert.ok(result.blockers.some(item => item.includes('eligibility')));
});
