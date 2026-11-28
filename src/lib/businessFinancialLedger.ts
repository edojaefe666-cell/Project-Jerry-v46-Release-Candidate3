export type BusinessFinancialEventType =
  | 'receipt' | 'refund' | 'chargeback' | 'provider_fee' | 'bank_fee'
  | 'operating_expense' | 'tax_obligation' | 'protected_reserve' | 'commitment';

export interface VerifiedBusinessFinancialEvent {
  eventType: BusinessFinancialEventType;
  status: 'pending' | 'verified' | 'reversed';
  usdAmountMinor: number | null;
}

export interface BusinessFinancialLedgerTotals {
  verifiedSettledReceiptsUsd: number;
  refundsAndChargebacksUsd: number;
  providerAndBankFeesUsd: number;
  operatingExpensesUsd: number;
  taxObligationsUsd: number;
  protectedReservesUsd: number;
  existingCommitmentsUsd: number;
  pendingEventCount: number;
  excludedEventCount: number;
  reconciled: boolean;
}

/**
 * Calculate conservative business-fund totals from server-owned ledger rows.
 * Values are integer USD cents. Pending, reversed, and unsupported rows never
 * increase available funds. This is accounting input, not spending authority.
 */
export function calculateBusinessFinancialLedgerTotals(
  events: VerifiedBusinessFinancialEvent[],
  reconciliation: { complete: boolean; evidenceCount: number },
): BusinessFinancialLedgerTotals {
  const totals = {
    verifiedSettledReceiptsUsd: 0,
    refundsAndChargebacksUsd: 0,
    providerAndBankFeesUsd: 0,
    operatingExpensesUsd: 0,
    taxObligationsUsd: 0,
    protectedReservesUsd: 0,
    existingCommitmentsUsd: 0,
    pendingEventCount: 0,
    excludedEventCount: 0,
    reconciled: false,
  };
  let valid = Array.isArray(events) && Number.isSafeInteger(reconciliation.evidenceCount)
    && reconciliation.evidenceCount >= 0 && reconciliation.evidenceCount === events.length;

  for (const event of events) {
    if (event.status === 'pending') {
      totals.pendingEventCount += 1;
      continue;
    }
    if (event.status !== 'verified') {
      totals.excludedEventCount += 1;
      continue;
    }
    const cents = event.usdAmountMinor;
    if (!Number.isSafeInteger(cents) || cents === null || cents <= 0) {
      valid = false;
      totals.excludedEventCount += 1;
      continue;
    }
    const amount = cents / 100;
    switch (event.eventType) {
      case 'receipt': totals.verifiedSettledReceiptsUsd += amount; break;
      case 'refund':
      case 'chargeback': totals.refundsAndChargebacksUsd += amount; break;
      case 'provider_fee':
      case 'bank_fee': totals.providerAndBankFeesUsd += amount; break;
      case 'operating_expense': totals.operatingExpensesUsd += amount; break;
      case 'tax_obligation': totals.taxObligationsUsd += amount; break;
      case 'protected_reserve': totals.protectedReservesUsd += amount; break;
      case 'commitment': totals.existingCommitmentsUsd += amount; break;
      default: valid = false; totals.excludedEventCount += 1;
    }
  }

  const moneyFields = [
    totals.verifiedSettledReceiptsUsd, totals.refundsAndChargebacksUsd,
    totals.providerAndBankFeesUsd, totals.operatingExpensesUsd,
    totals.taxObligationsUsd, totals.protectedReservesUsd, totals.existingCommitmentsUsd,
  ];
  if (moneyFields.some((value) => !Number.isFinite(value) || !Number.isSafeInteger(Math.round(value * 100)))) valid = false;
  totals.reconciled = valid && reconciliation.complete && reconciliation.evidenceCount > 0;
  return totals;
}

export function availableBusinessSurplusUsd(totals: BusinessFinancialLedgerTotals): number {
  if (!totals.reconciled) return 0;
  const deductions = totals.refundsAndChargebacksUsd + totals.providerAndBankFeesUsd
    + totals.operatingExpensesUsd + totals.taxObligationsUsd
    + totals.protectedReservesUsd + totals.existingCommitmentsUsd;
  return Math.max(0, Math.round((totals.verifiedSettledReceiptsUsd - deductions) * 100) / 100);
}
