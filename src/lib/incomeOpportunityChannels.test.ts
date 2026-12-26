import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessIncomeOpportunity,
  buildOpportunityDeduplicationKey,
  deduplicateIncomeOpportunities,
  type IncomeOpportunityCandidate,
} from './incomeOpportunityChannels';

const base: IncomeOpportunityCandidate = {
  title: 'SME automation contract',
  channel: 'contract_and_procurement',
  sourceUrl: 'https://buyer.example/opportunity/123?utm_source=feed',
  sourceTitle: 'Official buyer portal',
  sourceTrust: 'official',
  discoveredAt: '2026-12-21T10:00:00.000Z',
  eligibleCountries: ['Nigeria'],
  upfrontFeeUsd: 0,
  estimatedGrossUsd: 500,
  estimatedDirectCostUsd: 50,
  estimatedHours: 10,
  evidence: ['Buyer portal lists a fixed-scope automation contract.'],
  buyerOrProvider: 'Example buyer',
  payoutTermsKnown: true,
  applicationOrContactRequired: true,
};

test('qualifies a fully evidenced, no-fee opportunity for owner review, never automatic submission', () => {
  const result = assessIncomeOpportunity(base, { applicantCountry: 'Nigeria', now: new Date('2026-12-21T12:00:00.000Z') });
  assert.equal(result.readiness, 'ready_for_owner_review');
  assert.equal(result.score, 95);
  assert.equal(result.estimatedNetUsd, 450);
  assert.equal(result.estimatedNetHourlyUsd, 45);
  assert.equal(result.executionBoundary, 'owner_authorization_required');
});

test('unknown fees require verification and earn no fee-safety points', () => {
  const result = assessIncomeOpportunity({ ...base, upfrontFeeUsd: null }, { applicantCountry: 'Nigeria' });
  assert.equal(result.readiness, 'needs_verification');
  assert.ok(result.verificationRequired.some(item => /no application/.test(item)));
  assert.equal(result.score, 85);
});

test('rejects paid listings before they can be considered executable', () => {
  const result = assessIncomeOpportunity({ ...base, upfrontFeeUsd: 25 }, { applicantCountry: 'Nigeria' });
  assert.equal(result.readiness, 'reject');
  assert.equal(result.executionBoundary, 'blocked');
  assert.match(result.reasons.join(' '), /Upfront fees are disallowed/);
});

test('unverified aggregators remain in verification and are not treated as legitimate', () => {
  const result = assessIncomeOpportunity({ ...base, sourceTrust: 'aggregator' }, { applicantCountry: 'Nigeria' });
  assert.equal(result.readiness, 'needs_verification');
  assert.ok(result.verificationRequired.some(item => /official buyer/.test(item)));
});

test('rejects expired opportunities and country-ineligible listings', () => {
  const expired = assessIncomeOpportunity({ ...base, deadlineAt: '2026-12-20T00:00:00.000Z' }, {
    applicantCountry: 'Nigeria', now: new Date('2026-12-21T00:00:00.000Z'),
  });
  assert.equal(expired.readiness, 'reject');
  const country = assessIncomeOpportunity({ ...base, eligibleCountries: ['United States'] }, { applicantCountry: 'Nigeria' });
  assert.equal(country.readiness, 'reject');
});

test('deduplication ignores tracking parameters and preserves first candidate', () => {
  const first = { ...base };
  const duplicate = { ...base, sourceUrl: 'https://buyer.example/opportunity/123?utm_campaign=mail&ref=abc' };
  assert.equal(buildOpportunityDeduplicationKey(first.channel, first.title, first.sourceUrl),
    buildOpportunityDeduplicationKey(duplicate.channel, duplicate.title, duplicate.sourceUrl));
  assert.deepEqual(deduplicateIncomeOpportunities([first, duplicate]), [first]);
});

test('rejects non-HTTPS sources and malformed financial estimates', () => {
  const unsafe = assessIncomeOpportunity({ ...base, sourceUrl: 'http://buyer.example/job' }, { applicantCountry: 'Nigeria' });
  assert.equal(unsafe.readiness, 'reject');
  assert.equal(unsafe.executionBoundary, 'blocked');
  const invalid = assessIncomeOpportunity({ ...base, estimatedDirectCostUsd: -1 }, { applicantCountry: 'Nigeria' });
  assert.equal(invalid.readiness, 'reject');
});


test('canonicalizes repeated path separators and whitespace in opportunity titles', () => {
  const first = buildOpportunityDeduplicationKey(
    base.channel, '  SME   automation contract  ', 'https://buyer.example//opportunity///123/',
  );
  const second = buildOpportunityDeduplicationKey(
    base.channel, 'sme automation contract', 'https://buyer.example/opportunity/123',
  );
  assert.equal(first, second);
});


import {
  executeIncomeOpportunityReview,
  verifyIncomeOpportunityReview,
  createIncomeOpportunityReviewAdapter,
  type IncomeOpportunityReviewSnapshot,
} from './incomeOpportunityReviewAdapter.ts';

test('income review adapter is owner-scoped, deterministic and strictly review-only', async () => {
  const context = { ownerUid: 'owner-1', taskId: 'task-1', executionId: 'execution-1', opportunityId: 'opportunity-1' };
  const snapshot: IncomeOpportunityReviewSnapshot = {
    ownerUid: 'owner-1',
    applicantCountry: 'Nigeria',
    capturedAt: '2026-12-26T10:00:00.000Z',
    candidates: [{ ...base }],
  };
  const result = executeIncomeOpportunityReview(context, snapshot);
  assert.equal(result.summary.total, 1);
  assert.equal(result.summary.readyForOwnerReview, 1);
  assert.equal(result.summary.requiresOwnerAuthorization, 1);
  assert.equal(result.assessments[0].executionBoundary, 'owner_authorization_required');
  assert.equal(verifyIncomeOpportunityReview(context, snapshot, result)?.status, 'passed');
  assert.equal(verifyIncomeOpportunityReview(context, snapshot, {
    ...result, summary: { ...result.summary, readyForOwnerReview: 0 },
  }), null);
  assert.throws(() => executeIncomeOpportunityReview(
    { ...context, ownerUid: 'other-owner' }, snapshot,
  ), /INCOME_REVIEW_OWNER_MISMATCH/);
  assert.equal('submit' in result, false);
  assert.equal('contact' in result, false);
});

test('commit verifier re-reads canonical evidence and rejects stale snapshots', async () => {
  const context = { ownerUid: 'owner-1', taskId: 'task-1', executionId: 'execution-1', opportunityId: 'opportunity-1' };
  const original: IncomeOpportunityReviewSnapshot = {
    ownerUid: 'owner-1', applicantCountry: 'Nigeria',
    capturedAt: '2026-12-26T10:00:00.000Z', candidates: [{ ...base }],
  };
  let current = original;
  const adapter = createIncomeOpportunityReviewAdapter(async () => current);
  const result = await adapter.execute(context, original);
  const verification = await adapter.verify(context, original, result);
  assert.ok(verification);
  assert.equal(await adapter.verifyAtCommit(context, result, verification!), true);
  current = { ...original, candidates: [{ ...base, upfrontFeeUsd: 25 }] };
  assert.equal(await adapter.verifyAtCommit(context, result, verification!), false);
});
