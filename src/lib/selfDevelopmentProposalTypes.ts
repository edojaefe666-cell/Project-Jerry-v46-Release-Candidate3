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
