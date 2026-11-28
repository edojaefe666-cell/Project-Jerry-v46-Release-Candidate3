import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSelfDevelopmentProposal } from './selfDevelopmentProposalValidation.ts';
import type { SelfDevelopmentUpgradeProposal } from './selfDevelopmentProposalTypes.ts';

function proposal(overrides: Partial<SelfDevelopmentUpgradeProposal> = {}): SelfDevelopmentUpgradeProposal {
  return {
    id: 'upgrade-001', title: 'Secure build runner', capabilityGap: 'Builds are not reproducible',
    proposedChange: 'Add an isolated and monitored build runner', vendor: 'Example Vendor',
    recipient: 'Example Vendor Ltd', purpose: 'Host isolated release builds for Jerry',
    amountUsd: 100, recurringCostUsd: 10, durationMonths: 12,
    expectedBenefit: 'Reproducible builds and shorter release cycles',
    risks: ['Vendor outage risk'], alternatives: ['Use existing free CI capacity'],
    successCriteria: ['Builds pass reproducibly'], rollbackPlan: 'Disable runner and return to existing CI',
    fundingSource: 'verified_business_surplus', ...overrides,
  };
}

test('validates proposal and computes full one-time plus recurring commitment', () => {
  assert.equal(validateSelfDevelopmentProposal(proposal()), 220);
});

test('rejects blank evidence entries and empty evidence lists', () => {
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ risks: ['  '] })));
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ alternatives: [] })));
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ successCriteria: [''] })));
});

test('rejects oversized text, unsafe costs and invalid duration', () => {
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ title: 'x'.repeat(161) })));
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ amountUsd: Number.MAX_VALUE })));
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ recurringCostUsd: -1 })));
  assert.throws(() => validateSelfDevelopmentProposal(proposal({ durationMonths: 37 })));
});

test('rejects a total commitment above the supported ceiling', () => {
  assert.throws(() => validateSelfDevelopmentProposal(proposal({
    amountUsd: 900_000_000, recurringCostUsd: 10_000_000, durationMonths: 11,
  })));
});

test('rejects a changed or unsupported funding source', () => {
  assert.throws(() => validateSelfDevelopmentProposal(proposal({
    fundingSource: 'owner_wallet' as SelfDevelopmentUpgradeProposal['fundingSource'],
  })));
});
