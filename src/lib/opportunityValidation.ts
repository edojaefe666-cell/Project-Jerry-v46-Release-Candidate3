import type { OpportunityProjectProposal } from './types';

export interface OpportunityValidationFindingInput {
  observation: string;
  sourceTitle: string;
  sourceUri: string;
}

export function addOpportunityValidationFinding(
  proposals: OpportunityProjectProposal[],
  proposalId: string,
  input: OpportunityValidationFindingInput,
  findingId: string,
  recordedAt: string,
  maximumFindings = 100,
): OpportunityProjectProposal[] {
  if (!Array.isArray(proposals) || !proposalId.trim() || !findingId.trim() ||
      !Number.isFinite(Date.parse(recordedAt)) ||
      !Number.isSafeInteger(maximumFindings) || maximumFindings < 1 || maximumFindings > 500) {
    throw new Error('Validation finding request is invalid.');
  }
  if (typeof input.observation !== 'string' || !input.observation.trim() || input.observation.length > 3000 ||
      typeof input.sourceTitle !== 'string' || !input.sourceTitle.trim() || input.sourceTitle.length > 240 ||
      typeof input.sourceUri !== 'string' || input.sourceUri.length > 2048) {
    throw new Error('Validation finding fields are invalid.');
  }
  let url: URL;
  try { url = new URL(input.sourceUri); } catch { throw new Error('A valid HTTPS source URL is required.'); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new Error('A valid HTTPS source URL is required.');
  }
  const index = proposals.findIndex((proposal) => proposal.id === proposalId);
  if (index < 0) throw new Error('Opportunity project proposal was not found.');
  const proposal = proposals[index];
  if (proposal.status !== 'proposed') {
    throw new Error('Research findings can only be added to a proposal awaiting owner decision.');
  }
  const findings = proposal.validationFindings ?? [];
  if (findings.some((finding) => finding.id === findingId)) {
    throw new Error('Validation finding ID already exists.');
  }
  const nextProposal = {
    ...proposal,
    validationFindings: [...findings, {
      id: findingId,
      observation: input.observation.trim(),
      sourceTitle: input.sourceTitle.trim(),
      sourceUri: url.toString(),
      evidenceStatus: 'owner_supplied_reference_not_independently_verified' as const,
      recordedAt,
    }].slice(-maximumFindings),
  };
  return proposals.map((item, itemIndex) => itemIndex === index ? nextProposal : item);
}

/** An owner decision records project intent only; it never authorizes execution or spending. */
export function decideOpportunityProjectProposal(
  proposals: OpportunityProjectProposal[],
  proposalId: string,
  decision: 'accepted' | 'declined',
): OpportunityProjectProposal[] {
  if (!Array.isArray(proposals) || !proposalId.trim() ||
      (decision !== 'accepted' && decision !== 'declined')) {
    throw new Error('Project proposal decision is invalid.');
  }
  const index = proposals.findIndex((proposal) => proposal.id === proposalId);
  if (index < 0) throw new Error('Opportunity project proposal was not found.');
  if (proposals[index].status !== 'proposed') {
    throw new Error('Project proposal already has a terminal owner decision.');
  }
  return proposals.map((proposal, itemIndex) =>
    itemIndex === index ? { ...proposal, status: decision } : proposal
  );
}
