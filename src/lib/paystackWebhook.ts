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
