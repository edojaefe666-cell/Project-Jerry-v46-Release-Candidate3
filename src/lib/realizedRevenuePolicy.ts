export const BTC_USD_VALUATION_SOURCE = 'Coinbase BTC-USD spot API';
const MAX_VALUATION_AGE_MS = 15 * 60 * 1000;

export type RealizedRevenueCandidate = {
  id: string;
  timestamp: string;
  type: string;
  asset: string;
  network: string;
  amount: number;
  status: string;
  txHash: string | null;
  isVerifiedOnChain: boolean;
  confirmationDepth: number | null;
  verifiedBlockHeight: number | null;
  verifiedBlockHash: string | null;
  settlementMode: string | null;
  approvalId: string | null;
  approvalDecision: string | null;
  usdValue: number | null;
  usdValuationAt: string | null;
  usdValuationSource: string | null;
  journalEvidenceValid: boolean;
};

export type VerifiedRealizedRevenue = {
  allTimeUsd: number;
  todayUsd: number;
  weekUsd: number;
  monthUsd: number;
  transactionCount: number;
  excludedCount: number;
};

/** A candidate is realized revenue only when settlement, owner approval, valuation and journal evidence all agree. */
export function isVerifiedRealizedRevenueCandidate(
  row: RealizedRevenueCandidate,
  nowIso = new Date().toISOString(),
): boolean {
  if (row.type !== 'business_revenue' || row.asset !== 'BTC' ||
      row.network !== 'Bitcoin Mainnet' || row.status !== 'confirmed' ||
      row.settlementMode !== 'on_chain' || !row.approvalId ||
      row.approvalDecision !== 'approved' || row.isVerifiedOnChain !== true ||
      !Number.isInteger(row.confirmationDepth) || (row.confirmationDepth ?? 0) < 6 ||
      !Number.isInteger(row.verifiedBlockHeight) || (row.verifiedBlockHeight ?? 0) <= 0 ||
      !/^[0-9a-f]{64}$/i.test(row.verifiedBlockHash ?? '') ||
      !/^[0-9a-f]{64}$/i.test(row.txHash ?? '') ||
      !Number.isFinite(row.amount) || row.amount <= 0 ||
      Math.abs(row.amount * 100_000_000 - Math.round(row.amount * 100_000_000)) > 1e-6 ||
      !Number.isFinite(row.usdValue) || (row.usdValue ?? 0) <= 0 ||
      row.usdValuationSource !== BTC_USD_VALUATION_SOURCE ||
      !row.journalEvidenceValid) return false;

  const transactionTime = Date.parse(row.timestamp);
  const valuationTime = Date.parse(row.usdValuationAt ?? '');
  const now = Date.parse(nowIso);
  if (![transactionTime, valuationTime, now].every(Number.isFinite)) return false;
  if (Math.abs(valuationTime - transactionTime) > MAX_VALUATION_AGE_MS) return false;
  if (valuationTime > now + 60_000 || transactionTime > now + 60_000) return false;
  return true;
}

export function calculateVerifiedRealizedRevenue(
  rows: RealizedRevenueCandidate[],
  referenceDateIso = new Date().toISOString(),
): VerifiedRealizedRevenue {
  const reference = Date.parse(referenceDateIso);
  const refDay = Number.isFinite(reference) ? new Date(reference).toISOString().slice(0, 10) : '';
  const refMonth = refDay.slice(0, 7);
  const seen = new Set<string>();
  let allTimeUsd = 0;
  let todayUsd = 0;
  let weekUsd = 0;
  let monthUsd = 0;
  let transactionCount = 0;
  let excludedCount = 0;

  for (const row of rows) {
    const identity = row.txHash?.toLowerCase() || row.id;
    if (seen.has(identity) || !isVerifiedRealizedRevenueCandidate(row, referenceDateIso)) {
      excludedCount++;
      continue;
    }
    seen.add(identity);
    const value = row.usdValue as number;
    const day = row.timestamp.slice(0, 10);
    const dayTime = Date.parse(`${day}T00:00:00.000Z`);
    allTimeUsd += value;
    if (day === refDay) todayUsd += value;
    if (day.slice(0, 7) === refMonth) monthUsd += value;
    if (Number.isFinite(reference) && Number.isFinite(dayTime) &&
        reference - dayTime >= 0 && reference - dayTime < 7 * 86_400_000) weekUsd += value;
    transactionCount++;
  }

  const cents = (value: number) => Math.round(value * 100) / 100;
  return {
    allTimeUsd: cents(allTimeUsd),
    todayUsd: cents(todayUsd),
    weekUsd: cents(weekUsd),
    monthUsd: cents(monthUsd),
    transactionCount,
    excludedCount,
  };
}
