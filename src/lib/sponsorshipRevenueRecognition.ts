import { createHash } from 'node:crypto';

export type SponsorshipRecognitionBasis =
  | 'sponsor_acceptance'
  | 'objective_milestone_evidence'
  | 'time_based_service_evidence';

export interface SponsorshipPerformanceObligationEvidence {
  obligationId: string;
  contractClauseReference: string;
  allocatedAmountMinorUnits: string;
  status: 'satisfied' | 'incomplete' | 'disputed';
  recognitionBasis: SponsorshipRecognitionBasis;
  evidenceReference: string;
  evidenceSha256: string;
  evidencedAt: string;
  independentlyVerified: boolean;
  verifierReference: string;
}

export interface SponsorshipRevenueRecognitionInput {
  agreementReference: string;
  agreementSha256: string;
  agreementVerified: boolean;
  currency: string;
  deferredBalanceCurrency: string;
  deferredBalanceMinorUnits: string;
  obligations: SponsorshipPerformanceObligationEvidence[];
  now?: Date;
}

export interface SponsorshipRevenueRecognitionDecision {
  status: 'eligible_for_owner_review' | 'blocked';
  currency: string | null;
  amountMinorUnits: string | null;
  recognizedObligationIds: string[];
  blockers: string[];
  journalPostingAuthorized: false;
  /** Integrity fingerprint of the exact submitted evidence snapshot; not proof of source authenticity. */
  evidenceSnapshotSha256: string;
}

/**
 * Conservative recognition gate. This validates evidence completeness and
 * allocation bounds only; it is not an accounting opinion and never posts a
 * journal entry. A separate owner-authorized accounting workflow is required.
 */
export function evaluateSponsorshipRevenueRecognition(
  input: SponsorshipRevenueRecognitionInput,
): SponsorshipRevenueRecognitionDecision {
  const blockers: string[] = [];
  const now = input.now ?? new Date();
  const validDigest = (value: string) => /^[a-f0-9]{64}$/.test(value);
  const validUnits = (value: string) => /^(0|[1-9][0-9]*)$/.test(value) && BigInt(value) > 0n;

  if (!input.agreementReference?.trim()) blockers.push('executed_agreement_reference_missing');
  if (!validDigest(input.agreementSha256 ?? '')) blockers.push('executed_agreement_digest_invalid');
  if (input.agreementVerified !== true) blockers.push('executed_agreement_not_independently_verified');
  if (!/^[A-Z]{3}$/.test(input.currency ?? '')) blockers.push('recognition_currency_invalid');
  if (!/^[A-Z]{3}$/.test(input.deferredBalanceCurrency ?? '')) blockers.push('deferred_balance_currency_invalid');
  else if (input.currency !== input.deferredBalanceCurrency) blockers.push('recognition_currency_does_not_match_deferred_balance');
  if (!/^(0|[1-9][0-9]*)$/.test(input.deferredBalanceMinorUnits ?? '')) blockers.push('deferred_balance_invalid');
  if (!Array.isArray(input.obligations) || input.obligations.length === 0) blockers.push('performance_obligations_missing');

  const seen = new Set<string>();
  let eligibleAmount = 0n;
  const eligibleIds: string[] = [];
  for (const obligation of input.obligations ?? []) {
    const id = obligation.obligationId?.trim();
    if (!id) blockers.push('obligation_id_missing');
    else if (seen.has(id)) blockers.push('duplicate_obligation_id');
    else seen.add(id);

    if (!obligation.contractClauseReference?.trim()) blockers.push('contract_clause_reference_missing');
    if (!validUnits(obligation.allocatedAmountMinorUnits ?? '')) blockers.push('obligation_allocation_invalid');
    else eligibleAmount += BigInt(obligation.allocatedAmountMinorUnits);

    if (obligation.status !== 'satisfied') blockers.push('performance_obligation_not_satisfied');
    if (!['sponsor_acceptance', 'objective_milestone_evidence', 'time_based_service_evidence'].includes(obligation.recognitionBasis)) {
      blockers.push('recognition_basis_invalid');
    }
    if (!obligation.evidenceReference?.trim() || !validDigest(obligation.evidenceSha256 ?? '')) {
      blockers.push('fulfilment_evidence_missing_or_invalid');
    }
    const evidencedAt = Date.parse(obligation.evidencedAt);
    if (!Number.isFinite(evidencedAt) || evidencedAt > now.getTime()) blockers.push('fulfilment_evidence_timestamp_invalid');
    if (obligation.independentlyVerified !== true || !obligation.verifierReference?.trim()) {
      blockers.push('independent_fulfilment_verification_missing');
    }
    if (id && obligation.status === 'satisfied' && obligation.independentlyVerified === true &&
        obligation.evidenceReference?.trim() && validDigest(obligation.evidenceSha256 ?? '') &&
        Number.isFinite(evidencedAt) && evidencedAt <= now.getTime() &&
        obligation.contractClauseReference?.trim() && validUnits(obligation.allocatedAmountMinorUnits ?? '')) {
      eligibleIds.push(id);
    }
  }

  if (/^(0|[1-9][0-9]*)$/.test(input.deferredBalanceMinorUnits ?? '') &&
      eligibleAmount > BigInt(input.deferredBalanceMinorUnits)) {
    blockers.push('recognition_exceeds_deferred_sponsorship_balance');
  }
  if (eligibleAmount > 9_223_372_036_854_775_807n) blockers.push('recognition_amount_exceeds_journal_capacity');

  const canonicalEvidence = {
    agreementReference: input.agreementReference,
    agreementSha256: input.agreementSha256,
    agreementVerified: input.agreementVerified,
    currency: input.currency,
    deferredBalanceCurrency: input.deferredBalanceCurrency,
    deferredBalanceMinorUnits: input.deferredBalanceMinorUnits,
    obligations: [...(input.obligations ?? [])].map(item => ({
      obligationId: item.obligationId,
      contractClauseReference: item.contractClauseReference,
      allocatedAmountMinorUnits: item.allocatedAmountMinorUnits,
      status: item.status,
      recognitionBasis: item.recognitionBasis,
      evidenceReference: item.evidenceReference,
      evidenceSha256: item.evidenceSha256,
      evidencedAt: item.evidencedAt,
      independentlyVerified: item.independentlyVerified,
      verifierReference: item.verifierReference,
    })).sort((a, b) => String(a.obligationId).localeCompare(String(b.obligationId))),
  };
  const evidenceSnapshotSha256 = createHash('sha256').update(JSON.stringify(canonicalEvidence)).digest('hex');
  const uniqueBlockers = [...new Set(blockers)];
  return uniqueBlockers.length
    ? { status: 'blocked', currency: null, amountMinorUnits: null, recognizedObligationIds: [], blockers: uniqueBlockers, journalPostingAuthorized: false, evidenceSnapshotSha256 }
    : {
        status: 'eligible_for_owner_review',
        currency: input.currency,
        amountMinorUnits: eligibleAmount.toString(),
        recognizedObligationIds: eligibleIds,
        blockers: [],
        journalPostingAuthorized: false,
        evidenceSnapshotSha256,
      };
}
