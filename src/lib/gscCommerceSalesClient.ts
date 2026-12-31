import { apiJson } from './apiClient';

export interface GscCommerceCustomer {
  id: string;
  displayName: string;
  countryCode: string;
  createdAt: string;
}

export interface GscCommerceOrder {
  id: string;
  status: 'proposal_draft' | 'proposal_approved' | 'awaiting_payment' | 'paid' |
    'in_fulfillment' | 'delivered' | 'accepted' | 'cancelled' | 'refunded';
  amountMinorUnits: string;
  currency: 'USD' | 'NGN';
  termsVersion: string;
  createdAt: string;
}

export const listGscCommerceCustomers = (limit = 100) =>
  apiJson<{ customers: GscCommerceCustomer[] }>(`/api/gsc/commerce/customers?limit=${limit}`);

export const createGscCommerceCustomer = (input: {
  displayName: string; email: string; countryCode: string; consentReference: string;
}) => apiJson<{ customer: GscCommerceCustomer }>('/api/gsc/commerce/customers', {
  method: 'POST', body: JSON.stringify(input),
});

export const listGscCommerceOrders = (limit = 100) =>
  apiJson<{ orders: GscCommerceOrder[] }>(`/api/gsc/commerce/orders?limit=${limit}`);

export const createGscCommerceOrder = (
  input: { customerId: string; offerId: string },
  idempotencyKey = globalThis.crypto.randomUUID(),
) => apiJson<{ order: GscCommerceOrder; paymentRequested: false; checkoutEnabled: false }>(
  '/api/gsc/commerce/orders',
  { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(input) },
);

export const approveGscCommerceProposal = (orderId: string) =>
  apiJson<{ order: GscCommerceOrder; customerContacted: false; paymentRequested: false; checkoutEnabled: false }>(
    `/api/gsc/commerce/orders/${encodeURIComponent(orderId)}/approve-proposal`,
    { method: 'POST', body: JSON.stringify({}) },
  );

export const cancelGscCommerceOrder = (orderId: string, reason: string) =>
  apiJson<{ order: GscCommerceOrder; paymentActionTaken: false; refundIssued: false }>(
    `/api/gsc/commerce/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );

export const startGscCommerceFulfillment = (orderId: string) =>
  apiJson<{ order: GscCommerceOrder; customerNotified: false }>(
    `/api/gsc/commerce/orders/${encodeURIComponent(orderId)}/fulfillment/start`,
    { method: 'POST', body: JSON.stringify({}) },
  );

export const deliverGscCommerceOrder = (orderId: string, deliverableReference: string) =>
  apiJson<{ order: GscCommerceOrder; customerNotified: false; customerAcceptanceRecorded: false }>(
    `/api/gsc/commerce/orders/${encodeURIComponent(orderId)}/fulfillment/deliver`,
    { method: 'POST', body: JSON.stringify({ deliverableReference }) },
  );

export const initiateGscFlutterwaveCheckout = (input: {
  commerceOrderId: string; offerId: string; customerEmail: string;
  acceptedTermsVersion: string; idempotencyKey: string;
}) => apiJson<{
  orderId: string; offerId: string; checkoutUrl: string;
  status: 'checkout_pending'; reused: boolean;
}>('/api/payments/flutterwave/checkout', {
  method: 'POST', body: JSON.stringify(input),
});

export interface GscBuyerCheckoutLink {
  token: string;
  checkoutPagePath: string;
  expiresAt: string;
}

export const issueGscBuyerCheckoutLink = (orderId: string) =>
  apiJson<GscBuyerCheckoutLink & { customerContacted: false }>(
    `/api/gsc/commerce/orders/${encodeURIComponent(orderId)}/buyer-checkout-token`,
    { method: 'POST', body: JSON.stringify({}) },
  );

export interface GscBuyerCheckoutPreview {
  offer: {
    title: string;
    amountMinorUnits: string;
    currency: 'USD' | 'NGN';
    termsVersion: string;
    termsText: string;
  };
  expiresAt: string;
}

export const previewGscBuyerCheckout = (token: string) =>
  apiJson<GscBuyerCheckoutPreview>('/api/gsc/public/checkout/preview', {
    method: 'POST', body: JSON.stringify({ token }),
  });

export const initializeGscBuyerCheckout = (input: {
  token: string;
  customerEmail: string;
  acceptedTermsVersion: string;
}) => apiJson<{
  checkoutUrl: string;
  paymentOrderId: string;
  status: 'checkout_pending';
  reused: boolean;
}>(
  '/api/gsc/public/checkout',
  { method: 'POST', body: JSON.stringify(input) },
);
