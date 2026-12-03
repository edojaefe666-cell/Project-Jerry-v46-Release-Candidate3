import type { BusinessVenture, Goal } from './types';

export interface VerifiedProviderRevenueEvent {
  id: string;
  eventType: string;
  status: string;
  currency: string;
  amountMinor: number;
  usdAmountMinor: number | null;
  verifiedAt: string | null;
  source: string;
  providerReference: string;
  evidenceReference: string;
  evidenceSha256: string;
}

export interface ProviderRevenueAttributionTargets {
  goalId: string | null;
  ventureId: string | null;
}

/** Fail closed unless a provider receipt is already verified and has a durable USD valuation. */
export function assertVerifiedProviderRevenueEvent(
  event: VerifiedProviderRevenueEvent,
): void {
  const supportedProviders = new Set(['paystack', 'flutterwave', 'stripe', 'paypal']);
  if (
    event.eventType !== 'receipt' ||
    event.status !== 'verified' ||
    !supportedProviders.has(event.source) ||
    !/^[A-Z]{3}$/.test(event.currency) ||
    !Number.isSafeInteger(event.amountMinor) ||
    event.amountMinor <= 0 ||
    !Number.isSafeInteger(event.usdAmountMinor) ||
    (event.usdAmountMinor ?? 0) <= 0 ||
    typeof event.verifiedAt !== 'string' ||
    !Number.isFinite(Date.parse(event.verifiedAt)) ||
    typeof event.providerReference !== 'string' ||
    !event.providerReference.trim() ||
    typeof event.evidenceReference !== 'string' ||
    !event.evidenceReference.trim() ||
    typeof event.evidenceSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(event.evidenceSha256)
  ) {
    throw new Error('Only independently verified provider receipts with durable positive USD valuation and evidence can be attributed.');
  }
  if (event.currency === 'NGN' && event.source !== 'paystack') {
    throw new Error('NGN goal attribution currently requires the verified Paystack FX-evidence path.');
  }
  if (event.currency !== 'USD' && event.currency !== 'NGN') {
    throw new Error('This currency does not yet have an approved provider FX-evidence path for goal attribution.');
  }
}

/** Validate goal/venture ownership and their declared relationship inside one owner workspace. */
export function resolveProviderRevenueAttributionTargets(input: {
  goalId?: string | null;
  ventureId?: string | null;
  goals: Goal[];
  ventures: BusinessVenture[];
}): ProviderRevenueAttributionTargets {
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
  if (venture?.linkedGoalId && goalId && venture.linkedGoalId !== goalId) {
    throw new Error('The selected venture is linked to a different goal.');
  }
  if (venture?.linkedGoalId && !input.goals.some(item => item.id === venture.linkedGoalId)) {
    throw new Error('The selected venture references a goal outside this owner workspace.');
  }
  return {
    goalId: venture?.linkedGoalId ?? goal?.id ?? null,
    ventureId: venture?.id ?? null,
  };
}
