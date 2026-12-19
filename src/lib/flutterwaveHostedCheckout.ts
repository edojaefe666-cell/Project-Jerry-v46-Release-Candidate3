import { validateFlutterwaveCheckoutOrder, validateFlutterwaveCheckoutResponse, type FlutterwaveCheckoutOrder } from './flutterwaveCheckoutPolicy.ts';

const FLUTTERWAVE_CREATE_PAYMENT_URL = 'https://api.flutterwave.com/v3/payments';

export interface FlutterwaveHostedCheckoutInput {
  secretKey: string;
  order: FlutterwaveCheckoutOrder;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface FlutterwaveHostedCheckoutResult {
  checkoutUrl: string;
  providerReference: string;
}

/** Convert canonical minor units to whole major units without floating-point arithmetic. */
export function minorUnitsToFlutterwaveAmount(minorUnits: string): string {
  if (!/^[1-9][0-9]*$/.test(minorUnits)) throw new Error('Amount must be a positive integer in minor units.');
  const minor = BigInt(minorUnits);
  if (minor % 100n !== 0n) {
    throw new Error('Flutterwave Standard accepts whole-unit amounts in this integration; fractional major-unit amounts are not enabled.');
  }
  const major = minor / 100n;
  if (major > 2147483647n) throw new Error('Amount exceeds Flutterwave Standard integer amount limit.');
  return major.toString();
}

/**
 * Calls Flutterwave Standard from the server only. The caller must persist the
 * canonical order before calling this function and must not automatically
 * retry an ambiguous network timeout: reconcile the same tx_ref first.
 */
export async function createFlutterwaveHostedCheckout(
  input: FlutterwaveHostedCheckoutInput,
): Promise<FlutterwaveHostedCheckoutResult> {
  const secretKey = input.secretKey.trim();
  if (!secretKey || secretKey.length > 512) throw new Error('Flutterwave server secret is not configured.');
  const order = validateFlutterwaveCheckoutOrder(input.order);
  const amount = minorUnitsToFlutterwaveAmount(order.amountMinorUnits);
  const fetchImpl = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? 12_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30_000) {
    throw new Error('Checkout request timeout must be between 1 and 30 seconds.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(FLUTTERWAVE_CREATE_PAYMENT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: order.orderId,
        amount,
        currency: order.currency,
        redirect_url: order.redirectUrl,
        customer: { email: input.order.customerEmail },
        customizations: { title: 'Jerry customer payment' },
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Flutterwave checkout initialization failed with HTTP ${response.status}.`);
    const payload = await response.json() as {
      status?: string;
      message?: string;
      data?: { link?: string };
    };
    const validated = validateFlutterwaveCheckoutResponse({
      order,
      response: { status: payload.status ?? '', message: payload.message, data: payload.data },
    });
    return { checkoutUrl: validated.checkoutUrl, providerReference: input.order.orderId };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('Flutterwave checkout request timed out; do not create another checkout until this transaction reference is reconciled.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
