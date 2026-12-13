import type { OpportunityProjectProposal } from './types';
import type { BusinessFeasibility } from './businessFeasibilityEngine';

/** Attach a deterministic advisory assessment to a proposal still awaiting owner decision. */
export function attachOpportunityFeasibilityAssessment(
  proposals: OpportunityProjectProposal[],
  proposalId: string,
  result: BusinessFeasibility,
  assessedAt: string,
): OpportunityProjectProposal[] {
  if (!Array.isArray(proposals) || typeof proposalId !== 'string' || !proposalId.trim() ||
      !result || !Number.isFinite(Date.parse(assessedAt))) {
    throw new Error('Opportunity feasibility assessment request is invalid.');
  }
  const index = proposals.findIndex(proposal => proposal.id === proposalId);
  if (index < 0) throw new Error('Opportunity project proposal was not found.');
  if (proposals[index].status !== 'proposed') {
    throw new Error('Feasibility can only be recorded while the proposal awaits owner decision.');
  }
  return proposals.map((proposal, itemIndex) => itemIndex === index
    ? { ...proposal, feasibilityAssessment: { assessedAt, result } }
    : proposal);
}
