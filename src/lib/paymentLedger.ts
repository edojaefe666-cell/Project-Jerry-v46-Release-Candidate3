import type { BusinessPaymentRecord, WalletTransaction } from './types';

export type PaymentRevenueSummary = {
  confirmedBusinessRevenueUsd: number;
  transactionCount: number;
  excludedCount: number;
};

/**
 * Payment-method-independent revenue projection.
 * Only provider/bank/on-chain evidence-backed settled receipts with a captured
 * authoritative USD valuation count. Owner-entered records remain reported,
 * not verified. Canonical settlement references prevent cross-ledger duplicates.
 */
export function calculateUnifiedBusinessRevenueUsd(
  records: BusinessPaymentRecord[] = [],
  legacyWalletTransactions: WalletTransaction[] = [],
  referenceDateIso = new Date().toISOString(),
  period: 'day' | 'week' | 'month' | 'all' = 'all',
): PaymentRevenueSummary {
  const refDay = referenceDateIso.slice(0, 10);
  const refMs = Date.parse(`${refDay}T00:00:00Z`);
  const refMonth = refDay.slice(0, 7);
  const seen = new Set<string>();
  let total = 0;
  let count = 0;
  let excluded = 0;

  const inPeriod = (timestamp: string) => {
    const day = timestamp.slice(0, 10);
    if (period === 'all') return true;
    if (period === 'day') return day === refDay;
    if (period === 'month') return day.slice(0, 7) === refMonth;
    const time = Date.parse(`${day}T00:00:00Z`);
    return !Number.isNaN(refMs) && !Number.isNaN(time) && refMs >= time && refMs - time < 7 * 86400000;
  };

  for (const record of records) {
    const identity = record.settlementReference?.trim().toLowerCase()
      || record.providerEventId?.trim().toLowerCase()
      || `payment:${record.id}`;
    if (seen.has(identity)) { excluded += 1; continue; }
    seen.add(identity);

    const evidenceIsValid = record.status === 'settled'
      && Boolean(record.verifiedAt)
      && Boolean(record.verificationEvidence?.reference?.trim())
      && ['provider_webhook', 'provider_api', 'bank_statement', 'on_chain'].includes(record.verificationEvidence?.source ?? '');
    const amount = Number(record.settledAmountUsd);
    const originalAmount = Number(record.amount);
    const currency = record.currency.trim().toUpperCase();
    const evidenceMatchesPayment = Number.isFinite(originalAmount)
      && originalAmount > 0
      && /^[A-Z]{3}$/.test(currency)
      && Number(record.verificationEvidence?.verifiedAmount) === originalAmount
      && record.verificationEvidence?.verifiedCurrency?.trim().toUpperCase() === currency;
    if (!inPeriod(record.settledAt ?? record.createdAt)
      || !evidenceIsValid
      || !evidenceMatchesPayment
      || !Number.isFinite(amount)
      || amount <= 0) {
      excluded += 1;
      continue;
    }
    const refunded = Number(record.refundAmountUsd);
    const netOfRefunds = amount - (Number.isFinite(refunded) && refunded > 0 ? refunded : 0);
    if (netOfRefunds <= 0) { excluded += 1; continue; }
    total += netOfRefunds;
    count += 1;
  }

  // Preserve historical BTC settlements while deduplicating any matching
  // canonical settlement reference imported into the general payment ledger.
  for (const tx of legacyWalletTransactions) {
    const identity = tx.txHash?.trim().toLowerCase() || `legacy:${tx.id}`;
    if (seen.has(identity)) { excluded += 1; continue; }
    seen.add(identity);
    const amount = Number(tx.usdValue);
    if (!inPeriod(tx.timestamp) || tx.status !== 'confirmed'
      || tx.type !== 'business_revenue' || tx.asset !== 'BTC'
      || !Number.isFinite(amount) || amount <= 0) {
      excluded += 1;
      continue;
    }
    total += amount;
    count += 1;
  }

  return {
    confirmedBusinessRevenueUsd: Math.round(total * 100) / 100,
    transactionCount: count,
    excludedCount: excluded,
  };
}
