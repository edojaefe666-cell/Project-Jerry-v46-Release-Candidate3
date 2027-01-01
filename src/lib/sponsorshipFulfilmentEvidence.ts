import { createHash } from 'node:crypto';

export type SponsorshipFulfilmentClaim = {
  obligationId: string;
  agreementReference: string;
  contractClauseReference: string;
  allocatedAmountMinorUnits: string;
  currency: string;
  status: 'satisfied' | 'incomplete' | 'disputed';
  recognitionBasis: 'sponsor_acceptance' | 'objective_milestone_evidence' | 'time_based_service_evidence';
  evidenceReference: string;
  evidencePayload: unknown;
  evidencedAt: string;
};

export type TrustedSponsorshipFulfilmentAdapter = {
  /** Stable server-configured adapter identity, never supplied by a client. */
  adapterId: string;
  /** Must independently retrieve and verify the evidence against the sponsor/provider source. */
  verifyFulfilment(input: {
    agreementReference: string;
    obligationId: string;
    evidenceReference: string;
  }): Promise<{
    providerVerified: true;
    verifierIdentity: string;
    providerProofReference: string;
    verifiedAt: string;
    canonicalEvidence: unknown;
  } | null>;
};

export type VerifiedSponsorshipFulfilmentEvidence = {
  obligationId: string;
  agreementReference: string;
  contractClauseReference: string;
  allocatedAmountMinorUnits: string;
  currency: string;
  status: 'satisfied';
  recognitionBasis: SponsorshipFulfilmentClaim['recognitionBasis'];
  evidenceReference: string;
  evidenceSha256: string;
  fulfilmentFingerprintSha256: string;
  evidencedAt: string;
  independentlyVerified: true;
  verifierReference: string;
  adapterId: string;
  providerProofReference: string;
  verifiedAt: string;
};

/**
 * Server-side trust boundary. The adapter must be instantiated from server-owned
 * configuration and must verify provider evidence itself. Never expose adapter
 * selection or adapter results as client-controlled route parameters.
 */
export async function verifySponsorshipFulfilmentClaim(
  claim: SponsorshipFulfilmentClaim,
  adapter: TrustedSponsorshipFulfilmentAdapter,
  now = new Date(),
): Promise<VerifiedSponsorshipFulfilmentEvidence> {
  const required = [claim.obligationId, claim.agreementReference, claim.contractClauseReference,
    claim.evidenceReference, adapter.adapterId];
  if (required.some(value => typeof value !== 'string' || !value.trim())) {
    throw new Error('Fulfilment claim and trusted adapter identifiers are required.');
  }
  if (claim.status !== 'satisfied') throw new Error('Only satisfied performance obligations can enter recognition review.');
  if (!/^[A-Z]{3}$/.test(claim.currency) ||
      !/^(0|[1-9][0-9]*)$/.test(claim.allocatedAmountMinorUnits) ||
      BigInt(claim.allocatedAmountMinorUnits) <= 0n ||
      BigInt(claim.allocatedAmountMinorUnits) > 9_223_372_036_854_775_807n) {
    throw new Error('Fulfilment allocation or currency is invalid.');
  }
  if (!['sponsor_acceptance','objective_milestone_evidence','time_based_service_evidence'].includes(claim.recognitionBasis)) {
    throw new Error('Unsupported revenue-recognition basis.');
  }
  const evidencedAt = Date.parse(claim.evidencedAt);
  if (!Number.isFinite(evidencedAt) || evidencedAt > now.getTime()) throw new Error('Fulfilment evidence timestamp is invalid.');
  const result = await adapter.verifyFulfilment({
    agreementReference: claim.agreementReference,
    obligationId: claim.obligationId,
    evidenceReference: claim.evidenceReference,
  });
  if (!result || result.providerVerified !== true || !result.verifierIdentity?.trim() ||
      !result.providerProofReference?.trim() || !result.canonicalEvidence) {
    throw new Error('Trusted adapter did not independently verify the fulfilment evidence.');
  }
  const verifiedAt = Date.parse(result.verifiedAt);
  if (!Number.isFinite(verifiedAt) || verifiedAt > now.getTime() || verifiedAt < evidencedAt) {
    throw new Error('Trusted adapter verification timestamp is invalid.');
  }
  const evidenceSha256 = createHash('sha256')
    .update(JSON.stringify(result.canonicalEvidence), 'utf8').digest('hex');
  const fingerprintPayload = {
    obligationId:claim.obligationId, agreementReference:claim.agreementReference,
    contractClauseReference:claim.contractClauseReference,
    allocatedAmountMinorUnits:claim.allocatedAmountMinorUnits, currency:claim.currency,
    status:claim.status, recognitionBasis:claim.recognitionBasis,
    evidenceReference:claim.evidenceReference, evidenceSha256,
    evidencedAt:new Date(evidencedAt).toISOString(),
    verifierReference:result.verifierIdentity, adapterId:adapter.adapterId,
    providerProofReference:result.providerProofReference,
    verifiedAt:new Date(verifiedAt).toISOString(),
  };
  const fulfilmentFingerprintSha256 = createHash('sha256')
    .update(JSON.stringify(fingerprintPayload), 'utf8').digest('hex');
  return {
    obligationId: claim.obligationId,
    agreementReference: claim.agreementReference,
    contractClauseReference: claim.contractClauseReference,
    allocatedAmountMinorUnits: claim.allocatedAmountMinorUnits,
    currency: claim.currency,
    status: 'satisfied',
    recognitionBasis: claim.recognitionBasis,
    evidenceReference: claim.evidenceReference,
    evidenceSha256,
    fulfilmentFingerprintSha256,
    evidencedAt: new Date(evidencedAt).toISOString(),
    independentlyVerified: true,
    verifierReference: result.verifierIdentity,
    adapterId: adapter.adapterId,
    providerProofReference: result.providerProofReference,
    verifiedAt: new Date(verifiedAt).toISOString(),
  };
}
