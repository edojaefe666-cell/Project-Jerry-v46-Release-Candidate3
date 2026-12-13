import type { OpportunityProjectProposal } from './types';

export interface OpportunityValidationFindingInput {
  observation: string;
  sourceTitle: string;
  sourceUri: string;
  category?: 'customer_demand' | 'competitor' | 'pricing' | 'regulatory' | 'operations' | 'other';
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
      typeof input.sourceUri !== 'string' || input.sourceUri.length > 2048 ||
      (input.category !== undefined && !['customer_demand', 'competitor', 'pricing', 'regulatory', 'operations', 'other'].includes(input.category))) {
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
      ...(input.category ? { category: input.category } : {}),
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

export interface OpportunityEvidenceSummary {
  totalFindings: number;
  byCategory: Record<'customer_demand' | 'competitor' | 'pricing' | 'regulatory' | 'operations' | 'other' | 'uncategorized', number>;
  distinctSourceCount: number;
  evidenceStatus: 'owner_supplied_references_not_independently_verified';
  interpretation: string[];
}

/** Counts evidence records only; it does not infer demand, market share or saturation. */
export function summarizeOpportunityEvidence(
  findings: NonNullable<OpportunityProjectProposal['validationFindings']>,
): OpportunityEvidenceSummary {
  if (!Array.isArray(findings) || findings.length > 500) {
    throw new Error('Opportunity evidence summary input is invalid.');
  }
  const byCategory: OpportunityEvidenceSummary['byCategory'] = {
    customer_demand: 0, competitor: 0, pricing: 0, regulatory: 0,
    operations: 0, other: 0, uncategorized: 0,
  };
  const sources = new Set<string>();
  for (const finding of findings) {
    if (!finding || typeof finding.sourceUri !== 'string' ||
        !['owner_supplied_reference_not_independently_verified'].includes(finding.evidenceStatus)) {
      throw new Error('Opportunity evidence record is invalid.');
    }
    const category = finding.category ?? 'uncategorized';
    if (!Object.prototype.hasOwnProperty.call(byCategory, category)) throw new Error('Opportunity evidence category is invalid.');
    byCategory[category as keyof typeof byCategory] += 1;
    try {
      const url = new URL(finding.sourceUri);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      sources.add(url.origin + url.pathname);
    } catch {
      throw new Error('Opportunity evidence contains an invalid HTTPS source URL.');
    }
  }
  return {
    totalFindings: findings.length,
    byCategory,
    distinctSourceCount: sources.size,
    evidenceStatus: 'owner_supplied_references_not_independently_verified',
    interpretation: [
      'Counts describe submitted notes and unique source URLs, not independently confirmed facts.',
      'A competitor finding is not a market-share measurement and does not prove saturation.',
      'Customer-demand notes do not establish willingness to pay or repeat purchase.',
      'Review source quality, publication date, geographic fit and contradictory evidence before decisions.',
    ],
  };
}
