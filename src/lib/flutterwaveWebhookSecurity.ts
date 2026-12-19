import { timingSafeEqual } from 'node:crypto';

export interface FlutterwaveExpectedPayment {
  transactionId: string;
  orderReference: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  merchantAccountId: string;
}

export interface FlutterwaveVerifiedTransaction {
  id: string | number;
  tx_ref: string;
  status: string;
  currency: string;
  amount: string | number;
  account_id: string | number;
}

/** Flutterwave v3 sends its configured dashboard secret hash in the verif-hash header. */
export function verifyFlutterwaveWebhookSecretHash(received: string | undefined, configured: string | undefined): boolean {
  if (typeof received !== 'string' || typeof configured !== 'string' ||
      received.length === 0 || configured.length === 0 ||
      received.length > 512 || configured.length > 512) return false;
  const actual = Buffer.from(received, 'utf8');
  const expected = Buffer.from(configured, 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function decimalAmountToMinorUnits(value: string | number): string | null {
  const raw = typeof value === 'number' ? (Number.isFinite(value) ? value.toFixed(2) : '') : value;
  if (typeof raw !== 'string' || !/^(0|[1-9][0-9]*)(\\.[0-9]{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  try { return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))).toString(); }
  catch { return null; }
}

/** Exact matching is deliberate: overpayments and ambiguous results require manual reconciliation. */
export function validateFlutterwaveVerifiedTransaction(input: {
  expected: FlutterwaveExpectedPayment;
  transaction: FlutterwaveVerifiedTransaction;
}): { transactionId: string; orderReference: string; amountMinorUnits: string; currency: 'USD' | 'NGN' } {
  const { expected, transaction } = input;
  if (!/^[1-9][0-9]*$/.test(expected.transactionId) ||
      !/^[0-9a-f-]{36}$/i.test(expected.orderReference) ||
      !/^[1-9][0-9]*$/.test(expected.amountMinorUnits) ||
      !Number.isSafeInteger(Number(expected.amountMinorUnits)) ||
      !expected.merchantAccountId.trim()) throw new Error('Expected canonical Flutterwave payment details are invalid.');
  const transactionId = String(transaction.id);
  if (!/^[1-9][0-9]*$/.test(transactionId) || transactionId !== expected.transactionId) throw new Error('Flutterwave transaction ID does not match the webhook event.');
  if (transaction.status !== 'successful') throw new Error('Flutterwave transaction is not successful.');
  if (transaction.tx_ref !== expected.orderReference) throw new Error('Flutterwave transaction reference does not match the canonical order.');
  if (transaction.currency !== expected.currency) throw new Error('Flutterwave transaction currency does not match the canonical order.');
  if (String(transaction.account_id) !== expected.merchantAccountId) throw new Error('Flutterwave merchant account does not match the configured account.');
  const amountMinorUnits = decimalAmountToMinorUnits(transaction.amount);
  if (amountMinorUnits === null || amountMinorUnits !== expected.amountMinorUnits) throw new Error('Flutterwave transaction amount does not exactly match the canonical order.');
  return { transactionId, orderReference: expected.orderReference, amountMinorUnits, currency: expected.currency };
}


export async function fetchFlutterwaveVerifiedTransaction(input: {
  secretKey: string;
  transactionId: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<FlutterwaveVerifiedTransaction> {
  const secretKey = input.secretKey.trim();
  if (!secretKey || secretKey.length > 512 || !/^[1-9][0-9]*$/.test(input.transactionId)) {
    throw new Error('Flutterwave verification credentials or transaction ID are invalid.');
  }
  const timeoutMs = input.timeoutMs ?? 10000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30000) {
    throw new Error('Flutterwave verification timeout must be between 1 and 30 seconds.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await (input.fetchImpl ?? fetch)(
      'https://api.flutterwave.com/v3/transactions/' + encodeURIComponent(input.transactionId) + '/verify',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + secretKey, Accept: 'application/json' },
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new Error('Flutterwave transaction verification API returned HTTP ' + response.status + '.');
    const payload = await response.json() as { status?: string; data?: FlutterwaveVerifiedTransaction };
    if (payload.status !== 'success' || !payload.data) {
      throw new Error('Flutterwave transaction verification did not return a confirmed transaction.');
    }
    return payload.data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Flutterwave transaction verification timed out; order remains unconfirmed.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
