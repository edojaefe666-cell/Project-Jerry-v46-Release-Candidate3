export interface SponsorshipSettlementEvidence {
  settlementReference: string;
  amountMinorUnits: string;
  currency: string;
  settledAt: string;
  providerEvidenceReference: string;
  evidenceSha256: string;
}

export interface IndependentBankStatementEvidence {
  bankAccountRef: string;
  transactionReference: string;
  amountMinorUnits: string;
  currency: string;
  bookedAt: string;
  statementEvidenceReference: string;
  evidenceSha256: string;
  verificationMethod: 'authenticated_bank_feed';
}

export interface SponsorshipReconciliationExpectation {
  expectedBankAccountRef: string;
  maximumTimingDifferenceMs?: number;
}

export interface SponsorshipReconciliationDecision {
  status: 'matched_pending_persistence' | 'mismatch';
  blockers: string[];
  matchedAmountMinorUnits: string | null;
  currency: string | null;
}

/**
 * Compare a provider settlement to an independently authenticated bank-feed
 * entry. This is a pure policy check: callers must obtain bank evidence through
 * a trusted server adapter and persist the decision before claiming reconciliation.
 */
export function evaluateSponsorshipSettlementReconciliation(
  settlement: SponsorshipSettlementEvidence,
  bank: IndependentBankStatementEvidence,
  expected: SponsorshipReconciliationExpectation,
): SponsorshipReconciliationDecision {
  const blockers: string[] = [];
  const validAmount = (value: string) => /^(0|[1-9][0-9]*)$/.test(value) && BigInt(value) > 0n;
  const validDigest = (value: string) => /^[a-f0-9]{64}$/.test(value);
  const settledAt = Date.parse(settlement.settledAt);
  const bookedAt = Date.parse(bank.bookedAt);
  const maxDifference = expected.maximumTimingDifferenceMs ?? 7 * 24 * 60 * 60 * 1000;

  if (!settlement.settlementReference?.trim()) blockers.push('provider_settlement_reference_missing');
  if (!settlement.providerEvidenceReference?.trim()) blockers.push('provider_evidence_reference_missing');
  if (!validDigest(settlement.evidenceSha256)) blockers.push('provider_evidence_digest_invalid');
  if (!validAmount(settlement.amountMinorUnits)) blockers.push('provider_amount_invalid');
  if (!/^[A-Z]{3}$/.test(settlement.currency)) blockers.push('provider_currency_invalid');
  if (!Number.isFinite(settledAt)) blockers.push('provider_settlement_timestamp_invalid');

  if (bank.verificationMethod !== 'authenticated_bank_feed') blockers.push('independent_bank_feed_required');
  if (!expected.expectedBankAccountRef?.trim() || bank.bankAccountRef !== expected.expectedBankAccountRef) blockers.push('bank_account_mismatch');
  if (!bank.transactionReference?.trim()) blockers.push('bank_transaction_reference_missing');
  if (!bank.statementEvidenceReference?.trim()) blockers.push('bank_statement_evidence_reference_missing');
  if (!validDigest(bank.evidenceSha256)) blockers.push('bank_statement_digest_invalid');
  if (!validAmount(bank.amountMinorUnits)) blockers.push('bank_amount_invalid');
  if (!/^[A-Z]{3}$/.test(bank.currency)) blockers.push('bank_currency_invalid');
  if (!Number.isFinite(bookedAt)) blockers.push('bank_booking_timestamp_invalid');

  if (settlement.providerEvidenceReference && settlement.providerEvidenceReference === bank.statementEvidenceReference) {
    blockers.push('evidence_sources_not_independent');
  }
  if (validAmount(settlement.amountMinorUnits) && validAmount(bank.amountMinorUnits) &&
      settlement.amountMinorUnits !== bank.amountMinorUnits) blockers.push('amount_mismatch');
  if (/^[A-Z]{3}$/.test(settlement.currency) && /^[A-Z]{3}$/.test(bank.currency) &&
      settlement.currency !== bank.currency) blockers.push('currency_mismatch');
  if (Number.isFinite(settledAt) && Number.isFinite(bookedAt) &&
      (!Number.isSafeInteger(maxDifference) || maxDifference < 0 || Math.abs(bookedAt - settledAt) > maxDifference)) {
    blockers.push('settlement_booking_time_outside_tolerance');
  }

  return blockers.length
    ? { status: 'mismatch', blockers: [...new Set(blockers)], matchedAmountMinorUnits: null, currency: null }
    : {
        status: 'matched_pending_persistence',
        blockers: [],
        matchedAmountMinorUnits: settlement.amountMinorUnits,
        currency: settlement.currency,
      };
}
