import assert from 'node:assert/strict';
import test from 'node:test';
import type { OpportunityAlert } from './types';
import { reviewOpportunityAlert } from './opportunityWorkflow';

const alert: OpportunityAlert = {
  id: 'opportunity-1',
  interestTopic: 'small business',
  title: 'Local service opportunity',
  kind: 'Business',
  summary: 'Research summary',
  profitabilityAnalysis: 'Unverified estimate',
  riskAnalysis: 'Demand and execution risks',
  estimatedCapitalUsd: 100,
  verifiedSources: [],
  sourceReferences: [{ title: 'Source', uri: 'https://example.com', publishedDate: null }],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  nextAction: 'Validate demand without spending',
  status: 'new',
  createdAt: '2026-11-29T00:00:00.000Z',
};

test('owner can review then dismiss an opportunity without changing its evidence', () => {
  const reviewed = reviewOpportunityAlert([alert], alert.id, 'reviewed');
  assert.equal(reviewed[0].status, 'reviewed');
  assert.equal(reviewed[0].evidenceStatus, alert.evidenceStatus);
  assert.deepEqual(reviewed[0].sourceReferences, alert.sourceReferences);
  const dismissed = reviewOpportunityAlert(reviewed, alert.id, 'dismissed');
  assert.equal(dismissed[0].status, 'dismissed');
});

test('review rejects missing IDs, invalid decisions and terminal transitions', () => {
  assert.throws(() => reviewOpportunityAlert([alert], 'missing', 'reviewed'), /not found/);
  assert.throws(() => reviewOpportunityAlert([alert], alert.id, 'converted_to_goal' as never), /invalid/);
  const dismissed = reviewOpportunityAlert([alert], alert.id, 'dismissed');
  assert.throws(() => reviewOpportunityAlert(dismissed, alert.id, 'reviewed'), /cannot make/);
});
