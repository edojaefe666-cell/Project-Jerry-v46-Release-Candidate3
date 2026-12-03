import type { BusinessVenture, Goal, WalletTransaction } from './types';

export interface RevenueAttributionTargets {
  goalId: string | null;
  ventureId: string | null;
}

export function resolveRevenueAttributionTargets(input: {
  goalId?: string | null;
  ventureId?: string | null;
  goals: Goal[];
  ventures: BusinessVenture[];
}): RevenueAttributionTargets {
  const goalId = input.goalId?.trim() || null;
  const ventureId = input.ventureId?.trim() || null;
  if (!goalId && !ventureId) throw new Error('Choose a goal or venture for revenue attribution.');
  if ((goalId && goalId.length > 160) || (ventureId && ventureId.length > 160)) {
    throw new Error('Revenue attribution target identifier is invalid.');
  }

  const goal = goalId ? input.goals.find(item => item.id === goalId) : undefined;
  if (goalId && !goal) throw new Error('Revenue attribution goal does not belong to this owner workspace.');
  const venture = ventureId ? input.ventures.find(item => item.id === ventureId) : undefined;
  if (ventureId && !venture) throw new Error('Revenue attribution venture does not belong to this owner workspace.');

  if (venture && goalId && venture.linkedGoalId !== goalId) {
    throw new Error('Link the selected venture to this goal before attributing revenue to both.');
  }
  if (venture?.linkedGoalId) {
    if (!input.goals.some(item => item.id === venture.linkedGoalId)) {
      throw new Error('The selected venture references a goal outside this owner workspace.');
    }
    if (goalId && goalId !== venture.linkedGoalId) {
      throw new Error('The selected venture is linked to a different goal.');
    }
    return { goalId: venture.linkedGoalId, ventureId: venture.id };
  }
  return { goalId: goal?.id ?? null, ventureId: venture?.id ?? null };
}

/** A revenue attribution is eligible only for a settled, verified business-revenue transaction. */
export function assertVerifiedBusinessRevenueTransaction(
  transaction: WalletTransaction,
): void {
  if (
    transaction.type !== 'business_revenue' ||
    transaction.asset !== 'BTC' ||
    transaction.network !== 'Bitcoin Mainnet' ||
    transaction.status !== 'confirmed' ||
    transaction.isVerifiedOnChain !== true ||
    !Number.isFinite(transaction.usdValue) ||
    (transaction.usdValue ?? 0) <= 0 ||
    !Number.isSafeInteger(Math.round((transaction.usdValue ?? 0) * 100))
  ) {
    throw new Error('Only confirmed, on-chain-verified Bitcoin business revenue with a valid USD valuation can be attributed.');
  }
}


/** Ensures the durable ledger row still represents the exact verified chain generation in the owner workspace. */
export function assertPersistedRevenueEvidenceMatches(input: {
  transaction: WalletTransaction;
  persisted: {
    usdValue: unknown;
    txHash: unknown;
    verifiedBlockHeight: unknown;
    verifiedBlockHash: unknown;
  };
}): void {
  const { transaction, persisted } = input;
  const expectedHash = transaction.txHash?.trim().toLowerCase() || null;
  const persistedHash = typeof persisted.txHash === 'string'
    ? persisted.txHash.trim().toLowerCase() || null
    : null;
  const expectedBlockHash = transaction.verifiedBlockHash?.trim().toLowerCase() || null;
  const persistedBlockHash = typeof persisted.verifiedBlockHash === 'string'
    ? persisted.verifiedBlockHash.trim().toLowerCase() || null
    : null;
  const expectedHeight = transaction.verifiedBlockHeight ?? null;
  const persistedHeight = persisted.verifiedBlockHeight ?? null;
  if (
    !Number.isFinite(persisted.usdValue) ||
    typeof persisted.usdValue !== 'number' ||
    !Number.isSafeInteger(Math.round(persisted.usdValue * 100)) ||
    Math.round(persisted.usdValue * 100) !== Math.round((transaction.usdValue ?? 0) * 100) ||
    persistedHash !== expectedHash ||
    persistedBlockHash !== expectedBlockHash ||
    persistedHeight !== expectedHeight
  ) {
    throw new Error('Persisted ledger chain evidence does not match the verified workspace transaction.');
  }
}
