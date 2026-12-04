import { createHmac, timingSafeEqual } from 'node:crypto';

export type FlutterwaveWebhookSignatureMode = 'v3-verif-hash' | 'v4-hmac-sha256';

export interface FlutterwaveRefundWebhook {
  version: 'v3' | 'v4';
  refundId: number;
  transactionId: number;
  refundReference: string | null;
  amount: string;
  status: string;
}

export interface FlutterwaveVerifiedRefund {
  refundId: number;
  transactionId: number;
  refundReference: string | null;
  transactionReference: string;
  amountMinor: string;
  originalTransactionAmountMinor: string;
  currency: 'USD' | 'NGN';
  status: 'completed';
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Flutterwave V3 uses a configured shared secret in verif-hash.
 * V4 signs the exact raw request bytes with HMAC-SHA256 and base64 encodes it.
 * The caller must select the configured version; no downgrade fallback occurs.
 */
export function verifyFlutterwaveWebhookSignature(
  rawBody: Buffer | Uint8Array,
  signature: string | undefined,
  secretHash: string,
  mode: FlutterwaveWebhookSignatureMode,
): boolean {
  if (!signature || !secretHash || secretHash.length > 512 ||
      (!Buffer.isBuffer(rawBody) && !(rawBody instanceof Uint8Array))) return false;
  if (mode === 'v3-verif-hash') return safeEqual(signature, secretHash);
  if (mode !== 'v4-hmac-sha256' || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) return false;
  const expected = createHmac('sha256', secretHash).update(rawBody).digest();
  const supplied = Buffer.from(signature, 'base64');
  return supplied.length === expected.length && timingSafeEqual(expected, supplied);
}

function positiveSafeId(value: unknown): number | null {
  const parsed = typeof value === 'string' && /^[1-9][0-9]{0,14}$/.test(value)
    ? Number(value)
    : value;
  return Number.isSafeInteger(parsed) && Number(parsed) > 0 ? Number(parsed) : null;
}

function decimalText(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    value = String(value);
  }
  if (typeof value !== 'string' || !/^[0-9]{1,18}(?:\\.[0-9]{1,6})?$/.test(value)) return null;
  if (!/[1-9]/.test(value)) return null;
  return value;
}

/** Convert an exact decimal amount to two-decimal minor units without floats. */
function toMinorUnits(value: unknown): string | null {
  const decimal = decimalText(value);
  if (!decimal) return null;
  const [whole, fraction = ''] = decimal.split('.');
  if (fraction.length > 2) return null;
  try {
    const minor = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
    return minor > 0n ? minor.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Parse supported Flutterwave V3 refund callback and V4 refund.completed event
 * shapes. V3 status "completed" is intentionally not accepted: Flutterwave's
 * V3 docs describe it as initiated/pending disbursement. Final V3 statuses are
 * the completed-* variants. This parser never treats chargeback initiation as
 * a refund or a settled reversal.
 */
export function parseFlutterwaveCompletedRefund(
  rawBody: Buffer | Uint8Array,
): FlutterwaveRefundWebhook | null {
  let value: any;
  try {
    value = JSON.parse(Buffer.from(rawBody).toString('utf8'));
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const isV4 = value.type === 'refund.completed' && value.data &&
    typeof value.data === 'object' && !Array.isArray(value.data);
  const isV3 = !isV4 && value.data == null;
  if (!isV4 && !isV3) return null;

  const data = isV4 ? value.data : value;
  const status = typeof data.status === 'string' ? data.status : '';
  const finalV3Statuses = new Set([
    'completed-bank-transfer', 'completed-momo', 'completed-mpgs',
    'completed-offline', 'completed-preauth',
  ]);
  if (isV4 ? status !== 'succeeded' : !finalV3Statuses.has(status)) return null;

  const refundId = positiveSafeId(data.id);
  const transactionId = positiveSafeId(isV4 ? data.charge_id : data.TransactionId);
  const amount = decimalText(isV4 ? data.amount_refunded : data.AmountRefunded);
  if (refundId === null || transactionId === null || amount === null || toMinorUnits(amount) === null) return null;

  const rawReference = isV4 ? data.flw_ref : data.FlwRef;
  const refundReference = rawReference == null
    ? null
    : typeof rawReference === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(rawReference)
      ? rawReference
      : null;
  if (rawReference != null && refundReference === null) return null;

  return {
    version: isV4 ? 'v4' : 'v3',
    refundId,
    transactionId,
    refundReference,
    amount,
    status,
  };
}

/**
 * Independently re-fetch the refund and original transaction from Flutterwave.
 * Only exact USD/NGN minor-unit amounts are returned; NGN must remain pending
 * until a separately verified FX valuation exists before linking to the USD
 * reversal ledger.
 */
export async function verifyFlutterwaveRefund(input: {
  webhook: FlutterwaveRefundWebhook;
  secretKey: string;
  fetchImpl?: typeof fetch;
}): Promise<FlutterwaveVerifiedRefund> {
  if (!input.webhook || !Number.isSafeInteger(input.webhook.refundId) ||
      input.webhook.refundId <= 0 || !Number.isSafeInteger(input.webhook.transactionId) ||
      input.webhook.transactionId <= 0 || !input.secretKey || input.secretKey.length > 512) {
    throw new Error('Flutterwave refund verification requires valid IDs and a server secret.');
  }
  // This adapter calls the V3 numeric-ID endpoints with a V3 secret key.
  // V4 uses a distinct OAuth API and string charge/refund identifiers; never
  // route a V4 event through V3 endpoints or imply that it was verified.
  if (input.webhook.version !== 'v3') {
    throw new Error('Flutterwave V4 refund verification requires the V4 OAuth API adapter.');
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const headers = { authorization: `Bearer ${input.secretKey}`, accept: 'application/json' };
  const refundResponse = await fetchImpl(
    `https://api.flutterwave.com/v3/refunds/${encodeURIComponent(String(input.webhook.refundId))}`,
    { method: 'GET', headers, signal: AbortSignal.timeout(15_000) },
  );
  if (!refundResponse.ok) {
    try { await refundResponse.body?.cancel(); } catch { /* best-effort cleanup */ }
    throw new Error(`Flutterwave refund verification returned HTTP ${refundResponse.status}.`);
  }
  const refundBody: any = await refundResponse.json();
  // Flutterwave's documented V3 GET /refunds/{id} response is a refund
  // object at the root. Accept the documented root shape and the standard
  // {status:"success",data:{...}} envelope, but do not accept an error
  // envelope or an empty/malformed response.
  const refund = refundBody?.data && typeof refundBody.data === 'object'
    ? refundBody.data
    : refundBody && typeof refundBody === 'object' && !Array.isArray(refundBody)
      ? refundBody
      : null;
  const refundEnvelopeValid = refundBody?.data
    ? refundBody.status === 'success'
    : refund !== null;
  const finalStatuses = new Set([
    'completed-bank-transfer', 'completed-momo', 'completed-mpgs',
    'completed-offline', 'completed-preauth', 'succeeded',
  ]);
  const verifiedRefundAmount = toMinorUnits(refund?.amount_refunded);
  const webhookAmount = toMinorUnits(input.webhook.amount);
  if (!refundEnvelopeValid || !refund || refund.id !== input.webhook.refundId ||
      refund.transaction_id !== input.webhook.transactionId ||
      !finalStatuses.has(refund.status) || verifiedRefundAmount === null ||
      verifiedRefundAmount !== webhookAmount ||
      (input.webhook.refundReference !== null && refund.flw_ref !== input.webhook.refundReference)) {
    throw new Error('Flutterwave refund record does not match final webhook evidence.');
  }

  const transactionResponse = await fetchImpl(
    `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(input.webhook.transactionId))}/verify`,
    { method: 'GET', headers, signal: AbortSignal.timeout(15_000) },
  );
  if (!transactionResponse.ok) {
    try { await transactionResponse.body?.cancel(); } catch { /* best-effort cleanup */ }
    throw new Error(`Flutterwave original transaction verification returned HTTP ${transactionResponse.status}.`);
  }
  const transactionBody: any = await transactionResponse.json();
  // Transaction verification follows Flutterwave's documented standard
  // success/data envelope; unlike the V3 refund GET endpoint, do not accept
  // a root-level transaction object here.
  const transaction = transactionBody?.status === 'success' ? transactionBody.data : null;
  const currency = transaction?.currency;
  const originalAmountMinor = toMinorUnits(transaction?.amount);
  if (transactionBody?.status !== 'success' || !transaction ||
      transaction.id !== input.webhook.transactionId ||
      !['successful', 'reversed'].includes(transaction.status) ||
      !['USD', 'NGN'].includes(currency) ||
      originalAmountMinor === null ||
      BigInt(verifiedRefundAmount) > BigInt(originalAmountMinor) ||
      typeof transaction.tx_ref !== 'string' ||
      !/^[A-Za-z0-9._-]{1,128}$/.test(transaction.tx_ref)) {
    throw new Error('Flutterwave refund is not linked to the expected verified original transaction.');
  }

  return {
    refundId: refund.id,
    transactionId: transaction.id,
    refundReference: typeof refund.flw_ref === 'string' ? refund.flw_ref : null,
    transactionReference: transaction.tx_ref,
    amountMinor: verifiedRefundAmount,
    originalTransactionAmountMinor: originalAmountMinor,
    currency,
    status: 'completed',
  };
}
