import assert from 'node:assert/strict';
import test from 'node:test';
import type { OpportunityProjectProposal } from './types';
import { decideOpportunityProjectProposal } from './opportunityProjectDecision';

const proposal: OpportunityProjectProposal = {
  id: 'proposal-1', opportunityId: 'alert-1', title: 'Evaluate a service',
  objective: 'Validate demand', strategy: 'Research first',
  validationPlan: ['Study the market'], resourceRequirements: ['No spend authorized'],
  risksAndAssumptions: ['Demand is uncertain'],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  sourceReferences: [], status: 'proposed', createdAt: '2026-11-29T00:00:00.000Z',
};

test('records owner acceptance without granting execution or spending authority', () => {
  const [accepted] = decideOpportunityProjectProposal(
    [proposal], proposal.id, 'accepted', '2026-11-29T01:00:00.000Z', 'Proceed to planning only',
  );
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.ownerDecisionNote, 'Proceed to planning only');
  assert.equal(accepted.decisionAt, '2026-11-29T01:00:00.000Z');
});

test('records decline and prevents reversing a terminal decision', () => {
  const declined = decideOpportunityProjectProposal([proposal], proposal.id, 'declined', '2026-11-29T01:00:00.000Z');
  assert.equal(declined[0].status, 'declined');
  assert.throws(() => decideOpportunityProjectProposal(declined, proposal.id, 'accepted', '2026-11-29T02:00:00.000Z'), /terminal owner decision/);
});

test('rejects missing proposal, invalid decision and oversized note', () => {
  assert.throws(() => decideOpportunityProjectProposal([], 'missing', 'accepted', '2026-11-29T01:00:00.000Z'), /not found/);
  assert.throws(() => decideOpportunityProjectProposal([proposal], proposal.id, 'pending' as never, '2026-11-29T01:00:00.000Z'), /invalid/);
  assert.throws(() => decideOpportunityProjectProposal([proposal], proposal.id, 'accepted', '2026-11-29T01:00:00.000Z', 'x'.repeat(2001)), /invalid/);
});
