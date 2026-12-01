import type { OpportunityProjectProposal } from './types.ts';
import type { MarketValidationReport } from './marketValidationSpecialist.ts';
import { rankGlobalBusinessOpportunity, type GlobalOpportunityRankingResult } from './globalOpportunityRanking.ts';

/** Persist a server-produced ranking on its owner-scoped proposal; advisory only. */
export function attachOpportunityRankingAssessment(
  proposals: OpportunityProjectProposal[],
  proposalId: string,
  report: MarketValidationReport,
  assessedAt: string,
  ownerReviewedRiskScore?: number,
): { proposals: OpportunityProjectProposal[]; result: GlobalOpportunityRankingResult } {
  if (!Array.isArray(proposals) || typeof proposalId !== 'string' || !proposalId.trim() ||
      !Number.isFinite(Date.parse(assessedAt)) || !report || report.status !== 'completed') {
    throw new Error('Opportunity ranking attachment request is invalid.');
  }
  const index = proposals.findIndex((proposal) => proposal.id === proposalId);
  if (index < 0) throw new Error('Opportunity project proposal was not found.');
  const proposal = proposals[index];
  if (proposal.status !== 'proposed') {
    throw new Error('Only a proposal awaiting owner decision can receive a refreshed ranking.');
  }
  if (!proposal.feasibilityAssessment?.result) {
    throw new Error('An owner-entered USD feasibility assessment is required before ranking.');
  }
  const result = rankGlobalBusinessOpportunity({
    opportunityId: proposal.opportunityId,
    title: proposal.title,
    market: report.geography || 'Worldwide',
    marketValidation: report,
    feasibility: proposal.feasibilityAssessment.result,
    ...(ownerReviewedRiskScore !== undefined ? { ownerReviewedRiskScore } : {}),
  });
  const updated = proposals.map((item, itemIndex) => itemIndex === index
    ? { ...item, rankingAssessment: { assessedAt, result } }
    : item);
  return { proposals: updated, result };
}
