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
