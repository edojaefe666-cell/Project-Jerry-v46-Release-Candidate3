import { createHash } from 'node:crypto';
import type { IndependentBankStatementEvidence, SponsorshipReconciliationExpectation, SponsorshipReconciliationDecision, SponsorshipSettlementEvidence } from './sponsorshipReconciliation.ts';
import { evaluateSponsorshipSettlementReconciliation } from './sponsorshipReconciliation.ts';

export type TrustedSponsorshipBankFeedAdapter = {
  adapterId:string;
  verifyBankTransaction(input:{bankAccountRef:string;transactionReference:string}):Promise<{
    authenticated:true;
    bankAccountRef:string;
    transactionReference:string;
    amountMinorUnits:string;
    currency:string;
    bookedAt:string;
    statementEvidenceReference:string;
    verifierIdentity:string;
    providerProofReference:string;
    canonicalEvidence:unknown;
  }|null>;
};

export type VerifiedSponsorshipBankReconciliation = {
  bankEvidence:IndependentBankStatementEvidence;
  adapterId:string;
  verifierIdentity:string;
  providerProofReference:string;
  evidenceFingerprintSha256:string;
  decision:SponsorshipReconciliationDecision & {status:'matched_pending_persistence'};
};

/** Only a server-instantiated adapter can supply independent authenticated bank-feed evidence. */
export async function verifySponsorshipBankReconciliation(input:{
  settlement:SponsorshipSettlementEvidence;
  bankAccountRef:string;
  transactionReference:string;
  expectation:SponsorshipReconciliationExpectation;
},adapter:TrustedSponsorshipBankFeedAdapter,now=new Date()):Promise<VerifiedSponsorshipBankReconciliation>{
  if(!adapter.adapterId?.trim() || !input.bankAccountRef?.trim() || !input.transactionReference?.trim()) {
    throw new Error('Trusted bank adapter, bank account and transaction references are required.');
  }
  if(input.bankAccountRef!==input.expectation.expectedBankAccountRef) {
    throw new Error('Requested bank account does not match the server-configured account.');
  }
  const result=await adapter.verifyBankTransaction({
    bankAccountRef:input.bankAccountRef,transactionReference:input.transactionReference,
  });
  const bookedAt=Date.parse(result?.bookedAt ?? '');
  if(!result || result.authenticated!==true || !Number.isFinite(bookedAt) || bookedAt>now.getTime() || !result.verifierIdentity?.trim() ||
    !result.providerProofReference?.trim() || !result.canonicalEvidence ||
    result.bankAccountRef!==input.bankAccountRef || result.transactionReference!==input.transactionReference) {
    throw new Error('Trusted adapter did not authenticate the requested bank transaction.');
  }
  const bankEvidence:IndependentBankStatementEvidence={
    bankAccountRef:result.bankAccountRef,transactionReference:result.transactionReference,
    amountMinorUnits:result.amountMinorUnits,currency:result.currency,bookedAt:result.bookedAt,
    statementEvidenceReference:result.statementEvidenceReference,
    evidenceSha256:createHash('sha256').update(JSON.stringify(result.canonicalEvidence),'utf8').digest('hex'),
    verificationMethod:'authenticated_bank_feed',
  };
  const decision=evaluateSponsorshipSettlementReconciliation(input.settlement,bankEvidence,input.expectation);
  if(decision.status!=='matched_pending_persistence') {
    throw new Error('Bank-feed transaction does not reconcile with the provider settlement: '+decision.blockers.join(','));
  }
  const evidenceFingerprintSha256=createHash('sha256').update(JSON.stringify({
    settlementReference:input.settlement.settlementReference,
    providerEvidenceSha256:input.settlement.evidenceSha256,
    bankAccountRef:bankEvidence.bankAccountRef,
    transactionReference:bankEvidence.transactionReference,
    bankEvidenceSha256:bankEvidence.evidenceSha256,
    adapterId:adapter.adapterId,verifierIdentity:result.verifierIdentity,
    providerProofReference:result.providerProofReference,
  }),'utf8').digest('hex');
  return {
    bankEvidence,adapterId:adapter.adapterId,verifierIdentity:result.verifierIdentity,
    providerProofReference:result.providerProofReference,evidenceFingerprintSha256,
    decision:decision as SponsorshipReconciliationDecision & {status:'matched_pending_persistence'},
  };
}
