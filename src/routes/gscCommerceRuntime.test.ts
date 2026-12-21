import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';
import { createGscCommerceRouter } from './gscCommerceRuntime.ts';
import { createGscUnsubscribeToken } from '../lib/gscUnsubscribeToken.ts';

class FakePool {
  readonly queries: Array<{ sql: string; values: unknown[] }> = [];
  nextRows: Record<string, unknown>[] = [];
  issueOrderRows: Record<string, unknown>[] = [{ status: 'proposal_approved', ownerApprovalRef: 'approval-1', offerStatus: 'approved', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.', amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1', offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1' }];
  priorTokenRows: Record<string, unknown>[] = [];
  claimRows: Record<string, unknown>[] = [];
  countryRows: Record<string, unknown>[] = [{ countryCode: 'US', source: 'verified_provider_profile', verifiedAt: '2026-12-20T12:00:00.000Z' }];
  tokenOwnerRows: Record<string, unknown>[] = [{ ownerUid: 'firebase-owner-123', orderId: 'order-1' }];
  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
    this.queries.push({ sql, values });
    return { rows: this.nextRows as Row[] };
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<{ rows: Row[]; rowCount?: number }> => {
        this.queries.push({ sql, values });
        if (sql.includes('FROM jerry_gsc_commerce_orders o') && sql.includes('FOR UPDATE OF o,f')) return { rows: this.issueOrderRows as Row[] };
        if (sql.includes('FROM jerry_gsc_buyer_checkout_tokens t')) return { rows: this.claimRows as Row[] };
        if (sql.includes('FROM jerry_gsc_buyer_checkout_tokens') && sql.includes('FOR UPDATE')) return { rows: this.priorTokenRows as Row[] };
        if (sql.includes('FROM jerry_gsc_customer_country_evidence')) return { rows: this.countryRows as Row[] };
        if (sql.startsWith('UPDATE jerry_gsc_buyer_checkout_tokens')) return { rows: [{ token_digest: values[0] }] as Row[] };
        if (sql.startsWith('SELECT owner_uid AS "ownerUid"')) return { rows: this.tokenOwnerRows as Row[] };
        return { rows: this.nextRows as Row[] };
      },
      release: () => undefined,
    };
  }
}

const ownerAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'firebase-owner-123' } as NonNullable<AuthRequest['user']>;
  next();
};
const otherAuth: RequestHandler = (request, _response, next) => {
  (request as AuthRequest).user = { uid: 'different-user' } as NonNullable<AuthRequest['user']>;
  next();
};

async function withApi(
  pool: FakePool,
  auth: RequestHandler,
  run: (baseUrl: string) => Promise<void>,
  configuredOwnerUid: string | undefined = 'firebase-owner-123',
  emailHmacSecret = 'test-gsc-email-hmac-secret-at-least-32-bytes',
  unsubscribeSecret = 'test-gsc-unsubscribe-secret-at-least-32-bytes',
  buyerCheckoutEnabled = false,
  initializeBuyerCheckout?: (input: { claim: import('../db/gscBuyerCheckoutTokenStore.ts').GscBuyerCheckoutClaim; customerEmail: string }) => Promise<{ paymentOrderId: string; checkoutUrl: string }>,
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/gsc', createGscCommerceRouter({
    pool, requireAuth: auth, configuredOwnerUid, emailHmacSecret, unsubscribeSecret,
    buyerCheckoutEnabled: () => buyerCheckoutEnabled,
    initializeBuyerCheckout,
  }));
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('prospect listing is authenticated, owner-scoped and explicitly keeps outbound messaging disabled', async () => {
  const pool = new FakePool();
  pool.nextRows = [{
    id: 'prospect-1', sourceType: 'public_web', sourceReference: 'https://example.com',
    sourceObservedAt: '2026-12-20T12:00:00.000Z', evidenceSummary: 'Verified public business evidence.',
    confidenceScore: 80, countryCode: 'NG', customerSegment: 'SMB', buyerProblem: 'Manual sales follow-up',
    stage: 'researched', contactPermissionStatus: 'unknown', suppressed: false,
    nextAction: null, createdAt: '2026-12-20T12:00:00.000Z', updatedAt: '2026-12-20T12:00:00.000Z',
  }];
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/prospects?limit=25`);
    assert.equal(response.status, 200);
    const payload = await response.json() as { prospects: Array<{ id: string }>; outboundMessagingEnabled: boolean };
    assert.equal(payload.prospects[0]?.id, 'prospect-1');
    assert.equal(payload.outboundMessagingEnabled, false);
  });
  assert.match(pool.queries[0].sql, /WHERE owner_uid=\$1/);
  assert.equal(pool.queries[0].values[0], 'firebase-owner-123');
  assert.equal(pool.queries[0].values[2], 25);
});

test('commerce APIs reject a different authenticated owner before reading or writing data', async () => {
  const pool = new FakePool();
  await withApi(pool, otherAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/orders`);
    assert.equal(response.status, 403);
  });
  assert.equal(pool.queries.length, 0);
});

test('commerce APIs fail closed when owner identity or HMAC secret is not configured', async () => {
  const ownerPool = new FakePool();
  await withApi(ownerPool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/prospects`);
    assert.equal(response.status, 403);
  }, '');
  assert.equal(ownerPool.queries.length, 0);

  const secretPool = new FakePool();
  await withApi(secretPool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/customers`);
    assert.equal(response.status, 503);
  }, 'firebase-owner-123', '');
  assert.equal(secretPool.queries.length, 0);
});

test('one-click unsubscribe is public, token-scoped, POST-only and idempotently suppresses the prospect', async () => {
  const pool = new FakePool();
  pool.nextRows = [{ suppressed: false, contactPermissionStatus: 'unknown' }];
  const token = createGscUnsubscribeToken({ ownerUid: 'firebase-owner-123', prospectId: 'prospect-1' },
    'test-gsc-unsubscribe-secret-at-least-32-bytes');
  const rejectAuth: RequestHandler = (_request, response) => { response.status(401).json({ error: 'authentication required' }); };
  await withApi(pool, rejectAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/public/unsubscribe/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as { unsubscribed: boolean; alreadySuppressed: boolean };
    assert.equal(payload.unsubscribed, true);
    assert.equal(payload.alreadySuppressed, false);
  });
  assert.ok(pool.queries.some(query => query.sql.includes("UPDATE jerry_gsc_prospects SET contact_permission_status='opted_out'")));
  assert.ok(pool.queries.some(query => query.sql.includes("'recipient-unsubscribe'")));
});

test('one-click unsubscribe rejects invalid tokens and missing RFC 8058 request body', async () => {
  const pool = new FakePool();
  const rejectAuth: RequestHandler = (_request, response) => { response.status(401).json({ error: 'authentication required' }); };
  await withApi(pool, rejectAuth, async baseUrl => {
    const invalid = await fetch(`${baseUrl}/api/gsc/public/unsubscribe/not-a-token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    assert.equal(invalid.status, 400);
    const token = createGscUnsubscribeToken({ ownerUid: 'firebase-owner-123', prospectId: 'prospect-1' },
      'test-gsc-unsubscribe-secret-at-least-32-bytes');
    const missingBody = await fetch(`${baseUrl}/api/gsc/public/unsubscribe/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'wrong=value',
    });
    assert.equal(missingBody.status, 400);
  });
  assert.equal(pool.queries.length, 0);
});

test('buyer checkout link issuance is owner-only and stores only a token digest', async () => {
  const pool = new FakePool();
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/orders/order-1/buyer-checkout-token`, { method: 'POST' });
    assert.equal(response.status, 201);
    const payload = await response.json() as { token: string; checkoutPagePath: string; expiresAt: string };
    assert.match(payload.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(payload.checkoutPagePath, `/api/gsc/public/checkout/${payload.token}`);
    assert.ok(payload.expiresAt);
    assert.equal(pool.queries.some(query => query.values.includes(payload.token)), false);
  }, 'firebase-owner-123', 'test-gsc-email-hmac-secret-at-least-32-bytes',
  'test-gsc-unsubscribe-secret-at-least-32-bytes', true,
  async () => ({ paymentOrderId: 'payment-1', checkoutUrl: 'https://checkout.flutterwave.com/session/test' }));
});

test('public buyer preview returns exact approved offer terms without requiring buyer authentication', async () => {
  const pool = new FakePool();
  pool.nextRows = [{
    ownerUid: 'firebase-owner-123', orderId: 'order-1', tokenStatus: 'issued',
    expiresAt: '2026-12-30T12:00:00.000Z', orderStatus: 'proposal_approved',
    offerId: 'offer-1', amountMinorUnits: '2500', currency: 'USD', termsVersion: 'v1',
    ownerApprovalRef: 'approval-1', offerStatus: 'approved', offerOwnerApprovalRef: 'offer-approval-1',
    title: 'Test offer', termsText: 'Full buyer terms covering delivery, refunds and support.',
    offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1',
  }];
  const rejectAuth: RequestHandler = (_request, response) => { response.status(401).json({ error: 'authentication required' }); };
  await withApi(pool, rejectAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/public/checkout/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'A'.repeat(43) }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as { offer: { title: string; termsText: string; termsVersion: string } };
    assert.equal(payload.offer.title, 'Test offer');
    assert.equal(payload.offer.termsVersion, 'v1');
    assert.match(payload.offer.termsText, /delivery, refunds and support/);
  });
});

test('public buyer checkout fails closed when provider configuration is disabled', async () => {
  const pool = new FakePool();
  const rejectAuth: RequestHandler = (_request, response) => { response.status(401).json({ error: 'authentication required' }); };
  await withApi(pool, rejectAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/public/checkout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'A'.repeat(43), customerEmail: 'buyer@example.com', acceptedTermsVersion: 'v1' }),
    });
    assert.equal(response.status, 503);
  });
  assert.equal(pool.queries.length, 0);
});

test('public buyer checkout validates identity, terms and country before provider initialization', async () => {
  const pool = new FakePool();
  const email = 'buyer@example.com';
  const emailHmac = createHmac('sha256', 'test-gsc-email-hmac-secret-at-least-32-bytes').update(email).digest('hex');
  pool.claimRows = [{
    ownerUid: 'firebase-owner-123', orderId: 'order-1', tokenStatus: 'issued',
    expiresAt: '2026-12-30T12:00:00.000Z', paymentOrderId: null,
    orderStatus: 'proposal_approved', offerId: 'offer-1', amountMinorUnits: '2500',
    currency: 'USD', termsVersion: 'v1', ownerApprovalRef: 'approval-1',
    offerStatus: 'approved', customerEmailHmac: emailHmac, eligibleCountries: ['US'],
    offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.',
  }];
  let initialized = false;
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/public/checkout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'A'.repeat(43), customerEmail: email, acceptedTermsVersion: 'v1' }),
    });
    assert.equal(response.status, 201);
    const payload = await response.json() as { checkoutUrl: string; paymentOrderId: string; reused: boolean };
    assert.equal(payload.checkoutUrl, 'https://checkout.flutterwave.com/session/test');
    assert.equal(payload.paymentOrderId, 'payment-1');
    assert.equal(payload.reused, false);
    initialized = true;
  }, 'firebase-owner-123', 'test-gsc-email-hmac-secret-at-least-32-bytes', 'test-gsc-unsubscribe-secret-at-least-32-bytes', true,
  async ({ claim }) => {
    assert.equal(claim.verifiedCountry, 'US');
    return { paymentOrderId: 'payment-1', checkoutUrl: 'https://checkout.flutterwave.com/session/test' };
  });
  assert.equal(initialized, true);
  assert.ok(pool.queries.some(query => query.sql.includes("SET status='initializing'")));
  assert.ok(pool.queries.some(query => query.sql.includes("SET status='checkout_ready'")));
});

test('public buyer checkout rejects a customer identity mismatch without invoking the provider', async () => {
  const pool = new FakePool();
  pool.claimRows = [{
    ownerUid: 'firebase-owner-123', orderId: 'order-1', tokenStatus: 'issued',
    expiresAt: '2026-12-30T12:00:00.000Z', paymentOrderId: null,
    orderStatus: 'proposal_approved', offerId: 'offer-1', amountMinorUnits: '2500',
    currency: 'USD', termsVersion: 'v1', ownerApprovalRef: 'approval-1',
    offerStatus: 'approved', customerEmailHmac: 'a'.repeat(64), eligibleCountries: ['US'],
    offerAmountMinorUnits: '2500', offerCurrency: 'USD', offerTermsVersion: 'v1', offerOwnerApprovalRef: 'offer-approval-1', title: 'Test offer', termsText: 'Buyer terms covering delivery, refunds and support.',
  }];
  let initialized = false;
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/public/checkout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'A'.repeat(43), customerEmail: 'buyer@example.com', acceptedTermsVersion: 'v1' }),
    });
    assert.equal(response.status, 409);
  }, 'firebase-owner-123', 'test-gsc-email-hmac-secret-at-least-32-bytes', 'test-gsc-unsubscribe-secret-at-least-32-bytes', true,
  async () => { initialized = true; return { paymentOrderId: 'payment-1', checkoutUrl: 'https://checkout.flutterwave.com/session/test' }; });
  assert.equal(initialized, false);
  assert.equal(pool.queries.some(query => query.sql.includes("SET status='initializing'")), false);
});

test('order creation requires an idempotency key before any database operation', async () => {
  const pool = new FakePool();
  await withApi(pool, ownerAuth, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/gsc/commerce/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customerId: 'customer-1', offerId: 'offer-1' }),
    });
    assert.equal(response.status, 400);
  });
  assert.equal(pool.queries.length, 0);
});
