import { createHmac, timingSafeEqual } from 'node:crypto';

export interface PaystackSuccessfulCharge {
  event: 'charge.success';
  reference: string;
  amountKobo: number;
  currency: 'NGN';
  status: 'success';
  paidAt: string;
  customerEmail?: string;
}

/** Verify Paystack's SHA-512 HMAC against the exact raw HTTP request bytes. */
export function verifyPaystackWebhookSignature(
  rawBody: Buffer | Uint8Array,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature || !secret || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac('sha512', secret).update(rawBody).digest();
  const supplied = Buffer.from(signature, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/** Parse only successful NGN charge events; reject malformed/ambiguous payloads. */
export function parsePaystackSuccessfulCharge(rawBody: Buffer | Uint8Array): PaystackSuccessfulCharge | null {
  let value: any;
  try {
    value = JSON.parse(Buffer.from(rawBody).toString('utf8'));
  } catch {
    return null;
  }
  if (!value || value.event !== 'charge.success' || !value.data || typeof value.data !== 'object') return null;
  const data = value.data;
  if (data.status !== 'success' || data.currency !== 'NGN' ||
      typeof data.reference !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(data.reference) ||
      !Number.isSafeInteger(data.amount) || data.amount <= 0 ||
      typeof data.paid_at !== 'string' || !Number.isFinite(Date.parse(data.paid_at))) return null;
  const result: PaystackSuccessfulCharge = {
    event: 'charge.success',
    reference: data.reference,
    amountKobo: data.amount,
    currency: 'NGN',
    status: 'success',
    paidAt: new Date(data.paid_at).toISOString(),
  };
  if (typeof data.customer?.email === 'string' && data.customer.email.length <= 254) {
    result.customerEmail = data.customer.email;
  }
  return result;
}

export interface PaystackVerifiedTransaction {
  reference: string;
  amountKobo: number;
  currency: 'NGN';
  paidAt: string;
  providerTransactionId: number;
}

/**
 * Verify a charge directly against Paystack before recording it as settled.
 * Expected amount and currency must come from Jerry's server-side order record,
 * never from webhook/client input.
 */
export async function verifyPaystackTransaction(input: {
  reference: string;
  expectedAmountKobo: number;
  secretKey: string;
  fetchImpl?: typeof fetch;
}): Promise<PaystackVerifiedTransaction> {
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(input.reference) ||
      !Number.isSafeInteger(input.expectedAmountKobo) || input.expectedAmountKobo <= 0 ||
      !input.secretKey || input.secretKey.length > 512) {
    throw new Error('Paystack verification requires a valid reference, expected amount and server secret.');
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const url = `https://api.paystack.co/transaction/verify/${encodeURIComponent(input.reference)}`;
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${input.secretKey}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* best-effort cleanup */ }
    throw new Error(`Paystack verification returned HTTP ${response.status}.`);
  }
  const body: any = await response.json();
  const data = body?.data;
  if (body?.status !== true || !data || data.status !== 'success' ||
      data.reference !== input.reference || data.currency !== 'NGN' ||
      data.amount !== input.expectedAmountKobo ||
      !Number.isSafeInteger(data.id) || data.id <= 0 ||
      typeof data.paid_at !== 'string' || !Number.isFinite(Date.parse(data.paid_at))) {
    throw new Error('Paystack transaction did not match Jerry order or verified settlement requirements.');
  }
  return {
    reference: data.reference,
    amountKobo: data.amount,
    currency: 'NGN',
    paidAt: new Date(data.paid_at).toISOString(),
    providerTransactionId: data.id,
  };
}
