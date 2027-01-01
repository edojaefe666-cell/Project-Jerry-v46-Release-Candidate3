export type OpportunityKind = 'sponsorship' | 'grant' | 'free_airdrop';
export type OpportunityAction =
  | 'discover' | 'verify_official_source' | 'assess_eligibility' | 'prepare_application'
  | 'submit_application' | 'accept_award' | 'accept_sponsorship_terms'
  | 'connect_wallet' | 'sign_claim' | 'pay_network_fee' | 'claim_token'
  | 'verify_receipt' | 'post_verified_asset';

export type AutonomyDisposition = 'autonomous' | 'owner_authorization_required' | 'blocked';

export interface OpportunityActionContext {
  kind: OpportunityKind;
  action: OpportunityAction;
  officialSourceVerified: boolean;
  eligibilityVerified: boolean;
  requiresSignature: boolean;
  requiresPayment: boolean;
  bindingTermsPresent: boolean;
  ownerApprovalValid: boolean;
  evidenceVerified: boolean;
}

export interface OpportunityActionDecision {
  disposition: AutonomyDisposition;
  reason: string;
}

/**
 * Jerry's autonomous operating boundary.
 * Research and preparation may run unattended. Actions that bind the owner,
 * spend funds, connect/sign with a wallet, or submit claims require a fresh,
 * exact-scope owner approval. Receipt verification and journal posting are
 * automatic only after independently authenticated evidence and a prior
 * owner-authorized receipt/claim operation.
 */
export function decideOpportunityAction(input: OpportunityActionContext): OpportunityActionDecision {
  if (input.action === 'discover') {
    return { disposition: 'autonomous', reason: 'Opportunity discovery is read-only.' };
  }
  if (input.action === 'verify_official_source') {
    return { disposition: 'autonomous', reason: 'Official-source verification is read-only.' };
  }
  if (input.action === 'assess_eligibility') {
    if (!input.officialSourceVerified) {
      return { disposition: 'blocked', reason: 'Eligibility cannot be assessed as verified before the official source is verified.' };
    }
    return { disposition: 'autonomous', reason: 'Eligibility assessment is read-only; uncertain cases remain needs_review.' };
  }
  if (input.action === 'prepare_application') {
    if (!input.officialSourceVerified || !input.eligibilityVerified) {
      return { disposition: 'blocked', reason: 'Application preparation requires verified source and eligibility.' };
    }
    return { disposition: 'autonomous', reason: 'Draft preparation is non-binding and does not submit or represent the owner.' };
  }
  if (input.action === 'verify_receipt') {
    if (!input.evidenceVerified) {
      return { disposition: 'blocked', reason: 'Receipt cannot be marked verified without independently authenticated provider or chain evidence.' };
    }
    return { disposition: 'autonomous', reason: 'Verification of independently retrieved evidence is an automatic reconciliation task.' };
  }
  if (input.action === 'post_verified_asset') {
    if (!input.evidenceVerified || !input.ownerApprovalValid) {
      return { disposition: 'blocked', reason: 'Ledger posting requires independently verified receipt evidence and the exact valid owner authorization.' };
    }
    return { disposition: 'autonomous', reason: 'Only verified receipts with an already-authorized exact scope may be posted automatically and idempotently.' };
  }
  if (input.action === 'accept_award' || input.action === 'accept_sponsorship_terms') {
    if (!input.ownerApprovalValid) {
      return { disposition: 'owner_authorization_required', reason: 'Award or sponsorship acceptance can create binding terms, deliverables, tax or repayment obligations.' };
    }
    return { disposition: 'autonomous', reason: 'Execution is permitted only within the exact owner-approved terms and limits.' };
  }
  if (input.action === 'submit_application') {
    return input.ownerApprovalValid
      ? { disposition: 'autonomous', reason: 'Submission is permitted only for the exact owner-approved application and representations.' }
      : { disposition: 'owner_authorization_required', reason: 'Submission may make legal or factual representations on the owner’s behalf.' };
  }
  if (input.action === 'connect_wallet' || input.action === 'sign_claim' || input.action === 'claim_token') {
    if (!input.ownerApprovalValid) {
      return { disposition: 'owner_authorization_required', reason: 'Wallet access or token claims require owner authorization; never request or store seed phrases.' };
    }
    if (input.requiresPayment) {
      return { disposition: 'blocked', reason: 'A claim requiring payment is not a free airdrop and is blocked by the free-airdrop policy.' };
    }
    return { disposition: 'autonomous', reason: 'Only a pre-authorized, exact-scope claim with no payment and safe wallet signing controls may proceed.' };
  }
  if (input.action === 'pay_network_fee') {
    return { disposition: 'owner_authorization_required', reason: 'Network fees are real spending and require an explicit amount and owner approval.' };
  }
  return { disposition: 'blocked', reason: 'Unknown opportunity action is denied by default.' };
}

export interface OpportunityCandidate {
  id: string;
  kind: OpportunityKind;
  officialUrl: string;
  discoveredAt: string;
  geography: string[];
  eligibility: 'verified_eligible' | 'verified_ineligible' | 'uncertain';
  deadlineAt?: string | null;
  requiresPayment: boolean;
  requiresWalletSignature: boolean;
  bindingTerms: boolean;
  sourceEvidenceRefs: string[];
}

export interface OpportunityAssessment {
  candidateId: string;
  disposition: 'prepare_draft' | 'owner_review' | 'reject';
  reasons: string[];
}

/** Deterministic triage. This never accepts, submits, signs, or pays. */
export function assessOpportunityCandidate(candidate: OpportunityCandidate, now = new Date()): OpportunityAssessment {
  const reasons: string[] = [];
  if (!candidate.officialUrl.startsWith('https://')) {
    return { candidateId: candidate.id, disposition: 'reject', reasons: ['Official HTTPS source is required.'] };
  }
  if (candidate.sourceEvidenceRefs.length === 0) {
    return { candidateId: candidate.id, disposition: 'reject', reasons: ['No source evidence was retained.'] };
  }
  if (candidate.eligibility === 'verified_ineligible') {
    return { candidateId: candidate.id, disposition: 'reject', reasons: ['Eligibility was verified as ineligible.'] };
  }
  if (candidate.deadlineAt && Date.parse(candidate.deadlineAt) < now.getTime()) {
    return { candidateId: candidate.id, disposition: 'reject', reasons: ['Opportunity deadline has passed.'] };
  }
  if (candidate.requiresPayment) {
    return { candidateId: candidate.id, disposition: 'reject', reasons: ['Paid or fee-gated opportunities are excluded from the free-airdrop and no-upfront-fee discovery policy.'] };
  }
  if (candidate.eligibility === 'uncertain') reasons.push('Eligibility needs manual or authoritative confirmation.');
  if (candidate.bindingTerms) reasons.push('Terms may create binding obligations; owner review is required.');
  if (candidate.requiresWalletSignature) reasons.push('A wallet signature is required; owner authorization and safe signing review are required.');
  if (candidate.kind === 'sponsorship' || candidate.kind === 'grant') reasons.push('Applications and awards may create deliverables or legal obligations.');
  return {
    candidateId: candidate.id,
    disposition: reasons.length ? 'owner_review' : 'prepare_draft',
    reasons: reasons.length ? reasons : ['Official source and eligibility evidence support preparing a non-binding draft.'],
  };
}
