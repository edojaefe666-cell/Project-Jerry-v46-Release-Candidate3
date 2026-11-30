import type { OpportunityAlert, OpportunityProjectProposal } from './types';

/** Build a planning-only draft from an owner-reviewed research alert. */
export function createOpportunityProjectProposal(
  alerts: OpportunityAlert[],
  existing: OpportunityProjectProposal[],
  opportunityId: string,
  proposalId: string,
  createdAt: string,
): OpportunityProjectProposal {
  if (!Array.isArray(alerts) || !Array.isArray(existing) ||
      !opportunityId.trim() || !proposalId.trim() ||
      !Number.isFinite(Date.parse(createdAt))) {
    throw new Error('Opportunity project proposal request is invalid.');
  }
  if (existing.some((proposal) => proposal.id === proposalId ||
      proposal.opportunityId === opportunityId)) {
    throw new Error('A project proposal already exists for this opportunity.');
  }
  const alert = alerts.find((item) => item.id === opportunityId);
  if (!alert) throw new Error('Opportunity alert was not found.');
  if (alert.status !== 'reviewed') {
    throw new Error('Only an owner-reviewed opportunity can become a project proposal.');
  }
  const sources = (alert.sourceReferences ?? []).map((source) => ({ ...source }));
  return {
    id: proposalId,
    opportunityId,
    title: `Evaluate: ${alert.title.slice(0, 180)}`,
    objective: `Determine whether “${alert.title.slice(0, 180)}” is legally viable, genuinely demanded, and commercially worthwhile before committing resources.`,
    strategy: 'Run low-cost, reversible research and validation first. Do not purchase, publish, contact customers, or commit funds without separate explicit owner approval.',
    validationPlan: [
      'Recheck source dates, claims, geographic relevance, and applicable Nigerian legal or regulatory requirements.',
      'Define the target customer and test demand using desk research and public information only.',
      'Compare competitors, pricing evidence, delivery requirements, and realistic alternatives.',
      'Prepare a conservative unit-economics model with explicit assumptions; do not treat estimates as revenue.',
      'Present findings, uncertainties, resource needs, and a go/no-go recommendation to the owner.',
    ],
    resourceRequirements: [
      'Research time and access to public information; no financial budget is authorized.',
      'Any paid tools, purchases, subscriptions, customer outreach, publication, or external commitments require separate scoped owner approval.',
    ],
    risksAndAssumptions: [
      alert.riskAnalysis.slice(0, 1200),
      ...(alert.estimatesAndAssumptions ?? []).slice(0, 10).map((item) => item.slice(0, 500)),
      'Source-referenced model analysis is not independently verified and does not establish demand, profitability, or guaranteed income.',
    ],
    evidenceStatus: alert.evidenceStatus ?? 'source_referenced_model_analysis_not_independently_verified',
    sourceReferences: sources,
    status: 'proposed',
    createdAt,
  };
}

export function addOpportunityProjectProposal(
  existing: OpportunityProjectProposal[],
  proposal: OpportunityProjectProposal,
  maximum = 200,
): OpportunityProjectProposal[] {
  if (!Array.isArray(existing) || !Number.isSafeInteger(maximum) || maximum < 1 || maximum > 2000) {
    throw new Error('Opportunity project proposal history is invalid.');
  }
  if (existing.some((item) => item.id === proposal.id || item.opportunityId === proposal.opportunityId)) {
    throw new Error('A project proposal already exists for this opportunity.');
  }
  return [...existing, proposal].slice(-maximum);
}
