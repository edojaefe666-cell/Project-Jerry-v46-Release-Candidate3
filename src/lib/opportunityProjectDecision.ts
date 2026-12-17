import type { OpportunityProjectProposal } from './types';

export type OpportunityProjectDecision = 'accepted' | 'declined';

/** Owner decision records project intent only; acceptance is not execution approval. */
export function decideOpportunityProjectProposal(
  proposals: OpportunityProjectProposal[],
  proposalId: string,
  decision: OpportunityProjectDecision,
  decidedAt: string,
  ownerNote = '',
): OpportunityProjectProposal[] {
  if (!Array.isArray(proposals) || typeof proposalId !== 'string' || !proposalId.trim() ||
      (decision !== 'accepted' && decision !== 'declined') ||
      !Number.isFinite(Date.parse(decidedAt)) ||
      typeof ownerNote !== 'string' || ownerNote.length > 2000) {
    throw new Error('Opportunity project decision is invalid.');
  }
  const index = proposals.findIndex((proposal) => proposal.id === proposalId);
  if (index < 0) throw new Error('Opportunity project proposal was not found.');
  if (proposals[index].status !== 'proposed') {
    throw new Error('Opportunity project proposal already has a terminal owner decision.');
  }
  return proposals.map((proposal, itemIndex) => itemIndex === index
    ? { ...proposal, status: decision, decisionAt: decidedAt, ownerDecisionNote: ownerNote.trim() }
    : proposal);
}
