import { createSharedApproval, listSharedApprovals, type SharedApproval } from '../db/approvalStore.ts';
import { assessSelfDevelopmentFund, type SelfDevelopmentFundSnapshot } from './wealthEngine.ts';
import type { SelfDevelopmentUpgradeProposal } from './selfDevelopmentProposalTypes.ts';
import { validateSelfDevelopmentProposal } from './selfDevelopmentProposalValidation.ts';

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
  // Store a canonical, whitespace-normalized business case so the displayed
  // proposal and the immutable approval scope cannot differ by padding.
  const normalizedProposal: SelfDevelopmentUpgradeProposal = {
    ...p,
    id: p.id.trim(), title: p.title.trim(), capabilityGap: p.capabilityGap.trim(),
    proposedChange: p.proposedChange.trim(), vendor: p.vendor.trim(),
    recipient: p.recipient.trim(), purpose: normalizedProposal.purpose.trim(),
    expectedBenefit: p.expectedBenefit.trim(), rollbackPlan: p.rollbackPlan.trim(),
    risks: p.risks.map((value) => value.trim()),
    alternatives: p.alternatives.map((value) => value.trim()),
    successCriteria: p.successCriteria.map((value) => value.trim()),
  };
  const fund = assessSelfDevelopmentFund(input.fundSnapshot);
  if (fund.status !== 'available_for_proposal' || totalCost > fund.availableToProposeUsd) {
    throw new Error('Proposal exceeds the reconciled self-development fund ceiling or records are unavailable.');
  }
  const approval = await createSharedApproval({
    ownerUid,
    action: 'financial_commitment',
    summary: `Jerry self-development proposal: ${normalizedProposal.title}`,
    amountUsd: totalCost,
    scope: {
      kind: 'jerry_self_development',
      proposalId: normalizedProposal.id,
      title: normalizedProposal.title,
      vendor: normalizedProposal.vendor,
      recipient: normalizedProposal.recipient,
      purpose: normalizedProposal.purpose,
      currency: 'USD',
      oneTimeCostUsd: p.amountUsd,
      recurringCostUsd: p.recurringCostUsd,
      durationMonths: p.durationMonths,
      totalCostUsd: totalCost,
      fundingSource: p.fundingSource,
    },
  });
  return { proposal: normalizedProposal, fundCeilingUsd: fund.availableToProposeUsd, approval };
}

export async function listSelfDevelopmentProposals(ownerUid: string): Promise<SharedApproval[]> {
  const approvals = await listSharedApprovals(ownerUid);
  return approvals.filter((approval) => approval.action === 'financial_commitment' &&
    approval.scope?.kind === 'jerry_self_development');
}
