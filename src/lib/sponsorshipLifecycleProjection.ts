export interface SponsorshipLifecycleProjection {
  opportunityStatus: 'discovered' | 'proposal_drafted' | 'owner_approved' | 'owner_rejected' | 'submitted' | 'award_recorded' | 'receipt_recorded_unverified' | 'settled_cash_reconciled';
  proposalVersionCount: number;
  latestProposalVersion: number | null;
  latestProposalDecision: 'pending' | 'approved' | 'rejected';
  submissionRecorded: boolean;
  awardRecorded: boolean;
  receiptRecorded: boolean;
  receiptClassification: 'none' | 'unverified_receipt_record' | 'settled_and_reconciled';
  settledReceiptCount: number;
  settledCashByCurrency: Record<string, string>;
  /** Revenue recognition is deliberately separate from receipt and reconciliation. */
  postedRevenueMinorUnits: Record<string, string>;
  blockers: string[];
  submissionAuthorized: false;
  externalSubmissionPerformed: false;
}

function detailsOf(event: Record<string, unknown>): Record<string, unknown> {
  const value = event.details_json ?? event.details;
  if (typeof value === 'string') {
    try { const parsed: unknown = JSON.parse(value); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}; }
    catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/**
 * Read-only projection of persisted sponsorship history.
 * A funds_received event alone is never treated as settled cash or recognized revenue:
 * only a server-recorded, posted, settled and reconciled financial-ledger reference qualifies.
 */
export function buildSponsorshipLifecycleProjection(
  events: Array<Record<string, unknown>>,
  proposalVersions: Array<Record<string, unknown>>,
): SponsorshipLifecycleProjection {
  const blockers: string[] = [];
  const ordered = [...events].sort((a, b) => {
    const left = Date.parse(String(a.created_at ?? ''));
    const right = Date.parse(String(b.created_at ?? ''));
    return (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0);
  });
  const latestProposalVersion = proposalVersions.reduce<number | null>((max, row) => {
    const n = Number(row.proposal_version ?? row.version);
    return Number.isInteger(n) && n > 0 ? Math.max(max ?? 0, n) : max;
  }, null);
  const proposalVersionCount = proposalVersions.length;
  const latestDecisionEvent = ordered.filter(event =>
    ['owner_approved', 'owner_rejected'].includes(String(event.event_type ?? '')) &&
    (latestProposalVersion === null || Number(event.proposal_version) === latestProposalVersion)
  ).at(-1);
  const latestProposalDecision = latestDecisionEvent
    ? String(latestDecisionEvent.event_type) === 'owner_approved' ? 'approved' : 'rejected'
    : 'pending';
  const submissionRecorded = ordered.some(event => String(event.event_type ?? '') === 'submitted');
  const awardRecorded = ordered.some(event => String(event.event_type ?? '') === 'award_verified');
  const receiptEvents = ordered.filter(event => String(event.event_type ?? '') === 'funds_received');
  const settledCashByCurrency: Record<string, bigint> = {};
  let settledReceiptCount = 0;
  const seenLedgerTransactions = new Set<string>();
  for (const event of receiptEvents) {
    const details = detailsOf(event);
    const evidence = details.financialEvidence && typeof details.financialEvidence === 'object'
      ? details.financialEvidence as Record<string, unknown> : {};
    const amount = evidence.amountMinorUnits;
    const currency = typeof evidence.currency === 'string' ? evidence.currency.trim().toUpperCase() : '';
    const valid = evidence.ledgerStatus === 'posted' &&
      evidence.journalStatus === 'posted' &&
      typeof evidence.journalEntryId === 'string' && evidence.journalEntryId.trim().length > 0 &&
      evidence.settlementStatus === 'settled' &&
      evidence.reconciliationStatus === 'reconciled' &&
      typeof evidence.ledgerTransactionId === 'string' && evidence.ledgerTransactionId.trim().length > 0 &&
      typeof evidence.settlementReference === 'string' && evidence.settlementReference.trim().length > 0 &&
      typeof evidence.reconciledAt === 'string' && Number.isFinite(Date.parse(evidence.reconciledAt)) &&
      Number.isSafeInteger(amount) && Number(amount) > 0 &&
      /^[A-Z]{3}$/.test(currency);
    const ledgerTransactionId = typeof evidence.ledgerTransactionId === 'string' ? evidence.ledgerTransactionId.trim() : '';
    if (!valid || seenLedgerTransactions.has(ledgerTransactionId)) {
      blockers.push('A funds-received event lacks complete posted, settled and reconciled ledger evidence; it is excluded from reconciled cash totals.');
      continue;
    }
    seenLedgerTransactions.add(ledgerTransactionId);
    const prior = settledCashByCurrency[currency] ?? 0n;
    settledCashByCurrency[currency] = prior + BigInt(amount as number);
    settledReceiptCount += 1;
  }
  const formattedCash: Record<string, string> = {};
  for (const [currency, amount] of Object.entries(settledCashByCurrency)) formattedCash[currency] = amount.toString();
  const receiptClassification = settledReceiptCount > 0
    ? 'settled_and_reconciled'
    : receiptEvents.length > 0 ? 'unverified_receipt_record' : 'none';
  const opportunityStatus = settledReceiptCount > 0 ? 'settled_cash_reconciled'
    : receiptEvents.length > 0 ? 'receipt_recorded_unverified'
    : awardRecorded ? 'award_recorded'
    : submissionRecorded ? 'submitted'
    : latestProposalDecision === 'rejected' ? 'owner_rejected'
    : latestProposalDecision === 'approved' ? 'owner_approved'
    : proposalVersionCount > 0 ? 'proposal_drafted' : 'discovered';
  if (proposalVersionCount > 0 && latestProposalDecision === 'pending') blockers.push('Latest proposal has no owner approval or rejection decision recorded.');
  if (submissionRecorded && latestProposalDecision !== 'approved') blockers.push('Submission history exists without a matching latest-proposal owner approval; review authorization evidence.');
  return {
    opportunityStatus, proposalVersionCount, latestProposalVersion, latestProposalDecision,
    submissionRecorded, awardRecorded, receiptRecorded: receiptEvents.length > 0,
    receiptClassification, settledReceiptCount,
    settledCashByCurrency: formattedCash,
    // Settled/reconciled cash is still deferred sponsorship income until a separate
    // performance-obligation and revenue-recognition workflow posts a journal entry.
    postedRevenueMinorUnits: {},
    blockers: [...new Set(blockers)],
    submissionAuthorized: false,
    externalSubmissionPerformed: false,
  };
}
