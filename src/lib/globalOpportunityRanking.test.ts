import test from 'node:test';
import assert from 'node:assert/strict';
import { rankGlobalBusinessOpportunity } from './globalOpportunityRanking.ts';
import type { MarketValidationReport } from './marketValidationSpecialist.ts';
import type { BusinessFeasibility } from './businessFeasibilityEngine.ts';

const market = {
  currency: 'USD',
  evidenceQuality: {
    overallScore: 70, overallConfidence: 'moderate',
    conflicts: [],
    categories: ['customer_demand', 'competitors', 'pricing', 'regulatory'].map((category) => ({
      category, score: 70, confidence: 'moderate', sourceCount: 2, sourceUrls: [], primaryDomainCandidates: 1,
      freshSources: 2, undatedSources: 0, conflictCount: 0, interpretation: 'fixture',
    })),
    sources: [], caveats: [],
  },
} as unknown as MarketValidationReport;
const feasibility = {
  currency: 'USD', assessment: 'potentially_viable_under_base_assumptions',
  assumptions: { currency: 'USD', startupCost: 500, availableCapital: 1000 },
  scenarios: [{ name: 'base', monthlyOperatingProfit: 400 }],
  unitEconomics: { contributionMargin: 60 },
  capitalAssessment: { startupCostWithinAvailableCapital: true, capitalShortfall: 0 },
} as unknown as BusinessFeasibility;

test('ranks a supported opportunity with explicit component scores and caveats', () => {
  const result = rankGlobalBusinessOpportunity({
    opportunityId: 'opp-1', title: 'Subscription booking platform', market: 'Worldwide',
    marketValidation: market, feasibility, ownerReviewedRiskScore: 20,
  });
  assert.equal(result.currency, 'USD');
  assert.equal(result.tier, 'priority_for_validation');
  assert.equal(result.financialExecutionAuthorized, false);
  assert.equal(result.componentScores.ownerReviewedRisk, 80);
  assert.ok(result.score >= 70);
  assert.ok(result.strengths.length > 0);
});

test('missing risk review lowers confidence and creates a concrete investigation', () => {
  const result = rankGlobalBusinessOpportunity({
    opportunityId: 'opp-2', title: 'Untested idea', market: 'Worldwide',
    marketValidation: market, feasibility,
  });
  assert.equal(result.componentScores.ownerReviewedRisk, null);
  assert.ok(result.concerns.some((item) => /risk rating/i.test(item)));
  assert.ok(result.nextInvestigations.some((item) => /regulators/i.test(item)));
  assert.equal(result.financialExecutionAuthorized, false);
});

test('rejects invalid currencies and risk scores', () => {
  assert.throws(() => rankGlobalBusinessOpportunity({
    opportunityId: 'opp-3', title: 'Bad', market: 'Worldwide',
    marketValidation: { ...market, currency: 'NGN' } as unknown as MarketValidationReport, feasibility,
  }));
  assert.throws(() => rankGlobalBusinessOpportunity({
    opportunityId: 'opp-4', title: 'Bad', market: 'Worldwide',
    marketValidation: market, feasibility, ownerReviewedRiskScore: 101,
  }));
});
