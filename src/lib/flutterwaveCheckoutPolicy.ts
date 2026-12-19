/**
 * Server-side boundary for Flutterwave hosted checkout initialization.
 * This module validates inputs and provider responses only; it performs no
 * network requests and never handles secret keys or cardholder data.
 */
export interface FlutterwaveCheckoutOrder {
  ownerId: number;
  orderId: string;
  idempotencyKey: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  customerEmail: string;
  redirectUrl: string;
}

export interface FlutterwaveCheckoutResponse {
  status: string;
  message?: string;
  data?: {
    link?: string;
  };
}

export interface ValidatedFlutterwaveCheckout {
  ownerId: number;
  orderId: string;
  idempotencyKey: string;
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  checkoutUrl: string;
}

function required(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 256) {
    throw new Error(name + ' is required and must be at most 256 characters.');
  }
  return normalized;
}

/** Validate a canonical payment order before any provider request is made. */
export function validateFlutterwaveCheckoutOrder(
  order: FlutterwaveCheckoutOrder,
): FlutterwaveCheckoutOrder {
  if (!Number.isSafeInteger(order.ownerId) || order.ownerId <= 0) {
    throw new Error('A valid authenticated owner ID is required.');
  }
  required(order.orderId, 'Payment order ID');
  required(order.idempotencyKey, 'Idempotency key');
  if (!/^[1-9][0-9]*$/.test(order.amountMinorUnits)) {
    throw new Error('Amount must be a positive integer in currency minor units.');
  }
  if (order.currency !== 'USD' && order.currency !== 'NGN') {
    throw new Error('Only explicitly supported USD or NGN orders can use this checkout boundary.');
  }
  const email = required(order.customerEmail, 'Customer email');
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    throw new Error('A valid customer email is required by hosted checkout.');
  }
  const redirect = new URL(order.redirectUrl);
  if (redirect.protocol !== 'https:') {
    throw new Error('Checkout redirect URL must use HTTPS.');
  }
  return { ...order, orderId: order.orderId.trim(), idempotencyKey: order.idempotencyKey.trim(), customerEmail: email };
}

/**
 * Accept only a successful provider response containing an HTTPS Flutterwave
 * hosted-checkout URL. The caller must persist the payment order before calling
 * the provider and persist the returned checkout reference atomically.
 */
export function validateFlutterwaveCheckoutResponse(input: {
  order: FlutterwaveCheckoutOrder;
  response: FlutterwaveCheckoutResponse;
}): ValidatedFlutterwaveCheckout {
  const order = validateFlutterwaveCheckoutOrder(input.order);
  if (input.response.status !== 'success') {
    throw new Error('Flutterwave did not confirm hosted checkout initialization.');
  }
  const rawLink = input.response.data?.link;
  if (!rawLink) throw new Error('Flutterwave response did not include a hosted checkout URL.');
  const url = new URL(rawLink);
  if (url.protocol !== 'https:' || !/(^|\\.)flutterwave\\.com$/i.test(url.hostname)) {
    throw new Error('Flutterwave checkout URL must be HTTPS on an official Flutterwave domain.');
  }
  return {
    ownerId: order.ownerId,
    orderId: order.orderId,
    idempotencyKey: order.idempotencyKey,
    amountMinorUnits: order.amountMinorUnits,
    currency: order.currency,
    checkoutUrl: url.toString(),
  };
}
