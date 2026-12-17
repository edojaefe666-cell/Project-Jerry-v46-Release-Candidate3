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

/** Immutable, complete owner-review scope; its hash binds every material term. */
export function buildSelfDevelopmentApprovalScope(
  proposal: SelfDevelopmentUpgradeProposal,
  totalCostUsd: number,
): Record<string, unknown> {
  return {
    kind: 'jerry_self_development',
    proposalId: proposal.id,
    title: proposal.title,
    capabilityGap: proposal.capabilityGap,
    proposedChange: proposal.proposedChange,
    vendor: proposal.vendor,
    recipient: proposal.recipient,
    purpose: proposal.purpose,
    expectedBenefit: proposal.expectedBenefit,
    risks: [...proposal.risks],
    alternatives: [...proposal.alternatives],
    successCriteria: [...proposal.successCriteria],
    rollbackPlan: proposal.rollbackPlan,
    currency: 'USD',
    oneTimeCostUsd: proposal.amountUsd,
    recurringCostUsd: proposal.recurringCostUsd,
    durationMonths: proposal.durationMonths,
    totalCostUsd,
    fundingSource: proposal.fundingSource,
  };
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
    scope: buildSelfDevelopmentApprovalScope(normalizedProposal, totalCost),
  });
  return { proposal: normalizedProposal, fundCeilingUsd: fund.availableToProposeUsd, approval };
}

export async function listSelfDevelopmentProposals(ownerUid: string): Promise<SharedApproval[]> {
  const approvals = await listSharedApprovals(ownerUid);
  return approvals.filter((approval) => approval.action === 'financial_commitment' &&
    approval.scope?.kind === 'jerry_self_development');
}
