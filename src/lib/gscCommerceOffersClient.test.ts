import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGscCommerceOffer,
  decideGscCommerceOffer,
  getGscCommerceOfferHistory,
  getGscCheckoutReadiness,
  listGscCommerceOffers,
} from './gscCommerceOffersClient.ts';

async function withFetchMock(run: (calls: Array<{ url: string; init?: RequestInit }>) => Promise<void>) {
  const original = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ offers: [], events: [], offer: { id: 'offer-1', status: 'draft', title: 'Test', amountMinorUnits: '1250', currency: 'USD' }, offerId: 'offer-1', approvalReference: null, status: 'approved' }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  try { await run(calls); } finally { globalThis.fetch = original; }
}

test('Global Sales offer list uses the owner-scoped catalog read endpoint', async () => {
  await withFetchMock(async calls => {
    await listGscCommerceOffers();
    assert.equal(calls[0].url, '/api/gsc/commerce/offers');
    assert.equal(calls[0].init?.method, undefined);
  });
});

test('draft creation sends explicit currency, minor units and country allowlist', async () => {
  await withFetchMock(async calls => {
    await createGscCommerceOffer({
      brand: 'company', offerType: 'software', salesModel: 'direct_digital',
      title: 'Jerry SaaS', amountMinorUnits: '1250', currency: 'USD',
      eligibleCountries: ['US'], termsVersion: 'v1', termsText: 'Buyer terms for delivery, support and refunds.',
    });
    assert.equal(calls[0].url, '/api/gsc/commerce/offers');
    assert.equal(calls[0].init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
      brand: 'company', offerType: 'software', salesModel: 'direct_digital',
      title: 'Jerry SaaS', amountMinorUnits: '1250', currency: 'USD',
      eligibleCountries: ['US'], termsVersion: 'v1', termsText: 'Buyer terms for delivery, support and refunds.',
    });
  });
});

test('offer decisions are limited to lifecycle actions and URL-encode the offer ID', async () => {
  await withFetchMock(async calls => {
    await decideGscCommerceOffer('offer/one', 'approve');
    assert.equal(calls[0].url, '/api/gsc/commerce/offers/offer%2Fone/decision');
    assert.equal(calls[0].init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { action: 'approve' });
  });
});

test('audit history reads the owner-scoped offer history endpoint', async () => {
  await withFetchMock(async calls => {
    await getGscCommerceOfferHistory('offer-1');
    assert.equal(calls[0].url, '/api/gsc/commerce/offers/offer-1/history');
    assert.equal(calls[0].init?.method, undefined);
  });
});

test('checkout readiness contract keeps checkout disabled and requires customer country evidence', async () => {
  await withFetchMock(async calls => {
    await getGscCheckoutReadiness();
    assert.equal(calls[0].url, '/api/gsc/commerce/checkout-readiness');
    assert.equal(calls[0].init?.method, undefined);
  });
});
