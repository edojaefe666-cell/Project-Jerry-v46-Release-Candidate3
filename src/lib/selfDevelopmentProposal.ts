import { createSharedApproval, listSharedApprovals, type SharedApproval } from '../db/approvalStore.ts';
import { randomUUID } from 'node:crypto';
import { assessSelfDevelopmentFund, type SelfDevelopmentFundSnapshot } from './wealthEngine.ts';

export interface SelfDevelopmentUpgradeProposal {
  id: string;
  title: string;
  capabilityGap: string;
  proposedChange: string;
  vendor: string;
  recipient: string;
  purpose: string;
  amountUsd: number;
  recurringCostUsd: number;
  durationMonths: number;
  expectedBenefit: string;
  risks: string[];
  alternatives: string[];
  successCriteria: string[];
  rollbackPlan: string;
  fundingSource: 'verified_business_surplus';
}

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
  const ownerUid = input.ownerUid.trim();
  const p = input.proposal;
  if (!ownerUid || !p.id || !p.title.trim() || !p.capabilityGap.trim() ||
      !p.proposedChange.trim() || !p.vendor.trim() || !p.recipient.trim() ||
      !p.purpose.trim() || !p.expectedBenefit.trim() || !p.rollbackPlan.trim() ||
      !p.alternatives.length || !p.successCriteria.length || !p.risks.length ||
      !Number.isFinite(p.amountUsd) || p.amountUsd <= 0 ||
      !Number.isFinite(p.recurringCostUsd) || p.recurringCostUsd < 0 ||
      !Number.isInteger(p.durationMonths) || p.durationMonths < 1 || p.durationMonths > 36 ||
      p.fundingSource !== 'verified_business_surplus') {
    throw new Error('Upgrade proposal is incomplete or invalid.');
  }
  const fund = assessSelfDevelopmentFund(input.fundSnapshot);
  const totalCost = Math.round((p.amountUsd + p.recurringCostUsd * p.durationMonths) * 100) / 100;
  if (fund.status !== 'available_for_proposal' || totalCost > fund.availableToProposeUsd) {
    throw new Error('Proposal exceeds the reconciled self-development fund ceiling or records are unavailable.');
  }
  const approval = await createSharedApproval({
    ownerUid,
    action: 'financial_commitment',
    summary: `Jerry self-development proposal: ${p.title}`,
    amountUsd: totalCost,
    scope: {
      kind: 'jerry_self_development',
      proposalId: p.id,
      title: p.title,
      vendor: p.vendor,
      recipient: p.recipient,
      purpose: p.purpose,
      currency: 'USD',
      oneTimeCostUsd: p.amountUsd,
      recurringCostUsd: p.recurringCostUsd,
      durationMonths: p.durationMonths,
      totalCostUsd: totalCost,
      fundingSource: p.fundingSource,
    },
  });
  return { proposal: p, fundCeilingUsd: fund.availableToProposeUsd, approval };
}

export async function listSelfDevelopmentProposals(ownerUid: string): Promise<SharedApproval[]> {
  const approvals = await listSharedApprovals(ownerUid);
  return approvals.filter((approval) => approval.action === 'financial_commitment' &&
    approval.scope?.kind === 'jerry_self_development');
}

export function newSelfDevelopmentProposalId(): string {
  return randomUUID();
}
