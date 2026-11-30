import assert from 'node:assert/strict';
import test from 'node:test';
import type { OpportunityProjectProposal } from './types';
import { addOpportunityValidationFinding, decideOpportunityProjectProposal, summarizeOpportunityEvidence } from './opportunityValidation';

const proposal: OpportunityProjectProposal = {
  id: 'proposal-1', opportunityId: 'alert-1', title: 'Evaluate service',
  objective: 'Validate market demand', strategy: 'Research first',
  validationPlan: ['Review public evidence'], resourceRequirements: ['No paid resources'],
  risksAndAssumptions: ['Demand is unknown'],
  evidenceStatus: 'source_referenced_model_analysis_not_independently_verified',
  sourceReferences: [], status: 'proposed', createdAt: '2026-11-29T00:00:00.000Z',
};
const input = {
  observation: 'A public industry report describes a growing segment; local demand still needs checking.',
  sourceTitle: 'Industry report',
  sourceUri: 'https://example.com/report',
};

test('records owner-entered findings with explicit unverified provenance', () => {
  const updated = addOpportunityValidationFinding([proposal], proposal.id, input, 'finding-1', '2026-11-29T01:00:00.000Z');
  const finding = updated[0].validationFindings?.[0];
  assert.equal(finding?.evidenceStatus, 'owner_supplied_reference_not_independently_verified');
  assert.equal(finding?.sourceUri, input.sourceUri);
  assert.equal(updated[0].status, 'proposed');
});

test('rejects insecure or malformed evidence and duplicate finding IDs', () => {
  assert.throws(() => addOpportunityValidationFinding([proposal], proposal.id, { ...input, sourceUri: 'http://example.com' }, 'f1', '2026-11-29T01:00:00.000Z'), /HTTPS/);
  assert.throws(() => addOpportunityValidationFinding([proposal], proposal.id, { ...input, observation: ' ' }, 'f1', '2026-11-29T01:00:00.000Z'), /fields/);
  const once = addOpportunityValidationFinding([proposal], proposal.id, input, 'f1', '2026-11-29T01:00:00.000Z');
  assert.throws(() => addOpportunityValidationFinding(once, proposal.id, input, 'f1', '2026-11-29T01:01:00.000Z'), /already exists/);
});

test('requires an existing proposal in proposed state', () => {
  assert.throws(() => addOpportunityValidationFinding([], 'missing', input, 'f1', '2026-11-29T01:00:00.000Z'), /not found/);
  assert.throws(() => addOpportunityValidationFinding([{ ...proposal, status: 'accepted' }], proposal.id, input, 'f1', '2026-11-29T01:00:00.000Z'), /awaiting owner decision/);
});

test('owner can accept or decline a proposal without granting execution authority', () => {
  const accepted = decideOpportunityProjectProposal([proposal], proposal.id, 'accepted');
  assert.equal(accepted[0].status, 'accepted');
  assert.throws(() => decideOpportunityProjectProposal(accepted, proposal.id, 'declined'), /terminal owner decision/);
  const declined = decideOpportunityProjectProposal([proposal], proposal.id, 'declined');
  assert.equal(declined[0].status, 'declined');
  assert.throws(() => decideOpportunityProjectProposal([], proposal.id, 'accepted'), /not found/);
});

test('categorizes demand and competitor notes without claiming market proof', () => {
  const findings = [
    { id: 'd1', observation: 'Survey notes', sourceTitle: 'Survey', sourceUri: 'https://example.com/survey', category: 'customer_demand' as const, evidenceStatus: 'owner_supplied_reference_not_independently_verified' as const, recordedAt: '2026-11-29T01:00:00.000Z' },
    { id: 'c1', observation: 'Competitor list', sourceTitle: 'Directory', sourceUri: 'https://example.com/competitors', category: 'competitor' as const, evidenceStatus: 'owner_supplied_reference_not_independently_verified' as const, recordedAt: '2026-11-29T01:00:00.000Z' },
    { id: 'c2', observation: 'Same competitor source', sourceTitle: 'Directory', sourceUri: 'https://example.com/competitors#page2', category: 'competitor' as const, evidenceStatus: 'owner_supplied_reference_not_independently_verified' as const, recordedAt: '2026-11-29T01:00:00.000Z' },
  ];
  const summary = summarizeOpportunityEvidence(findings);
  assert.equal(summary.totalFindings, 3);
  assert.equal(summary.byCategory.customer_demand, 1);
  assert.equal(summary.byCategory.competitor, 2);
  assert.equal(summary.distinctSourceCount, 2);
  assert.equal(summary.evidenceStatus, 'owner_supplied_references_not_independently_verified');
  assert.ok(summary.interpretation.some((item) => item.includes('does not prove saturation')));
});

test('rejects invalid evidence categories and unsafe URLs in evidence summaries', () => {
  assert.throws(() => addOpportunityValidationFinding([proposal], proposal.id, { ...input, category: 'investment' as never }, 'bad-cat', '2026-11-29T01:00:00.000Z'));
  assert.throws(() => summarizeOpportunityEvidence([{ id: 'bad-cat', observation: 'x', sourceTitle: 'x', sourceUri: 'https://example.com', category: 'toString' as never, evidenceStatus: 'owner_supplied_reference_not_independently_verified', recordedAt: '2026-11-29T01:00:00.000Z' }]));
  assert.throws(() => summarizeOpportunityEvidence([{
    id: 'bad', observation: 'bad', sourceTitle: 'bad', sourceUri: 'http://example.com',
    evidenceStatus: 'owner_supplied_reference_not_independently_verified', recordedAt: '2026-11-29T01:00:00.000Z',
  }]));
});
