import test from 'node:test';
import assert from 'node:assert/strict';
import { assessDiscoveredIncomeOpportunities } from './incomeOpportunityIntake';
import type { OpportunityAlert } from './types';

const alert: OpportunityAlert = {
  id: 'alert-1',
  interestTopic: 'AI services',
  title: 'Paid AI evaluation task',
  kind: 'Business',
  summary: 'A provider is seeking paid evaluation task contributors.',
  profitabilityAnalysis: 'Compensation is not verified.',
  riskAnalysis: 'Eligibility and payout terms remain unknown.',
  estimatedCapitalUsd: 0,
  verifiedSources: [],
  sourceReferences: [{ title: 'Research listing', uri: 'https://example.com/task', publishedDate: null }],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  sourceSupportedObservations: ['The retrieved page describes evaluation tasks.'],
  estimatesAndAssumptions: ['Compensation is unknown.'],
  nextAction: 'Verify official provider terms.',
  status: 'new',
  createdAt: '2026-12-21T10:00:00.000Z',
};

test('radar findings enter channel qualification without inventing fees, pay or eligibility', () => {
  const [assessment] = assessDiscoveredIncomeOpportunities({
    alerts: [alert],
    applicantCountry: '',
    now: new Date('2026-12-21T12:00:00.000Z'),
  });
  assert.equal(assessment.candidate.channel, 'paid_research_and_evaluation');
  assert.equal(assessment.candidate.sourceTrust, 'unknown');
  assert.equal(assessment.candidate.upfrontFeeUsd, null);
  assert.equal(assessment.candidate.estimatedGrossUsd, null);
  assert.deepEqual(assessment.candidate.eligibleCountries, []);
  assert.equal(assessment.readiness, 'needs_verification');
  assert.equal(assessment.executionBoundary, 'owner_authorization_required');
  assert.ok(assessment.verificationRequired.some(item => /country eligibility/.test(item)));
  assert.ok(assessment.verificationRequired.some(item => /payout method/.test(item)));
});

test('intake excludes investment ideas and deduplicates repeated source-bound findings', () => {
  const investment = { ...alert, id: 'investment', kind: 'Investment' as const };
  const duplicate = { ...alert, id: 'alert-2', sourceReferences: [{
    title: 'Research listing', uri: 'https://example.com/task?utm_source=daily', publishedDate: null,
  }] };
  const result = assessDiscoveredIncomeOpportunities({
    alerts: [alert, duplicate, investment],
    applicantCountry: 'Nigeria',
    now: new Date('2026-12-21T12:00:00.000Z'),
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].candidate.title, alert.title);
});
