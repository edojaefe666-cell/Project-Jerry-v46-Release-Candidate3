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

export interface PaystackProcessedUsdRefund {
  event: 'refund.processed';
  refundReference: string;
  transactionReference: string;
  amountMinor: string;
  currency: 'NGN' | 'USD';
  status: 'processed';
}

/**
 * Parse final, processed Paystack refunds in supported currencies. Pending,
 * processing and failed states are deliberately excluded. Amounts remain
 * decimal strings to preserve PostgreSQL bigint precision. NGN refunds must
 * not be linked to the USD reversal ledger without independently verified FX evidence.
 */
export function parsePaystackProcessedUsdRefund(
  rawBody: Buffer | Uint8Array,
): PaystackProcessedUsdRefund | null {
  let value: any;
  try {
    value = JSON.parse(Buffer.from(rawBody).toString('utf8'));
  } catch {
    return null;
  }
  if (!value || value.event !== 'refund.processed' ||
      !value.data || typeof value.data !== 'object' || Array.isArray(value.data)) return null;
  const data = value.data;
  const amount = typeof data.amount === 'string'
    ? data.amount
    : typeof data.amount === 'number' && Number.isSafeInteger(data.amount)
      ? String(data.amount)
      : '';
  if (data.status !== 'processed' || !['NGN', 'USD'].includes(data.currency) ||
      typeof data.refund_reference !== 'string' ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(data.refund_reference) ||
      typeof data.transaction_reference !== 'string' ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(data.transaction_reference) ||
      !/^[1-9][0-9]{0,17}$/.test(amount)) return null;
  return {
    event: 'refund.processed',
    refundReference: data.refund_reference,
    transactionReference: data.transaction_reference,
    amountMinor: amount,
    currency: data.currency,
    status: 'processed',
  };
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


export interface PaystackSigningSecret {
  /** Whole dashboard signing secret, including the whsec_ prefix. */
  secret: string;
}

/**
 * Verify Paystack's current timestamped Paystack-Signature header.
 * Supports overlapping signing secrets during dashboard rotation.
 * Returns the matching key ID, or null. Never logs or returns a secret.
 */
export function verifyPaystackSigningSecret(
  rawBody: Buffer | Uint8Array,
  header: string | undefined,
  secrets: readonly PaystackSigningSecret[],
  nowSeconds = Math.floor(Date.now() / 1000),
): string | null {
  if (!header || (!Buffer.isBuffer(rawBody) && !(rawBody instanceof Uint8Array)) ||
      !Number.isSafeInteger(nowSeconds) || nowSeconds < 0 ||
      !Array.isArray(secrets) || secrets.length === 0 || secrets.length > 4) return null;

  let timestamp: number | null = null;
  const signatures: Array<{ keyId: string; digest: string }> = [];
  for (const part of header.split(',')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === 't') {
      if (timestamp !== null || !/^[0-9]{1,12}$/.test(value)) return null;
      timestamp = Number(value);
    } else if (key === 'v1') {
      const colon = value.indexOf(':');
      if (colon <= 0) continue;
      const keyId = value.slice(0, colon);
      const digest = value.slice(colon + 1);
      if (/^whk_[A-Za-z0-9_-]{1,100}$/.test(keyId) && /^[a-f0-9]{128}$/.test(digest)) {
        signatures.push({ keyId, digest });
      }
    }
  }
  if (timestamp === null || signatures.length === 0 ||
      Math.abs(nowSeconds - timestamp) > 300) return null;

  const signedPayload = Buffer.concat([
    Buffer.from(String(timestamp) + '.', 'utf8'),
    Buffer.from(rawBody),
  ]);
  let matchedKeyId: string | null = null;
  for (const candidate of secrets) {
    if (!candidate || typeof candidate.secret !== 'string' ||
        !candidate.secret.startsWith('whsec_') || candidate.secret.length < 12 ||
        candidate.secret.length > 512) continue;
    const expected = createHmac('sha512', candidate.secret).update(signedPayload).digest();
    for (const item of signatures) {
      const supplied = Buffer.from(item.digest, 'hex');
      if (supplied.length === expected.length && timingSafeEqual(expected, supplied)) {
        matchedKeyId = item.keyId;
      }
    }
  }
  return matchedKeyId;
}
