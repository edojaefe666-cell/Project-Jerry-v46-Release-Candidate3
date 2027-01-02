import test from 'node:test';
import assert from 'node:assert/strict';
import { assessOpportunityCandidate, decideOpportunityAction } from './autonomousOpportunityPolicy.ts';

const base = {
  id: 'opp-1', kind: 'free_airdrop' as const, officialUrl: 'https://project.example/airdrop',
  discoveredAt: '2026-12-19T10:00:00.000Z', geography: ['US','NG'],
  eligibility: 'verified_eligible' as const, deadlineAt: '2027-01-02T00:00:00.000Z',
  requiresPayment: false, requiresWalletSignature: false, bindingTerms: false,
  sourceEvidenceRefs: ['official-page-snapshot:1'],
};

test('read-only discovery, source verification and eligibility assessment are autonomous', () => {
  for (const action of ['discover','verify_official_source','assess_eligibility'] as const) {
    const result = decideOpportunityAction({kind:'free_airdrop',action,officialSourceVerified:true,eligibilityVerified:true,requiresSignature:false,requiresPayment:false,bindingTermsPresent:false,ownerApprovalValid:false,evidenceVerified:false});
    assert.equal(result.disposition,'autonomous');
  }
});

test('draft preparation is autonomous only after source and eligibility checks', () => {
  const allowed = decideOpportunityAction({kind:'sponsorship',action:'prepare_application',officialSourceVerified:true,eligibilityVerified:true,requiresSignature:false,requiresPayment:false,bindingTermsPresent:false,ownerApprovalValid:false,evidenceVerified:false});
  const denied = decideOpportunityAction({kind:'sponsorship',action:'prepare_application',officialSourceVerified:false,eligibilityVerified:false,requiresSignature:false,requiresPayment:false,bindingTermsPresent:false,ownerApprovalValid:false,evidenceVerified:false});
  assert.equal(allowed.disposition,'autonomous');
  assert.equal(denied.disposition,'blocked');
});

test('sponsorship acceptance and application submission require exact owner approval', () => {
  for (const action of ['accept_sponsorship_terms','accept_award','submit_application'] as const) {
    const result = decideOpportunityAction({kind:'sponsorship',action,officialSourceVerified:true,eligibilityVerified:true,requiresSignature:false,requiresPayment:false,bindingTermsPresent:true,ownerApprovalValid:false,evidenceVerified:false});
    assert.equal(result.disposition,'owner_authorization_required');
  }
});

test('free airdrop claim requires owner approval; fee-gated claim is blocked', () => {
  const approval = {kind:'free_airdrop' as const,action:'claim_token' as const,officialSourceVerified:true,eligibilityVerified:true,requiresSignature:true,requiresPayment:false,bindingTermsPresent:false,ownerApprovalValid:true,evidenceVerified:false};
  assert.equal(decideOpportunityAction({...approval,ownerApprovalValid:false}).disposition,'owner_authorization_required');
  assert.equal(decideOpportunityAction(approval).disposition,'autonomous');
  assert.equal(decideOpportunityAction({...approval,requiresPayment:true}).disposition,'blocked');
});

test('receipt verification and ledger posting require independently verified evidence', () => {
  const baseInput = {kind:'sponsorship' as const,officialSourceVerified:true,eligibilityVerified:true,requiresSignature:false,requiresPayment:false,bindingTermsPresent:false,ownerApprovalValid:true};
  assert.equal(decideOpportunityAction({...baseInput,action:'verify_receipt',evidenceVerified:false}).disposition,'blocked');
  assert.equal(decideOpportunityAction({...baseInput,action:'verify_receipt',evidenceVerified:true}).disposition,'autonomous');
  assert.equal(decideOpportunityAction({...baseInput,action:'post_verified_asset',evidenceVerified:true}).disposition,'autonomous');
});

test('candidate triage prepares only non-binding, verified, no-fee candidates', () => {
  // Keep every branch on one fixed clock so the test does not change outcome
  // when the CI runner crosses the candidate's sample deadline.
  const now = new Date('2026-12-19T12:00:00.000Z');
  assert.equal(assessOpportunityCandidate(base,now).disposition,'prepare_draft');
  assert.equal(assessOpportunityCandidate({...base,requiresPayment:true},now).disposition,'reject');
  assert.equal(assessOpportunityCandidate({...base,eligibility:'uncertain'},now).disposition,'owner_review');
  assert.equal(assessOpportunityCandidate({...base,requiresWalletSignature:true},now).disposition,'owner_review');
  assert.equal(assessOpportunityCandidate({...base,bindingTerms:true},now).disposition,'owner_review');
  assert.equal(assessOpportunityCandidate({...base,eligibility:'verified_ineligible'},now).disposition,'reject');
  assert.equal(assessOpportunityCandidate({...base,sourceEvidenceRefs:[]},now).disposition,'reject');
  assert.equal(assessOpportunityCandidate({...base,deadlineAt:'2026-01-01T00:00:00.000Z'},now).disposition,'reject');
});

test('unknown actions default to blocked', () => {
  const result = decideOpportunityAction({kind:'free_airdrop',action:'not-a-real-action' as never,officialSourceVerified:true,eligibilityVerified:true,requiresSignature:false,requiresPayment:false,bindingTermsPresent:false,ownerApprovalValid:true,evidenceVerified:true});
  assert.equal(result.disposition,'blocked');
});
