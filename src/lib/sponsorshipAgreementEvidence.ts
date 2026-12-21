import { createHash } from 'node:crypto';

export type SponsorshipAgreementVerificationClaim = {
  opportunityId: string;
  agreementReference: string;
  expectedSponsorIdentity: string;
  expectedCurrency: string;
  expectedMaximumAmountMinorUnits: string;
};

export type TrustedSponsorshipAgreementAdapter = {
  /** Server-owned identity for a production provider/document-verification adapter. */
  adapterId: string;
  /** Must retrieve the executed agreement independently and validate counterparty, execution and terms. */
  verifyExecutedAgreement(input: {
    agreementReference: string;
    expectedSponsorIdentity: string;
  }): Promise<{
    executed: true;
    counterpartyIdentity: string;
    currency: string;
    maximumAmountMinorUnits: string;
    documentSha256: string;
    verifierIdentity: string;
    providerProofReference: string;
    verifiedAt: string;
    canonicalEvidence: unknown;
  } | null>;
};

export type VerifiedSponsorshipAgreementEvidence = {
  opportunityId: string;
  agreementReference: string;
  sponsorIdentity: string;
  currency: string;
  maximumAmountMinorUnits: string;
  documentSha256: string;
  evidenceSha256: string;
  agreementFingerprintSha256: string;
  executed: true;
  independentlyVerified: true;
  adapterId: string;
  verifierIdentity: string;
  providerProofReference: string;
  verifiedAt: string;
};

/** Server-side agreement trust boundary. Caller booleans and document hashes are never trusted. */
export async function verifySponsorshipAgreement(
  claim: SponsorshipAgreementVerificationClaim,
  adapter: TrustedSponsorshipAgreementAdapter,
  now = new Date(),
): Promise<VerifiedSponsorshipAgreementEvidence> {
  const required = [claim.opportunityId,claim.agreementReference,claim.expectedSponsorIdentity,adapter.adapterId];
  if (required.some(value => typeof value !== 'string' || !value.trim())) {
    throw new Error('Agreement, opportunity, sponsor and trusted adapter identifiers are required.');
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claim.opportunityId)) {
    throw new Error('A valid sponsorship opportunity ID is required.');
  }
  if (!/^[A-Z]{3}$/.test(claim.expectedCurrency) ||
      !/^(0|[1-9][0-9]*)$/.test(claim.expectedMaximumAmountMinorUnits) ||
      BigInt(claim.expectedMaximumAmountMinorUnits) <= 0n ||
      BigInt(claim.expectedMaximumAmountMinorUnits) > 9_223_372_036_854_775_807n) {
    throw new Error('Expected agreement currency or maximum amount is invalid.');
  }
  const result = await adapter.verifyExecutedAgreement({
    agreementReference:claim.agreementReference,
    expectedSponsorIdentity:claim.expectedSponsorIdentity,
  });
  if (!result || result.executed !== true || !result.counterpartyIdentity?.trim() ||
      !result.verifierIdentity?.trim() || !result.providerProofReference?.trim() ||
      !result.canonicalEvidence || !/^[a-f0-9]{64}$/.test(result.documentSha256 ?? '')) {
    throw new Error('Trusted adapter did not independently verify an executed agreement.');
  }
  if (result.counterpartyIdentity.trim().toLowerCase() !== claim.expectedSponsorIdentity.trim().toLowerCase()) {
    throw new Error('Executed agreement counterparty does not match the expected sponsor.');
  }
  if (result.currency !== claim.expectedCurrency ||
      result.maximumAmountMinorUnits !== claim.expectedMaximumAmountMinorUnits) {
    throw new Error('Executed agreement financial terms do not match the expected opportunity terms.');
  }
  const verifiedAt = Date.parse(result.verifiedAt);
  if (!Number.isFinite(verifiedAt) || verifiedAt > now.getTime()) {
    throw new Error('Agreement verification timestamp is invalid.');
  }
  const evidenceSha256 = createHash('sha256')
    .update(JSON.stringify(result.canonicalEvidence),'utf8').digest('hex');
  const fingerprint = {
    opportunityId:claim.opportunityId,agreementReference:claim.agreementReference,
    sponsorIdentity:result.counterpartyIdentity,currency:result.currency,
    maximumAmountMinorUnits:result.maximumAmountMinorUnits,documentSha256:result.documentSha256,
    evidenceSha256,adapterId:adapter.adapterId,verifierIdentity:result.verifierIdentity,
    providerProofReference:result.providerProofReference,verifiedAt:new Date(verifiedAt).toISOString(),
  };
  const agreementFingerprintSha256 = createHash('sha256')
    .update(JSON.stringify(fingerprint),'utf8').digest('hex');
  return {
    opportunityId:claim.opportunityId,agreementReference:claim.agreementReference,
    sponsorIdentity:result.counterpartyIdentity,currency:result.currency,
    maximumAmountMinorUnits:result.maximumAmountMinorUnits,documentSha256:result.documentSha256,
    evidenceSha256,agreementFingerprintSha256,executed:true,independentlyVerified:true,
    adapterId:adapter.adapterId,verifierIdentity:result.verifierIdentity,
    providerProofReference:result.providerProofReference,verifiedAt:new Date(verifiedAt).toISOString(),
  };
}
