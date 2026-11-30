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

const MONEY_KEYS = [
  'verifiedSettledReceiptsUsd',
  'refundsAndChargebacksUsd',
  'providerAndBankFeesUsd',
  'operatingExpensesUsd',
  'taxObligationsUsd',
  'protectedReservesUsd',
  'existingCommitmentsUsd',
] as const;

/**
 * Aggregate verified USD minor units with BigInt. Conversion to JS numbers
 * occurs only after every aggregate is proven to fit a safe integer-cent range.
 */
export function calculateBusinessFinancialLedgerTotals(
  events: VerifiedBusinessFinancialEvent[],
  reconciliation: { complete: boolean; evidenceCount: number },
): BusinessFinancialLedgerTotals {
  const cents = {
    verifiedSettledReceiptsUsd: 0n,
    refundsAndChargebacksUsd: 0n,
    providerAndBankFeesUsd: 0n,
    operatingExpensesUsd: 0n,
    taxObligationsUsd: 0n,
    protectedReservesUsd: 0n,
    existingCommitmentsUsd: 0n,
  };
  let pendingEventCount = 0;
  let excludedEventCount = 0;
  const allowedTypes = new Set<BusinessFinancialEventType>([
    'receipt','refund','chargeback','provider_fee','bank_fee',
    'operating_expense','tax_obligation','protected_reserve','commitment',
  ]);
  let valid = Array.isArray(events) &&
    Number.isSafeInteger(reconciliation.evidenceCount) &&
    reconciliation.evidenceCount >= 0 &&
    reconciliation.evidenceCount === events.length;

  for (const event of events) {
    if (!allowedTypes.has(event.eventType)) {
      valid = false;
      excludedEventCount += 1;
      continue;
    }
    if (event.status === 'pending') {
      pendingEventCount += 1;
      continue;
    }
    if (event.status === 'reversed') {
      excludedEventCount += 1;
      continue;
    }
    if (event.status !== 'verified') {
      valid = false;
      excludedEventCount += 1;
      continue;
    }
    const amount = event.usdAmountMinor;
    if (!Number.isSafeInteger(amount) || amount === null || amount <= 0) {
      valid = false;
      excludedEventCount += 1;
      continue;
    }
    const value = BigInt(amount);
    switch (event.eventType) {
      case 'receipt': cents.verifiedSettledReceiptsUsd += value; break;
      case 'refund':
      case 'chargeback': cents.refundsAndChargebacksUsd += value; break;
      case 'provider_fee':
      case 'bank_fee': cents.providerAndBankFeesUsd += value; break;
      case 'operating_expense': cents.operatingExpensesUsd += value; break;
      case 'tax_obligation': cents.taxObligationsUsd += value; break;
      case 'protected_reserve': cents.protectedReservesUsd += value; break;
      case 'commitment': cents.existingCommitmentsUsd += value; break;
    }
  }

  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  if (MONEY_KEYS.some((key) => cents[key] > maxSafe)) valid = false;
  if (!Number.isSafeInteger(pendingEventCount) || !Number.isSafeInteger(excludedEventCount)) valid = false;

  const totals: BusinessFinancialLedgerTotals = {
    verifiedSettledReceiptsUsd: Number(cents.verifiedSettledReceiptsUsd) / 100,
    refundsAndChargebacksUsd: Number(cents.refundsAndChargebacksUsd) / 100,
    providerAndBankFeesUsd: Number(cents.providerAndBankFeesUsd) / 100,
    operatingExpensesUsd: Number(cents.operatingExpensesUsd) / 100,
    taxObligationsUsd: Number(cents.taxObligationsUsd) / 100,
    protectedReservesUsd: Number(cents.protectedReservesUsd) / 100,
    existingCommitmentsUsd: Number(cents.existingCommitmentsUsd) / 100,
    pendingEventCount,
    excludedEventCount,
    reconciled: valid && reconciliation.complete,
  };
  return totals;
}

export function availableBusinessSurplusUsd(totals: BusinessFinancialLedgerTotals): number {
  if (!totals.reconciled) return 0;
  const cents = (value: number): bigint | null => {
    if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 100))) return null;
    return BigInt(Math.round(value * 100));
  };
  const receipts = cents(totals.verifiedSettledReceiptsUsd);
  const deductions = [
    totals.refundsAndChargebacksUsd,
    totals.providerAndBankFeesUsd,
    totals.operatingExpensesUsd,
    totals.taxObligationsUsd,
    totals.protectedReservesUsd,
    totals.existingCommitmentsUsd,
  ].map(cents);
  if (receipts === null || deductions.some((value) => value === null)) return 0;
  let totalDeductions = 0n;
  for (const value of deductions) {
    if (value === null) return 0;
    totalDeductions += value;
  }
  const surplus = receipts - totalDeductions;
  if (surplus <= 0n || surplus > BigInt(Number.MAX_SAFE_INTEGER)) return 0;
  return Number(surplus) / 100;
}

/** Exact-cent operating profit before tax obligations and reserve funding. */
export function businessOperatingProfitUsd(totals: BusinessFinancialLedgerTotals): number {
  if (!totals.reconciled) return 0;
  const toCents = (value: number): bigint | null => {
    if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 100))) return null;
    return BigInt(Math.round(value * 100));
  };
  const receipts = toCents(totals.verifiedSettledReceiptsUsd);
  const deductions = [
    totals.refundsAndChargebacksUsd,
    totals.providerAndBankFeesUsd,
    totals.operatingExpensesUsd,
  ].map(toCents);
  if (receipts === null || deductions.some((value) => value === null)) return 0;
  let totalDeductions = 0n;
  for (const value of deductions) {
    if (value === null) return 0;
    totalDeductions += value;
  }
  const profit = receipts - totalDeductions;
  if (profit < -BigInt(Number.MAX_SAFE_INTEGER) || profit > BigInt(Number.MAX_SAFE_INTEGER)) return 0;
  return Number(profit) / 100;
}
