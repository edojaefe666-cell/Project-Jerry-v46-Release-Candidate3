import type { MarketValidationReport } from './marketValidationSpecialist.ts';
import type { BusinessFeasibility } from './businessFeasibilityEngine.ts';

export interface GlobalOpportunityRankingInput {
  opportunityId: string;
  title: string;
  market: string;
  marketValidation: MarketValidationReport;
  feasibility: BusinessFeasibility;
  /** Optional owner-reviewed risk rating: 0 = low risk, 100 = very high risk. */
  ownerReviewedRiskScore?: number;
}
export interface GlobalOpportunityRankingResult {
  opportunityId: string;
  title: string;
  market: string;
  currency: 'USD';
  score: number;
  tier: 'priority_for_validation' | 'investigate_further' | 'weak_evidence_or_economics';
  confidence: 'low' | 'moderate';
  componentScores: {
    customerDemandEvidence: number;
    competitorEvidence: number;
    pricingEvidence: number;
    unitEconomics: number;
    capitalFit: number;
    evidenceQuality: number;
    ownerReviewedRisk: number | null;
  };
  strengths: string[];
  concerns: string[];
  nextInvestigations: string[];
  assumptions: string[];
  financialExecutionAuthorized: false;
}
const clamp = (value: number) => Math.max(0, Math.min(100, value));
function categoryScore(report: MarketValidationReport, category: string): number {
  const item = report.evidenceQuality.categories.find((entry) => entry.category === category);
  return item ? clamp(item.score) : 0;
}
/** Explainable screening score; it ranks research priorities, not expected returns or truth. */
export function rankGlobalBusinessOpportunity(input: GlobalOpportunityRankingInput): GlobalOpportunityRankingResult {
  if (!input || typeof input.opportunityId !== 'string' || !input.opportunityId.trim() ||
      input.opportunityId.length > 160 || typeof input.title !== 'string' || !input.title.trim() ||
      input.title.length > 240 || typeof input.market !== 'string' || !input.market.trim() ||
      input.market.length > 160 || !input.marketValidation || input.marketValidation.currency !== 'USD' ||
      !input.feasibility || input.feasibility.currency !== 'USD') {
    throw new Error('A valid USD opportunity, market-validation report and feasibility assessment are required.');
  }
  if (input.ownerReviewedRiskScore !== undefined &&
      (!Number.isFinite(input.ownerReviewedRiskScore) || input.ownerReviewedRiskScore < 0 || input.ownerReviewedRiskScore > 100)) {
    throw new Error('Owner-reviewed risk score must be between zero and one hundred.');
  }
  const demand = categoryScore(input.marketValidation, 'customer_demand');
  const competitors = categoryScore(input.marketValidation, 'competitors');
  const pricing = categoryScore(input.marketValidation, 'pricing');
  const base = input.feasibility.scenarios.find((scenario) => scenario.name === 'base');
  if (!base) throw new Error('Feasibility assessment is missing its base scenario.');
  const unitEconomics = input.feasibility.assessment === 'potentially_viable_under_base_assumptions'
    ? clamp(65 + input.feasibility.unitEconomics.contributionMargin * 0.35)
    : input.feasibility.assessment === 'insufficient_unit_economics' ? 0 : 25;
  const capitalFit = input.feasibility.capitalAssessment.startupCostWithinAvailableCapital
    ? 100 : input.feasibility.feasibility?.capitalAssessment ? 0 : clamp(
      input.feasibility.assumptions.startupCost > 0
        ? (input.feasibility.assumptions.availableCapital / input.feasibility.assumptions.startupCost) * 100 : 100,
    );
  const evidenceQuality = clamp(input.marketValidation.evidenceQuality.overallScore);
  const ownerRisk = input.ownerReviewedRiskScore === undefined ? null : clamp(100 - input.ownerReviewedRiskScore);
  const weighted = demand * 0.20 + competitors * 0.10 + pricing * 0.15 +
    unitEconomics * 0.25 + capitalFit * 0.10 + evidenceQuality * 0.10 +
    (ownerRisk === null ? 0 : ownerRisk * 0.10);
  const score = Math.round(weighted * 100) / 100;
  const strengths: string[] = [];
  const concerns: string[] = [];
  const nextInvestigations: string[] = [];
  if (unitEconomics >= 65) strengths.push('Owner-entered base-case unit economics are positive.');
  else concerns.push('Owner-entered base-case unit economics do not currently show a positive operating result.');
  if (capitalFit === 100) strengths.push('Owner-entered available capital covers the stated startup cost.');
  else concerns.push('The stated startup cost exceeds available capital.');
  for (const [name, value] of [['customer demand', demand], ['competitor landscape', competitors], ['pricing', pricing]] as const) {
    if (value >= 55) strengths.push(name + ' has stronger source-quality coverage.');
    else {
      concerns.push(name + ' evidence is limited or weak.');
      nextInvestigations.push('Obtain current, geographically relevant primary sources for ' + name + '.');
    }
  }
  if (input.marketValidation.evidenceQuality.conflicts.length) {
    concerns.push('Potentially conflicting source statements require manual resolution.');
    nextInvestigations.push('Review conflicting source extracts and determine which are comparable and authoritative.');
  }
  if (input.marketValidation.evidenceQuality.overallConfidence === 'low') {
    concerns.push('Overall market evidence confidence is low.');
    nextInvestigations.push('Collect additional dated primary sources before relying on the ranking.');
  }
  if (input.ownerReviewedRiskScore === undefined) {
    concerns.push('No owner-reviewed operational, legal or regulatory risk rating was supplied.');
    nextInvestigations.push('Review relevant regulators, licensing, tax, privacy, consumer-protection and operating requirements in each target jurisdiction.');
  } else if (input.ownerReviewedRiskScore >= 70) concerns.push('Owner-reviewed risk rating is high.');
  const tier = score >= 70 && unitEconomics >= 50 && capitalFit >= 50
    ? 'priority_for_validation' : score >= 45 ? 'investigate_further' : 'weak_evidence_or_economics';
  return {
    opportunityId: input.opportunityId, title: input.title, market: input.market, currency: 'USD',
    score, tier,
    confidence: input.marketValidation.evidenceQuality.overallConfidence === 'moderate' &&
      input.marketValidation.evidenceQuality.categories.filter((item) => item.confidence === 'moderate').length >= 2
      ? 'moderate' : 'low',
    componentScores: {
      customerDemandEvidence: demand, competitorEvidence: competitors, pricingEvidence: pricing,
      unitEconomics, capitalFit, evidenceQuality, ownerReviewedRisk: ownerRisk,
    },
    strengths, concerns, nextInvestigations: [...new Set(nextInvestigations)],
    assumptions: [
      'Scores are weighted screening heuristics, not probabilities, valuations, or expected returns.',
      'Market source scores measure evidence characteristics, not whether claims are true.',
      'Profitability and capital fit use owner-entered assumptions; projections are not forecasts.',
      'When owner-reviewed risk is absent, its 10% weight is not redistributed; total score is more conservative.',
      'Regulatory evidence gaps are investigation priorities, not conclusions that an activity is lawful or unlawful.',
    ],
    financialExecutionAuthorized: false,
  };
}
