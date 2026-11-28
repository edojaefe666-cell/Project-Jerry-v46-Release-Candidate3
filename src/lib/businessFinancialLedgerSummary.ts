import { availableBusinessSurplusUsd, calculateBusinessFinancialLedgerTotals, type BusinessFinancialEventType, type BusinessFinancialLedgerTotals, type VerifiedBusinessFinancialEvent } from './businessFinancialLedger.ts';

export interface OwnerLedgerSummary {
  asOf: string;
  eventCount: number;
  totals: BusinessFinancialLedgerTotals;
  operatingProfitUsd: number;
  availableSurplusUsd: number;
}

/** Fail-closed projection for rows read from one authoritative DB snapshot. */
export function summarizeOwnerLedgerRows(
  rows: Array<{ eventType: unknown; status: unknown; currency: unknown; usdAmountMinor: unknown }>,
  authoritativeCount: number,
  asOf = new Date().toISOString(),
): OwnerLedgerSummary {
  if (!Array.isArray(rows) || !Number.isSafeInteger(authoritativeCount) ||
      authoritativeCount <= 0 || authoritativeCount !== rows.length ||
      !Number.isFinite(Date.parse(asOf))) {
    throw new Error('Ledger snapshot cannot be reconciled.');
  }
  const events: VerifiedBusinessFinancialEvent[] = rows.map((row) => {
    const allowedTypes: BusinessFinancialEventType[] = [
      'receipt','refund','chargeback','provider_fee','bank_fee',
      'operating_expense','tax_obligation','protected_reserve','commitment',
    ];
    if (typeof row.eventType !== 'string' || !allowedTypes.includes(row.eventType as BusinessFinancialEventType) ||
        !['pending','verified','reversed'].includes(String(row.status)) ||
        typeof row.currency !== 'string' || !/^[A-Z]{3}$/.test(row.currency)) {
      throw new Error('Ledger contains an unsupported or malformed accounting row.');
    }
    let usdAmountMinor: number | null = null;
    if (row.status === 'verified') {
      const raw = row.usdAmountMinor;
      if (typeof raw === 'string' && /^\\d+$/.test(raw)) {
        const parsed = Number(raw);
        if (Number.isSafeInteger(parsed) && parsed > 0) usdAmountMinor = parsed;
      } else if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
        usdAmountMinor = raw;
      }
    }
    return {
      eventType: row.eventType as BusinessFinancialEventType,
      status: row.status as VerifiedBusinessFinancialEvent['status'],
      usdAmountMinor,
    };
  });
  const totals = calculateBusinessFinancialLedgerTotals(events, {
    complete: true,
    evidenceCount: authoritativeCount,
  });
  if (!totals.reconciled) throw new Error('Ledger contains unverifiable financial evidence.');
  const operatingProfitUsd = Math.round((
    totals.verifiedSettledReceiptsUsd - totals.refundsAndChargebacksUsd
    - totals.providerAndBankFeesUsd - totals.operatingExpensesUsd
  ) * 100) / 100;
  return {
    asOf,
    eventCount: authoritativeCount,
    totals,
    operatingProfitUsd,
    availableSurplusUsd: availableBusinessSurplusUsd(totals),
  };
}
