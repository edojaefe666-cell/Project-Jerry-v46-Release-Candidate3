import test from 'node:test';
import assert from 'node:assert/strict';
import { attachOpportunityRankingAssessment } from './opportunityRankingPersistence.ts';
import type { OpportunityProjectProposal } from './types.ts';
import type { MarketValidationReport } from './marketValidationSpecialist.ts';

const report = {
  status: 'completed', currency: 'USD', geography: 'Worldwide',
  evidenceQuality: {
    overallScore: 70, overallConfidence: 'moderate', conflicts: [], sources: [], caveats: [],
    categories: ['customer_demand', 'competitors', 'pricing', 'regulatory'].map((category) => ({
      category, score: 70, confidence: 'moderate', sourceCount: 2, sourceUrls: [],
      primaryDomainCandidates: 1, freshSources: 2, undatedSources: 0, conflictCount: 0, interpretation: 'fixture',
    })),
  },
} as unknown as MarketValidationReport;
const feasibility = {
  currency: 'USD', assessment: 'potentially_viable_under_base_assumptions',
  assumptions: { currency: 'USD', startupCost: 500, availableCapital: 1000 },
  scenarios: [{ name: 'base' }], unitEconomics: { contributionMargin: 60 },
  capitalAssessment: { startupCostWithinAvailableCapital: true, capitalShortfall: 0 },
};
const proposal = {
  id: 'proposal-1', opportunityId: 'alert-1', title: 'Evaluate: Global SaaS',
  status: 'proposed', feasibilityAssessment: { assessedAt: '2026-11-30T00:00:00.000Z', result: feasibility },
} as unknown as OpportunityProjectProposal;

test('attaches a server-generated ranking to the correct owner proposal', () => {
  const result = attachOpportunityRankingAssessment([proposal], proposal.id, report, '2026-11-30T01:00:00.000Z', 20);
  assert.equal(result.proposals[0].rankingAssessment?.result.opportunityId, 'alert-1');
  assert.equal(result.result.currency, 'USD');
  assert.equal(result.result.financialExecutionAuthorized, false);
  assert.equal(proposal.rankingAssessment, undefined);
});

test('requires an existing proposed project and owner-entered feasibility', () => {
  assert.throws(() => attachOpportunityRankingAssessment([], 'missing', report, '2026-11-30T01:00:00.000Z'));
  assert.throws(() => attachOpportunityRankingAssessment([{ ...proposal, status: 'accepted' }], proposal.id, report, '2026-11-30T01:00:00.000Z'));
  assert.throws(() => attachOpportunityRankingAssessment([{ ...proposal, feasibilityAssessment: undefined }], proposal.id, report, '2026-11-30T01:00:00.000Z'));
});
