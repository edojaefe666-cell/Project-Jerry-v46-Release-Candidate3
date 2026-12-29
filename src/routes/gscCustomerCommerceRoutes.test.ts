import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express, { type RequestHandler } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';
import {
  registerGscCustomerCommerceRoutes,
  type GscCustomerCommerceRouteDependencies,
} from './gscCustomerCommerceRoutes.ts';

const validSecret = 's'.repeat(32);

function harness(overrides: {
  authenticated?: boolean;
  verified?: boolean;
  uid?: string;
  email?: string;
  ownerUid?: string;
  secret?: string;
  customerId?: string | null;
  order?: unknown | null;
  accept?: (orderId: string, uid: string, requestKey: string) => Promise<unknown>;
  acceptTerms?: (orderId: string, uid: string, requestKey: string) => Promise<unknown>;
  artifact?: { fileName: string; contentType: string; bytes: Uint8Array } | null;
  artifactEvidence?: { artifactId: string; artifactVersion: number; artifactSha256: string } | null;
  checkout?: (input: { ownerUid: string; customerId: string; firebaseUid: string; customerEmail: string; orderId: string; requestKey: string }) => Promise<{ orderId: string; checkoutUrl: string; status: 'checkout_pending'; reused: boolean }>;
} = {}) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const limits: Array<{ key: string; count: number; windowMs: number }> = [];
  const app = express();
  app.use(express.json());
  const authenticate: RequestHandler = (request, response, next) => {
    if (overrides.authenticated === false) {
      response.status(401).json({ error: 'unauthorized' });
      return;
    }
    (request as AuthRequest).user = {
      uid: overrides.uid ?? 'firebase-customer-a',
      email: overrides.email ?? 'buyer@example.test',
      email_verified: overrides.verified ?? true,
    } as NonNullable<AuthRequest['user']>;
    next();
  };
  const dependencies: GscCustomerCommerceRouteDependencies = {
    app,
    authenticate,
    requireExecutionEnabled: (_req, _res, next) => next(),
    rateLimit: (key, count, windowMs) => {
      limits.push({ key, count, windowMs });
      return (_req, _res, next) => next();
    },
    getConfiguration: () => ({
      ownerUid: overrides.ownerUid === undefined ? 'jerry-owner' : overrides.ownerUid,
      emailHmacSecret: overrides.secret ?? validSecret,
    }),
    createIdentityStore: () => ({
      bindVerifiedIdentity: async (uid, email) => {
        calls.push({ method: 'bind', args: [uid, email] });
        return { customerId: 'customer-a', linkedAt: '2026-12-28T00:00:00.000Z' };
      },
      resolveCustomerId: async uid => {
        calls.push({ method: 'resolve', args: [uid] });
        return overrides.customerId === undefined ? 'customer-a' : overrides.customerId;
      },
    }),
    retrieveDeliveryArtifact: async (ownerUid, evidence) => {
      calls.push({ method: 'retrieve', args: [ownerUid, evidence.artifactId, evidence.artifactVersion, evidence.artifactSha256] });
      return overrides.artifact === undefined ? { fileName: 'result.pdf', contentType: 'application/pdf', bytes: new Uint8Array([37,80,68,70,45,49]) } : overrides.artifact;
    },
    initializeCustomerCheckout: async input => {
      calls.push({ method: 'checkout', args: [input.ownerUid, input.customerId, input.firebaseUid, input.customerEmail, input.orderId, input.requestKey] });
      return overrides.checkout ? overrides.checkout(input) : {
        orderId: 'payment-order-a', checkoutUrl: 'https://checkout.example.test/session-a',
        status: 'checkout_pending', reused: false,
      };
    },
    createOrdersRepository: () => ({
      listCustomerOrders: async customerId => {
        calls.push({ method: 'list', args: [customerId] });
        return [{ id: 'order-a' }];
      },
      getCustomerOrder: async (customerId, orderId) => {
        calls.push({ method: 'get', args: [customerId, orderId] });
        return overrides.order === undefined ? { id: orderId, customerId } : overrides.order;
      },
      acceptCustomerTerms: async (orderId, uid, requestKey) => {
        calls.push({ method: 'accept-terms', args: [orderId, uid, requestKey] });
        return overrides.acceptTerms ? overrides.acceptTerms(orderId, uid, requestKey) : { acceptanceId: 'terms-acceptance-a', termsVersion: 'v1', termsSha256: 'a'.repeat(64) };
      },
      acceptCustomerDelivery: async (orderId, uid, requestKey) => {
        calls.push({ method: 'accept', args: [orderId, uid, requestKey] });
        return overrides.accept ? overrides.accept(orderId, uid, requestKey) : { accepted: true };
      },
      getCustomerDeliveryArtifact: async (customerId, orderId) => {
        calls.push({ method: 'artifact-evidence', args: [customerId, orderId] });
        return overrides.artifactEvidence === undefined ? { artifactId: 'artifact-a', artifactVersion: 1, artifactSha256: 'a'.repeat(64) } : overrides.artifactEvidence;
      },
    }),
  };
  registerGscCustomerCommerceRoutes(dependencies);
  return { app, calls, limits };
}

async function withApi(app: express.Express, run: (baseUrl: string) => Promise<void>) {
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve()));
  }
}

test('customer routes reject unauthenticated requests before identity or order storage access', async () => {
  const h = harness({ authenticated: false });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders`);
    assert.equal(response.status, 401);
  });
  assert.deepEqual(h.calls, []);
});

test('identity claim requires a verified Firebase email before binding', async () => {
  const h = harness({ verified: false });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/identity/claim`, { method: 'POST' });
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /verified customer identity/i);
  });
  assert.deepEqual(h.calls, []);
});

test('identity claim binds the authenticated UID and verified email only', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/identity/claim`, { method: 'POST' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: 'identity_linked',
      customerId: 'customer-a',
      linkedAt: '2026-12-28T00:00:00.000Z',
    });
  });
  assert.deepEqual(h.calls, [{ method: 'bind', args: ['firebase-customer-a', 'buyer@example.test'] }]);
  assert.deepEqual(h.limits[0], { key: 'gsc-customer-identity-claim', count: 5, windowMs: 900000 });
});

test('order list derives customer scope from the authenticated Firebase UID', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { orders: [{ id: 'order-a' }] });
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'list', args: ['customer-a'] },
  ]);
});

test('unlinked Firebase identities cannot list customer orders', async () => {
  const h = harness({ customerId: null });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders`);
    assert.equal(response.status, 404);
  });
  assert.deepEqual(h.calls, [{ method: 'resolve', args: ['firebase-customer-a'] }]);
});

test('order detail returns 404 for an order outside the authenticated customer scope', async () => {
  const h = harness({ order: null });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-owned-by-someone-else`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Order was not found.' });
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'get', args: ['customer-a', 'order-owned-by-someone-else'] },
  ]);
});


test('customer artifact retrieval rejects unauthenticated requests before identity or storage access', async () => {
  const h = harness({ authenticated: false });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/artifact`);
    assert.equal(response.status, 401);
  });
  assert.deepEqual(h.calls, []);
});

test('customer artifact retrieval hides orders without immutable customer-bound delivery evidence', async () => {
  const h = harness({ artifactEvidence: null });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/artifact`);
    assert.equal(response.status, 404);
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'artifact-evidence', args: ['customer-a', 'order-a'] },
  ]);
});

test('customer artifact retrieval rejects unsupported artifact versions and malformed digests', async () => {
  const h = harness({
    artifactEvidence: { artifactId: 'artifact-a', artifactVersion: 2, artifactSha256: 'a'.repeat(64) },
  });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/artifact`);
    assert.equal(response.status, 404);
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'artifact-evidence', args: ['customer-a', 'order-a'] },
  ]);
});

test('customer artifact retrieval rejects malformed immutable digests before storage access', async () => {
  const h = harness({
    artifactEvidence: { artifactId: 'artifact-a', artifactVersion: 1, artifactSha256: 'not-a-digest' },
  });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/artifact`);
    assert.equal(response.status, 404);
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'artifact-evidence', args: ['customer-a', 'order-a'] },
  ]);
});

test('customer artifact retrieval returns attachment bytes only after authenticated customer scoping', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/artifact`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.match(response.headers.get('content-disposition') ?? '', /attachment; filename="result.pdf"/);
    assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [37,80,68,70,45,49]);
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'artifact-evidence', args: ['customer-a', 'order-a'] },
    { method: 'retrieve', args: ['jerry-owner', 'artifact-a', 1, 'a'.repeat(64)] },
  ]);
});

test('customer checkout requires verified email and uses the server-resolved customer binding', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/checkout`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'checkout-request-123', customerId: 'attacker-customer', ownerUid: 'attacker-owner' }),
    });
    assert.equal(response.status, 201);
    const payload = await response.json();
    assert.equal(payload.checkout.orderId, 'payment-order-a');
    assert.equal(payload.checkout.reused, false);
  });
  assert.deepEqual(h.calls, [
    { method: 'resolve', args: ['firebase-customer-a'] },
    { method: 'checkout', args: ['jerry-owner', 'customer-a', 'firebase-customer-a', 'buyer@example.test', 'order-a', 'checkout-request-123'] },
  ]);
  assert.deepEqual(h.limits.find(item => item.key === 'gsc-customer-checkout'), {
    key: 'gsc-customer-checkout', count: 5, windowMs: 900000,
  });
});

test('customer checkout rejects unverified email before resolving identity', async () => {
  const h = harness({ verified: false });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/checkout`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'checkout-request-123' }),
    });
    assert.equal(response.status, 403);
  });
  assert.deepEqual(h.calls, []);
});

test('customer checkout hides orders when no identity binding exists', async () => {
  const h = harness({ customerId: null });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/checkout`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'checkout-request-123' }),
    });
    assert.equal(response.status, 404);
  });
  assert.deepEqual(h.calls, [{ method: 'resolve', args: ['firebase-customer-a'] }]);
});

test('customer checkout maps ineligible orders and ambiguous provider outcomes to conflict', async () => {
  const h = harness({ checkout: async () => { throw new Error('Checkout initialization is already in progress or requires provider reconciliation.'); } });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/checkout`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'checkout-request-123' }),
    });
    assert.equal(response.status, 409);
  });
});

test('terms acceptance binds the authenticated Firebase UID and never authorizes checkout', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/terms-acceptance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'terms-request-123', firebaseUid: 'attacker-controlled-uid' }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.checkoutAuthorized, false);
    assert.equal(payload.acceptance.acceptanceId, 'terms-acceptance-a');
  });
  assert.deepEqual(h.calls, [
    { method: 'accept-terms', args: ['order-a', 'firebase-customer-a', 'terms-request-123'] },
  ]);
  assert.deepEqual(h.limits.find(item => item.key === 'gsc-customer-terms-acceptance'), {
    key: 'gsc-customer-terms-acceptance', count: 10, windowMs: 900000,
  });
});

test('terms acceptance rejects malformed request keys before repository access', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/terms-acceptance`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'short' }),
    });
    assert.equal(response.status, 400);
  });
  assert.deepEqual(h.calls, []);
});

test('terms acceptance hides orders outside the authenticated customer scope', async () => {
  const h = harness({ acceptTerms: async () => { throw new Error('Customer order was not found.'); } });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/foreign-order/terms-acceptance`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'terms-request-123' }),
    });
    assert.equal(response.status, 404);
  });
});

test('delivery acceptance passes the authenticated Firebase UID, not a body-supplied identity', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'request-key-123', firebaseUid: 'attacker-controlled-uid' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { acceptance: { accepted: true } });
  });
  assert.deepEqual(h.calls, [
    { method: 'accept', args: ['order-a', 'firebase-customer-a', 'request-key-123'] },
  ]);
});

test('delivery acceptance rejects malformed idempotency keys before repository access', async () => {
  const h = harness();
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'short' }),
    });
    assert.equal(response.status, 400);
  });
  assert.deepEqual(h.calls, []);
});

test('delivery acceptance hides orders that are not bound to the authenticated customer', async () => {
  const h = harness({
    accept: async () => { throw new Error('Order not found for customer identity.'); },
  });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/foreign-order/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'request-key-123' }),
    });
    assert.equal(response.status, 404);
  });
  assert.deepEqual(h.calls, [
    { method: 'accept', args: ['foreign-order', 'firebase-customer-a', 'request-key-123'] },
  ]);
});

test('delivery acceptance maps ineligible or replay-conflicting requests to HTTP 409', async () => {
  const h = harness({ accept: async () => { throw new Error('Delivered order request key conflict'); } });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders/order-a/accept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestKey: 'request-key-123' }),
    });
    assert.equal(response.status, 409);
  });
});

test('unconfigured customer identity secret fails closed without accessing storage', async () => {
  const h = harness({ secret: 'too-short' });
  await withApi(h.app, async url => {
    const response = await fetch(`${url}/api/gsc/customer/orders`);
    assert.equal(response.status, 503);
  });
  assert.deepEqual(h.calls, []);
});
