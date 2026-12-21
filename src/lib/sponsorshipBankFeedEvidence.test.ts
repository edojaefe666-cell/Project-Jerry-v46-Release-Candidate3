import test from 'node:test';
import assert from 'node:assert/strict';
import { verifySponsorshipBankReconciliation, type TrustedSponsorshipBankFeedAdapter } from './sponsorshipBankFeedEvidence.ts';

const settlement={
  settlementReference:'provider-settlement-1',amountMinorUnits:'25000',currency:'USD',
  settledAt:'2026-12-20T12:00:00.000Z',providerEvidenceReference:'provider-proof',
  evidenceSha256:'a'.repeat(64),
};
const input={settlement,bankAccountRef:'bank-account-1',transactionReference:'bank-txn-1',
  expectation:{expectedBankAccountRef:'bank-account-1',maximumTimingDifferenceMs:86400000}};
const adapter:TrustedSponsorshipBankFeedAdapter={
  adapterId:'server-bank-feed-adapter',
  verifyBankTransaction:async()=>({
    authenticated:true,bankAccountRef:'bank-account-1',transactionReference:'bank-txn-1',
    amountMinorUnits:'25000',currency:'USD',bookedAt:'2026-12-20T13:00:00.000Z',
    statementEvidenceReference:'bank-statement-proof',verifierIdentity:'bank-api-verifier',
    providerProofReference:'bank-feed-proof',canonicalEvidence:{bankTransaction:'txn-1',status:'posted'},
  }),
};
test('verifies independent authenticated bank feed evidence against provider settlement',async()=>{
  const result=await verifySponsorshipBankReconciliation(input,adapter,new Date('2026-12-21T00:00:00.000Z'));
  assert.equal(result.decision.status,'matched_pending_persistence');
  assert.equal(result.bankEvidence.verificationMethod,'authenticated_bank_feed');
  assert.equal(result.bankEvidence.amountMinorUnits,settlement.amountMinorUnits);
  assert.match(result.evidenceFingerprintSha256,/^[a-f0-9]{64}$/);
});
test('rejects unauthenticated bank evidence and mismatched transaction identity',async()=>{
  const unauthenticated={...adapter,verifyBankTransaction:async()=>({...await adapter.verifyBankTransaction({bankAccountRef:'bank-account-1',transactionReference:'bank-txn-1'})!,authenticated:false})};
  await assert.rejects(verifySponsorshipBankReconciliation(input,unauthenticated),/did not authenticate/);
  const wrongReference={...adapter,verifyBankTransaction:async()=>({...await adapter.verifyBankTransaction({bankAccountRef:'bank-account-1',transactionReference:'bank-txn-1'})!,transactionReference:'other'})};
  await assert.rejects(verifySponsorshipBankReconciliation(input,wrongReference),/did not authenticate/);
});
test('rejects amount mismatch and non-configured bank account',async()=>{
  const wrongAmount={...adapter,verifyBankTransaction:async()=>({...await adapter.verifyBankTransaction({bankAccountRef:'bank-account-1',transactionReference:'bank-txn-1'})!,amountMinorUnits:'25001'})};
  await assert.rejects(verifySponsorshipBankReconciliation(input,wrongAmount),/does not reconcile/);
  await assert.rejects(verifySponsorshipBankReconciliation({...input,bankAccountRef:'attacker-account'},adapter),/server-configured account/);
});
