import type { FlutterwaveWebhookSignatureMode } from './flutterwaveRefundVerification.ts';

export interface FlutterwaveChargeWebhook {
  version: 'v3';
  event: 'charge.completed';
  transactionId: number;
  transactionReference: string;
  amount: string;
  currency: 'USD' | 'NGN';
  status: 'successful';
}

export interface FlutterwaveVerifiedCharge {
  transactionId: number;
  transactionReference: string;
  amountMinor: string;
  currency: 'USD' | 'NGN';
  status: 'successful';
  paidAt: string | null;
}

function decimalToMinorUnits(value: unknown): string | null {
  const text = typeof value === 'number'
    ? (Number.isFinite(value) && value > 0 ? String(value) : '')
    : typeof value === 'string' ? value : '';
  if (!/^[0-9]{1,18}(?:\\.[0-9]{1,2})?$/.test(text) || !/[1-9]/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  try {
    const amount = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
    return amount > 0n ? amount.toString() : null;
  } catch {
    return null;
  }
}

/** Parse only V3 charge.completed success events; V4 has a distinct event/signature/API contract. */
export function parseFlutterwaveSuccessfulCharge(rawBody: Buffer | Uint8Array): FlutterwaveChargeWebhook | null {
  let payload: any;
  try { payload = JSON.parse(Buffer.from(rawBody).toString('utf8')); } catch { return null; }
  const data = payload?.data;
  if (!payload || payload.event !== 'charge.completed' || !data ||
      typeof data !== 'object' || Array.isArray(data) || data.status !== 'successful' ||
      !Number.isSafeInteger(data.id) || data.id <= 0 ||
      typeof data.tx_ref !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(data.tx_ref) ||
      decimalToMinorUnits(data.amount) === null ||
      !['USD', 'NGN'].includes(data.currency)) return null;
  return {
    version: 'v3',
    event: 'charge.completed',
    transactionId: data.id,
    transactionReference: data.tx_ref,
    amount: String(data.amount),
    currency: data.currency,
    status: 'successful',
  };
}

/** Independently re-fetch a V3 transaction; caller still matches it to a server-created owner payment intent. */
export async function verifyFlutterwaveTransaction(input: {
  webhook: FlutterwaveChargeWebhook;
  secretKey: string;
  fetchImpl?: typeof fetch;
}): Promise<FlutterwaveVerifiedCharge> {
  const event = input.webhook;
  if (!event || event.version !== 'v3' || !Number.isSafeInteger(event.transactionId) ||
      event.transactionId <= 0 || !/^[A-Za-z0-9._-]{1,128}$/.test(event.transactionReference) ||
      decimalToMinorUnits(event.amount) === null || !['USD', 'NGN'].includes(event.currency) ||
      !input.secretKey || input.secretKey.length > 512) {
    throw new Error('Flutterwave charge verification requires valid V3 event facts and a server secret.');
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(
    `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(event.transactionId))}/verify`,
    { method: 'GET', headers: { authorization: `Bearer ${input.secretKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(15_000) },
  );
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* best-effort cleanup */ }
    throw new Error(`Flutterwave transaction verification returned HTTP ${response.status}.`);
  }
  const body: any = await response.json();
  const data = body?.status === 'success' ? body.data : null;
  const webhookMinor = decimalToMinorUnits(event.amount);
  const verifiedMinor = decimalToMinorUnits(data?.amount);
  if (!data || data.id !== event.transactionId || data.status !== 'successful' ||
      data.tx_ref !== event.transactionReference || data.currency !== event.currency ||
      verifiedMinor === null || verifiedMinor !== webhookMinor) {
    throw new Error('Flutterwave transaction does not match the successful webhook evidence.');
  }
  const paidAt = typeof data.created_at === 'string' && Number.isFinite(Date.parse(data.created_at))
    ? new Date(data.created_at).toISOString() : null;
  return {
    transactionId: data.id,
    transactionReference: data.tx_ref,
    amountMinor: verifiedMinor,
    currency: data.currency,
    status: 'successful',
    paidAt,
  };
}
