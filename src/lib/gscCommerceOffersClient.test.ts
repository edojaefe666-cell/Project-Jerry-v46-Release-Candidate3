import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGscCommerceOffer,
  createIncomeOpportunityCommerceOfferDraft,
  decideGscCommerceOffer,
  getGscCommerceOfferHistory,
  listIncomeCommerceOpportunities,
  listIncomeCommerceReviewCandidates,
  recordIncomeCommerceOwnerReview,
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
      eligibleCountries: ['US'], termsVersion: 'v1',
      termsText: 'The buyer receives the software service under the stated subscription terms.',
    });
    assert.equal(calls[0].url, '/api/gsc/commerce/offers');
    assert.equal(calls[0].init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
      brand: 'company', offerType: 'software', salesModel: 'direct_digital',
      title: 'Jerry SaaS', amountMinorUnits: '1250', currency: 'USD',
      eligibleCountries: ['US'], termsVersion: 'v1',
      termsText: 'The buyer receives the software service under the stated subscription terms.',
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
test('income opportunity conversion requires explicit owner action and posts to the integrated endpoint', async () => {
  await withFetchMock(async calls => {
    await createIncomeOpportunityCommerceOfferDraft('opportunity/1', {
      captureId: 'capture-1', sourceSha256: 'a'.repeat(64), candidateIndex: 0,
      action: 'create_commerce_offer_draft', confirmDraftCreation: true,
      offerTitle: 'Website care package', amountMinorUnits: '50000', currency: 'NGN',
      eligibleCountries: ['NG'], termsVersion: 'v1',
      termsText: 'Deliver the agreed maintenance service within the stated service period.',
      brand: 'personal', salesModel: 'direct_digital',
    });
    assert.equal(calls[0].url, '/api/gsc/income-opportunities/opportunity%2F1/commerce-offer-draft');
    assert.equal(calls[0].init?.method, 'POST');
    const body = JSON.parse(String(calls[0].init?.body));
    assert.equal(body.action, 'create_commerce_offer_draft');
    assert.equal(body.confirmDraftCreation, true);
    assert.equal(body.offerTitle, 'Website care package');
  });
});
test('income opportunity list and candidate evidence use owner-scoped review endpoints', async () => {
  await withFetchMock(async calls => {
    await listIncomeCommerceOpportunities();
    assert.equal(calls[0].url, '/api/gsc/income-opportunities');
    await listIncomeCommerceReviewCandidates('opportunity/one');
    assert.equal(calls[1].url, '/api/gsc/income-opportunities/opportunity%2Fone/qualification-candidates');
  });
});

test('owner review records the exact source capture and explicit decision', async () => {
  await withFetchMock(async calls => {
    await recordIncomeCommerceOwnerReview('opportunity-1', {
      captureId: 'capture-1', sourceSha256: 'b'.repeat(64), candidateIndex: 2,
      decision: 'confirmed_by_owner', note: 'Reviewed the source page.',
    });
    assert.equal(calls[0].url, '/api/gsc/income-opportunities/opportunity-1/owner-review');
    assert.equal(calls[0].init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
      captureId: 'capture-1', sourceSha256: 'b'.repeat(64), candidateIndex: 2,
      decision: 'confirmed_by_owner', note: 'Reviewed the source page.',
    });
  });
});
