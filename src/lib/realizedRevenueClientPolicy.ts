export type VerifiedRealizedRevenue = {
  allTimeUsd: number;
  todayUsd: number;
  weekUsd: number;
  monthUsd: number;
  transactionCount: number;
  excludedCount: number;
};

const MONEY_FIELDS = ['allTimeUsd', 'todayUsd', 'weekUsd', 'monthUsd'] as const;
const COUNT_FIELDS = ['transactionCount', 'excludedCount'] as const;

/** Parse only the explicitly sourced, finite, non-negative server read model. */
export function parseVerifiedRealizedRevenuePayload(payload: unknown): VerifiedRealizedRevenue {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error('Invalid verified realized-revenue response.');
  }
  const value = payload as Record<string, unknown>;
  if (value.source !== 'verified-ledger-and-journal') {
    throw new Error('Unverified realized-revenue source.');
  }
  for (const key of MONEY_FIELDS) {
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0) {
      throw new Error('Invalid realized-revenue amount.');
    }
  }
  for (const key of COUNT_FIELDS) {
    if (typeof value[key] !== 'number' || !Number.isSafeInteger(value[key]) || value[key] < 0) {
      throw new Error('Invalid realized-revenue count.');
    }
  }
  return {
    allTimeUsd: value.allTimeUsd as number,
    todayUsd: value.todayUsd as number,
    weekUsd: value.weekUsd as number,
    monthUsd: value.monthUsd as number,
    transactionCount: value.transactionCount as number,
    excludedCount: value.excludedCount as number,
  };
}
