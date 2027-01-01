import {
  verifySponsorshipSettlement,
  type SponsorshipSettlementExpectation,
  type SponsorshipSettlementSource,
} from './receiptEvidenceVerification.ts';

export interface VerifiedSponsorshipSettlementCapture {
  ownerUid: string;
  providerAccountRef: string;
  settlementReference: string;
  amountMinorUnits: string;
  currency: string;
  settlementStatus: 'settled';
  settledAt: string;
  providerEvidenceReference: string;
  evidenceSha256: string;
  verifiedAt: string;
  ledgerStatus: 'not_posted';
  journalStatus: 'not_posted';
  reconciliationStatus: 'not_reconciled';
}

/**
 * Server-side capture boundary. The source must authenticate directly with the
 * payment provider/bank; callers must never build it from request-body values.
 * This captures a real settlement but deliberately does not post accounting.
 */
export async function captureVerifiedSponsorshipSettlement(
  expected: SponsorshipSettlementExpectation,
  source: SponsorshipSettlementSource,
  now: Date = new Date(),
): Promise<VerifiedSponsorshipSettlementCapture> {
  type ProviderEvidence = Awaited<ReturnType<SponsorshipSettlementSource['fetchSettlement']>>;
  // Keep the callback result in a mutable holder: TypeScript otherwise treats
  // the outer local as permanently null because assignment occurs in a closure.
  const captured: { value: ProviderEvidence } = { value: null };
  const verification = await verifySponsorshipSettlement(expected, {
    fetchSettlement: async reference => {
      captured.value = await source.fetchSettlement(reference);
      return captured.value;
    },
  }, now);
  const providerEvidence = captured.value;
  if (!providerEvidence || providerEvidence.status !== 'settled' ||
      providerEvidence.providerAccountRef !== expected.providerAccountRef ||
      providerEvidence.settlementReference !== expected.settlementReference ||
      providerEvidence.amountMinorUnits !== expected.amountMinorUnits ||
      providerEvidence.currency !== expected.currency ||
      !providerEvidence.settledAt ||
      !providerEvidence.providerEvidenceReference?.trim()) {
    throw new Error('Provider settlement changed between verification and capture.');
  }
  const settledAt = new Date(providerEvidence.settledAt);
  if (!Number.isFinite(settledAt.getTime()) || settledAt.getTime() > now.getTime() + 60_000) {
    throw new Error('Provider settlement timestamp is invalid.');
  }
  return {
    ownerUid: expected.ownerUid.trim(),
    providerAccountRef: expected.providerAccountRef.trim(),
    settlementReference: expected.settlementReference.trim(),
    amountMinorUnits: expected.amountMinorUnits,
    currency: expected.currency,
    settlementStatus: 'settled',
    settledAt: settledAt.toISOString(),
    providerEvidenceReference: providerEvidence.providerEvidenceReference.trim(),
    evidenceSha256: verification.evidenceSha256,
    verifiedAt: verification.verifiedAt,
    ledgerStatus: 'not_posted',
    journalStatus: 'not_posted',
    reconciliationStatus: 'not_reconciled',
  };
}
