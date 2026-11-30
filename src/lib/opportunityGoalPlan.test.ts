import assert from 'node:assert/strict';
import test from 'node:test';
import type { OpportunityProjectProposal } from './types';
import { buildOpportunityGoal, linkOpportunityGoal } from './opportunityGoalPlan';

const proposal: OpportunityProjectProposal = {
  id: 'proposal-1', opportunityId: 'alert-1', title: 'Evaluate local service',
  objective: 'Establish whether a viable customer need exists',
  strategy: 'Research and validate before any commitment',
  validationPlan: ['Check legal requirements', 'Study target customers', 'Compare competitors', 'Prepare conservative economics'],
  resourceRequirements: ['Public research only'],
  risksAndAssumptions: ['Demand is unverified'],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  sourceReferences: [{ title: 'Source', uri: 'https://example.com', publishedDate: null }],
  status: 'accepted', decisionAt: '2026-11-29T01:00:00.000Z',
  createdAt: '2026-11-29T00:00:00.000Z',
};

test('builds an eight-level planning hierarchy from an accepted proposal', () => {
  const goal = buildOpportunityGoal(proposal, [], 'goal-1', '2026-11-29T02:00:00.000Z');
  assert.equal(goal.status, 'proposed');
  assert.equal(goal.sourceProposalId, proposal.id);
  assert.equal(goal.evaluation.availableCapitalUsd, 0);
  assert.equal(goal.phases.length, 3);
  const phase = goal.phases[0];
  assert.ok(phase.milestones[0].tasks[0].subtasks[0].actionSteps[0].execution.completionCheck);
  assert.equal(phase.milestones[0].tasks[0].subtasks[0].actionSteps[0].execution.completed, false);
  assert.match(phase.milestones[0].tasks[0].subtasks[0].actionSteps[0].execution.instructions, /Do not contact customers/);
});

test('requires accepted owner proposal and prevents duplicate goal links', () => {
  assert.throws(() => buildOpportunityGoal({ ...proposal, status: 'proposed' }, [], 'g1', '2026-11-29T02:00:00.000Z'), /accepted owner/);
  const goal = buildOpportunityGoal(proposal, [], 'g1', '2026-11-29T02:00:00.000Z');
  assert.throws(() => buildOpportunityGoal({ ...proposal, goalId: goal.id }, [goal], 'g2', '2026-11-29T02:00:00.000Z'), /already exists/);
  assert.throws(() => linkOpportunityGoal([proposal], proposal.id, goal.id + '-other'), /different goal/);
});

test('links a single goal draft to the accepted proposal', () => {
  const linked = linkOpportunityGoal([proposal], proposal.id, 'goal-1');
  assert.equal(linked[0].goalId, 'goal-1');
  assert.throws(() => linkOpportunityGoal(linked, proposal.id, 'goal-2'), /different goal/);
});
