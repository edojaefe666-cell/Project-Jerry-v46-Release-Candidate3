import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareSponsorshipClaimReview } from './sponsorshipClaimReview.ts';

const sourceEventId = '11111111-2222-4333-8444-555555555555';
const digest = 'a'.repeat(64);
const excerpt = 'Eligible early-stage startups based in Nigeria may apply.';
const history = [{
  event_id: sourceEventId,
  event_type: 'source_checked',
  details_json: {
    verification: {
      claimEvidence: {
        sourceContentSha256: digest,
        candidates: [{
          category: 'eligibility',
          excerpt,
          reviewStatus: 'human_verification_required',
          verificationStatus: 'not_verified',
        }],
      },
    },
  },
}];

test('owner decision is bound to a persisted source event, exact digest and candidate excerpt', () => {
  const result = prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0,
    decision: 'confirmed_by_owner', note: 'Compared with current official eligibility terms.',
  }, history, new Date('2026-12-21T15:00:00.000Z'));
  assert.equal(result.sourceEventId, sourceEventId);
  assert.equal(result.sourceContentSha256, digest);
  assert.equal(result.excerptSha256, createHash('sha256').update(excerpt).digest('hex'));
  assert.equal(result.decision, 'confirmed_by_owner');
  assert.equal(result.automatedVerification, 'not_verified');
  assert.equal(result.ownerReviewedAt, '2026-12-21T15:00:00.000Z');
});

test('rejects missing source event, wrong digest, out-of-range candidate and unsupported decision', () => {
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0, decision: 'confirmed_by_owner',
  }, []), /source capture was not found/);
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: 'b'.repeat(64), candidateIndex: 0, decision: 'confirmed_by_owner',
  }, history), /digest does not match/);
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 1, decision: 'confirmed_by_owner',
  }, history), /candidate was not found/);
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0, decision: 'award_verified' as never,
  }, history), /Unsupported owner claim decision/);
});

test('rejects source events that do not contain an unverified human-review candidate', () => {
  const reviewed = [{ ...history[0], details_json: { verification: { claimEvidence: {
    sourceContentSha256: digest, candidates: [{ category: 'eligibility', excerpt, reviewStatus: 'complete', verificationStatus: 'verified' }],
  } } } }];
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0, decision: 'confirmed_by_owner',
  }, reviewed), /Only unverified candidates/);
});

test('bounds owner notes and rejects malformed source identifiers', () => {
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId: 'not-an-id', sourceContentSha256: digest, candidateIndex: 0, decision: 'needs_more_evidence',
  }, history), /source capture event ID/);
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0, decision: 'needs_more_evidence',
    note: 'x'.repeat(2001),
  }, history), /2,000 characters/);
});

test('rejects decisions against a source capture superseded by a newer official-source fetch', () => {
  const newerEvent = {
    ...history[0],
    event_id: '22222222-2222-4333-8444-555555555555',
    details_json: { verification: { claimEvidence: { sourceContentSha256: 'c'.repeat(64), candidates: [] } } },
  };
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0, decision: 'confirmed_by_owner',
  }, [...history, newerEvent]), /source capture is stale/);
});

test('rejects a second owner decision for the same source event and candidate', () => {
  const priorDecision = {
    event_type: 'eligibility_reviewed',
    details_json: { claimReview: { sourceEventId, candidateIndex: 0, decision: 'confirmed_by_owner' } },
  };
  assert.throws(() => prepareSponsorshipClaimReview({
    sourceEventId, sourceContentSha256: digest, candidateIndex: 0, decision: 'rejected_by_owner',
  }, [...history, priorDecision]), /decision already exists/);
});
