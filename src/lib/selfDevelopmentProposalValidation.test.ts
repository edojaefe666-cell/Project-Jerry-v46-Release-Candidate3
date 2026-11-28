import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSelfDevelopmentProposal, validateSelfDevelopmentProposal } from './selfDevelopmentProposalValidation.ts';
import type { SelfDevelopmentUpgradeProposal } from './selfDevelopmentProposalTypes.ts';
import { buildSelfDevelopmentApprovalScope } from './selfDevelopmentProposal.ts';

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

test('normalizes every proposal field without changing the requested values', () => {
  const normalized = normalizeSelfDevelopmentProposal(proposal({
    title: '  Secure build runner  ', purpose: '  Host reproducible builds  ',
    vendor: ' Example Vendor ', recipient: ' Example Vendor Ltd ',
    risks: [' outage risk '], alternatives: [' existing CI '], successCriteria: [' builds pass '],
  }));
  assert.equal(normalized.title, 'Secure build runner');
  assert.equal(normalized.purpose, 'Host reproducible builds');
  assert.equal(normalized.vendor, 'Example Vendor');
  assert.equal(normalized.recipient, 'Example Vendor Ltd');
  assert.deepEqual(normalized.risks, ['outage risk']);
  assert.deepEqual(normalized.alternatives, ['existing CI']);
  assert.deepEqual(normalized.successCriteria, ['builds pass']);
});


test('approval scope preserves every material term for owner review and binds the full cost', () => {
  const source = proposal();
  const scope = buildSelfDevelopmentApprovalScope(source, 220);
  assert.equal(scope.kind, 'jerry_self_development');
  assert.equal(scope.proposalId, source.id);
  assert.equal(scope.capabilityGap, source.capabilityGap);
  assert.equal(scope.proposedChange, source.proposedChange);
  assert.equal(scope.vendor, source.vendor);
  assert.equal(scope.recipient, source.recipient);
  assert.equal(scope.purpose, source.purpose);
  assert.equal(scope.expectedBenefit, source.expectedBenefit);
  assert.deepEqual(scope.risks, source.risks);
  assert.deepEqual(scope.alternatives, source.alternatives);
  assert.deepEqual(scope.successCriteria, source.successCriteria);
  assert.equal(scope.rollbackPlan, source.rollbackPlan);
  assert.equal(scope.oneTimeCostUsd, 100);
  assert.equal(scope.recurringCostUsd, 10);
  assert.equal(scope.durationMonths, 12);
  assert.equal(scope.totalCostUsd, 220);
  assert.equal(scope.fundingSource, 'verified_business_surplus');
});
