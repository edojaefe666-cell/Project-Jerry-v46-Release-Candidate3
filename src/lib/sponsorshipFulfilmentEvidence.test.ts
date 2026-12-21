import test from 'node:test';
import assert from 'node:assert/strict';
import { verifySponsorshipFulfilmentClaim, type SponsorshipFulfilmentClaim, type TrustedSponsorshipFulfilmentAdapter } from './sponsorshipFulfilmentEvidence.ts';

const claim: SponsorshipFulfilmentClaim = {
  obligationId:'milestone-1',agreementReference:'agreement-1',contractClauseReference:'clause-2',
  allocatedAmountMinorUnits:'5000',currency:'USD',status:'satisfied',
  recognitionBasis:'objective_milestone_evidence',evidenceReference:'provider-event-9',
  evidencePayload:{untrusted:true},evidencedAt:'2026-12-20T10:00:00.000Z',
};
const adapter: TrustedSponsorshipFulfilmentAdapter = {
  adapterId:'server-configured-sponsor-adapter',
  verifyFulfilment:async () => ({
    providerVerified:true,verifierIdentity:'trusted-verifier-service',
    providerProofReference:'provider-proof-123',verifiedAt:'2026-12-20T11:00:00.000Z',
    canonicalEvidence:{providerEvent:'event-9',state:'accepted'},
  }),
};
const now=new Date('2026-12-21T00:00:00.000Z');

test('trusted adapter produces server-verifier-bound evidence fingerprint', async()=>{
  const result=await verifySponsorshipFulfilmentClaim(claim,adapter,now);
  assert.equal(result.independentlyVerified,true);
  assert.equal(result.verifierReference,'trusted-verifier-service');
  assert.equal(result.adapterId,'server-configured-sponsor-adapter');
  assert.match(result.evidenceSha256,/^[a-f0-9]{64}$/);
  assert.match(result.fulfilmentFingerprintSha256,/^[a-f0-9]{64}$/);
  const changedAllocation = await verifySponsorshipFulfilmentClaim({
    ...claim, allocatedAmountMinorUnits:'6000',
  },adapter,now);
  assert.equal(changedAllocation.evidenceSha256,result.evidenceSha256);
  assert.notEqual(changedAllocation.fulfilmentFingerprintSha256,result.fulfilmentFingerprintSha256);
});
test('rejects incomplete or disputed obligations',async()=>{
  await assert.rejects(verifySponsorshipFulfilmentClaim({...claim,status:'incomplete'},adapter,now),/Only satisfied/);
});
test('rejects missing adapter proof or verifier identity',async()=>{
  const broken={...adapter,verifyFulfilment:async()=>({providerVerified:true as const,verifierIdentity:'',providerProofReference:'proof',verifiedAt:'2026-12-20T11:00:00.000Z',canonicalEvidence:{ok:true}})};
  await assert.rejects(verifySponsorshipFulfilmentClaim(claim,broken,now),/did not independently verify/);
});
test('rejects future and invalid verification timestamps',async()=>{
  const future={...adapter,verifyFulfilment:async()=>({providerVerified:true as const,verifierIdentity:'verifier',providerProofReference:'proof',verifiedAt:'2026-12-22T11:00:00.000Z',canonicalEvidence:{ok:true}})};
  await assert.rejects(verifySponsorshipFulfilmentClaim(claim,future,now),/timestamp is invalid/);
});
test('does not accept client-supplied evidencePayload as adapter verification',async()=>{
  const unverified={...adapter,verifyFulfilment:async()=>null};
  await assert.rejects(verifySponsorshipFulfilmentClaim({...claim,evidencePayload:{providerVerified:true}},unverified,now),/did not independently verify/);
});
