import test from 'node:test';
import assert from 'node:assert/strict';
import { attachOpportunityFeasibilityAssessment } from './opportunityFeasibility.ts';
import { evaluateBusinessFeasibility } from './businessFeasibilityEngine.ts';
import type { OpportunityProjectProposal } from './types';

const proposal = {
  id: 'proposal-1', opportunityId: 'alert-1', title: 'Test', objective: 'Test',
  strategy: 'Research only', validationPlan: ['Validate demand'], resourceRequirements: [],
  risksAndAssumptions: [], evidenceStatus: 'unverified',
  sourceReferences: [], status: 'proposed', createdAt: '2026-11-30T00:00:00.000Z',
} as OpportunityProjectProposal;
const result = evaluateBusinessFeasibility({
  currency: 'NGN', startupCost: 100000, monthlyFixedCosts: 10000,
  pricePerUnit: 5000, variableCostPerUnit: 2000, expectedMonthlyUnits: 10,
  availableCapital: 150000,
});

test('attaches assessment to the matching proposal without authorizing execution', () => {
  const updated = attachOpportunityFeasibilityAssessment([proposal], 'proposal-1', result, '2026-11-30T12:00:00.000Z');
  assert.equal(updated[0].feasibilityAssessment?.result.currency, 'NGN');
  assert.equal(updated[0].status, 'proposed');
  assert.equal(updated[0].feasibilityAssessment?.result.evidenceStatus, 'owner_supplied_assumptions_modelled_not_verified');
  assert.equal(proposal.feasibilityAssessment, undefined);
});

test('refuses missing proposals and proposals with terminal owner decisions', () => {
  assert.throws(() => attachOpportunityFeasibilityAssessment([proposal], 'missing', result, '2026-11-30T12:00:00.000Z'));
  assert.throws(() => attachOpportunityFeasibilityAssessment([{ ...proposal, status: 'accepted' }], 'proposal-1', result, '2026-11-30T12:00:00.000Z'));
  assert.throws(() => attachOpportunityFeasibilityAssessment([proposal], 'proposal-1', result, 'not-a-date'));
});
