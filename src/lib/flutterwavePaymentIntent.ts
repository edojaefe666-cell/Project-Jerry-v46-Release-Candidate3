export type FlutterwaveCurrency = 'USD' | 'NGN';

export interface CreateFlutterwaveIntentInput {
  amountMinor: number;
  currency: FlutterwaveCurrency;
  purpose: string;
}

export interface FlutterwaveIntentFacts {
  txRef: string;
  amountMinor: string;
  currency: FlutterwaveCurrency;
  purpose: string;
  status: 'created' | 'pending' | 'settled' | 'expired' | 'cancelled' | 'failed';
  createdAt: string;
  expiresAt: string;
}

export interface FlutterwaveVerifiedChargeFacts {
  transactionId: number;
  transactionReference: string;
  amountMinor: string;
  currency: FlutterwaveCurrency;
  status: 'successful';
  paidAt: string | null;
}

/** Strictly accept the documented intent fields; owner identity is never part of the body. */
export function parseFlutterwaveIntentInput(value: unknown): CreateFlutterwaveIntentInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !['amountMinor', 'currency', 'purpose'].includes(key)) ||
      !Number.isSafeInteger(body.amountMinor) || Number(body.amountMinor) <= 0 ||
      (body.currency !== 'USD' && body.currency !== 'NGN') ||
      typeof body.purpose !== 'string' ||
      body.purpose.trim().length < 5 || body.purpose.trim().length > 1000) return null;
  return {
    amountMinor: Number(body.amountMinor),
    currency: body.currency,
    purpose: body.purpose.trim(),
  };
}

/** Match a verified provider receipt to one still-live server-created intent. */
export function matchesFlutterwaveIntent(
  intent: FlutterwaveIntentFacts,
  charge: FlutterwaveVerifiedChargeFacts,
  now = Date.now(),
): boolean {
  if (!intent || !charge || !['created', 'pending'].includes(intent.status) ||
      charge.status !== 'successful' || charge.transactionReference !== intent.txRef ||
      charge.currency !== intent.currency || !/^[1-9][0-9]{0,24}$/.test(charge.amountMinor) ||
      !/^[1-9][0-9]{0,24}$/.test(intent.amountMinor) ||
      charge.amountMinor !== intent.amountMinor || !charge.paidAt) return false;
  const createdAt = Date.parse(intent.createdAt);
  const expiresAt = Date.parse(intent.expiresAt);
  const paidAt = Date.parse(charge.paidAt);
  return Number.isFinite(createdAt) && Number.isFinite(expiresAt) &&
    Number.isFinite(paidAt) && expiresAt > now &&
    paidAt >= createdAt && paidAt <= expiresAt;
}
