import type { SelfDevelopmentUpgradeProposal } from './selfDevelopmentProposalTypes.ts';

export function normalizeSelfDevelopmentProposal(p: SelfDevelopmentUpgradeProposal): SelfDevelopmentUpgradeProposal {
  validateSelfDevelopmentProposal(p);
  return {
    ...p,
    id: p.id.trim(), title: p.title.trim(), capabilityGap: p.capabilityGap.trim(),
    proposedChange: p.proposedChange.trim(), vendor: p.vendor.trim(),
    recipient: p.recipient.trim(), purpose: p.purpose.trim(),
    expectedBenefit: p.expectedBenefit.trim(), rollbackPlan: p.rollbackPlan.trim(),
    risks: p.risks.map((value) => value.trim()),
    alternatives: p.alternatives.map((value) => value.trim()),
    successCriteria: p.successCriteria.map((value) => value.trim()),
  };
}


const MAX_TEXT = 1000;
const MAX_COST_USD = 1_000_000_000;

function requiredText(value: unknown, field: string, max = MAX_TEXT): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Upgrade proposal field "${field}" must be non-empty and at most ${max} characters.`);
  }
}

function requiredEvidenceList(value: unknown, field: string): asserts value is string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20 ||
      value.some((item) => typeof item !== 'string' || !item.trim() || item.trim().length > MAX_TEXT)) {
    throw new Error(`Upgrade proposal "${field}" must contain 1–20 non-empty, bounded entries.`);
  }
}

/** Pure validation shared by API handlers and regression tests. */
export function validateSelfDevelopmentProposal(p: SelfDevelopmentUpgradeProposal): number {
  if (!p || typeof p !== 'object') throw new Error('An upgrade proposal is required.');
  requiredText(p.id, 'id', 128);
  requiredText(p.title, 'title', 160);
  requiredText(p.capabilityGap, 'capabilityGap');
  requiredText(p.proposedChange, 'proposedChange');
  requiredText(p.vendor, 'vendor', 200);
  requiredText(p.recipient, 'recipient', 254);
  requiredText(p.purpose, 'purpose');
  requiredText(p.expectedBenefit, 'expectedBenefit');
  requiredText(p.rollbackPlan, 'rollbackPlan');
  requiredEvidenceList(p.risks, 'risks');
  requiredEvidenceList(p.alternatives, 'alternatives');
  requiredEvidenceList(p.successCriteria, 'successCriteria');
  if (!Number.isFinite(p.amountUsd) || p.amountUsd <= 0 || p.amountUsd > MAX_COST_USD ||
      !Number.isFinite(p.recurringCostUsd) || p.recurringCostUsd < 0 || p.recurringCostUsd > MAX_COST_USD ||
      !Number.isInteger(p.durationMonths) || p.durationMonths < 1 || p.durationMonths > 36 ||
      p.fundingSource !== 'verified_business_surplus') {
    throw new Error('Upgrade proposal costs, duration or funding source are invalid.');
  }
  const total = p.amountUsd + p.recurringCostUsd * p.durationMonths;
  if (!Number.isFinite(total) || total > MAX_COST_USD) throw new Error('Upgrade proposal total cost exceeds the supported limit.');
  return Math.round((total + Number.EPSILON) * 100) / 100;
}
