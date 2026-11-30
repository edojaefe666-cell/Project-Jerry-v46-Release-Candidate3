import assert from 'node:assert/strict';
import test from 'node:test';
import type { OpportunityAlert } from './types';
import { addOpportunityProjectProposal, createOpportunityProjectProposal } from './opportunityProjectProposal';

const base: OpportunityAlert = {
  id: 'alert-1', interestTopic: 'services', title: 'Local digital service',
  kind: 'Business', summary: 'Research only', profitabilityAnalysis: 'Model estimate',
  riskAnalysis: 'Demand is unproven', estimatedCapitalUsd: 250, verifiedSources: [],
  sourceReferences: [{ title: 'Public source', uri: 'https://example.com', publishedDate: null }],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  estimatesAndAssumptions: ['Pricing needs validation'], nextAction: 'Review',
  status: 'reviewed', createdAt: '2026-11-29T00:00:00.000Z',
};

test('creates a planning-only proposal from a reviewed opportunity', () => {
  const proposal = createOpportunityProjectProposal([base], [], base.id, 'proposal-1', '2026-11-29T01:00:00.000Z');
  assert.equal(proposal.status, 'proposed');
  assert.equal(proposal.evidenceStatus, base.evidenceStatus);
  assert.deepEqual(proposal.sourceReferences, base.sourceReferences);
  assert.match(proposal.strategy, /separate explicit owner approval/);
  assert.ok(proposal.validationPlan.length >= 4);
});

test('requires owner review and rejects duplicate proposals', () => {
  assert.throws(() => createOpportunityProjectProposal([{ ...base, status: 'new' }], [], base.id, 'p1', '2026-11-29T01:00:00.000Z'), /owner-reviewed/);
  const proposal = createOpportunityProjectProposal([base], [], base.id, 'p1', '2026-11-29T01:00:00.000Z');
  assert.throws(() => createOpportunityProjectProposal([base], [proposal], base.id, 'p2', '2026-11-29T01:00:00.000Z'), /already exists/);
  assert.throws(() => addOpportunityProjectProposal([proposal], proposal), /already exists/);
});

test('bounds proposal history', () => {
  const first = createOpportunityProjectProposal([base], [], base.id, 'p1', '2026-11-29T01:00:00.000Z');
  const extra = { ...first, id: 'p2', opportunityId: 'alert-2' };
  assert.deepEqual(addOpportunityProjectProposal([first], extra, 1), [extra]);
  assert.throws(() => addOpportunityProjectProposal([], first, 0), /invalid/);
});
