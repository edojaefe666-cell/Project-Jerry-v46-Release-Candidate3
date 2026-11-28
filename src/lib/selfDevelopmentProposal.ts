import { createSelfDevelopmentApproval, listSharedApprovals, type SharedApproval } from '../db/approvalStore.ts';
import { assessSelfDevelopmentFund, type SelfDevelopmentFundSnapshot } from './wealthEngine.ts';
import type { SelfDevelopmentUpgradeProposal } from './selfDevelopmentProposalTypes.ts';
import { normalizeSelfDevelopmentProposal, validateSelfDevelopmentProposal } from './selfDevelopmentProposalValidation.ts';

export type { SelfDevelopmentUpgradeProposal } from './selfDevelopmentProposalTypes.ts';

export interface SelfDevelopmentProposalRecord {
  proposal: SelfDevelopmentUpgradeProposal;
  fundCeilingUsd: number;
  approval: SharedApproval;
}

/**
 * Persist a proposal as a scoped financial-commitment approval request.
 * Creating a proposal never approves it and never executes a payment.
 */
export async function submitSelfDevelopmentProposal(input: {
  ownerUid: string;
  proposal: SelfDevelopmentUpgradeProposal;
  fundSnapshot: SelfDevelopmentFundSnapshot;
}): Promise<SelfDevelopmentProposalRecord> {
  if (typeof input.ownerUid !== 'string' || !input.ownerUid.trim() || input.ownerUid.trim().length > 256) {
    throw new Error('A valid authenticated owner identity is required.');
  }
  const ownerUid = input.ownerUid.trim();
  const p = input.proposal;
  const totalCost = validateSelfDevelopmentProposal(p);
  const normalizedProposal = normalizeSelfDevelopmentProposal(p);
  const fund = assessSelfDevelopmentFund(input.fundSnapshot);
  if (fund.status !== 'available_for_proposal' || totalCost > fund.availableToProposeUsd) {
    throw new Error('Proposal exceeds the reconciled self-development fund ceiling or records are unavailable.');
  }
  const approval = await createSelfDevelopmentApproval({
    ownerUid,
    proposalId: normalizedProposal.id,
    summary: `Jerry self-development proposal: ${normalizedProposal.title}`,
    amountUsd: totalCost,
    scope: {
      kind: 'jerry_self_development',
      proposalId: normalizedProposal.id,
      title: normalizedProposal.title,
      capabilityGap: normalizedProposal.capabilityGap,
      proposedChange: normalizedProposal.proposedChange,
      vendor: normalizedProposal.vendor,
      recipient: normalizedProposal.recipient,
      purpose: normalizedProposal.purpose,
      expectedBenefit: normalizedProposal.expectedBenefit,
      risks: normalizedProposal.risks,
      alternatives: normalizedProposal.alternatives,
      successCriteria: normalizedProposal.successCriteria,
      rollbackPlan: normalizedProposal.rollbackPlan,
      currency: 'USD',
      oneTimeCostUsd: normalizedProposal.amountUsd,
      recurringCostUsd: normalizedProposal.recurringCostUsd,
      durationMonths: normalizedProposal.durationMonths,
      totalCostUsd: totalCost,
      fundingSource: normalizedProposal.fundingSource,
    },
  });
  return { proposal: normalizedProposal, fundCeilingUsd: fund.availableToProposeUsd, approval };
}

export async function listSelfDevelopmentProposals(ownerUid: string): Promise<SharedApproval[]> {
  const approvals = await listSharedApprovals(ownerUid);
  return approvals.filter((approval) => approval.action === 'financial_commitment' &&
    approval.scope?.kind === 'jerry_self_development');
}
