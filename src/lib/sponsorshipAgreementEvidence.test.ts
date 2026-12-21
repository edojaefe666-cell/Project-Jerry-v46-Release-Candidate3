import test from 'node:test';
import assert from 'node:assert/strict';
import { verifySponsorshipAgreement, type TrustedSponsorshipAgreementAdapter } from './sponsorshipAgreementEvidence.ts';

const claim = {
  opportunityId:'123e4567-e89b-42d3-a456-426614174000',
  agreementReference:'agreement-123',expectedSponsorIdentity:'Example Sponsor',
  expectedCurrency:'USD',expectedMaximumAmountMinorUnits:'250000',
};
const adapter:TrustedSponsorshipAgreementAdapter = {
  adapterId:'server-agreement-verifier',
  verifyExecutedAgreement:async()=>({
    executed:true,counterpartyIdentity:'Example Sponsor',currency:'USD',
    maximumAmountMinorUnits:'250000',documentSha256:'a'.repeat(64),
    verifierIdentity:'independent-verifier',providerProofReference:'proof-123',
    verifiedAt:'2026-12-20T12:00:00.000Z',canonicalEvidence:{signatureStatus:'valid',document:'agreement-123'},
  }),
};
const now=new Date('2026-12-21T00:00:00.000Z');

test('accepts executed agreement evidence only from trusted adapter result',async()=>{
  const result=await verifySponsorshipAgreement(claim,adapter,now);
  assert.equal(result.executed,true);
  assert.equal(result.independentlyVerified,true);
  assert.equal(result.sponsorIdentity,'Example Sponsor');
  assert.match(result.documentSha256,/^[a-f0-9]{64}$/);
  assert.match(result.agreementFingerprintSha256,/^[a-f0-9]{64}$/);
});
test('rejects mismatched counterparty and agreement financial terms',async()=>{
  const wrongSponsor={...adapter,verifyExecutedAgreement:async()=>({...await adapter.verifyExecutedAgreement({agreementReference:claim.agreementReference,expectedSponsorIdentity:claim.expectedSponsorIdentity})!,counterpartyIdentity:'Other Sponsor'})};
  await assert.rejects(verifySponsorshipAgreement(claim,wrongSponsor,now),/counterparty/);
  const wrongAmount={...adapter,verifyExecutedAgreement:async()=>({...await adapter.verifyExecutedAgreement({agreementReference:claim.agreementReference,expectedSponsorIdentity:claim.expectedSponsorIdentity})!,maximumAmountMinorUnits:'250001'})};
  await assert.rejects(verifySponsorshipAgreement(claim,wrongAmount,now),/financial terms/);
});
test('rejects missing independent agreement proof',async()=>{
  const missing={...adapter,verifyExecutedAgreement:async()=>null};
  await assert.rejects(verifySponsorshipAgreement(claim,missing,now),/did not independently verify/);
});
test('rejects invalid and future agreement verification timestamps',async()=>{
  const future={...adapter,verifyExecutedAgreement:async()=>({...await adapter.verifyExecutedAgreement({agreementReference:claim.agreementReference,expectedSponsorIdentity:claim.expectedSponsorIdentity})!,verifiedAt:'2026-12-22T12:00:00.000Z'})};
  await assert.rejects(verifySponsorshipAgreement(claim,future,now),/timestamp is invalid/);
});
